import { createClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { defaultConfig } from '@/core'
import type { Database } from './database.types'
import { createMatchday, generatePairs, openMatchday, seedAttendances, setAttendance } from './matchday'
import { adminClient } from './test/admin'
import { createSeason } from './test/factories'
import { createTestUser, type TestUser } from './test/users'

// ── Convocatorias, el aviso al celular (odd/tasks/convocatorias.md, T4) ─────
// `push_subscriptions` guarda dónde avisarle a cada uno, y cada uno ve y borra
// sólo lo suyo. `take_full_notice` la llama quien completó el cupo: marca la
// fecha como avisada una sola vez y devuelve los dispositivos del admin.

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
  players: TestUser[]
  seasonId: string
  squad: string[]
}

/** Un torneo de pádel de 8: los primeros `withAccount` asientos son de gente con cuenta. */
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

async function subscribe(user: TestUser, endpoint: string) {
  return user.client.from('push_subscriptions').insert({ endpoint, p256dh: 'p256dh-de-test', auth: 'auth-de-test' })
}

async function markPlaying(scene: Scene, matchdayId: string, entryIds: string[]): Promise<void> {
  for (const entryId of entryIds) await setAttendance(scene.admin.client, matchdayId, entryId, 'PLAYING')
}

async function notifiedAt(matchdayId: string): Promise<string | null> {
  const { data, error } = await adminClient().from('matchdays').select('full_notified_at').eq('id', matchdayId).single()
  if (error) throw new Error(error.message)
  return data.full_notified_at
}

function takeNotice(user: TestUser, matchdayId: string) {
  return user.client.rpc('take_full_notice', { p_matchday: matchdayId })
}

/** Una fecha por link de cupo 4 con 3 anotados por el admin: falta uno. */
async function almostFull(scene: Scene): Promise<string> {
  const matchdayId = await createMatchday(scene.admin.client, scene.seasonId, '2026-12-05', undefined, 4)
  await markPlaying(scene, matchdayId, scene.squad.slice(-3))
  return matchdayId
}

describe('push_subscriptions', () => {
  it('cada uno ve y borra sólo lo suyo, y anon no ve nada', async () => {
    const me = await createTestUser()
    const other = await createTestUser()
    expect((await subscribe(me, 'https://fcm.googleapis.com/fcm/send/mio')).error).toBeNull()

    const mine = await me.client.from('push_subscriptions').select('endpoint, user_id')
    expect(mine.data).toEqual([{ endpoint: 'https://fcm.googleapis.com/fcm/send/mio', user_id: me.userId }])

    const seen = await other.client.from('push_subscriptions').select('id')
    expect(seen.data).toEqual([])
    await other.client.from('push_subscriptions').delete().eq('user_id', me.userId)
    const { count } = await adminClient()
      .from('push_subscriptions')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', me.userId)
    expect(count).toBe(1)

    const anon = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)
    const anonRead = await anon.from('push_subscriptions').select('id')
    expect(anonRead.error?.code).toBe('42501')

    expect((await me.client.from('push_subscriptions').delete().eq('endpoint', 'https://fcm.googleapis.com/fcm/send/mio')).error).toBeNull()
    expect((await me.client.from('push_subscriptions').select('id')).data).toEqual([])
  })

  it('no se puede guardar a nombre de otro', async () => {
    const me = await createTestUser()
    const other = await createTestUser()
    const { error } = await me.client
      .from('push_subscriptions')
      .insert({ user_id: other.userId, endpoint: 'https://fcm.googleapis.com/fcm/send/ajeno', p256dh: 'x', auth: 'y' })
    expect(error).not.toBeNull()
  })

  it('el mismo dispositivo dos veces choca con el único', async () => {
    const me = await createTestUser()
    expect((await subscribe(me, 'https://fcm.googleapis.com/fcm/send/doble')).error).toBeNull()
    expect((await subscribe(me, 'https://fcm.googleapis.com/fcm/send/doble')).error?.code).toBe('23505')
  })

  it('sólo guarda direcciones de los servicios de notificaciones, sin escribir nada si no', async () => {
    const me = await createTestUser()
    for (const endpoint of [
      'https://updates.push.services.mozilla.com/wpush/v2/abc',
      'https://web.push.apple.com/QGx',
      'https://wns2-par02p.notify.windows.com/w/?token=abc',
    ]) {
      expect((await subscribe(me, endpoint)).error).toBeNull()
    }
    for (const endpoint of [
      'https://push.example/x',
      'https://169.254.169.254/latest',
      'http://fcm.googleapis.com/fcm/send/x',
      'https://fcm.googleapis.com.evil.example/x',
      'https://evilpush.apple.com.example/x',
    ]) {
      expect((await subscribe(me, endpoint)).error?.code).toBe('23514')
    }
    const { data } = await me.client.from('push_subscriptions').select('endpoint')
    expect(data).toHaveLength(3)
  })
})

