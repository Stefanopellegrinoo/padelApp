import { createClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { defaultConfig, fichaSeed, shuffled, splitTeams, type DisciplineId, type MatchdayFormatSetting } from '@/core'
import type { Database } from './database.types'
import {
  addTeamGuest,
  closeMatchday,
  createMatchday,
  generatePairs,
  moveToOtherTeam,
  openMatchday,
  proposeTeams,
  removeTeamGuest,
  reopenMatchday,
  saveResult,
  saveScore,
  saveTeamScore,
  seedAttendances,
  setAttendance,
  setMatchdayFormat,
} from './matchday'
import { updateDisciplineFormatoDefault } from './discipline'
import { removeSeat } from './entries'
import { closedTeamResultsOf, matchdayTeamScoreOf, matchdayTeamsOf } from './read'
import { adminClient } from './test/admin'
import { createSeason } from './test/factories'
import { createTestUser, type TestUser } from './test/users'

/**
 * Fecha por equipos (odd/tasks/equipos.md, T1): dos equipos A y B, un
 * resultado por equipo, y cada jugador del plantel cobra ganar/empatar/perder
 * (0133-0136). Todo lo que se aserta pasa por el cliente de una persona
 * logueada, con RLS; la llave de service_role sólo arma la escena.
 */

// `TEAMS` todavía no está en `MatchdayFormatSetting` (lo suma T2 junto con la
// ficha de fútbol): la factory lo escribe tal cual en `formato_default`.
const TEAMS = { kind: 'TEAMS' } as unknown as MatchdayFormatSetting
const CONFIG = defaultConfig(6, 1)

async function fillerPlayers(count: number): Promise<string[]> {
  const db = adminClient()
  const ids: string[] = []
  for (let i = 0; i < count; i++) {
    const { data, error } = await db
      .from('players')
      .insert({ display_name: `Fútbol de test ${Date.now()}-${i}-${Math.random()}` })
      .select('id')
      .single()
    if (error || data === null) throw new Error(error?.message)
    ids.push(data.id)
  }
  return ids
}

interface Scene {
  admin: TestUser
  seasonId: string
  disciplineId: DisciplineId
  squad: string[]
  /** Un jugador del plantel con cuenta propia: el primero de `squad`. */
  player: TestUser
}

/** Una temporada de fútbol por equipos, de 6, con el primero del plantel logueable. */
async function teamsSeason({ allowsDraw = true } = {}): Promise<Scene> {
  const admin = await createTestUser()
  const player = await createTestUser()
  const players = [player.playerId, ...(await fillerPlayers(5))]
  const { seasonId, disciplineId, entryIds } = await createSeason({
    admin,
    config: CONFIG,
    squad: players,
    disciplines: [{ kind: 'FUTBOL', config: CONFIG, pairSize: 1, allowsDraw, formatoDefault: TEAMS }],
  })
  return { admin, seasonId, disciplineId, squad: entryIds, player }
}

/** Crea la fecha y marca presentes a `playing` (el resto ausente). Queda en armado. */
async function draftFecha(scene: Scene, playing: string[]): Promise<string> {
  const { admin, seasonId, disciplineId, squad } = scene
  const matchdayId = await createMatchday(admin.client, seasonId, '2026-12-01', disciplineId)
  await seedAttendances(admin.client, matchdayId)
  for (const entryId of squad) {
    if (!playing.includes(entryId)) await setAttendance(admin.client, matchdayId, entryId, 'ABSENT')
  }
  return matchdayId
}

/** Arma la fecha, propone equipos sin azar (orden del plantel) y la abre. */
async function openFecha(scene: Scene, playing: string[]): Promise<string> {
  const matchdayId = await draftFecha(scene, playing)
  await proposeTeams(scene.admin.client, matchdayId, () => 0.999)
  await openMatchday(scene.admin.client, matchdayId)
  return matchdayId
}

function anonClient() {
  return createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)
}

async function statusOf(matchdayId: string): Promise<string> {
  const { data, error } = await adminClient().from('matchdays').select('status').eq('id', matchdayId).single()
  if (error || data === null) throw new Error(error?.message)
  return data.status
}

