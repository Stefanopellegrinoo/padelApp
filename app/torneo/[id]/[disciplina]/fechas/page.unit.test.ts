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
  const draft = (): MatchdaySummary => ({
    id: 'm1',
    number: 1,
    kind: 'REGULAR',
    status: 'DRAFT',
    playedOn: null,
    disciplineId: D1,
    allowsDraw: false,
    formato: { kind: 'ROUND_ROBIN' },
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
      disciplines: [discipline],
    }),
    seasonMatchdaysOf: async () => [draft()],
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
