import { describe, expect, it } from 'vitest'
import { defaultConfig } from '@/core'
import {
  createMatchday,
  generatePairs,
  openMatchday,
  seedAttendances,
  setAttendance,
  setSignupCap,
} from './matchday'
import { adminClient } from './test/admin'
import { createSeason } from './test/factories'
import { createTestUser, type TestUser } from './test/users'

// ── Convocatorias (odd/tasks/convocatorias.md, T1) ──────────────────────────
// Una fecha "por link" (`matchdays.signup_cap` con número): los del plantel se
// anotan solos hasta el cupo, y sin fila de asistencia es "no viene". Con
// `signup_cap` en `null` la fecha es "a mano" y todo sigue igual que antes.

async function fillerPlayers(count: number): Promise<string[]> {
  const db = adminClient()
  const ids: string[] = []
  for (let i = 0; i < count; i++) {
    const { data, error } = await db
      .from('players')
      .insert({ display_name: `Relleno de test ${Date.now()}-${i}-${Math.random()}` })
      .select('id')
      .single()
    if (error || data === null) throw new Error(error?.message)
    ids.push(data.id)
  }
  return ids
}

interface Scene {
  admin: TestUser
  /** Jugadores con cuenta, dueños de los primeros asientos del plantel, en orden. */
  players: TestUser[]
  seasonId: string
  /** Los 8 asientos: primero los de `players`, después los de relleno sin cuenta. */
  squad: string[]
}

/** Un torneo de pádel de 8 donde los primeros `withAccount` asientos son de gente con cuenta. */
async function buildScene(withAccount = 1): Promise<Scene> {
  const admin = await createTestUser()
  const players: TestUser[] = []
  for (let i = 0; i < withAccount; i++) players.push(await createTestUser())
  const filler = await fillerPlayers(8 - withAccount)
  const { seasonId, entryIds } = await createSeason({
    admin,
    config: defaultConfig(8),
    squad: [...players.map((player) => player.playerId), ...filler],
  })
  return { admin, players, seasonId, squad: entryIds }
}

async function attendancesOf(matchdayId: string): Promise<Array<{ entry_id: string; status: string }>> {
  const { data, error } = await adminClient()
    .from('attendances')
    .select('entry_id, status')
    .eq('matchday_id', matchdayId)
    .order('entry_id')
  if (error) throw new Error(error.message)
  return data ?? []
}

async function signupCapOf(matchdayId: string): Promise<number | null> {
  const { data, error } = await adminClient()
    .from('matchdays')
    .select('signup_cap')
    .eq('id', matchdayId)
    .single()
  if (error) throw new Error(error.message)
  return data.signup_cap
}

async function matchdayCount(seasonId: string): Promise<number> {
  const { count, error } = await adminClient()
    .from('matchdays')
    .select('id', { count: 'exact', head: true })
    .eq('season_id', seasonId)
  if (error) throw new Error(error.message)
  return count ?? 0
}

function signUp(player: TestUser, matchdayId: string, status: 'PLAYING' | 'ABSENT' = 'PLAYING') {
  return player.client.rpc('set_my_attendance', { p_matchday: matchdayId, p_status: status })
}

/** El admin marca a mano (sin mirar el cupo) a los asientos dados. */
async function markPlaying(scene: Scene, matchdayId: string, entryIds: string[]): Promise<void> {
  for (const entryId of entryIds) {
    await setAttendance(scene.admin.client, matchdayId, entryId, 'PLAYING')
  }
}