async function memberRows(matchdayId: string): Promise<Array<{ entry_id: string; team: string }>> {
  const { data, error } = await adminClient()
    .from('matchday_team_members')
    .select('entry_id, team')
    .eq('matchday_id', matchdayId)
    .order('entry_id')
  if (error) throw new Error(error.message)
  return data ?? []
}

async function scoreRows(matchdayId: string): Promise<Array<{ team: string; goals: number }>> {
  const { data, error } = await adminClient()
    .from('matchday_team_scores')
    .select('team, goals')
    .eq('matchday_id', matchdayId)
    .order('team')
  if (error) throw new Error(error.message)
  return data ?? []
}

async function awardsOf(matchdayId: string): Promise<Record<string, [number, number]>> {
  const { data, error } = await adminClient()
    .from('awards')
    .select('entry_id, position, points')
    .eq('matchday_id', matchdayId)
  if (error) throw new Error(error.message)
  return Object.fromEntries((data ?? []).map((row) => [row.entry_id, [row.position, row.points]]))
}

const award = (entryId: string, position: number, points: number, reason = 'Ganó su equipo') => ({
  entryId,
  position,
  points,
  lines: [{ reason, points }],
})

describe('la base acepta TEAMS sólo de a uno (0133)', () => {
  it('la fecha hereda TEAMS de la disciplina y no arma parejas', async () => {
    const scene = await teamsSeason()
    const matchdayId = await draftFecha(scene, scene.squad)
    const { data } = await scene.admin.client.from('matchdays').select('formato').eq('id', matchdayId).single()
    expect(data?.formato).toEqual({ kind: 'TEAMS' })
    await expect(generatePairs(scene.admin.client, matchdayId)).rejects.toThrow(
      'Esta fecha no arma parejas: se juega por equipos.',
    )
  })

  it('ni la fecha ni la disciplina dejan de ser por equipos', async () => {
    const scene = await teamsSeason()
    const matchdayId = await draftFecha(scene, scene.squad)
    await expect(setMatchdayFormat(scene.admin.client, matchdayId, { kind: 'ROUND_ROBIN' })).rejects.toThrow(
      'Una fecha por equipos no cambia de formato.',
    )
    await expect(
      updateDisciplineFormatoDefault(scene.admin.client, scene.disciplineId, { kind: 'ROUND_ROBIN' }),
    ).rejects.toThrow('Jugar por equipos es el formato de fútbol y básquet: no se cambia.')
    const { data } = await adminClient().from('disciplines').select('formato_default').eq('id', scene.disciplineId).single()
    expect(data?.formato_default).toEqual({ kind: 'TEAMS' })
  })

  it('una disciplina o una fecha por equipos de a dos no existe', async () => {
    const admin = await createTestUser()
    const { seasonId } = await createSeason({ admin })
    const db = adminClient()
    const discipline = await db
      .from('disciplines')
      .insert({ season_id: seasonId, kind: 'FUTBOL', config: CONFIG as never, position: 1, pair_size: 2, formato_default: { kind: 'TEAMS' } })
    expect(discipline.error?.message).toContain('disciplines_teams_individual')

    const { data: padel } = await db.from('disciplines').select('id').eq('season_id', seasonId).single()
    const matchday = await db
      .from('matchdays')
      .insert({ season_id: seasonId, discipline_id: padel!.id, number: 1, pair_size: 2, formato: { kind: 'TEAMS' } })
    expect(matchday.error?.message).toContain('matchdays_teams_individual')
  })
})

