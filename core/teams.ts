import type { PlayerTally } from './playerstats'
import { scoreCount } from './sports'
import type { Award, EntryId, SeasonConfig, TeamPoints } from './types'

/**
 * Una fecha por equipos (`formato.kind = 'TEAMS'`, fútbol y básquet,
 * odd/tasks/equipos.md): los presentes se reparten en dos equipos, A y B, se
 * juega un partido y cada jugador del plantel cobra según le fue a su equipo.
 * Puro, como el resto de `core/`: la base guarda quién va en qué equipo
 * (`matchday_team_members`, 0133) y los goles (`matchday_team_scores`, 0134).
 */

export type Team = 'A' | 'B'

export interface Teams {
  A: EntryId[]
  B: EntryId[]
}

export interface TeamScore {
  A: number
  B: number
}

/** Una fecha por equipos cerrada: quién jugó en cada uno y los goles. */
export interface TeamResult {
  teams: Teams
  score: TeamScore
}

/** Ganar 3, empatar 1, perder 0: lo que rige si la disciplina no dice otra cosa. */
export const DEFAULT_TEAM_POINTS: TeamPoints = { win: 3, draw: 1, loss: 0 }

/** El tope de goles de un equipo: no es de un deporte (un partido de básquet pasa de 100), es contra un dedo de más. */
export const MAX_TEAM_GOALS = 999

export function teamPointsOf(config: SeasonConfig): TeamPoints {
  return config.teamPoints ?? DEFAULT_TEAM_POINTS
}

/** Los problemas de `teamPoints`, en castellano; vacío si está bien. Lo llama `validateConfig`. */
export function teamPointsErrors(points: TeamPoints): string[] {
  const errors: string[] = []
  const values = [points.win, points.draw, points.loss]
  if (values.some((value) => !Number.isInteger(value) || value < 0)) {
    errors.push('Los puntos por ganar, empatar y perder tienen que ser enteros de 0 para arriba.')
  }
  if (points.win < points.draw || points.draw < points.loss) {
    errors.push('Ganar tiene que pagar al menos lo que empatar, y empatar al menos lo que perder.')
  }
  return errors
}

/** `null` si `goals` se puede guardar: entero, de 0 a `MAX_TEAM_GOALS`. La base lo vuelve a exigir (0134). */
export function teamGoalsError(goals: number): string | null {
  return Number.isInteger(goals) && goals >= 0 && goals <= MAX_TEAM_GOALS
    ? null
    : `Los goles van de 0 a ${MAX_TEAM_GOALS}, sin decimales.`
}

/**
 * Equipos parejos: `ordered` son los presentes del plantel ya ordenados (por
 * la tabla, o mezclados por quien llama si nadie tiene puntos: acá no hay
 * azar). Se reparten en serpiente —A, B, B, A, A, B…— así el total de cada
 * equipo queda parecido. Con impares, un equipo queda con uno más. Después
 * cada invitado va al equipo con menos jugadores (A si están iguales).
 */
export function splitTeams(ordered: readonly EntryId[], guests: readonly EntryId[] = []): Teams {
  const teams: Teams = { A: [], B: [] }
  ordered.forEach((entryId, index) => {
    teams[index % 4 === 0 || index % 4 === 3 ? 'A' : 'B'].push(entryId)
  })
  for (const guest of guests) {
    teams[teams.A.length <= teams.B.length ? 'A' : 'B'].push(guest)
  }
  return teams
}

/**
 * Los puntos de una fecha por equipos: cada jugador del plantel cobra lo de
 * su equipo —ganar, empatar o perder— y los invitados no cobran. Un 0 no deja
 * fila (`awards.points > 0`). El puesto es 1 para el ganador y para los dos
 * con empate, 2 para el perdedor. `close_matchday` (0136) lo vuelve a
 * verificar contra los goles guardados.
 */
export function computeTeamAwards(
  teams: Teams,
  score: TeamScore,
  guests: readonly EntryId[],
  points: TeamPoints,
): Award[] {
  const isGuest = new Set(guests)
  return (['A', 'B'] as const).flatMap((team) => {
    const other = team === 'A' ? score.B : score.A
    const mine = score[team]
    const [position, value, reason] =
      mine === other
        ? [1, points.draw, 'Empate']
        : mine > other
          ? [1, points.win, 'Ganó su equipo']
          : [2, points.loss, 'Perdió su equipo']
    if (value === 0) return []
    return teams[team]
      .filter((entryId) => !isGuest.has(entryId))
      .map((entryId) => ({ entryId, position, points: value, lines: [{ reason, points: value }] }))
  })
}

