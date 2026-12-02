import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defaultConfig, type DisciplineId } from '@/core'
import type { DisciplineHeader, MatchdaySummary } from '@/db/read'

/**
 * La lista de fechas con una fecha en armado (odd/tasks/convocatorias.md, T3): por link dice
 * cuántos se anotaron del cupo, o "Completa"; a mano sigue diciendo "Armando".
 */

const D1 = 'd1' as DisciplineId

const escena = vi.hoisted(() => ({
  signupCap: null as number | null,
  attendances: new Map<string, 'PLAYING' | 'ABSENT'>(),
  // Fútbol por equipos: el formato de la disciplina y de sus fechas, y las fechas que hay.
  formato: { kind: 'ROUND_ROBIN' } as { kind: 'ROUND_ROBIN' } | { kind: 'TEAMS' },
  fechas: null as null | { status: 'DRAFT' | 'OPEN' | 'CLOSED'; number: number }[],
  teamResults: new Map<number, { teams: { A: string[]; B: string[] }; score: { A: number; B: number } }>(),
}))

vi.mock('@/db/server', () => ({ serverClient: async () => ({}) }))

vi.mock('@/db/read', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/db/read')>()
  const discipline: DisciplineHeader = {
    id: D1,
    kind: 'FIFA',
    config: defaultConfig(8, 1),
    weight: 1,
    pairSize: 1,
    hasMasters: false,
    allowsDraw: true,
    formatoDefault: { kind: 'ROUND_ROBIN' },
  }
  const fecha = (status: 'DRAFT' | 'OPEN' | 'CLOSED', number: number): MatchdaySummary => ({
    id: `m${number}`,
    number,
    kind: 'REGULAR',
    status,
    playedOn: null,
    disciplineId: D1,
    allowsDraw: false,
    formato: escena.formato,
    matchFormat: null,
    signupCap: escena.signupCap,
  })
  return {
    ...real,
    seasonHeader: async () => ({
      id: 's1',
      name: 'Torneo de prueba',
      status: 'ACTIVE',
      regularMatchdays: 10,
      isAdmin: false,
      playersCanScore: false,
      inviteToken: 'token',
      disciplines: [{ ...discipline, formatoDefault: escena.formato }],
    }),
    seasonMatchdaysOf: async () => (escena.fechas ?? [{ status: 'DRAFT', number: 1 }]).map((f) => fecha(f.status, f.number)),
    matchdayDetail: async (_supabase: unknown, id: string) => ({ matchday: null, sides: [], matches: [], guestIds: [], id }),
    closedTeamResultsOf: async () => escena.teamResults,
    entriesOf: async () => [],
    seasonAwardsOf: async () => new Map(),
    attendancesOf: async () => escena.attendances,
  }
})

async function render(): Promise<string> {
  const { default: FechasPage } = await import('./page')
  return renderToStaticMarkup(
    await FechasPage({ params: Promise.resolve({ id: 's1', disciplina: 'fifa' }) }),
  ).replaceAll('<!-- -->', '')
}

const playing = (n: number) =>
  new Map<string, 'PLAYING' | 'ABSENT'>([
    ...Array.from({ length: n }, (_, i) => [`e${i}`, 'PLAYING'] as [string, 'PLAYING']),
    ['ex', 'ABSENT'],
  ])

afterEach(() => {
  escena.signupCap = null
  escena.attendances = new Map()
  escena.formato = { kind: 'ROUND_ROBIN' }
  escena.fechas = null
  escena.teamResults = new Map()
})

describe('la fecha en armado, en la lista', () => {
  it('por link: "Anotados 7 de 10"', async () => {
    escena.signupCap = 10
    escena.attendances = playing(7)
    const html = await render()
    expect(html).toContain('Anotados 7 de 10')
    expect(html).not.toContain('Armando')
  })

  it('por link y llena: "Completa"', async () => {
    escena.signupCap = 10
    escena.attendances = playing(10)
    const html = await render()
    expect(html).toContain('Completa')
    expect(html).not.toContain('Anotados')
  })

  it('no-regresión: a mano sigue diciendo "Armando"', async () => {
    const html = await render()
    expect(html).toContain('>Armando<')
    expect(html).not.toContain('Anotados')
  })
})

describe('una fecha por equipos, en la lista (odd/tasks/equipos.md)', () => {
  const equipos = { A: ['e1', 'e2'], B: ['e3', 'e4'] }

  it('cerrada: el resultado en vez de un campeón', async () => {
    escena.formato = { kind: 'TEAMS' }
    escena.fechas = [
      { status: 'CLOSED', number: 1 },
      { status: 'CLOSED', number: 2 },
    ]
    escena.teamResults = new Map([
      [1, { teams: equipos, score: { A: 5, B: 3 } }],
      [2, { teams: equipos, score: { A: 2, B: 2 } }],
    ])
    const html = await render()
    expect(html).toContain('Ganó el equipo A')
    expect(html).toContain('A 5 – 3 B')
    expect(html).toContain('Empate')
    expect(html).toContain('A 2 – 2 B')
  })

  it('en juego: "En juego", sin "cargados"', async () => {
    escena.formato = { kind: 'TEAMS' }
    escena.fechas = [{ status: 'OPEN', number: 1 }]
    const html = await render()
    expect(html).toContain('>En juego<')
    expect(html).not.toContain('cargados')
  })
})
