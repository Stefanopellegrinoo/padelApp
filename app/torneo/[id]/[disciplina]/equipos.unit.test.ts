import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { fichaSeed, type DisciplineId, type TeamResult } from '@/core'

/**
 * La Tabla de fútbol por equipos (odd/tasks/equipos.md): perder paga 0 y no
 * deja premio guardado, pero la fecha se jugó y la columna "Fechas" la cuenta.
 */

const D_FUTBOL = 'd-futbol' as DisciplineId
// f1 le ganó a f2; f3 faltó.
const RESULTS = new Map<number, TeamResult>([[1, { teams: { A: ['f1'], B: ['f2'] }, score: { A: 5, B: 3 } }]])

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }), notFound: () => {} }))
vi.mock('@/db/server', () => ({ serverClient: async () => ({}) }))
vi.mock('@/db/discipline', () => ({ disciplineConfig: async () => ({ fixedTeams: false }) }))
vi.mock('@/db/read', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/db/read')>()),
  seasonHeader: async () => ({
    id: 's1',
    name: 'Fútbol de los martes',
    status: 'ACTIVE',
    regularMatchdays: 10,
    isAdmin: false,
    playersCanScore: false,
    inviteToken: null,
    disciplines: [
      {
        id: D_FUTBOL,
        kind: 'FUTBOL',
        config: fichaSeed('FUTBOL', 10, 'INDIVIDUAL').config,
        weight: 1,
        pairSize: 1,
        hasMasters: false,
        allowsDraw: true,
        formatoDefault: { kind: 'TEAMS' },
      },
    ],
  }),
  seasonMatchdaysOf: async () => [
    { id: 'm1', number: 1, kind: 'REGULAR', status: 'CLOSED', playedOn: '2026-12-01', disciplineId: D_FUTBOL },
  ],
  entriesOf: async () =>
    ['f1', 'f2', 'f3'].map((id, index) => ({
      id,
      displayName: `Jugador ${id}`,
      kind: 'SQUAD',
      seedPosition: index,
      playerId: null,
      matchdayId: null,
    })),
  myEntryId: async () => null,
  seasonAwardsOf: async () =>
    new Map([[D_FUTBOL, new Map([[1, [{ entryId: 'f1', position: 1, points: 3, lines: [] }]]])]]),
  closedTeamResultsOf: async () => RESULTS,
}))

describe('la Tabla de fútbol cuenta las fechas jugadas', () => {
  it('perder suma una fecha y 0 puntos; faltar, ninguna fecha', async () => {
    const { default: DisciplinaTablaPage } = await import('./page')
    const html = renderToStaticMarkup(
      await DisciplinaTablaPage({ params: Promise.resolve({ id: 's1', disciplina: 'futbol' }) }),
    )
    // Cada fila: nombre, fechas y puntos, en el orden en que se ven.
    const fila = (id: string) => {
      const li = [...html.matchAll(/<li class="[^"]*grid-cols[^"]*"[^>]*>(.*?)<\/li>/g)].find((m) => m[1]!.includes(`Jugador ${id}`))
      return [...li![1]!.matchAll(/>(\d+)</g)].map((m) => m[1]).slice(-2)
    }
    expect(fila('f1')).toEqual(['1', '3'])
    expect(fila('f2')).toEqual(['1', '0'])
    expect(fila('f3')).toEqual(['0', '0'])
  })
})
