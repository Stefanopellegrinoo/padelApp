import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const getClaims = vi.fn()
const session = (method: string) => ({
  data: { claims: { email: 'ana@mail.com', amr: [{ method, timestamp: Math.floor(Date.now() / 1000) }] } },
  error: null,
})
vi.mock('@/db/server', () => ({ serverClient: async () => ({ auth: { getClaims } }) }))
vi.mock('@/app/auth/actions', () => ({ setNewPassword: vi.fn() }))

const { default: NuevaClavePage } = await import('./page')

async function render(): Promise<string> {
  return renderToStaticMarkup(await NuevaClavePage())
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('Elegí tu contraseña nueva', () => {
  it('sin la sesión del link no muestra el formulario: manda a pedir otro', async () => {
    getClaims.mockResolvedValue({ data: null, error: null })

    const html = await render()

    expect(html).toContain('El link venció')
    expect(html).toContain('href="/login/recuperar"')
    expect(html).not.toContain('type="password"')
  })

  it('con una sesión común tampoco: hay que venir del link', async () => {
    getClaims.mockResolvedValue(session('password'))

    const html = await render()

    expect(html).toContain('El link venció')
    expect(html).not.toContain('type="password"')
  })

  it('con la sesión del link muestra para qué cuenta es y el campo de la clave nueva', async () => {
    getClaims.mockResolvedValue(session('otp'))

    const html = await render()

    expect(html).toContain('Elegí tu contraseña nueva')
    expect(html).toContain('Para ana@mail.com.')
    expect(html).toContain('autoComplete="new-password"')
    expect(html).toContain('Guardar y entrar')
  })
})
