import {
  MAX_DISPLAY_NAME_LENGTH,
  MAX_EMAIL_LENGTH,
  MAX_PASSWORD_LENGTH,
} from '@/core/input-limits'
import { usernameError } from '@/db/usuario'

export const MIN_PASSWORD = 6
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

/**
 * Validación de los campos del registro y del login, pura y aparte de las
 * server actions.
 *
 * No es sólo prolijidad: las actions terminan en `redirect()` y hablan con
 * `serverClient()`, así que no se pueden testear directo. Sacar la validación
 * acá deja que el límite de longitud —el fix de seguridad— se pruebe solo, y
 * que la action se limite a traducir el error a `FormState`.
 */

/** Lo que está mal en un mail que se va a usar para mandar algo, o `null`. */
export function emailError(email: string): string | null {
  // El largo primero: con un texto enorme la expresión regular tarda segundos.
  return email.length <= MAX_EMAIL_LENGTH && EMAIL.test(email) ? null : 'Escribí un mail válido, con @ y dominio.'
}

/** Lo que está mal en una contraseña NUEVA (registro y recuperar), o `null`. */
export function newPasswordError(password: string): string | null {
  if (password.length < MIN_PASSWORD) return `Mínimo ${MIN_PASSWORD} caracteres.`
  if (password.length > MAX_PASSWORD_LENGTH) {
    return `La contraseña no puede pasar de ${MAX_PASSWORD_LENGTH} caracteres.`
  }
  return null
}

/** El mensaje de error del registro, o `null` si está todo bien. */
export function signUpError(displayName: string, email: string, password: string): string | null {
  if (displayName.length === 0) return 'Escribí tu nombre.'
  if (displayName.length > MAX_DISPLAY_NAME_LENGTH) {
    return `Tu nombre no puede pasar de ${MAX_DISPLAY_NAME_LENGTH} caracteres.`
  }
  return emailError(email) ?? newPasswordError(password)
}

/**
 * El @usuario del registro (odd/tasks/amigos-faciles.md, S7), con la misma
 * regla que el `check` de la base. Va aparte de `signUpError` porque la base
 * lo vuelve a mirar en el alta, y ahí uno tomado no frena la cuenta.
 */
export function signUpUsernameError(username: string): string | null {
  return usernameError(username)
}

/**
 * El login no valida formato (lo deja a Supabase, y un mensaje distinto filtraría
 * qué mails existen). Acá sólo se frena el tamaño: un mail o contraseña gigante
 * no tiene que llegar a GoTrue. Mismo mensaje genérico para no revelar nada.
 */
export function signInError(email: string, password: string): string | null {
  if (email.length > MAX_EMAIL_LENGTH) return 'Mail o contraseña incorrectos.'
  if (password.length > MAX_PASSWORD_LENGTH) return 'Mail o contraseña incorrectos.'
  return null
}
