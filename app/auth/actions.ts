'use server'

import { redirect } from 'next/navigation'
import { deleteMyAccount } from '@/db/account'
import type { Client } from '@/db/client'
import { EdgeError } from '@/db/errors'
import { mySeasons } from '@/db/read'
import { serverClient } from '@/db/server'
import { myUsername, normalizeUsername, usernameAvailable } from '@/db/usuario'
import { afterLogin } from './next-path'
import { recoveryEmail } from './recovery'
import { emailError, newPasswordError, signInError, signUpError, signUpUsernameError } from './validate'

export interface FormState {
  error: string | null
}

/**
 * A dónde mandar a alguien que recién entró.
 *
 * Un `next` explícito —el link de invitación— gana siempre, así que se
 * revisa antes que nada. `LoginForm`/`RegistroForm` mandan el campo `next`
 * SIEMPRE con algo, nunca vacío: cuando no hay `?next=` en la URL, ellos
 * mismos lo normalizan con este mismo `safeNextPath` antes de ponerlo en el
 * input oculto, y esa normalización cae en `'/'`. Por eso no alcanza con
 * mirar si `next` vino vacío —acá SIEMPRE llega algo— hay que mirar si, ya
 * sanitizado, es distinto de `'/'`: un link de invitación real nunca apunta a
 * la raíz.
 *
 * Sin next real, todos van a Mis torneos. El Plan 3 tenía acá un caso especial
 * —con una sola temporada, directo a su tabla— porque no existía una pantalla
 * donde elegir. Ahora existe, y un camino distinto para el mismo destino sólo
 * es una rama más que puede quedar mal.
 *
 * Sin @usuario (S7, odd/tasks/amigos-faciles.md), primero la pantalla única,
 * que después sigue al destino. Tiene que decidirse acá y no sólo en el
 * middleware: el `redirect` de una server action se dibuja en la MISMA
 * respuesta del POST, así que el middleware nunca ve un GET al destino. Si
 * no se pudo preguntar, sigue derecho y la puerta del middleware lo agarra en
 * la próxima pantalla privada.
 */
async function loginDestination(supabase: Client, next: string): Promise<string> {
  const destination = afterLogin(next)
  try {
    if ((await myUsername(supabase)) === null) {
      return `/elegir-usuario?next=${encodeURIComponent(destination)}`
    }
  } catch (error) {
    if (!(error instanceof EdgeError)) throw error
  }
  return destination
}

export async function signUp(_state: FormState, form: FormData): Promise<FormState> {
  const displayName = String(form.get('displayName') ?? '').trim()
  const email = String(form.get('email') ?? '').trim()
  const password = String(form.get('password') ?? '')
  const username = normalizeUsername(String(form.get('username') ?? ''))

  const validation = signUpError(displayName, email, password) ?? signUpUsernameError(username)
  if (validation !== null) return { error: validation }

  const supabase = await serverClient()

  // El @usuario (S7) viaja en el metadata y lo guarda el trigger de alta
  // (0119). Uno tomado se frena acá con el motivo; si la pregunta falla, el
  // alta sigue igual: el trigger nunca la tira por el @usuario, y quien se
  // quede sin él lo elige en `/elegir-usuario`.
  let taken = false
  try {
    taken = !(await usernameAvailable(supabase, username))
  } catch (error) {
    if (!(error instanceof EdgeError)) throw error
  }
  if (taken) return { error: 'Ese @usuario ya está en uso.' }

  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { display_name: displayName, username } },
  })
  if (error !== null) return { error: 'No pudimos crear la cuenta. Probá de nuevo.' }

  // Quien llega por un link de invitación tiene que volver a la invitación, no
  // a la home: si no, se registra y queda varado sin haber reclamado su lugar.
  redirect(await loginDestination(supabase, String(form.get('next') ?? '')))
}

export async function signIn(_state: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get('email') ?? '').trim()
  const password = String(form.get('password') ?? '')

  const validation = signInError(email, password)
  if (validation !== null) return { error: validation }

  const supabase = await serverClient()
  const { error } = await supabase.auth.signInWithPassword({ email, password })

  // Un mensaje distinto para "no existe el mail" y para "la contraseña está
  // mal" le confirma a cualquiera qué mails están registrados. Uno solo.
  if (error !== null) return { error: 'Mail o contraseña incorrectos.' }

  redirect(await loginDestination(supabase, String(form.get('next') ?? '')))
}

