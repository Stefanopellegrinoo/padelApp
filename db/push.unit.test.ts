import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultConfig, type DisciplineId } from '@/core'
import type { Client } from './client'
import { seasonHeaderOrNull, seasonMatchdaysOf, type MatchdaySummary, type SeasonHeader } from './read'

/**
 * El aviso de "fecha completa" (odd/tasks/convocatorias.md, T4): el texto, a dónde lleva, y que el
 * envío nunca rompe la anotación.
 */

vi.mock('web-push', () => ({ sendNotification: vi.fn() }))
vi.mock('./read', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./read')>()),
  seasonHeaderOrNull: vi.fn(),
  seasonMatchdaysOf: vi.fn(),
}))

const { sendNotification } = await import('web-push')
const { fullNoticeOf, notifyIfFull, savePushSubscription } = await import('./push')

const D1 = 'd1' as DisciplineId
const header = {
  id: 's1',
  disciplines: [{ id: D1, kind: 'FUTBOL', config: defaultConfig(8, 1) }],
} as unknown as SeasonHeader
const matchdays = [{ id: 'm5', number: 5, disciplineId: D1 } as MatchdaySummary]
const row = (endpoint: string) => ({
  endpoint,
  p256dh: 'clave',
  auth: 'secreto',
  season_id: 's1',
  season_name: 'Los Jueves',
  matchday_number: 5,
  signup_cap: 10,
  discipline_id: D1,
})

let notice: { data: unknown; error: unknown }
const rpc = vi.fn(async () => notice)
const supabase = { rpc } as unknown as Client

beforeEach(() => {
  vi.clearAllMocks()
  notice = { data: [row('https://push.example/a'), row('https://push.example/b')], error: null }
  vi.mocked(seasonHeaderOrNull).mockResolvedValue(header)
  vi.mocked(seasonMatchdaysOf).mockResolvedValue(matchdays)
  vi.stubEnv('NEXT_PUBLIC_VAPID_PUBLIC_KEY', 'publica')
  vi.stubEnv('VAPID_PRIVATE_KEY', 'privada')
  vi.stubEnv('VAPID_SUBJECT', 'mailto:hola@example.com')
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('fullNoticeOf', () => {
  it('título, cuerpo con el deporte y el torneo, y la fecha como destino', () => {
    expect(fullNoticeOf(row('x'), header, matchdays, 'm5')).toEqual({
      title: 'Fecha 5 completa',
      body: 'Se anotaron los 10 de Fútbol en Los Jueves.',
      url: '/torneo/s1/futbol/fechas/5',
    })
  })

  it('si no encuentra la fecha, lleva al torneo', () => {
    expect(fullNoticeOf(row('x'), header, [], 'm5').url).toBe('/torneo/s1')
  })

  it('sin la cabecera del torneo, el cuerpo sale sin deporte y lleva al torneo', () => {
    expect(fullNoticeOf(row('x'), null, matchdays, 'm5')).toEqual({
      title: 'Fecha 5 completa',
      body: 'Se anotaron los 10 en Los Jueves.',
      url: '/torneo/s1',
    })
  })
})

describe('notifyIfFull', () => {
  it('manda un aviso por dispositivo, con las claves VAPID y un tiempo límite', async () => {
    await notifyIfFull(supabase, 'm5')

    expect(rpc).toHaveBeenCalledWith('take_full_notice', { p_matchday: 'm5' })
    expect(sendNotification).toHaveBeenCalledTimes(2)
    const payload = JSON.stringify({
      title: 'Fecha 5 completa',
      body: 'Se anotaron los 10 de Fútbol en Los Jueves.',
      url: '/torneo/s1/futbol/fechas/5',
    })
    const vapidDetails = { subject: 'mailto:hola@example.com', publicKey: 'publica', privateKey: 'privada' }
    for (const endpoint of ['https://push.example/a', 'https://push.example/b']) {
      expect(sendNotification).toHaveBeenCalledWith(
        { endpoint, keys: { p256dh: 'clave', auth: 'secreto' } },
        payload,
        { vapidDetails, timeout: 5000 },
      )
    }
  })

  it('sin las variables VAPID no hace nada, ni marca la fecha', async () => {
    vi.stubEnv('VAPID_PRIVATE_KEY', '')
    await notifyIfFull(supabase, 'm5')
    expect(rpc).not.toHaveBeenCalled()
    expect(sendNotification).not.toHaveBeenCalled()
  })

  it('sin filas (no se llenó, o ya se avisó) no manda nada', async () => {
    notice = { data: [], error: null }
    await notifyIfFull(supabase, 'm5')
    expect(sendNotification).not.toHaveBeenCalled()
  })

  it('se traga el error de un envío y sigue con los demás', async () => {
    vi.mocked(sendNotification).mockRejectedValueOnce(Object.assign(new Error('Gone'), { statusCode: 410 }))
    await expect(notifyIfFull(supabase, 'm5')).resolves.toBeUndefined()
    expect(sendNotification).toHaveBeenCalledTimes(2)
  })

  it('se traga el error de la base', async () => {
    rpc.mockRejectedValueOnce(new Error('se cayó la red'))
    await expect(notifyIfFull(supabase, 'm5')).resolves.toBeUndefined()
    notice = { data: null, error: { message: 'boom' } }
    await expect(notifyIfFull(supabase, 'm5')).resolves.toBeUndefined()
    expect(sendNotification).not.toHaveBeenCalled()
  })
})

describe('savePushSubscription', () => {
  const insert = vi.fn()
  const db = { from: vi.fn(() => ({ insert })) } as unknown as Client
  const sub = { endpoint: 'https://push.example/a', keys: { p256dh: 'clave', auth: 'secreto' } }

  it('guarda el dispositivo propio', async () => {
    insert.mockResolvedValueOnce({ error: null })
    await savePushSubscription(db, sub)
    expect(insert).toHaveBeenCalledWith({ endpoint: 'https://push.example/a', p256dh: 'clave', auth: 'secreto' })
  })

  it('si ya estaba guardado, no es un error', async () => {
    insert.mockResolvedValueOnce({ error: { code: '23505', message: 'duplicate key' } })
    await expect(savePushSubscription(db, sub)).resolves.toBeUndefined()
  })

  it('rechaza lo que no es una suscripción https sin escribir', async () => {
    await expect(savePushSubscription(db, { ...sub, endpoint: 'http://10.0.0.1/x' })).rejects.toThrow(
      'No pudimos activar el aviso.',
    )
    await expect(savePushSubscription(db, { endpoint: 'https://push.example/a' })).rejects.toThrow(
      'No pudimos activar el aviso.',
    )
    expect(insert).not.toHaveBeenCalled()
  })
})
