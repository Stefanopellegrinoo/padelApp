import { describe, expect, it } from 'vitest'
import {
  goalTotals,
  playerGoalsCheck,
  DEFAULT_TEAM_POINTS,
  computeTeamAwards,
  splitTeams,
  teamGoalsError,
  teamPointsErrors,
  teamPointsOf,
  teamTallies,
  withPlayedLosses,
} from './teams'
import { defaultConfig } from './config'

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`)

describe('splitTeams: equipos parejos en serpiente', () => {
  it('10 jugadores quedan 5 contra 5, repartidos A, B, B, A, A, B…', () => {
    expect(splitTeams(ids(10))).toEqual({
      A: ['p1', 'p4', 'p5', 'p8', 'p9'],
      B: ['p2', 'p3', 'p6', 'p7', 'p10'],
    })
  })

  it('11 jugadores: un equipo queda con uno más (6 contra 5)', () => {
    const teams = splitTeams(ids(11))
    expect([teams.A.length, teams.B.length].sort()).toEqual([5, 6])
    expect([...teams.A, ...teams.B].sort()).toEqual(ids(11).sort())
  })

  it('los invitados van al equipo con menos jugadores', () => {
    expect(splitTeams(ids(3), ['g1'])).toEqual({ A: ['p1', 'g1'], B: ['p2', 'p3'] })
    expect(splitTeams(ids(4), ['g1', 'g2'])).toEqual({ A: ['p1', 'p4', 'g1'], B: ['p2', 'p3', 'g2'] })
  })

  it('nadie: dos equipos vacíos', () => {
    expect(splitTeams([])).toEqual({ A: [], B: [] })
  })
})

describe('computeTeamAwards: ganar, empatar, perder', () => {
  const teams = { A: ['a1', 'a2', 'ga'], B: ['b1', 'b2'] }
  const guests = ['ga']

  it('el ganador cobra "ganar" y el perdedor 0 no deja fila; los invitados no cobran', () => {
    expect(computeTeamAwards(teams, { A: 5, B: 3 }, guests, DEFAULT_TEAM_POINTS)).toEqual([
      { entryId: 'a1', position: 1, points: 3, lines: [{ reason: 'Ganó su equipo', points: 3 }] },
      { entryId: 'a2', position: 1, points: 3, lines: [{ reason: 'Ganó su equipo', points: 3 }] },
    ])
  })

  it('con empate y 3/1/0 todos cobran 1', () => {
    expect(computeTeamAwards(teams, { A: 2, B: 2 }, guests, DEFAULT_TEAM_POINTS)).toEqual(
      ['a1', 'a2', 'b1', 'b2'].map((entryId) => ({
        entryId,
        position: 1,
        points: 1,
        lines: [{ reason: 'Empate', points: 1 }],
      })),
    )
  })

  it('si perder paga, el perdedor queda 2°', () => {
    const awards = computeTeamAwards(teams, { A: 0, B: 1 }, guests, { win: 3, draw: 1, loss: 1 })
    expect(awards).toEqual([
      { entryId: 'a1', position: 2, points: 1, lines: [{ reason: 'Perdió su equipo', points: 1 }] },
      { entryId: 'a2', position: 2, points: 1, lines: [{ reason: 'Perdió su equipo', points: 1 }] },
      { entryId: 'b1', position: 1, points: 3, lines: [{ reason: 'Ganó su equipo', points: 3 }] },
      { entryId: 'b2', position: 1, points: 3, lines: [{ reason: 'Ganó su equipo', points: 3 }] },
    ])
  })
})

describe('teamPointsOf / teamPointsErrors', () => {
  it('sin la clave rige 3/1/0', () => {
    expect(teamPointsOf(defaultConfig(10, 1))).toEqual({ win: 3, draw: 1, loss: 0 })
    expect(teamPointsOf({ ...defaultConfig(10, 1), teamPoints: { win: 2, draw: 1, loss: 0 } })).toEqual({
      win: 2,
      draw: 1,
      loss: 0,
    })
  })

  it('enteros de 0 para arriba, y ganar >= empatar >= perder', () => {
    expect(teamPointsErrors({ win: 3, draw: 1, loss: 0 })).toEqual([])
    expect(teamPointsErrors({ win: 3, draw: 3, loss: 3 })).toEqual([])
    expect(teamPointsErrors({ win: 3, draw: -1, loss: 0 })).toContain(
      'Los puntos por ganar, empatar y perder tienen que ser enteros de 0 para arriba.',
    )
    expect(teamPointsErrors({ win: 1.5, draw: 1, loss: 0 })).toContain(
      'Los puntos por ganar, empatar y perder tienen que ser enteros de 0 para arriba.',
    )
    expect(teamPointsErrors({ win: 1, draw: 2, loss: 0 })).toContain(
      'Ganar tiene que pagar al menos lo que empatar, y empatar al menos lo que perder.',
    )
    expect(teamPointsErrors({ win: 3, draw: 0, loss: 1 })).toContain(
      'Ganar tiene que pagar al menos lo que empatar, y empatar al menos lo que perder.',
    )
  })
})

describe('teamGoalsError', () => {
  it('de 0 a 999, sin decimales', () => {
    expect(teamGoalsError(0)).toBeNull()
    expect(teamGoalsError(999)).toBeNull()
    for (const bad of [-1, 1000, 1.5, Number.NaN]) {
      expect(teamGoalsError(bad)).toBe('Los goles van de 0 a 999, sin decimales.')
    }
  })
})

describe('teamTallies: el récord de cada jugador con los resultados de su equipo', () => {
  const results = [
    { teams: { A: ['a', 'b', 'g'], B: ['c', 'd'] }, score: { A: 5, B: 3 } },
    { teams: { A: ['a', 'c'], B: ['b', 'd'] }, score: { A: 2, B: 2 } },
    { teams: { A: ['a', 'd'], B: ['c'] }, score: { A: 0, B: 1 } },
  ]

  it('jugados, ganados, empatados y perdidos, con los goles a favor y en contra', () => {
    const tallies = teamTallies(results, ['a', 'b', 'c', 'd', 'e'])
    expect(tallies.find((t) => t.entryId === 'a')).toEqual({
      entryId: 'a',
      matchesPlayed: 3,
      matchesWon: 1,
      matchesDrawn: 1,
      gamesFor: 7,
      gamesAgainst: 6,
      matchdaysPlayed: 3,
    })
    expect(tallies.find((t) => t.entryId === 'c')).toMatchObject({ matchesPlayed: 3, matchesWon: 1, matchesDrawn: 1 })
  })

  it('una fila por jugador del plantel, en su orden, aunque no haya jugado; los invitados no tienen fila', () => {
    const tallies = teamTallies(results, ['a', 'b', 'c', 'd', 'e'])
    expect(tallies.map((t) => t.entryId)).toEqual(['a', 'b', 'c', 'd', 'e'])
    expect(tallies.find((t) => t.entryId === 'e')).toMatchObject({ matchesPlayed: 0, matchdaysPlayed: 0 })
  })
})

describe('withPlayedLosses: perder con 0 es haber jugado', () => {
  const win = { entryId: 'a', position: 1, points: 3, lines: [{ reason: 'Ganó su equipo', points: 3 }] }
  const results = new Map([[1, { teams: { A: ['a'], B: ['b'] }, score: { A: 5, B: 3 } }]])

  it('quien jugó y no tiene premio suma una fila en 0, sin ser 1° del día; la del ganador no cambia', () => {
    expect(withPlayedLosses(new Map([[1, [win]]]), results).get(1)).toEqual([
      win,
      { entryId: 'b', position: 2, points: 0, lines: [] },
    ])
  })

  it('una fecha donde nadie cobró también cuenta, y no toca el mapa que recibe', () => {
    const awards = new Map()
    expect(withPlayedLosses(awards, results).get(1)?.map((award) => award.entryId)).toEqual(['a', 'b'])
    expect(awards.size).toBe(0)
  })
})

describe('goalTotals', () => {
  it('suma las fechas, sólo el plantel, de mayor a menor y sin ceros', () => {
    const byMatchday = new Map([
      [1, new Map([['a', 1], ['b', 2], ['invitado', 9]])],
      [2, new Map([['a', 3]])],
    ])
    expect(goalTotals(byMatchday, ['c', 'b', 'a'])).toEqual([
      { entryId: 'a', goals: 4 },
      { entryId: 'b', goals: 2 },
    ])
    expect(goalTotals(new Map(), ['a'])).toEqual([])
  })
})

describe('playerGoalsCheck: lo anotado contra el resultado', () => {
  const teams = { A: ['a', 'b'], B: ['c'] }
  const check = (goals: Array<[string, number]>, score = { A: 3, B: 1 }, unit = 'goles') =>
    playerGoalsCheck(teams, score, new Map(goals), unit)

  it('justo: ni sobra ni falta', () => {
    expect(check([['a', 2], ['b', 1], ['c', 1]])).toEqual({ over: [], missing: [] })
  })

  it('si faltan, avisa por equipo y concuerda el número', () => {
    expect(check([['a', 2]], { A: 3, B: 2 })).toEqual({
      over: [],
      missing: ['Falta anotar 1 gol del equipo A.', 'Faltan anotar 2 goles del equipo B.'],
    })
  })

  it('si se pasa, lo dice como la base', () => {
    expect(check([['a', 3], ['b', 1], ['c', 1]]).over).toEqual(['El equipo A hizo 3 goles: no puede haber más.'])
    expect(check([['c', 2]]).over).toEqual(['El equipo B hizo 1 gol: no puede haber más.'])
  })

  it('en básquet habla de puntos', () => {
    expect(check([['a', 4]], { A: 3, B: 1 }, 'puntos')).toEqual({
      over: ['El equipo A hizo 3 puntos: no puede haber más.'],
      missing: ['Falta anotar 1 punto del equipo B.'],
    })
  })

  it('quien no está en los equipos no cuenta', () => {
    expect(check([['z', 9]], { A: 0, B: 0 })).toEqual({ over: [], missing: [] })
  })
})