describe('armar los equipos', () => {
  it('sin puntos todavía, reparte en serpiente sobre el orden mezclado y sólo con los presentes', async () => {
    const scene = await teamsSeason()
    const present = scene.squad.slice(0, 5)
    const matchdayId = await draftFecha(scene, present)
    const random = () => 0.3

    const teams = await proposeTeams(scene.admin.client, matchdayId, random)

    expect(teams).toEqual(splitTeams(shuffled(present, random)))
    expect(await matchdayTeamsOf(scene.admin.client, matchdayId)).toEqual({
      A: [...teams.A].sort(),
      B: [...teams.B].sort(),
    })
  })

  it('con tabla, los que más puntos tienen quedan en equipos distintos', async () => {
    const scene = await teamsSeason()
    const four = scene.squad.slice(0, 4)
    const first = await openFecha(scene, four)
    const winners = (await matchdayTeamsOf(scene.admin.client, first)).A
    await saveTeamScore(scene.admin.client, first, { A: 2, B: 0 })
    await closeMatchday(scene.admin.client, first)

    const second = await draftFecha(scene, four)
    // Un azar que, si se usara, juntaría a los dos ganadores: con tabla no se usa.
    const teams = await proposeTeams(scene.admin.client, second, () => 0)
    expect(teams.A.filter((entryId) => winners.includes(entryId))).toHaveLength(1)
    expect(teams.B.filter((entryId) => winners.includes(entryId))).toHaveLength(1)
  })

  it('mover pasa a un jugador al otro equipo; los invitados se suman y se sacan', async () => {
    const scene = await teamsSeason()
    const present = scene.squad.slice(0, 4)
    const matchdayId = await draftFecha(scene, present)
    const before = await proposeTeams(scene.admin.client, matchdayId, () => 0.999)
    const moved = before.A[0]!

    await moveToOtherTeam(scene.admin.client, matchdayId, moved)
    let teams = await matchdayTeamsOf(scene.admin.client, matchdayId)
    expect(teams.B).toContain(moved)
    expect(teams.A).not.toContain(moved)

    const guest = await addTeamGuest(scene.admin.client, matchdayId, 'A', 'Primo de Juan')
    teams = await matchdayTeamsOf(scene.admin.client, matchdayId)
    expect(teams.A).toContain(guest)

    await removeTeamGuest(scene.admin.client, matchdayId, guest)
    teams = await matchdayTeamsOf(scene.admin.client, matchdayId)
    expect([...teams.A, ...teams.B]).not.toContain(guest)
    const { count } = await adminClient().from('entries').select('id', { count: 'exact', head: true }).eq('id', guest)
    expect(count).toBe(0)
  })

  it('volver a armar reparte también a los invitados, al equipo con menos', async () => {
    const scene = await teamsSeason()
    const matchdayId = await draftFecha(scene, scene.squad.slice(0, 3))
    await proposeTeams(scene.admin.client, matchdayId, () => 0.999)
    const guest = await addTeamGuest(scene.admin.client, matchdayId, 'A', 'Invitado')
    const teams = await proposeTeams(scene.admin.client, matchdayId, () => 0.999)
    expect(teams.A).toHaveLength(2)
    expect(teams.B).toHaveLength(2)
    expect([...teams.A, ...teams.B]).toContain(guest)
  })
})

describe('quién escribe los equipos (RLS, 0133)', () => {
  it('sin cuenta no se ve nada', async () => {
    const scene = await teamsSeason()
    const matchdayId = await openFecha(scene, scene.squad.slice(0, 4))
    await saveTeamScore(scene.admin.client, matchdayId, { A: 1, B: 0 })
    const anon = anonClient()
    const members = await anon.from('matchday_team_members').select('entry_id').eq('matchday_id', matchdayId)
    const scores = await anon.from('matchday_team_scores').select('team').eq('matchday_id', matchdayId)
    expect(members.data ?? []).toEqual([])
    expect(scores.data ?? []).toEqual([])
  })

  it('un jugador del torneo los ve pero no los toca', async () => {
    const scene = await teamsSeason()
    const matchdayId = await draftFecha(scene, scene.squad.slice(0, 4))
    await proposeTeams(scene.admin.client, matchdayId, () => 0.999)
    const before = await memberRows(matchdayId)

    const seen = await matchdayTeamsOf(scene.player.client, matchdayId)
    expect(seen.A.length + seen.B.length).toBe(4)

    await expect(moveToOtherTeam(scene.player.client, matchdayId, scene.squad[0]!)).rejects.toThrow(
      'No se pudo mover al jugador: sólo puede hacerlo quien organiza, con la fecha en armado.',
    )
    const direct = await scene.player.client
      .from('matchday_team_members')
      .insert({ matchday_id: matchdayId, entry_id: scene.squad[5]!, season_id: scene.seasonId, team: 'A' })
    expect(direct.error).not.toBeNull()
    await scene.player.client.from('matchday_team_members').delete().eq('matchday_id', matchdayId)
    await expect(proposeTeams(scene.player.client, matchdayId, () => 0.5)).rejects.toThrow()
    expect(await memberRows(matchdayId)).toEqual(before)
  })

  it('con la fecha en juego ni quien organiza cambia los equipos', async () => {
    const scene = await teamsSeason()
    const matchdayId = await openFecha(scene, scene.squad.slice(0, 4))
    const before = await memberRows(matchdayId)
    await expect(moveToOtherTeam(scene.admin.client, matchdayId, scene.squad[0]!)).rejects.toThrow(
      'Los equipos sólo se cambian con la fecha en armado.',
    )
    const direct = await scene.admin.client
      .from('matchday_team_members')
      .update({ team: 'B' })
      .eq('matchday_id', matchdayId)
      .select('entry_id')
    expect(direct.data ?? []).toEqual([])
    expect(await memberRows(matchdayId)).toEqual(before)
  })
})

