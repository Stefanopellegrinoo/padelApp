import { createClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { defaultConfig, type DisciplineId, type MatchdayFormatSetting } from '@/core'
import type { Database } from './database.types'
import {
  addTeamGuest,
  closeMatchday,
  createMatchday,
  moveToOtherTeam,
  openMatchday,
  proposeTeams,
  redraftMatchday,
  removeTeamGuest,
  savePlayerGoals,
  saveTeamScore,
  seedAttendances,
  setAttendance,
} from './matchday'
import { closedPlayerGoalsOf, matchdayPlayerGoalsOf, matchdayTeamScoreOf, matchdayTeamsOf } from './read'
import { adminClient } from './test/admin'
import { createSeason } from './test/factories'
import { createTestUser, type TestUser } from './test/users'

/**
 * Goles por jugador (odd/tasks/goles-por-jugador.md, T1): opcionales, sólo con
 * la fecha en juego, y nunca más que los del equipo (0137-0140). Todo lo que se
 * aserta pasa por el cliente de una persona logueada; la llave de service_role
 * sólo arma la escena y mira lo guardado.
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
async function teamsSeason({ allowsDraw = true, kind = 'FUTBOL' } = {}): Promise<Scene> {
  const admin = await createTestUser()
  const player = await createTestUser()
  const players = [player.playerId, ...(await fillerPlayers(5))]
  const { seasonId, disciplineId, entryIds } = await createSeason({
    admin,
    config: CONFIG,
    squad: players,
    disciplines: [{ kind, config: CONFIG, pairSize: 1, allowsDraw, formatoDefault: TEAMS }],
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


/** Fecha en juego de 4 (más un invitado en A si se pide), con resultado 5 a 3. */
async function playedFecha({ kind = 'FUTBOL', withGuest = false, score = { A: 5, B: 3 } } = {}) {
  const scene = await teamsSeason({ kind })
  const id = await draftFecha(scene, scene.squad.slice(0, 4))
  await proposeTeams(scene.admin.client, id, () => 0.999)
  const guest = withGuest ? await addTeamGuest(scene.admin.client, id, 'A', 'Primo') : ''
  await openMatchday(scene.admin.client, id)
  await saveTeamScore(scene.admin.client, id, score)
  const teams = await matchdayTeamsOf(scene.admin.client, id)
  const [a1, a2] = teams.A.filter((entryId) => entryId !== guest)
  const [b1, b2] = teams.B
  return { scene, id, guest, a1: a1!, a2: a2!, b1: b1!, b2: b2! }
}

const goals = (...pairs: Array<[string, number]>) => new Map(pairs)

async function goalRows(matchdayId: string): Promise<Record<string, number>> {
  const { data, error } = await adminClient()
    .from('matchday_player_goals')
    .select('entry_id, goals')
    .eq('matchday_id', matchdayId)
  if (error) throw new Error(error.message)
  return Object.fromEntries((data ?? []).map((row) => [row.entry_id, row.goals]))
}

const playersCanScore = (seasonId: string) =>
  adminClient().from('seasons').update({ players_can_score: true }).eq('id', seasonId)

describe('anotar goles', () => {
  it('quien organiza los guarda, por debajo del resultado; guardar reemplaza y un 0 borra', async () => {
    const { scene, id, a1, a2, b1 } = await playedFecha()
    await savePlayerGoals(scene.admin.client, id, goals([a1, 2], [b1, 3]))
    expect(await goalRows(id)).toEqual({ [a1]: 2, [b1]: 3 })
    await savePlayerGoals(scene.admin.client, id, goals([a1, 0], [a2, 4]))
    expect(await goalRows(id)).toEqual({ [a2]: 4 })
    expect(await matchdayPlayerGoalsOf(scene.player.client, id)).toEqual(goals([a2, 4]))
  })

  it('un jugador los guarda sólo con "los jugadores cargan" prendido', async () => {
    const { scene, id, a1 } = await playedFecha()
    await savePlayerGoals(scene.admin.client, id, goals([a1, 1]))
    for (const attempt of [goals([a1, 2]), goals()]) {
      await expect(savePlayerGoals(scene.player.client, id, attempt)).rejects.toThrow('No podés cargar en esta fecha.')
    }
    expect(await goalRows(id)).toEqual({ [a1]: 1 })
    await playersCanScore(scene.seasonId)
    await savePlayerGoals(scene.player.client, id, goals([a1, 2]))
    expect(await goalRows(id)).toEqual({ [a1]: 2 })
  })

  it('alguien de afuera no lee ni escribe, y sin cuenta tampoco', async () => {
    const { scene, id, a1, a2 } = await playedFecha()
    await playersCanScore(scene.seasonId)
    await savePlayerGoals(scene.admin.client, id, goals([a1, 1]))
    const stranger = await createTestUser()
    await expect(savePlayerGoals(stranger.client, id, goals())).rejects.toThrow('No podés cargar en esta fecha.')
    const direct = await stranger.client
      .from('matchday_player_goals')
      .insert({ matchday_id: id, entry_id: a2, season_id: scene.seasonId, goals: 1 })
    expect(direct.error).not.toBeNull()
    expect(await matchdayPlayerGoalsOf(stranger.client, id)).toEqual(new Map())
    const anon = anonClient()
    expect((await anon.from('matchday_player_goals').select('goals').eq('matchday_id', id)).data ?? []).toEqual([])
    expect((await anon.rpc('save_player_goals', { p_matchday: id, p_goals: {} })).error).not.toBeNull()
    expect(await goalRows(id)).toEqual({ [a1]: 1 })
  })

  it('en armado y cerrada no se anota, y lo guardado no cambia', async () => {
    const { scene, id, a1 } = await playedFecha()
    await savePlayerGoals(scene.admin.client, id, goals([a1, 2]))
    const rejects = async () => {
      await expect(savePlayerGoals(scene.admin.client, id, goals([a1, 3]))).rejects.toThrow(
        'Sólo se anota con una fecha por equipos en juego.',
      )
      await scene.admin.client.from('matchday_player_goals').delete().eq('matchday_id', id)
      await scene.admin.client.from('matchday_player_goals').update({ goals: 3 }).eq('matchday_id', id)
      expect(await goalRows(id)).toEqual({ [a1]: 2 })
    }
    await redraftMatchday(scene.admin.client, id)
    await rejects()
    await openMatchday(scene.admin.client, id)
    await closeMatchday(scene.admin.client, id)
    await rejects()
  })

  it('sin resultado no se anota', async () => {
    const scene = await teamsSeason()
    const id = await openFecha(scene, scene.squad.slice(0, 4))
    const [a1] = (await matchdayTeamsOf(scene.admin.client, id)).A
    await expect(savePlayerGoals(scene.admin.client, id, goals([a1!, 1]))).rejects.toThrow(
      'Falta cargar el resultado de los equipos.',
    )
    const direct = await scene.admin.client
      .from('matchday_player_goals')
      .insert({ matchday_id: id, entry_id: a1!, season_id: scene.seasonId, goals: 1 })
    expect(direct.error?.message).toBe('Falta cargar el resultado de los equipos.')
    expect(await goalRows(id)).toEqual({})
  })

  it('quien no está en un equipo, un negativo o un decimal no entran', async () => {
    const { scene, id, a1, a2 } = await playedFecha()
    await savePlayerGoals(scene.admin.client, id, goals([a1, 1]))
    await expect(savePlayerGoals(scene.admin.client, id, goals([a2, 1], [scene.squad[5]!, 1]))).rejects.toThrow(
      'Hay goles para alguien que no jugó esta fecha.',
    )
    for (const bad of [-1, 1.5, 1000, Number.NaN]) {
      await expect(savePlayerGoals(scene.admin.client, id, goals([a2, bad]))).rejects.toThrow(
        'Los goles van de 0 a 999, sin decimales.',
      )
    }
    expect(await goalRows(id)).toEqual({ [a1]: 1 })
  })
})

describe('el tope: nunca más que el equipo', () => {
  it('pasarse no guarda nada, contando al invitado', async () => {
    const { scene, id, guest, a1 } = await playedFecha({ withGuest: true })
    await savePlayerGoals(scene.admin.client, id, goals([a1, 1]))
    await expect(savePlayerGoals(scene.admin.client, id, goals([a1, 3], [guest, 3]))).rejects.toThrow(
      'El equipo A hizo 5 goles: no puede haber más.',
    )
    expect(await goalRows(id)).toEqual({ [a1]: 1 })
  })

  it('con 1 gol y en básquet, en singular y en puntos', async () => {
    const one = await playedFecha({ score: { A: 1, B: 0 } })
    await expect(savePlayerGoals(one.scene.admin.client, one.id, goals([one.a1, 2]))).rejects.toThrow(
      'El equipo A hizo 1 gol: no puede haber más.',
    )
    const basket = await playedFecha({ kind: 'BASQUET', score: { A: 40, B: 30 } })
    await expect(savePlayerGoals(basket.scene.admin.client, basket.id, goals([basket.b1, 31]))).rejects.toThrow(
      'El equipo B hizo 30 puntos: no puede haber más.',
    )
    await savePlayerGoals(basket.scene.admin.client, basket.id, goals([basket.a1, 22]))
    await expect(saveTeamScore(basket.scene.admin.client, basket.id, { A: 20, B: 30 })).rejects.toThrow(
      'Los puntos anotados del equipo A suman 22. Corregilos antes de bajar el resultado.',
    )
  })

  it('escribiendo derecho en la tabla tampoco se pasa', async () => {
    const { scene, id, a1, a2 } = await playedFecha()
    await savePlayerGoals(scene.admin.client, id, goals([a1, 4]))
    const table = () => scene.admin.client.from('matchday_player_goals')
    const insert = await table().insert({ matchday_id: id, entry_id: a2, season_id: scene.seasonId, goals: 2 })
    expect(insert.error?.message).toBe('El equipo A hizo 5 goles: no puede haber más.')
    const update = await table().update({ goals: 6 }).eq('matchday_id', id)
    expect(update.error?.message).toBe('El equipo A hizo 5 goles: no puede haber más.')
    expect(await goalRows(id)).toEqual({ [a1]: 4 })
  })

  it('bajar el resultado por debajo de lo anotado no se puede, ni borrarlo', async () => {
    const { scene, id, a1, a2 } = await playedFecha()
    await savePlayerGoals(scene.admin.client, id, goals([a1, 3], [a2, 2]))
    const message = 'Los goles anotados del equipo A suman 5. Corregilos antes de bajar el resultado.'
    await expect(saveTeamScore(scene.admin.client, id, { A: 4, B: 3 })).rejects.toThrow(new RegExp(`^${message}$`))
    const direct = await scene.admin.client.from('matchday_team_scores').delete().eq('matchday_id', id)
    expect(direct.error?.message).toBe(message)
    expect(await matchdayTeamScoreOf(scene.admin.client, id)).toEqual({ A: 5, B: 3 })
    await saveTeamScore(scene.admin.client, id, { A: 5, B: 0 })
    expect(await matchdayTeamScoreOf(scene.admin.client, id)).toEqual({ A: 5, B: 0 })
  })

  it('mudar el resultado a otra fecha en juego no deja goles sin su resultado', async () => {
    const admin = await createTestUser()
    const { seasonId, entryIds } = await createSeason({
      admin,
      config: CONFIG,
      squad: await fillerPlayers(4),
      disciplines: ['FUTBOL', 'BASQUET'].map((kind) => ({
        kind, config: CONFIG, pairSize: 1, allowsDraw: true, formatoDefault: TEAMS,
      })),
    })
    const { data: disciplines } = await adminClient()
      .from('disciplines').select('id').eq('season_id', seasonId).order('position')
    const [from, to] = await Promise.all(
      disciplines!.map(({ id }) =>
        openFecha({ admin, seasonId, disciplineId: id as DisciplineId, squad: entryIds, player: admin }, entryIds),
      ),
    )
    await saveTeamScore(admin.client, from!, { A: 5, B: 3 })
    const { A } = await matchdayTeamsOf(admin.client, from!)
    await savePlayerGoals(admin.client, from!, goals([A[0]!, 3]))

    const moved = await admin.client
      .from('matchday_team_scores').update({ matchday_id: to! }).eq('matchday_id', from!).eq('team', 'A')

    expect(moved.error?.message).toBe('Los goles anotados del equipo A suman 3. Corregilos antes de bajar el resultado.')
    expect(await matchdayTeamScoreOf(admin.client, from!)).toEqual({ A: 5, B: 3 })
    expect(await matchdayTeamScoreOf(admin.client, to!)).toBeNull()
  })

  it('con el resultado de un solo equipo, escribir derecho en la tabla tampoco anota', async () => {
    const scene = await teamsSeason()
    const id = await openFecha(scene, scene.squad.slice(0, 4))
    const { A } = await matchdayTeamsOf(scene.admin.client, id)
    const score = await scene.admin.client
      .from('matchday_team_scores').insert({ matchday_id: id, team: 'A', season_id: scene.seasonId, goals: 5 })
    expect(score.error).toBeNull()
    const insert = await scene.admin.client
      .from('matchday_player_goals').insert({ matchday_id: id, entry_id: A[0]!, season_id: scene.seasonId, goals: 2 })
    expect(insert.error?.message).toBe('Falta cargar el resultado de los equipos.')
    expect(await goalRows(id)).toEqual({})
  })

  it('con un solo gol anotado, el aviso al bajar va en singular', async () => {
    const { scene, id, a1 } = await playedFecha()
    await savePlayerGoals(scene.admin.client, id, goals([a1, 1]))
    await expect(saveTeamScore(scene.admin.client, id, { A: 0, B: 3 })).rejects.toThrow(
      'El gol anotado del equipo A suma 1. Corregilo antes de bajar el resultado.',
    )
  })

  it('dos a la vez nunca se pasan', async () => {
    const { scene, id, a1, a2 } = await playedFecha()
    const insert = (entryId: string) =>
      scene.admin.client
        .from('matchday_player_goals')
        .insert({ matchday_id: id, entry_id: entryId, season_id: scene.seasonId, goals: 3 })
    for (let i = 0; i < 15; i++) {
      await savePlayerGoals(scene.admin.client, id, goals())
      const results = await Promise.all([insert(a1), insert(a2)])
      expect(results.filter((result) => result.error !== null)).toHaveLength(1)
      expect(Object.values(await goalRows(id))).toEqual([3])
    }
  })

  it('anotar y bajar el resultado a la vez: gana uno solo', async () => {
    const { scene, id, a1 } = await playedFecha()
    for (let i = 0; i < 15; i++) {
      await savePlayerGoals(scene.admin.client, id, goals())
      await saveTeamScore(scene.admin.client, id, { A: 5, B: 3 })
      const results = await Promise.allSettled([
        savePlayerGoals(scene.admin.client, id, goals([a1, 4])),
        saveTeamScore(scene.admin.client, id, { A: 2, B: 3 }),
      ])
      expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1)
    }
  })
})

