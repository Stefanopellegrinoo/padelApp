import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { fichaSeed, type Award, type DisciplineId, type PlayedMatchday, type TeamResult } from '@/core'
import type { DisciplineHeader, EntryRow } from '@/db/read'

/**
 * El perfil en fútbol por equipos (odd/tasks/equipos.md): sus fechas no tienen
 * partidos guardados, así que el récord sale de los resultados de su equipo
 * (`closedTeamResultsOf`): jugados, ganados, empatados y perdidos.
 */

const D_FUTBOL = 'd-futbol' as DisciplineId
const SEED = fichaSeed('FUTBOL', 10, 'INDIVIDUAL')

const HEADER: DisciplineHeader[] = [
  {
    id: D_FUTBOL,
    kind: 'FUTBOL',
    config: SEED.config,
    weight: 1,
    pairSize: 1,
    hasMasters: false,
    allowsDraw: true,
    formatoDefault: { kind: 'TEAMS' },
  },
]
const SQUAD: EntryRow[] = ['f1', 'f2', 'f3', 'f4'].map((id, index) => ({
  id,
  displayName: `Jugador ${id}`,
  kind: 'SQUAD',
  seedPosition: index,
  playerId: null,
  matchdayId: null,
}))
// Lo que `closedHistoryAll` devuelve para una fecha por equipos: sin partidos.
const HISTORY: PlayedMatchday[] = [1, 2, 3].map((number) => ({ number, sides: [], matches: [] }))
// f1 gana, empata y pierde; `g` es un invitado.
const RESULTS = new Map<number, TeamResult>([
  [1, { teams: { A: ['f1', 'f2', 'g'], B: ['f3', 'f4'] }, score: { A: 5, B: 3 } }],
  [2, { teams: { A: ['f1', 'f3'], B: ['f2', 'f4'] }, score: { A: 2, B: 2 } }],
  [3, { teams: { A: ['f1', 'f4'], B: ['f2'] }, score: { A: 0, B: 1 } }],
])
const award = (entryId: string, points: number): Award => ({ entryId, position: 1, points, lines: [] })
const AWARDS = new Map<number, Award[]>([
  [1, [award('f1', 3), award('f2', 3)]],
  [2, ['f1', 'f2', 'f3', 'f4'].map((id) => award(id, 1))],
  [3, [award('f2', 3)]],
])

// Goles por jugador (odd/tasks/goles-por-jugador.md): por defecto, nadie anotó.
const goles = vi.hoisted(() => ({ byMatchday: new Map<number, Map<string, number>>() }))

vi.mock('@/db/server', () => ({ serverClient: async () => ({}) }))
vi.mock('@/db/read', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/db/read')>()
  return {
    ...real,
    seasonHeader: async () => ({
      id: 's1',
      name: 'Fútbol de los martes',
      status: 'ACTIVE',
      regularMatchdays: 10,
      isAdmin: false,
      playersCanScore: false,
      inviteToken: null,
      disciplines: HEADER,
    }),
    seasonSquadMembersOf: async () => SQUAD.map((entry) => ({ id: entry.id, displayName: entry.displayName, playerId: null })),
    entriesOf: async () => SQUAD,
    closedHistoryAll: async () => HISTORY,
    awardsOf: async () => AWARDS,
    myEntryId: async () => null,
    closedScoresOf: async () => new Map(),
    closedTeamResultsOf: async () => RESULTS,
    closedPlayerGoalsOf: async () => goles.byMatchday,
  }
})

async function render(entryId: string): Promise<string> {
  const { default: JugadorPage } = await import('./page')
  return renderToStaticMarkup(
    await JugadorPage({
      params: Promise.resolve({ id: 's1', disciplina: 'futbol', entryId }),
      searchParams: Promise.resolve({}),
    }),
  )
}

/** El número grande de un `Dato`, por su etiqueta. */
const dato = (html: string, label: string) =>
  new RegExp(`>([^<]*)</span><span class="mt-1\\.5[^"]*">${label}</span>`).exec(html)?.[1]

describe('el perfil de fútbol cuenta los partidos de su equipo', () => {
  it('jugados, ganados, empatados y perdidos, con la efectividad y la diferencia de goles', async () => {
    const html = await render('f1')
    expect(dato(html, 'Partidos')).toBe('3')
    expect(dato(html, 'Ganados')).toBe('1')
    expect(dato(html, 'Empatados')).toBe('1')
    expect(dato(html, 'Perdidos')).toBe('1')
    expect(dato(html, 'Efectividad')).toBe('33%')
    expect(dato(html, 'Dif. goles')).toBe('+1')
    // Una fecha empatada también paga el 1°: "Fechas ganadas" mentiría.
    expect(html).not.toContain('Fechas ganadas')
  })

  it('quien faltó a una cuenta sólo las que jugó', async () => {
    const html = await render('f3')
    expect(dato(html, 'Partidos')).toBe('2')
    expect(dato(html, 'Ganados')).toBe('0')
    expect(dato(html, 'Perdidos')).toBe('1')
  })

  it('sin parejas ni rivales de a uno: no hay "Con quién" ni "Cara a cara"', async () => {
    const html = await render('f1')
    expect(html).not.toContain('Con quién')
    expect(html).not.toContain('Cara a cara')
    expect(html).toContain('Puntos por fecha')
  })

  it('perder con 0 es un 0 en "Puntos por fecha"; sólo faltar es "no jugó"', async () => {
    expect(await render('f3')).toContain('Puntos por fecha: fecha 1, 0; fecha 2, 1; fecha 3, no jugó')
  })
})

describe('el perfil de fútbol: sus goles', () => {
  it('un dato "Goles" con la suma de las fechas; sin goles, nada', async () => {
    goles.byMatchday = new Map([
      [1, new Map([['f1', 1]])],
      [2, new Map([['f1', 2]])],
    ])
    expect(dato(await render('f1'), 'Goles')).toBe('3')
    expect(dato(await render('f2'), 'Goles')).toBeUndefined()
    goles.byMatchday = new Map()
    expect(dato(await render('f1'), 'Goles')).toBeUndefined()
  })
})