describe('set_my_attendance en una fecha por link', () => {
  it('anotarse deja una fila PLAYING y bajarse la pasa a ABSENT, liberando el lugar', async () => {
    const scene = await buildScene(2)
    const [me, other] = scene.players as [TestUser, TestUser]
    const matchdayId = await createMatchday(scene.admin.client, scene.seasonId, '2026-12-05', undefined, 4)
    await markPlaying(scene, matchdayId, scene.squad.slice(2, 5))

    expect((await signUp(me, matchdayId)).error).toBeNull()
    expect(await attendancesOf(matchdayId)).toContainEqual({ entry_id: scene.squad[0], status: 'PLAYING' })

    expect((await signUp(me, matchdayId, 'ABSENT')).error).toBeNull()
    expect(await attendancesOf(matchdayId)).toContainEqual({ entry_id: scene.squad[0], status: 'ABSENT' })

    // El lugar que dejó lo toma otro.
    expect((await signUp(other, matchdayId)).error).toBeNull()
    expect(await attendancesOf(matchdayId)).toContainEqual({ entry_id: scene.squad[1], status: 'PLAYING' })
  })

  it('con la fecha completa rechaza al siguiente sin escribir nada, pero no a quien ya está anotado', async () => {
    const scene = await buildScene(3)
    const [inside, outside, wasAbsent] = scene.players as [TestUser, TestUser, TestUser]
    const matchdayId = await createMatchday(scene.admin.client, scene.seasonId, '2026-12-05', undefined, 4)
    await markPlaying(scene, matchdayId, scene.squad.slice(3, 6))
    expect((await signUp(wasAbsent, matchdayId, 'ABSENT')).error).toBeNull()
    expect((await signUp(inside, matchdayId)).error).toBeNull()
    const before = await attendancesOf(matchdayId)

    const fresh = await signUp(outside, matchdayId)
    expect(fresh.error?.message).toBe('La fecha está completa.')
    const fromAbsent = await signUp(wasAbsent, matchdayId)
    expect(fromAbsent.error?.message).toBe('La fecha está completa.')
    expect(await attendancesOf(matchdayId)).toEqual(before)

    // Reenviar PLAYING estando adentro no cuenta como un lugar más.
    expect((await signUp(inside, matchdayId)).error).toBeNull()
    expect(await attendancesOf(matchdayId)).toEqual(before)
  })

  it('si varios se anotan a la vez por el último lugar, entra uno solo', async () => {
    const scene = await buildScene(4)
    const matchdayId = await createMatchday(scene.admin.client, scene.seasonId, '2026-12-05', undefined, 4)
    await markPlaying(scene, matchdayId, scene.squad.slice(4, 7))

    const results = await Promise.all(scene.players.map((player) => signUp(player, matchdayId)))

    const accepted = results.filter((result) => result.error === null)
    const rejected = results.filter((result) => result.error !== null)
    expect(accepted).toHaveLength(1)
    expect(rejected.map((result) => result.error?.message)).toEqual([
      'La fecha está completa.',
      'La fecha está completa.',
      'La fecha está completa.',
    ])
    const playing = (await attendancesOf(matchdayId)).filter((row) => row.status === 'PLAYING')
    expect(playing).toHaveLength(4)
  })

  it('a quien no juega ese deporte le dice que no lo juega, sin escribir nada', async () => {
    const admin = await createTestUser()
    const player = await createTestUser()
    const filler = await fillerPlayers(7)
    // Sigue jugando pádel: un asiento SQUAD sin ninguna disciplina rompe el
    // tripwire global de `db/discipline.db.test.ts`.
    const { seasonId, entryIds, disciplineIds } = await createSeason({
      admin,
      config: defaultConfig(8),
      squad: [player.playerId, ...filler],
      disciplines: [{ kind: 'PADEL' }, { kind: 'FIFA' }, { kind: 'TEJO' }],
    })
    const fifaId = disciplineIds[1]!
    const tejoId = disciplineIds[2]!
    const { error: unseatError } = await adminClient()
      .from('discipline_entries')
      .delete()
      .in('discipline_id', [fifaId, tejoId])
      .eq('entry_id', entryIds[0]!)
    if (unseatError) throw new Error(unseatError.message)
    const linkId = await createMatchday(admin.client, seasonId, '2026-12-05', fifaId, 4)
    const manualId = await createMatchday(admin.client, seasonId, '2026-12-05', tejoId)

    expect((await signUp(player, linkId)).error?.message).toBe('No jugás este deporte en este torneo.')
    expect(await attendancesOf(linkId)).toEqual([])

    // A mano también: es el mismo chequeo, antes del cupo.
    expect((await signUp(player, manualId, 'ABSENT')).error?.message).toBe('No jugás este deporte en este torneo.')
    expect(await attendancesOf(manualId)).toEqual([])
  })

  it('con la fecha ya armada sigue rechazando como siempre', async () => {
    const scene = await buildScene(1)
    const matchdayId = await createMatchday(scene.admin.client, scene.seasonId, '2026-12-05', undefined, 8)
    await markPlaying(scene, matchdayId, scene.squad)
    await generatePairs(scene.admin.client, matchdayId)
    await openMatchday(scene.admin.client, matchdayId)
    const before = await attendancesOf(matchdayId)

    const { error } = await signUp(scene.players[0]!, matchdayId, 'ABSENT')

    expect(error?.message).toBe('La fecha ya está armada: hablá con quien organiza.')
    expect(await attendancesOf(matchdayId)).toEqual(before)
  })

  it('en una fecha a mano no hay cupo: anotarse y bajarse funcionan igual que antes', async () => {
    const scene = await buildScene(1)
    const matchdayId = await createMatchday(scene.admin.client, scene.seasonId, '2026-12-05')
    await markPlaying(scene, matchdayId, scene.squad.slice(1))

    expect((await signUp(scene.players[0]!, matchdayId, 'ABSENT')).error).toBeNull()
    expect((await signUp(scene.players[0]!, matchdayId)).error).toBeNull()

    const rows = await attendancesOf(matchdayId)
    expect(rows).toHaveLength(8)
    expect(rows.every((row) => row.status === 'PLAYING')).toBe(true)
    expect(await signupCapOf(matchdayId)).toBeNull()
  })
})