describe('cuándo se van los goles', () => {
  it('volver a armar los equipos, sacar al invitado y borrar la fecha', async () => {
    const { scene, id, guest, a1, b1 } = await playedFecha({ withGuest: true })
    await savePlayerGoals(scene.admin.client, id, goals([a1, 1], [guest, 1], [b1, 1]))
    await redraftMatchday(scene.admin.client, id)
    await removeTeamGuest(scene.admin.client, id, guest)
    expect(await goalRows(id)).toEqual({ [a1]: 1, [b1]: 1 })
    await proposeTeams(scene.admin.client, id, () => 0.999)
    expect(await goalRows(id)).toEqual({})

    const other = await playedFecha()
    await savePlayerGoals(other.scene.admin.client, other.id, goals([other.a1, 1]))
    const { error } = await adminClient().from('matchdays').delete().eq('id', other.id)
    expect(error).toBeNull()
    expect(await goalRows(other.id)).toEqual({})
  })

  it('quien pasa al otro equipo pierde sus goles, así nadie queda pasado', async () => {
    const { scene, id, a1, a2, b1 } = await playedFecha()
    await savePlayerGoals(scene.admin.client, id, goals([a1, 4], [a2, 1], [b1, 3]))
    await redraftMatchday(scene.admin.client, id)
    await moveToOtherTeam(scene.admin.client, id, a1)
    expect(await goalRows(id)).toEqual({ [a2]: 1, [b1]: 3 })
  })
})

