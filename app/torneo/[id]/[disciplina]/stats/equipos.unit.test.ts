import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { fichaSeed, type Award, type DisciplineId, type PlayedMatchday, type TeamResult } from '@/core'
import type { DisciplineHeader, EntryRow } from '@/db/read'

/**
 * Stats de fútbol por equipos (odd/tasks/equipos.md): sus fechas no tienen
 * partidos guardados, así que los partidos, los goles, la efectividad y el
 * presentismo salen de los resultados de los equipos (`closedTeamResultsOf`).
 */

const D_FUTBOL = 'd-futbol' as DisciplineId
const SEED = fichaSeed('FUTBOL', 10, 'INDIVIDUAL')

const viewer = vi.hoisted(() => ({ entryId: null as string | null }))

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
const HISTORY: PlayedMatchday[] = [1, 2, 3].map((number) => ({ number, sides: [], matches: [] }))
// f3 faltó a la 3; `g` es un invitado.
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

vi.mock('@/db/server', () => ({ serverClient: async () => ({}) }))
vi.mock('@/db/discipline', () => ({ disciplineConfig: async () => ({ fixedTeams: false }) }))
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
    myEntryId: async () => viewer.entryId,
    entriesOf: async () => SQUAD,
    closedHistoryAll: async () => HISTORY,
    awardsOf: async () => AWARDS,
    closedScoresOf: async () => new Map(),
    closedTeamResultsOf: async () => RESULTS,
  }
})

async function render(tab?: string): Promise<string> {
  const { default: StatsPage } = await import('./page')
  return renderToStaticMarkup(
    await StatsPage({
      params: Promise.resolve({ id: 's1', disciplina: 'futbol' }),
      searchParams: Promise.resolve(tab === undefined ? {} : { tab }),
    }),
  )
}

const dato = (html: string, label: string) =>
  new RegExp(`>([^<]*)</span><span class="mt-1\\.5[^"]*">${label}</span>`).exec(html)?.[1]
/** El porcentaje de la barra de un jugador en una sección. */
const barra = (html: string, title: string, name: string) => {
  const section = html.slice(html.indexOf(`>${title}</h2>`))
  const start = section.indexOf(`>${name}</a>`)
  return /font-cond text-right text-\[26px\]">(\d+)(?:<!-- -->)?%/.exec(section.slice(start))?.[1]
}

describe('Stats de fútbol cuenta los partidos de los equipos', () => {
  it('General: partidos, goles y la fecha más pareja salen de los resultados', async () => {
    viewer.entryId = null
    const html = await render()
    expect(dato(html, 'Partidos jugados')).toBe('3')
    expect(dato(html, 'Goles totales')).toBe('13')
    expect(dato(html, 'Fecha más pareja')).toBe('2')
  })

  it('General: % de partidos ganados y presentismo con los partidos de cada uno', async () => {
    viewer.entryId = null
    const html = await render()
    expect(barra(html, '% de partidos ganados', 'Jugador f2')).toBe('67')
    expect(barra(html, '% de partidos ganados', 'Jugador f1')).toBe('33')
    expect(barra(html, 'Presentismo', 'Jugador f3')).toBe('67')
    expect(barra(html, 'Presentismo', 'Jugador f1')).toBe('100')
  })

  it('Mías: tus partidos, tu efectividad y tu diferencia de goles', async () => {
    viewer.entryId = 'f2'
    const html = await render('mias')
    expect(html).not.toContain('Todavía no jugaste')
    expect(dato(html, 'Partidos')).toBe('3')
    expect(dato(html, 'Efectividad')).toBe('67%')
    expect(dato(html, 'Dif. goles')).toBe('+3')
  })

  it('Mías: perder con 0 es un 0 en tus puntos por fecha, no una ausencia', async () => {
    viewer.entryId = 'f3'
    expect(await render('mias')).toContain('Puntos por fecha: fecha 1, 0; fecha 2, 1; fecha 3, no jugó')
  })

  it('General: sin "Racha más larga", que contaría un empate como fecha ganada', async () => {
    viewer.entryId = null
    expect(await render()).not.toContain('Racha más larga')
  })
})