describe('el resultado (RLS, 0134)', () => {
  it('quien organiza lo carga y lo corrige con la fecha en juego', async () => {
    const scene = await teamsSeason()
    const matchdayId = await openFecha(scene, scene.squad.slice(0, 4))
    await saveTeamScore(scene.admin.client, matchdayId, { A: 5, B: 3 })
    await saveTeamScore(scene.admin.client, matchdayId, { A: 5, B: 4 })
    expect(await matchdayTeamScoreOf(scene.admin.client, matchdayId)).toEqual({ A: 5, B: 4 })
  })

  it('en armado no se carga, ni fuera de 0 a 999', async () => {
    const scene = await teamsSeason()
    const matchdayId = await draftFecha(scene, scene.squad.slice(0, 4))
    await proposeTeams(scene.admin.client, matchdayId, () => 0.999)
    await expect(saveTeamScore(scene.admin.client, matchdayId, { A: 1, B: 0 })).rejects.toThrow(
      'El resultado se carga con la fecha en juego.',
    )
    const draft = await scene.admin.client
      .from('matchday_team_scores')
      .insert({ matchday_id: matchdayId, team: 'A', season_id: scene.seasonId, goals: 1 })
    expect(draft.error).not.toBeNull()

    await openMatchday(scene.admin.client, matchdayId)
    for (const bad of [-1, 1000, 1.5]) {
      await expect(saveTeamScore(scene.admin.client, matchdayId, { A: bad, B: 0 })).rejects.toThrow(
        'Los goles van de 0 a 999, sin decimales.',
      )
    }
    const direct = await scene.admin.client
      .from('matchday_team_scores')
      .insert({ matchday_id: matchdayId, team: 'A', season_id: scene.seasonId, goals: 1000 })
    expect(direct.error?.message).toContain('matchday_team_scores_goals_range')
    expect(await scoreRows(matchdayId)).toEqual([])
  })

  it('un jugador del torneo lo carga sólo con "los jugadores cargan" prendido', async () => {
    const scene = await teamsSeason()
    const matchdayId = await openFecha(scene, scene.squad.slice(0, 4))
    await expect(saveTeamScore(scene.player.client, matchdayId, { A: 1, B: 0 })).rejects.toThrow(
      'No se pudo guardar el resultado',
    )
    expect(await scoreRows(matchdayId)).toEqual([])

    await adminClient().from('seasons').update({ players_can_score: true }).eq('id', scene.seasonId)
    await saveTeamScore(scene.player.client, matchdayId, { A: 1, B: 0 })
    expect(await scoreRows(matchdayId)).toEqual([
      { team: 'A', goals: 1 },
      { team: 'B', goals: 0 },
    ])
  })

  it('alguien de afuera no lo carga', async () => {
    const scene = await teamsSeason()
    const stranger = await createTestUser()
    const matchdayId = await openFecha(scene, scene.squad.slice(0, 4))
    await adminClient().from('seasons').update({ players_can_score: true }).eq('id', scene.seasonId)
    const direct = await stranger.client
      .from('matchday_team_scores')
      .insert({ matchday_id: matchdayId, team: 'A', season_id: scene.seasonId, goals: 1 })
    expect(direct.error).not.toBeNull()
    expect(await scoreRows(matchdayId)).toEqual([])
  })
})