describe('cerrar y leer', () => {
  it('cerrar paga lo mismo con goles que sin goles, y los de las cerradas salen por número', async () => {
    const { scene, id, guest, a1 } = await playedFecha({ withGuest: true })
    await savePlayerGoals(scene.admin.client, id, goals([a1, 2], [guest, 1]))
    await closeMatchday(scene.admin.client, id)
    const paid = async (matchdayId: string) => {
      const { data } = await adminClient().from('awards').select('entry_id, position, points').eq('matchday_id', matchdayId)
      return Object.fromEntries((data ?? []).map((row) => [row.entry_id, [row.position, row.points]]))
    }
    const second = await openFecha(scene, scene.squad.slice(0, 4))
    await saveTeamScore(scene.admin.client, second, { A: 5, B: 3 })
    const [next] = (await matchdayTeamsOf(scene.admin.client, second)).A
    await savePlayerGoals(scene.admin.client, second, goals([next!, 1]))
    // La fecha en juego no está.
    expect(await closedPlayerGoalsOf(scene.player.client, scene.disciplineId)).toEqual(
      new Map([[1, goals([a1, 2], [guest, 1])]]),
    )
    await savePlayerGoals(scene.admin.client, second, goals())
    await closeMatchday(scene.admin.client, second)
    const { A } = await matchdayTeamsOf(scene.admin.client, second)
    for (const entryId of A) expect((await paid(second))[entryId]).toEqual([1, 3])
    const first = await matchdayTeamsOf(scene.admin.client, id)
    expect(await paid(id)).toEqual(
      Object.fromEntries(first.A.filter((entryId) => entryId !== guest).map((entryId) => [entryId, [1, 3]])),
    )
  })
})