describe('take_full_notice', () => {
  it('al llenarse devuelve los dispositivos del admin una sola vez', async () => {
    const scene = await buildScene(1)
    const player = scene.players[0]!
    await subscribe(scene.admin, 'https://fcm.googleapis.com/fcm/send/admin-1')
    await subscribe(scene.admin, 'https://fcm.googleapis.com/fcm/send/admin-2')
    await subscribe(player, 'https://fcm.googleapis.com/fcm/send/jugador')
    const matchdayId = await almostFull(scene)
    expect((await player.client.rpc('set_my_attendance', { p_matchday: matchdayId, p_status: 'PLAYING' })).error).toBeNull()

    const first = await takeNotice(player, matchdayId)
    expect(first.error).toBeNull()
    const { data: season } = await adminClient().from('seasons').select('name').eq('id', scene.seasonId).single()
    const { data: matchday } = await adminClient()
      .from('matchdays')
      .select('number, discipline_id')
      .eq('id', matchdayId)
      .single()
    expect([...first.data!].sort((a, b) => a.endpoint.localeCompare(b.endpoint))).toEqual(
      ['https://fcm.googleapis.com/fcm/send/admin-1', 'https://fcm.googleapis.com/fcm/send/admin-2'].map((endpoint) => ({
        endpoint,
        p256dh: 'p256dh-de-test',
        auth: 'auth-de-test',
        season_id: scene.seasonId,
        season_name: season!.name,
        matchday_number: matchday!.number,
        signup_cap: 4,
        discipline_id: matchday!.discipline_id,
      })),
    )
    const stamped = await notifiedAt(matchdayId)
    expect(stamped).not.toBeNull()

    const second = await takeNotice(player, matchdayId)
    expect(second.error).toBeNull()
    expect(second.data).toEqual([])
    expect(await notifiedAt(matchdayId)).toBe(stamped)
  })

  it('sin llenarse no devuelve nada ni marca la fecha', async () => {
    const scene = await buildScene(1)
    await subscribe(scene.admin, 'https://fcm.googleapis.com/fcm/send/admin')
    const matchdayId = await almostFull(scene)

    expect((await takeNotice(scene.players[0]!, matchdayId)).data).toEqual([])
    expect(await notifiedAt(matchdayId)).toBeNull()
  })

  it('en una fecha a mano no devuelve nada ni marca la fecha', async () => {
    const scene = await buildScene(1)
    await subscribe(scene.admin, 'https://fcm.googleapis.com/fcm/send/admin')
    const matchdayId = await createMatchday(scene.admin.client, scene.seasonId, '2026-12-05')
    await seedAttendances(scene.admin.client, matchdayId)

    expect((await takeNotice(scene.players[0]!, matchdayId)).data).toEqual([])
    expect(await notifiedAt(matchdayId)).toBeNull()
  })

  it('con la fecha ya armada no devuelve nada ni marca la fecha', async () => {
    const scene = await buildScene(1)
    await subscribe(scene.admin, 'https://fcm.googleapis.com/fcm/send/admin')
    const matchdayId = await createMatchday(scene.admin.client, scene.seasonId, '2026-12-05', undefined, 8)
    await markPlaying(scene, matchdayId, scene.squad)
    await generatePairs(scene.admin.client, matchdayId)
    await openMatchday(scene.admin.client, matchdayId)

    expect((await takeNotice(scene.players[0]!, matchdayId)).data).toEqual([])
    expect(await notifiedAt(matchdayId)).toBeNull()
  })

  it('quien no tiene asiento en el torneo no recibe nada ni marca la fecha', async () => {
    const scene = await buildScene(0)
    const outsider = await createTestUser()
    await subscribe(scene.admin, 'https://fcm.googleapis.com/fcm/send/admin')
    const matchdayId = await createMatchday(scene.admin.client, scene.seasonId, '2026-12-05', undefined, 4)
    await markPlaying(scene, matchdayId, scene.squad.slice(0, 4))

    expect((await takeNotice(outsider, matchdayId)).data).toEqual([])
    expect(await notifiedAt(matchdayId)).toBeNull()
  })

  it('si dos la piden a la vez sobre una fecha llena, la recibe uno solo', async () => {
    const scene = await buildScene(2)
    await subscribe(scene.admin, 'https://fcm.googleapis.com/fcm/send/admin')
    const matchdayId = await createMatchday(scene.admin.client, scene.seasonId, '2026-12-05', undefined, 4)
    await markPlaying(scene, matchdayId, scene.squad.slice(0, 4))

    const results = await Promise.all(scene.players.map((player) => takeNotice(player, matchdayId)))

    expect(results.map((result) => result.error)).toEqual([null, null])
    expect(results.map((result) => result.data!.length).sort()).toEqual([0, 1])
  })

  it('anon no la puede llamar', async () => {
    const anon = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)
    const { error } = await anon.rpc('take_full_notice', { p_matchday: '00000000-0000-0000-0000-000000000000' })
    expect(error).not.toBeNull()
  })
})