describe('abrir una fecha por equipos (0135)', () => {
  async function rejects(scene: Scene, matchdayId: string, message: string): Promise<void> {
    const before = await memberRows(matchdayId)
    await expect(openMatchday(scene.admin.client, matchdayId)).rejects.toThrow(message)
    const { error } = await scene.admin.client.rpc('open_matchday', { p_matchday: matchdayId })
    expect(error?.message).toBe(message)
    expect(await statusOf(matchdayId)).toBe('DRAFT')
    expect(await memberRows(matchdayId)).toEqual(before)
  }

  it('sin equipos armados no abre', async () => {
    const scene = await teamsSeason()
    const matchdayId = await draftFecha(scene, scene.squad.slice(0, 4))
    await rejects(scene, matchdayId, 'Los dos equipos necesitan al menos un jugador.')
  })

  it('con un equipo vacío no abre', async () => {
    const scene = await teamsSeason()
    const matchdayId = await draftFecha(scene, scene.squad.slice(0, 2))
    const teams = await proposeTeams(scene.admin.client, matchdayId, () => 0.999)
    await moveToOtherTeam(scene.admin.client, matchdayId, teams.B[0]!)
    await rejects(scene, matchdayId, 'Los dos equipos necesitan al menos un jugador.')
  })

  it('con un presente sin equipo no abre', async () => {
    const scene = await teamsSeason()
    const matchdayId = await draftFecha(scene, scene.squad.slice(0, 4))
    await proposeTeams(scene.admin.client, matchdayId, () => 0.999)
    await setAttendance(scene.admin.client, matchdayId, scene.squad[4]!, 'PLAYING')
    await rejects(scene, matchdayId, 'Hay presentes sin equipo. Volvé a armar los equipos.')
  })

  it('con alguien en un equipo que no viene no abre', async () => {
    const scene = await teamsSeason()
    const matchdayId = await draftFecha(scene, scene.squad.slice(0, 4))
    await proposeTeams(scene.admin.client, matchdayId, () => 0.999)
    await setAttendance(scene.admin.client, matchdayId, scene.squad[0]!, 'ABSENT')
    await rejects(scene, matchdayId, 'En los equipos hay alguien que no viene. Volvé a armar los equipos.')
  })

  it('con un invitado sin nombre no abre', async () => {
    const scene = await teamsSeason()
    const matchdayId = await draftFecha(scene, scene.squad.slice(0, 3))
    await proposeTeams(scene.admin.client, matchdayId, () => 0.999)
    await addTeamGuest(scene.admin.client, matchdayId, 'A', '  ')
    await expect(openMatchday(scene.admin.client, matchdayId)).rejects.toThrow('Falta ponerle nombre al invitado.')
    expect(await statusOf(matchdayId)).toBe('DRAFT')
  })

  it('con los dos equipos y un invitado abre, sin parejas', async () => {
    const scene = await teamsSeason()
    const matchdayId = await draftFecha(scene, scene.squad.slice(0, 3))
    await proposeTeams(scene.admin.client, matchdayId, () => 0.999)
    await addTeamGuest(scene.admin.client, matchdayId, 'A', 'Invitado')
    await openMatchday(scene.admin.client, matchdayId)
    expect(await statusOf(matchdayId)).toBe('OPEN')
    const { count } = await adminClient().from('pairs').select('id', { count: 'exact', head: true }).eq('matchday_id', matchdayId)
    expect(count).toBe(0)
  })
})