describe('seedAttendances', () => {
  it('en una fecha por link no escribe nada', async () => {
    const scene = await buildScene(0)
    const matchdayId = await createMatchday(scene.admin.client, scene.seasonId, '2026-12-05', undefined, 6)

    await seedAttendances(scene.admin.client, matchdayId)

    expect(await attendancesOf(matchdayId)).toEqual([])
  })

  it('en una fecha a mano sigue sembrando PLAYING para todo el plantel', async () => {
    const scene = await buildScene(0)
    const matchdayId = await createMatchday(scene.admin.client, scene.seasonId, '2026-12-05')

    await seedAttendances(scene.admin.client, matchdayId)

    const rows = await attendancesOf(matchdayId)
    expect(rows.map((row) => row.entry_id).sort()).toEqual([...scene.squad].sort())
    expect(rows.every((row) => row.status === 'PLAYING')).toBe(true)
  })
})

describe('createMatchday con cupo', () => {
  it('guarda el cupo', async () => {
    const scene = await buildScene(0)

    const matchdayId = await createMatchday(scene.admin.client, scene.seasonId, '2026-12-05', undefined, 10)

    expect(await signupCapOf(matchdayId)).toBe(10)
  })

  it('rechaza un cupo inválido con el mensaje de core y no crea la fecha', async () => {
    const scene = await buildScene(0)

    await expect(
      createMatchday(scene.admin.client, scene.seasonId, '2026-12-05', undefined, 5),
    ).rejects.toThrow('El cupo tiene que ser un número par.')
    expect(await matchdayCount(scene.seasonId)).toBe(0)
  })
})

describe('setSignupCap', () => {
  it('cambia el cupo de una fecha por link en armado', async () => {
    const scene = await buildScene(0)
    const matchdayId = await createMatchday(scene.admin.client, scene.seasonId, '2026-12-05', undefined, 4)

    await setSignupCap(scene.admin.client, matchdayId, 8)

    expect(await signupCapOf(matchdayId)).toBe(8)
  })

  it('no lo deja por debajo de los ya anotados', async () => {
    const scene = await buildScene(0)
    const matchdayId = await createMatchday(scene.admin.client, scene.seasonId, '2026-12-05', undefined, 8)
    await markPlaying(scene, matchdayId, scene.squad.slice(0, 6))

    await expect(setSignupCap(scene.admin.client, matchdayId, 4)).rejects.toThrow('Ya hay 6 anotados.')
    expect(await signupCapOf(matchdayId)).toBe(8)
  })

  it('no le pone cupo a una fecha a mano', async () => {
    const scene = await buildScene(0)
    const matchdayId = await createMatchday(scene.admin.client, scene.seasonId, '2026-12-05')

    await expect(setSignupCap(scene.admin.client, matchdayId, 8)).rejects.toThrow(
      'Esta fecha se arma a mano: no tiene cupo.',
    )
    expect(await signupCapOf(matchdayId)).toBeNull()
  })

  it('quien no organiza no lo puede cambiar', async () => {
    const scene = await buildScene(1)
    const matchdayId = await createMatchday(scene.admin.client, scene.seasonId, '2026-12-05', undefined, 4)

    await expect(setSignupCap(scene.players[0]!.client, matchdayId, 8)).rejects.toThrow(
      'No se pudo cambiar el cupo: sólo puede hacerlo quien organiza.',
    )
    expect(await signupCapOf(matchdayId)).toBe(4)
  })
})
