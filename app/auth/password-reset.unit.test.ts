import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Recuperar contraseña: las dos server actions con el cliente de Supabase
 * mockeado. Lo que se cuida acá es lo que no se ve en pantalla: que pedir el
 * link no confirme qué mails tienen cuenta, y que guardar la clave nueva sólo
 * ande con la sesión que deja el link del mail.
 */

const auth = {
  resetPasswordForEmail: vi.fn(),
  verifyOtp: vi.fn(),
  getClaims: vi.fn(),
  updateUser: vi.fn(),
}

vi.mock('@/db/server', () => ({ serverClient: async () => ({ auth }) }))

const myUsername = vi.fn()
vi.mock('@/db/usuario', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/db/usuario')>()),
  myUsername: () => myUsername(),
}))

/** Lo que firma Supabase: cómo se entró (`amr`) y hace cuántos segundos. */
const session = (method: string, secondsAgo = 5) => ({
  data: { claims: { email: 'ana@mail.com', amr: [{ method, timestamp: Math.floor(Date.now() / 1000) - secondsAgo }] } },
  error: null,
})

const redirect = vi.fn((path: string) => {
  throw new Error(`NEXT_REDIRECT ${path}`)
})
vi.mock('next/navigation', () => ({ redirect: (path: string) => redirect(path) }))

const { confirmRecovery, requestPasswordReset, setNewPassword } = await import('./actions')

function form(fields: Record<string, string>): FormData {
  const data = new FormData()
  for (const [key, value] of Object.entries(fields)) data.set(key, value)
  return data
}

beforeEach(() => {
  vi.clearAllMocks()
  myUsername.mockResolvedValue('ana')
})

describe('requestPasswordReset', () => {
  const initial = { error: null, sent: false }

  it('rechaza un mail mal escrito sin llamar a Supabase', async () => {
    const state = await requestPasswordReset(initial, form({ email: 'sin-arroba' }))

    expect(state).toEqual({ error: 'Escribí un mail válido, con @ y dominio.', sent: false })
    expect(auth.resetPasswordForEmail).not.toHaveBeenCalled()
  })

  it('un mail gigante no llega a Supabase', async () => {
    const state = await requestPasswordReset(initial, form({ email: `${'a'.repeat(5000)}@mail.com` }))

    expect(state).toEqual({ error: 'Escribí un mail válido, con @ y dominio.', sent: false })
    expect(auth.resetPasswordForEmail).not.toHaveBeenCalled()
  })

  it('pide el mail a Supabase con el mail sin espacios y dice que lo mandó', async () => {
    auth.resetPasswordForEmail.mockResolvedValue({ data: {}, error: null })

    const state = await requestPasswordReset(initial, form({ email: '  ana@mail.com ' }))

    expect(auth.resetPasswordForEmail).toHaveBeenCalledWith('ana@mail.com')
    expect(state).toEqual({ error: null, sent: true })
  })

  it('avisa que espere si se pidieron demasiados links', async () => {
    auth.resetPasswordForEmail.mockResolvedValue({ data: null, error: { status: 429, message: 'rate limit' } })

    const state = await requestPasswordReset(initial, form({ email: 'ana@mail.com' }))

    // Neutro: el límite de envíos es del proyecto entero, puede haberlo agotado otro.
    expect(state).toEqual({ error: 'Se pidieron muchos links seguidos. Esperá un rato y probá de nuevo.', sent: false })
  })

  it('si el mail no sale, lo dice en vez de fingir que salió', async () => {
    auth.resetPasswordForEmail.mockResolvedValue({ data: null, error: { status: 500, message: 'smtp' } })

    const state = await requestPasswordReset(initial, form({ email: 'ana@mail.com' }))

    expect(state).toEqual({ error: 'No pudimos mandar el mail. Probá de nuevo en un rato.', sent: false })
  })
})