describe('cerrar una fecha por equipos (0136)', () => {
  it('sin el resultado no cierra', async () => {
    const scene = await teamsSeason()
    const matchdayId = await openFecha(scene, scene.squad.slice(0, 4))
    await expect(closeMatchday(scene.admin.client, matchdayId)).rejects.toThrow(
      'Falta cargar el resultado de los equipos.',
    )
    const { error } = await scene.admin.client.rpc('close_matchday', { p_matchday: matchdayId, p_awards: [] })
    expect(error?.message).toBe('Falta cargar el resultado de los equipos.')
    expect(await statusOf(matchdayId)).toBe('OPEN')
    expect(await awardsOf(matchdayId)).toEqual({})
  })

  it('la base rechaza puntos que no salen del resultado, aunque se saltee la app', async () => {
    const scene = await teamsSeason()
    const matchdayId = await draftFecha(scene, scene.squad.slice(0, 3))
    await proposeTeams(scene.admin.client, matchdayId, () => 0.999)
    const guest = await addTeamGuest(scene.admin.client, matchdayId, 'B', 'Invitado')
    await openMatchday(scene.admin.client, matchdayId)
    await saveTeamScore(scene.admin.client, matchdayId, { A: 3, B: 1 })
    const { A, B } = await matchdayTeamsOf(scene.admin.client, matchdayId)
    const winners = A.filter((entryId) => entryId !== guest)
    const losers = B.filter((entryId) => entryId !== guest)
    const right = winners.map((entryId) => award(entryId, 1, 3))

    const attempts = [
      // Falta uno de los ganadores.
      right.slice(1),
      // Puntos de empate para un ganador.
      [award(winners[0]!, 1, 1, 'Empate'), ...right.slice(1)],
      // Puesto equivocado.
      [award(winners[0]!, 2, 3), ...right.slice(1)],
      // Un perdedor cobra.
      [...right, award(losers[0]!, 2, 3)],
      // El invitado cobra.
      [...right, award(guest, 2, 3)],
    ]
    for (const awards of attempts) {
      const { error } = await scene.admin.client.rpc('close_matchday', { p_matchday: matchdayId, p_awards: awards })
      expect(error?.message).toBe('Los puntos no salen del resultado de los equipos.')
    }
    const { error } = await scene.admin.client.rpc('close_matchday', {
      p_matchday: matchdayId,
      p_awards: [...right, award(scene.squad[5]!, 1, 3)],
    })
    expect(error?.message).toBe('Hay puntos para alguien que no jugó esta fecha.')
    expect(await statusOf(matchdayId)).toBe('OPEN')
    expect(await awardsOf(matchdayId)).toEqual({})
  })

  it('sin empates, un empate no se guarda ni se cierra', async () => {
    const scene = await teamsSeason({ allowsDraw: false })
    const matchdayId = await openFecha(scene, scene.squad.slice(0, 4))
    await expect(saveTeamScore(scene.admin.client, matchdayId, { A: 2, B: 2 })).rejects.toThrow(
      'Esta fecha no admite empate.',
    )
    expect(await scoreRows(matchdayId)).toEqual([])

    // Directo contra la tabla (la política no mira el empate): el cierre lo frena.
    for (const team of ['A', 'B']) {
      const { error } = await scene.admin.client
        .from('matchday_team_scores')
        .insert({ matchday_id: matchdayId, team, season_id: scene.seasonId, goals: 2 })
      expect(error).toBeNull()
    }
    await expect(closeMatchday(scene.admin.client, matchdayId)).rejects.toThrow('Esta fecha no admite empate.')
    const { error } = await scene.admin.client.rpc('close_matchday', { p_matchday: matchdayId, p_awards: [] })
    expect(error?.message).toBe('Esta fecha no admite empate.')
    expect(await statusOf(matchdayId)).toBe('OPEN')
    expect(await awardsOf(matchdayId)).toEqual({})
  })

  it('con victoria cobran sólo los ganadores del plantel: ni el invitado ni el 0 de perder', async () => {
    const scene = await teamsSeason()
    const matchdayId = await draftFecha(scene, scene.squad.slice(0, 3))
    await proposeTeams(scene.admin.client, matchdayId, () => 0.999)
    const guest = await addTeamGuest(scene.admin.client, matchdayId, 'A', 'Invitado')
    await openMatchday(scene.admin.client, matchdayId)
    await saveTeamScore(scene.admin.client, matchdayId, { A: 5, B: 3 })
    const { A } = await matchdayTeamsOf(scene.admin.client, matchdayId)

    await closeMatchday(scene.admin.client, matchdayId)

    expect(await statusOf(matchdayId)).toBe('CLOSED')
    expect(await awardsOf(matchdayId)).toEqual(
      Object.fromEntries(A.filter((entryId) => entryId !== guest).map((entryId) => [entryId, [1, 3]])),
    )
    const { data: lines } = await adminClient()
      .from('award_lines')
      .select('reason, points')
      .eq('matchday_id', matchdayId)
    expect(lines).toEqual(A.filter((entryId) => entryId !== guest).map(() => ({ reason: 'Ganó su equipo', points: 3 })))
  })

  it('con empate cobran 1 todos los del plantel, el invitado no', async () => {
    const scene = await teamsSeason()
    const matchdayId = await draftFecha(scene, scene.squad.slice(0, 3))
    await proposeTeams(scene.admin.client, matchdayId, () => 0.999)
    const guest = await addTeamGuest(scene.admin.client, matchdayId, 'A', 'Invitado')
    await openMatchday(scene.admin.client, matchdayId)
    await saveTeamScore(scene.admin.client, matchdayId, { A: 2, B: 2 })

    await closeMatchday(scene.admin.client, matchdayId)

    expect(await awardsOf(matchdayId)).toEqual(
      Object.fromEntries(scene.squad.slice(0, 3).map((entryId) => [entryId, [1, 1]])),
    )
    expect(Object.keys(await awardsOf(matchdayId))).not.toContain(guest)
  })

  it('los puntos de la disciplina mandan: perder 1 deja fila para los perdedores', async () => {
    const scene = await teamsSeason()
    await adminClient()
      .from('disciplines')
      .update({ config: { ...CONFIG, teamPoints: { win: 4, draw: 2, loss: 1 } } as never })
      .eq('id', scene.disciplineId)
    const matchdayId = await openFecha(scene, scene.squad.slice(0, 4))
    await saveTeamScore(scene.admin.client, matchdayId, { A: 0, B: 1 })
    const { A, B } = await matchdayTeamsOf(scene.admin.client, matchdayId)
    await closeMatchday(scene.admin.client, matchdayId)
    expect(await awardsOf(matchdayId)).toEqual({
      ...Object.fromEntries(A.map((entryId) => [entryId, [2, 1]])),
      ...Object.fromEntries(B.map((entryId) => [entryId, [1, 4]])),
    })
  })
})