export interface ResetState {
  error: string | null
  sent: boolean
}

/**
 * Manda el mail con el link para elegir una contraseña nueva.
 *
 * El "listo" es el mismo exista o no la cuenta: no se dice "ese mail no tiene
 * cuenta". No es un cierre completo y no pretende serlo —si el SMTP falla, o se
 * pide dos veces seguidas el mismo mail, sólo las cuentas reales dan error; y
 * con la confirmación de mail apagada el registro ya dice si un mail existe—.
 * Lo que sí se evita es fingir que el mail salió cuando no salió: deja a la
 * persona esperando un mail que no llega.
 */
export async function requestPasswordReset(_state: ResetState, form: FormData): Promise<ResetState> {
  const email = String(form.get('email') ?? '').trim()
  const invalid = emailError(email)
  if (invalid !== null) return { error: invalid, sent: false }

  const supabase = await serverClient()
  const { error } = await supabase.auth.resetPasswordForEmail(email)
  if (error?.status === 429) {
    return { error: 'Se pidieron muchos links seguidos. Esperá un rato y probá de nuevo.', sent: false }
  }
  if (error !== null) return { error: 'No pudimos mandar el mail. Probá de nuevo en un rato.', sent: false }
  return { error: null, sent: true }
}

/**
 * El botón de la página a la que lleva el link del mail (`app/auth/confirm`).
 * Recién acá se usa el token: abrir la página no lo gasta, así un escáner de
 * correo que abre el link antes que la persona no se lo vence.
 *
 * Se verifica con `token_hash` y no con el `code` de PKCE que usa el callback
 * de Google: el `code` sólo se canjea en el mismo navegador que pidió el mail,
 * y en el celular el mail se abre casi siempre en otro (la app de Gmail tiene
 * su navegador propio). El destino es fijo: nada del link decide a dónde va.
 */
export async function confirmRecovery(form: FormData): Promise<void> {
  const tokenHash = String(form.get('token_hash') ?? '')
  if (tokenHash === '') redirect('/login/recuperar?error=link')

  const supabase = await serverClient()
  const { error } = await supabase.auth.verifyOtp({ type: 'recovery', token_hash: tokenHash })
  if (error !== null) redirect('/login/recuperar?error=link')

  redirect('/login/nueva-clave')
}

/**
 * Guarda la contraseña nueva con la sesión que dejó `confirmRecovery` y entra
 * directo.
 */
export async function setNewPassword(_state: FormState, form: FormData): Promise<FormState> {
  const password = String(form.get('password') ?? '')
  const invalid = newPasswordError(password)
  if (invalid !== null) return { error: invalid }

  const supabase = await serverClient()
  if ((await recoveryEmail(supabase)) === null) return { error: 'El link venció. Pedí uno nuevo.' }

  const { error } = await supabase.auth.updateUser({ password })
  if (error?.code === 'same_password') return { error: 'Tiene que ser distinta de la que tenías.' }
  if (error?.code === 'weak_password') return { error: 'Esa contraseña es muy fácil. Probá con una más larga, o con letras y números.' }
  if (error !== null) return { error: 'No pudimos guardar la contraseña. Probá de nuevo.' }

  redirect(await loginDestination(supabase, ''))
}

export async function signOut(): Promise<void> {
  const supabase = await serverClient()
  await supabase.auth.signOut()
  redirect('/')
}

/**
 * Borra la cuenta (S2-S3, `odd/tasks/borrar-cuenta.md`). Si quien llama
 * organiza algún torneo, la base no borra nada y el mensaje —que dice cuáles—
 * vuelve por la query, el mismo patrón que `renameTournament`. El `redirect`
 * va fuera del `try`: adentro, el `catch` se lo comería.
 *
 * `scope: 'local'` al salir: el usuario ya no existe, así que avisarle al
 * servidor de auth no tiene sentido; lo único que falta es limpiar la cookie.
 */
export async function deleteAccount(): Promise<void> {
  const supabase = await serverClient()
  let problem: string | null = null
  try {
    await deleteMyAccount(supabase)
  } catch (error) {
    if (!(error instanceof EdgeError)) throw error
    problem = error.message
  }
  if (problem !== null) redirect(`/cuenta/borrar?error=${encodeURIComponent(problem)}`)

  await supabase.auth.signOut({ scope: 'local' })
  redirect('/')
}