describe('setNewPassword', () => {
  const initial = { error: null }

  it('una clave gigante no llega a Supabase', async () => {
    const state = await setNewPassword(initial, form({ password: 'a'.repeat(5000) }))

    expect(state.error).toMatch(/^La contraseña no puede pasar de \d+ caracteres\.$/)
    expect(auth.updateUser).not.toHaveBeenCalled()
  })

  it('pide mínimo 6 caracteres sin llamar a Supabase', async () => {
    const state = await setNewPassword(initial, form({ password: '12345' }))

    expect(state).toEqual({ error: 'Mínimo 6 caracteres.' })
    expect(auth.updateUser).not.toHaveBeenCalled()
  })

  it('sin la sesión del link no cambia nada y manda a pedir otro', async () => {
    auth.getClaims.mockResolvedValue({ data: null, error: null })

    const state = await setNewPassword(initial, form({ password: 'nueva123' }))

    expect(state).toEqual({ error: 'El link venció. Pedí uno nuevo.' })
    expect(auth.updateUser).not.toHaveBeenCalled()
  })

  // Si no, con el celular desbloqueado de otro alcanzaba con abrir la pantalla.
  it.each([
    ['con contraseña', session('password')],
    ['con Google', session('oauth')],
    ['con el link, pero hace más de 15 minutos', session('otp', 16 * 60)],
  ])('quien entró %s no cambia la clave por acá', async (_, claims) => {
    auth.getClaims.mockResolvedValue(claims)

    const state = await setNewPassword(initial, form({ password: 'nueva123' }))

    expect(state).toEqual({ error: 'El link venció. Pedí uno nuevo.' })
    expect(auth.updateUser).not.toHaveBeenCalled()
  })

  it('sin @usuario, primero lo elige', async () => {
    auth.getClaims.mockResolvedValue(session('otp'))
    auth.updateUser.mockResolvedValue({ data: {}, error: null })
    myUsername.mockResolvedValue(null)

    await expect(setNewPassword(initial, form({ password: 'nueva123' }))).rejects.toThrow(
      'NEXT_REDIRECT /elegir-usuario?next=%2Ftorneos',
    )
  })

  it('avisa si la clave nueva es igual a la anterior', async () => {
    auth.getClaims.mockResolvedValue(session('otp'))
    auth.updateUser.mockResolvedValue({ data: null, error: { code: 'same_password', message: 'same' } })

    const state = await setNewPassword(initial, form({ password: 'vieja123' }))

    expect(state).toEqual({ error: 'Tiene que ser distinta de la que tenías.' })
  })

  it('si prod exige una clave más fuerte, lo dice en vez de un error genérico', async () => {
    auth.getClaims.mockResolvedValue(session('otp'))
    auth.updateUser.mockResolvedValue({ data: null, error: { code: 'weak_password', message: 'weak' } })

    const state = await setNewPassword(initial, form({ password: 'nueva123' }))

    expect(state).toEqual({ error: 'Esa contraseña es muy fácil. Probá con una más larga, o con letras y números.' })
  })

  it('si Supabase falla por otra cosa, lo dice', async () => {
    auth.getClaims.mockResolvedValue(session('otp'))
    auth.updateUser.mockResolvedValue({ data: null, error: { code: 'unexpected_failure', message: 'boom' } })

    const state = await setNewPassword(initial, form({ password: 'nueva123' }))

    expect(state).toEqual({ error: 'No pudimos guardar la contraseña. Probá de nuevo.' })
  })

  it('guarda la clave nueva y entra directo a Mis torneos', async () => {
    auth.getClaims.mockResolvedValue(session('otp'))
    auth.updateUser.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null })

    await expect(setNewPassword(initial, form({ password: 'nueva123' }))).rejects.toThrow('NEXT_REDIRECT /torneos')
    expect(auth.updateUser).toHaveBeenCalledWith({ password: 'nueva123' })
  })
})

describe('confirmRecovery', () => {
  it('con el token del mail deja la sesión y va a elegir la clave nueva', async () => {
    auth.verifyOtp.mockResolvedValue({ data: {}, error: null })

    await expect(confirmRecovery(form({ token_hash: 'pkce_abc' }))).rejects.toThrow('NEXT_REDIRECT /login/nueva-clave')
    expect(auth.verifyOtp).toHaveBeenCalledWith({ type: 'recovery', token_hash: 'pkce_abc' })
  })

  it('un link vencido o ya usado vuelve a pedir otro', async () => {
    auth.verifyOtp.mockResolvedValue({ data: null, error: { message: 'expired' } })

    await expect(confirmRecovery(form({ token_hash: 'pkce_abc' }))).rejects.toThrow(
      'NEXT_REDIRECT /login/recuperar?error=link',
    )
  })

  it('sin token no llama a Supabase', async () => {
    await expect(confirmRecovery(form({}))).rejects.toThrow('NEXT_REDIRECT /login/recuperar?error=link')
    expect(auth.verifyOtp).not.toHaveBeenCalled()
  })
})