describe('los resultados de las fechas cerradas (closedTeamResultsOf)', () => {
  it('por número de fecha: los equipos con sus invitados y los goles; la fecha en juego no está', async () => {
    const scene = await teamsSeason()
    const first = await draftFecha(scene, scene.squad.slice(0, 4))
    await proposeTeams(scene.admin.client, first, () => 0.999)
    const guest = await addTeamGuest(scene.admin.client, first, 'B', 'Invitado')
    await openMatchday(scene.admin.client, first)
    await saveTeamScore(scene.admin.client, first, { A: 5, B: 3 })
    const teams = await matchdayTeamsOf(scene.admin.client, first)
    await closeMatchday(scene.admin.client, first)
    const second = await openFecha(scene, scene.squad.slice(0, 4))
    await saveTeamScore(scene.admin.client, second, { A: 1, B: 1 })

    const results = await closedTeamResultsOf(scene.player.client, scene.disciplineId)

    expect([...results.keys()]).toEqual([1])
    expect(results.get(1)).toEqual({ teams, score: { A: 5, B: 3 } })
    expect(results.get(1)?.teams.B).toContain(guest)
  })

  it('alguien de afuera del torneo no ve nada', async () => {
    const scene = await teamsSeason()
    const matchdayId = await openFecha(scene, scene.squad.slice(0, 4))
    await saveTeamScore(scene.admin.client, matchdayId, { A: 2, B: 0 })
    await closeMatchday(scene.admin.client, matchdayId)
    const outsider = await createTestUser()
    expect((await closedTeamResultsOf(outsider.client, scene.disciplineId)).size).toBe(0)
  })
})