/**
 * El récord de cada jugador del plantel con los resultados de su equipo, con
 * la forma de `tallyPlayers` (`core/playerstats.ts`) para que el perfil y las
 * estadísticas lo lean igual: cada fecha es un partido, los goles de su
 * equipo van a favor. Una fila por jugador de `squad`, en ese orden; los
 * invitados no tienen fila.
 */
export function teamTallies(results: readonly TeamResult[], squad: readonly EntryId[]): PlayerTally[] {
  const tallies = new Map<EntryId, PlayerTally>(
    squad.map((entryId) => [
      entryId,
      { entryId, matchesPlayed: 0, matchesWon: 0, matchesDrawn: 0, gamesFor: 0, gamesAgainst: 0, matchdaysPlayed: 0 },
    ]),
  )
  for (const { teams, score } of results) {
    for (const team of ['A', 'B'] as const) {
      const mine = score[team]
      const theirs = score[team === 'A' ? 'B' : 'A']
      for (const entryId of teams[team]) {
        const tally = tallies.get(entryId)
        if (tally === undefined) continue
        tally.matchesPlayed++
        tally.matchdaysPlayed++
        if (mine > theirs) tally.matchesWon++
        else if (mine === theirs) tally.matchesDrawn++
        tally.gamesFor += mine
        tally.gamesAgainst += theirs
      }
    }
  }
  return [...tallies.values()]
}

/**
 * Lo anotado por jugador contra el resultado, en las palabras de la pantalla:
 * `over` impide guardar (0138 dice lo mismo en la base), `missing` sólo avisa
 * (goles en contra, o nadie se acuerda).
 */
export function playerGoalsCheck(
  teams: Teams,
  score: TeamScore,
  goals: ReadonlyMap<EntryId, number>,
  unit: string,
): { over: string[]; missing: string[] } {
  const over: string[] = []
  const missing: string[] = []
  for (const team of ['A', 'B'] as const) {
    const left = score[team] - teams[team].reduce((sum, entryId) => sum + (goals.get(entryId) ?? 0), 0)
    if (left < 0) over.push(`El equipo ${team} hizo ${scoreCount(score[team], unit)}: no puede haber más.`)
    if (left > 0) missing.push(`${left === 1 ? 'Falta' : 'Faltan'} anotar ${scoreCount(left, unit)} del equipo ${team}.`)
  }
  return { over, missing }
}

/**
 * Los goles (o puntos) de la temporada por jugador del plantel, de mayor a
 * menor y sin los que no tienen; a igualdad, en el orden de `squad`. Los
 * invitados no están en `squad`, así que no entran.
 */
export function goalTotals(
  goalsByMatchday: ReadonlyMap<number, ReadonlyMap<EntryId, number>>,
  squad: readonly EntryId[],
): Array<{ entryId: EntryId; goals: number }> {
  const matchdays = [...goalsByMatchday.values()]
  return squad
    .map((entryId) => ({ entryId, goals: matchdays.reduce((sum, byEntry) => sum + (byEntry.get(entryId) ?? 0), 0) }))
    .filter((row) => row.goals > 0)
    .sort((a, b) => b.goals - a.goals)
}

/**
 * Los premios de cada fecha con quien la jugó y no cobró: perder con 0 no deja
 * fila guardada (`computeTeamAwards`), y sin ella la Tabla y el perfil leían
 * esa fecha como una ausencia. No cambia el total de nadie. Los invitados
 * quedan en la lista: `computeRanking` ya descarta a quien no es del plantel.
 */
export function withPlayedLosses(
  awardsByMatchday: ReadonlyMap<number, Award[]>,
  results: ReadonlyMap<number, TeamResult>,
): Map<number, Award[]> {
  const filled = new Map(awardsByMatchday)
  for (const [number, { teams }] of results) {
    const awards = filled.get(number) ?? []
    const paid = new Set(awards.map((award) => award.entryId))
    const unpaid = [...teams.A, ...teams.B].filter((entryId) => !paid.has(entryId))
    filled.set(number, [...awards, ...unpaid.map((entryId) => ({ entryId, position: 2, points: 0, lines: [] }))])
  }
  return filled
}
