import { beforeEach, describe, expect, it, vi } from 'vitest'
import { EdgeError } from '@/db/errors'
import { setMyAttendance } from '@/db/matchday'
import { notifyIfFull, savePushSubscription } from '@/db/push'

/**
 * El aviso de "fecha completa" (odd/tasks/convocatorias.md, T4): sale de la acción de quien se
 * anotó, sólo después de anotarse bien; y "Avisame cuando se llene" guarda el dispositivo.
 */

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({ redirect: vi.fn() }))
const supabase = {}
vi.mock('@/db/server', () => ({ serverClient: async () => supabase }))
vi.mock('@/db/matchday', () => ({ setMyAttendance: vi.fn() }))
vi.mock('@/db/push', () => ({ notifyIfFull: vi.fn(), savePushSubscription: vi.fn() }))

const { setMySignup, subscribeToFullNotice } = await import('./actions')
const { revalidatePath } = await import('next/cache')

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(setMyAttendance).mockResolvedValue()
  vi.mocked(notifyIfFull).mockResolvedValue()
})

describe('setMySignup', () => {
  it('anotarse bien dispara el aviso de la fecha', async () => {
    expect(await setMySignup('s1', 'm5', true)).toEqual({ ok: true })
    expect(setMyAttendance).toHaveBeenCalledWith(supabase, 'm5', 'PLAYING')
    expect(notifyIfFull).toHaveBeenCalledWith(supabase, 'm5')
  })

  it('bajarse no avisa', async () => {
    expect(await setMySignup('s1', 'm5', false)).toEqual({ ok: true })
    expect(notifyIfFull).not.toHaveBeenCalled()
  })

  it('si la base rechaza la anotación, no avisa y devuelve el motivo', async () => {
    vi.mocked(setMyAttendance).mockRejectedValueOnce(new EdgeError('La fecha está completa.'))
    expect(await setMySignup('s1', 'm5', true)).toEqual({ ok: false, error: 'La fecha está completa.' })
    expect(notifyIfFull).not.toHaveBeenCalled()
  })

  it('no-regresión: revalida la fecha e Inicio como antes', async () => {
    await setMySignup('s1', 'm5', true)
    expect(revalidatePath).toHaveBeenCalledWith('/torneo/s1', 'layout')
    expect(revalidatePath).toHaveBeenCalledWith('/torneos')
  })
})

describe('subscribeToFullNotice', () => {
  const sub = { endpoint: 'https://push.example/a', keys: { p256dh: 'clave', auth: 'secreto' } }

  it('guarda el dispositivo', async () => {
    vi.mocked(savePushSubscription).mockResolvedValueOnce()
    expect(await subscribeToFullNotice(sub)).toEqual({ ok: true })
    expect(savePushSubscription).toHaveBeenCalledWith(supabase, sub)
  })

  it('si no se puede guardar, devuelve el motivo', async () => {
    vi.mocked(savePushSubscription).mockRejectedValueOnce(new EdgeError('No pudimos activar el aviso.'))
    expect(await subscribeToFullNotice(sub)).toEqual({ ok: false, error: 'No pudimos activar el aviso.' })
  })
})
