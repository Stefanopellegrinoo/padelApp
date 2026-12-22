import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultConfig, type DisciplineId } from '@/core'
import { EdgeError } from '@/db/errors'
import { setMyAttendance } from '@/db/matchday'
import { notifyIfFull } from '@/db/push'
import { seasonHeaderOrNull, seasonMatchdaysOf, type MatchdaySummary, type SeasonHeader } from '@/db/read'

/**
 * `claimSeat` con `fecha` (odd/tasks/convocatorias.md, T3): elige el asiento y, si la fecha es de
 * este torneo, lo anota en el mismo paso y cae en la fecha, se haya podido anotar o no.
 */

const redirect = vi.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT ${url}`)
})
vi.mock('next/navigation', () => ({ redirect: (url: string) => redirect(url) }))

let claim: { data: string | null; error: { message: string } | null } = { data: 's1', error: null }
const rpc = vi.fn(async () => claim)
vi.mock('@/db/server', () => ({ serverClient: async () => ({ rpc }) }))
vi.mock('@/db/matchday', () => ({ setMyAttendance: vi.fn() }))
vi.mock('@/db/push', () => ({ notifyIfFull: vi.fn() }))

const D1 = 'd1' as DisciplineId
vi.mock('@/db/read', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/db/read')>()),
  seasonHeaderOrNull: vi.fn(),
  seasonMatchdaysOf: vi.fn(),
}))

const { claimSeat } = await import('./actions')

const header = {
  id: 's1',
  disciplines: [{ id: D1, kind: 'FIFA', config: defaultConfig(8, 1) }],
} as unknown as SeasonHeader

beforeEach(() => {
  vi.clearAllMocks()
  claim = { data: 's1', error: null }
  vi.mocked(setMyAttendance).mockResolvedValue()
  vi.mocked(seasonHeaderOrNull).mockResolvedValue(header)
  vi.mocked(seasonMatchdaysOf).mockResolvedValue([{ id: 'm5', number: 5, disciplineId: D1 } as MatchdaySummary])
})

function form(fields: Record<string, string>): FormData {
  const data = new FormData()
  for (const [key, value] of Object.entries(fields)) data.set(key, value)
  return data
}

describe('claimSeat', () => {
  it('con una fecha del torneo: elige, se anota una vez y cae en la fecha', async () => {
    await expect(claimSeat(form({ token: 'tok', entryId: 'e1', fecha: 'm5' }))).rejects.toThrow(
      'NEXT_REDIRECT /torneo/s1/fifa/fechas/5',
    )
    expect(rpc).toHaveBeenCalledWith('claim_seat', { p_token: 'tok', p_entry: 'e1' })
    expect(setMyAttendance).toHaveBeenCalledTimes(1)
    expect(setMyAttendance).toHaveBeenCalledWith(expect.anything(), 'm5', 'PLAYING')
    // odd/tasks/convocatorias.md, T4: si con esto se llenó, avisa al organizador.
    expect(notifyIfFull).toHaveBeenCalledWith(expect.anything(), 'm5')
  })

  it('si no se pudo anotar (completa), igual cae en la fecha, sin avisar', async () => {
    vi.mocked(setMyAttendance).mockRejectedValueOnce(new EdgeError('La fecha está completa.'))
    await expect(claimSeat(form({ token: 'tok', entryId: 'e1', fecha: 'm5' }))).rejects.toThrow(
      'NEXT_REDIRECT /torneo/s1/fifa/fechas/5',
    )
    expect(notifyIfFull).not.toHaveBeenCalled()
  })

  it('con una fecha que no es de este torneo: no anota nada y va al torneo', async () => {
    await expect(claimSeat(form({ token: 'tok', entryId: 'e1', fecha: 'm-ajena' }))).rejects.toThrow(
      /^NEXT_REDIRECT \/torneo\/s1$/,
    )
    expect(setMyAttendance).not.toHaveBeenCalled()
  })

  it('si el reclamo falla, vuelve al picker con el motivo y sin perder la fecha', async () => {
    claim = { data: null, error: { message: 'Ese lugar ya lo tomó otro.' } }
    await expect(claimSeat(form({ token: 'tok', entryId: 'e1', fecha: 'm5' }))).rejects.toThrow(
      `NEXT_REDIRECT /unirse/tok?selected=e1&error=${encodeURIComponent('Ese lugar ya lo tomó otro.')}&fecha=m5`,
    )
    expect(setMyAttendance).not.toHaveBeenCalled()
  })

  it('no-regresión: sin fecha, al torneo sin anotar ni leer fechas', async () => {
    await expect(claimSeat(form({ token: 'tok', entryId: 'e1' }))).rejects.toThrow(/^NEXT_REDIRECT \/torneo\/s1$/)
    expect(setMyAttendance).not.toHaveBeenCalled()
    expect(seasonMatchdaysOf).not.toHaveBeenCalled()
    expect(notifyIfFull).not.toHaveBeenCalled()
  })

  it('no-regresión: sin fecha, un reclamo fallido vuelve como siempre', async () => {
    claim = { data: null, error: { message: 'No.' } }
    await expect(claimSeat(form({ token: 'tok', entryId: 'e1' }))).rejects.toThrow(
      /^NEXT_REDIRECT \/unirse\/tok\?selected=e1&error=No\.$/,
    )
  })
})