describe('los otros formatos no cambian', () => {
  it('una fecha de pádel de parejas abre y cierra como siempre', async () => {
    const admin = await createTestUser()
    const { seasonId, entryIds } = await createSeason({ admin, config: defaultConfig(8), squad: await fillerPlayers(8) })
    const matchdayId = await createMatchday(admin.client, seasonId, '2026-12-01')
    for (const entryId of entryIds) await setAttendance(admin.client, matchdayId, entryId, 'PLAYING')

    const { error: early } = await admin.client.rpc('open_matchday', { p_matchday: matchdayId })
    expect(early?.message).toBe('Generá las parejas antes de abrir la fecha.')

    await generatePairs(admin.client, matchdayId)
    await openMatchday(admin.client, matchdayId)
    const { data: matches } = await adminClient().from('matches').select('id').eq('matchday_id', matchdayId)
    for (const match of matches ?? []) await saveResult(admin.client, match.id, [{ gamesA: 4, gamesB: 1 }])
    await closeMatchday(admin.client, matchdayId)

    expect(await statusOf(matchdayId)).toBe('CLOSED')
    expect(Object.keys(await awardsOf(matchdayId))).toHaveLength(8)
  })

  it('una fecha de bowling cierra como siempre', async () => {
    const seed = fichaSeed('BOWLING', 6, 'INDIVIDUAL')
    const admin = await createTestUser()
    const { seasonId, disciplineId, entryIds } = await createSeason({
      admin,
      config: seed.config,
      squad: await fillerPlayers(3),
      disciplines: [{ kind: 'BOWLING', config: seed.config, pairSize: 1, formatoDefault: seed.formatoDefault }],
    })
    const [a, b, c] = entryIds
    const matchdayId = await createMatchday(admin.client, seasonId, '2026-12-01', disciplineId)
    await seedAttendances(admin.client, matchdayId)
    await openMatchday(admin.client, matchdayId)
    await saveScore(admin.client, matchdayId, a!, 200)
    await saveScore(admin.client, matchdayId, b!, 180)
    await saveScore(admin.client, matchdayId, c!, 180)
    await closeMatchday(admin.client, matchdayId)
    expect(await awardsOf(matchdayId)).toEqual({
      [a!]: [1, seed.config.points[0]],
      [b!]: [2, seed.config.points[1]],
      [c!]: [2, seed.config.points[1]],
    })
  })
})

// ── T4 (verificación independiente): probes que quedan ─────────────────────
describe('fecha por equipos: bordes que encontró la verificación', () => {
  it('un award repetido no cierra la fecha y no escribe nada', async () => {
    const scene = await teamsSeason()
    const id = await openFecha(scene, scene.squad.slice(0, 4))
    await saveTeamScore(scene.admin.client, id, { A: 2, B: 0 })
    const { A } = await matchdayTeamsOf(scene.admin.client, id)
    const dup = [A[0]!, A[0]!].map((entryId) => award(entryId, 1, 3))
    const { error } = await scene.admin.client.rpc('close_matchday', { p_matchday: id, p_awards: dup })
    expect(error).not.toBeNull()
    expect(await statusOf(id)).toBe('OPEN')
    expect(await awardsOf(id)).toEqual({})
  })

  it('sacar del plantel a alguien que está en un equipo de una fecha en armado lo explica y no toca los equipos', async () => {
    const scene = await teamsSeason()
    const id = await draftFecha(scene, scene.squad.slice(0, 4))
    await proposeTeams(scene.admin.client, id, () => 0.5)
    const before = await memberRows(id)
    await expect(removeSeat(scene.admin.client, scene.squad[0]!)).rejects.toThrow(
      'Este jugador está en un equipo de una fecha en armado: marcalo como que no viene y volvé a armar los equipos antes de sacarlo.',
    )
    expect(await memberRows(id)).toEqual(before)
  })

  it('reabrir una fecha por equipos borra los puntos, conserva el resultado y vuelve a cerrar', async () => {
    const scene = await teamsSeason()
    const id = await openFecha(scene, scene.squad.slice(0, 4))
    await saveTeamScore(scene.admin.client, id, { A: 2, B: 2 })
    await closeMatchday(scene.admin.client, id)
    expect(Object.keys(await awardsOf(id))).toHaveLength(4)
    await reopenMatchday(scene.admin.client, id)
    expect(await awardsOf(id)).toEqual({})
    expect(await scoreRows(id)).toEqual([
      { team: 'A', goals: 2 },
      { team: 'B', goals: 2 },
    ])
    await saveTeamScore(scene.admin.client, id, { A: 3, B: 2 })
    await closeMatchday(scene.admin.client, id)
    expect(Object.values(await awardsOf(id)).map(([, points]) => points)).toEqual([3, 3])
  })
})
