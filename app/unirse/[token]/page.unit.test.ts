import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultConfig, type DisciplineId } from '@/core'
import { myEntryId, seasonHeaderOrNull, seasonMatchdaysOf, type MatchdaySummary, type SeasonHeader } from '@/db/read'

/**
 * `/unirse/<token>`, con y sin `?fecha=` (odd/tasks/convocatorias.md, T3): sin sesión pasa por el
 * registro y vuelve al mismo link; con asiento va a la fecha si es de este torneo, o al torneo;
 * sin asiento, elige su nombre.
 */

const redirect = vi.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT ${url}`)
})
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  redirect: (url: string) => redirect(url),
}))
vi.mock('./actions', () => ({ claimSeat: vi.fn() }))

let user: { id: string } | null = { id: 'u1' }
vi.mock('@/db/server', () => ({
  serverClient: async () => ({
    auth: { getUser: async () => ({ data: { user } }) },
    rpc: async () => ({
      data: [{ entry_id: 'e1', display_name: 'Nico', claimed: false, season_id: 's1', season_name: 'Los Pibes', admin_name: 'Ana' }],
      error: null,
    }),
  }),
}))

const D1 = 'd1' as DisciplineId
vi.mock('@/db/read', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/db/read')>()),
  myEntryId: vi.fn(),
  seasonHeaderOrNull: vi.fn(),
  seasonMatchdaysOf: vi.fn(),
}))

const header = {
  id: 's1',
  disciplines: [{ id: D1, kind: 'FIFA', config: defaultConfig(8, 1) }],
} as unknown as SeasonHeader
const fecha5 = { id: 'm5', number: 5, disciplineId: D1 } as MatchdaySummary

beforeEach(() => {
  user = { id: 'u1' }
  redirect.mockClear()
  vi.mocked(myEntryId).mockReset().mockResolvedValue('e1')
  vi.mocked(seasonHeaderOrNull).mockReset().mockResolvedValue(header)
  vi.mocked(seasonMatchdaysOf).mockReset().mockResolvedValue([fecha5])
})

async function render(searchParams: { fecha?: string } = {}): Promise<string> {
  const { default: UnirsePage } = await import('./page')
  return renderToStaticMarkup(
    await UnirsePage({ params: Promise.resolve({ token: 'tok' }), searchParams: Promise.resolve(searchParams) }),
  )
}

/** El `next` del registro, ya decodificado como lo lee `RegistroForm`. */
async function nextDelRegistro(searchParams: { fecha?: string }): Promise<string | null> {
  const thrown = await render(searchParams).catch((error: Error) => error.message)
  const url = String(thrown).replace('NEXT_REDIRECT ', '')
  expect(url.startsWith('/registro?')).toBe(true)
  return new URL(url, 'http://app.invalid').searchParams.get('next')
}

describe('/unirse/<token>', () => {
  it('sin sesión y con fecha: al registro, y `next` vuelve al link con `?fecha=`', async () => {
    user = null
    expect(await nextDelRegistro({ fecha: 'm5' })).toBe('/unirse/tok?fecha=m5')
  })

  it('no-regresión: sin sesión y sin fecha, `next` vuelve al link pelado', async () => {
    user = null
    expect(await nextDelRegistro({})).toBe('/unirse/tok')
  })

  it('con asiento y una fecha del torneo: a la fecha', async () => {
    await expect(render({ fecha: 'm5' })).rejects.toThrow('NEXT_REDIRECT /torneo/s1/fifa/fechas/5')
  })

  it('con asiento y una fecha que no es de este torneo (o no existe): al torneo, como siempre', async () => {
    await expect(render({ fecha: 'm-ajena' })).rejects.toThrow(/^NEXT_REDIRECT \/torneo\/s1$/)
  })

  it('no-regresión: con asiento y sin fecha, al torneo sin leer fechas', async () => {
    await expect(render()).rejects.toThrow(/^NEXT_REDIRECT \/torneo\/s1$/)
    expect(seasonMatchdaysOf).not.toHaveBeenCalled()
  })

  it('sin asiento y con fecha: el picker, con la línea de que queda anotado', async () => {
    vi.mocked(myEntryId).mockResolvedValue(null)
    const html = await render({ fecha: 'm5' })
    expect(html).toContain('¿Cuál sos vos?')
    expect(html).toContain('Elegí tu nombre y quedás anotado en la fecha.')
  })

  it('no-regresión: sin asiento y sin fecha, el picker sin esa línea', async () => {
    vi.mocked(myEntryId).mockResolvedValue(null)
    const html = await render()
    expect(html).toContain('¿Cuál sos vos?')
    expect(html).not.toContain('quedás anotado')
  })
})
