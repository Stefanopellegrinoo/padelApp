// @vitest-environment jsdom
//
// "Avisame cuando se llene" (odd/tasks/convocatorias.md, T4): pide permiso, suscribe este
// dispositivo y lo guarda. No aparece sin clave, sin soporte del navegador o sin service worker.
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Avisame } from './avisame'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const subscribeToFullNotice = vi.fn(async (..._args: unknown[]) => ({ ok: true }) as { ok: true } | { ok: false; error: string })
vi.mock('./actions', () => ({ subscribeToFullNotice: (...args: unknown[]) => subscribeToFullNotice(...args) }))

// La clave pública de los docs de web-push: 65 bytes en base64url, sin relleno.
const KEY = 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U'
const SUBSCRIPTION_JSON = { endpoint: 'https://push.example/a', keys: { p256dh: 'clave', auth: 'secreto' } }

let host: HTMLDivElement
let root: Root
let existing: { toJSON: () => unknown } | null
const subscribe = vi.fn(async (_options: unknown) => ({ toJSON: () => SUBSCRIPTION_JSON }))
let registration: unknown
let permission: NotificationPermission

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  existing = null
  permission = 'granted'
  registration = { pushManager: { getSubscription: async () => existing, subscribe } }
  vi.stubEnv('NEXT_PUBLIC_VAPID_PUBLIC_KEY', KEY)
  vi.stubGlobal('PushManager', function PushManager() {})
  vi.stubGlobal('Notification', { requestPermission: vi.fn(async () => permission) })
  Object.defineProperty(navigator, 'serviceWorker', {
    value: { getRegistration: async () => registration },
    configurable: true,
  })
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.clearAllMocks()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  delete (navigator as { serviceWorker?: unknown }).serviceWorker
})

async function render() {
  await act(async () => root.render(createElement(Avisame)))
}
const boton = () => [...host.querySelectorAll('button')].find((b) => /Avisame cuando se llene/.test(b.textContent ?? ''))

describe('Avisame', () => {
  it('con todo disponible ofrece "Avisame cuando se llene"', async () => {
    await render()
    expect(boton()).toBeDefined()
  })

  it('sin clave VAPID no aparece', async () => {
    vi.stubEnv('NEXT_PUBLIC_VAPID_PUBLIC_KEY', '')
    await render()
    expect(host.textContent).toBe('')
  })

  it('sin PushManager no aparece', async () => {
    vi.stubGlobal('PushManager', undefined)
    delete (globalThis as { PushManager?: unknown }).PushManager
    await render()
    expect(host.textContent).toBe('')
  })

  it('sin Notification no aparece', async () => {
    vi.stubGlobal('Notification', undefined)
    delete (globalThis as { Notification?: unknown }).Notification
    await render()
    expect(host.textContent).toBe('')
  })

  it('sin service worker registrado no aparece', async () => {
    registration = undefined
    await render()
    expect(host.textContent).toBe('')
  })

  it('al tocarlo pide permiso, suscribe con la clave y lo guarda', async () => {
    await render()
    await act(async () => boton()!.click())

    expect(Notification.requestPermission).toHaveBeenCalled()
    const options = subscribe.mock.calls[0]![0] as { userVisibleOnly: boolean; applicationServerKey: Uint8Array }
    expect(options.userVisibleOnly).toBe(true)
    expect(options.applicationServerKey).toHaveLength(65)
    expect(options.applicationServerKey[0]).toBe(0x04)
    expect(subscribeToFullNotice).toHaveBeenCalledWith(SUBSCRIPTION_JSON)
    expect(host.textContent).toContain('Te aviso cuando se llene')
    expect(boton()).toBeUndefined()
  })

  it('si este dispositivo ya está suscripto dice "Te aviso cuando se llene"', async () => {
    existing = { toJSON: () => SUBSCRIPTION_JSON }
    await render()
    expect(host.textContent).toContain('Te aviso cuando se llene')
    expect(boton()).toBeUndefined()
  })

  it('con el permiso denegado avisa que están bloqueadas y no suscribe', async () => {
    permission = 'denied'
    await render()
    await act(async () => boton()!.click())

    expect(host.textContent).toContain('Las notificaciones están bloqueadas en este navegador.')
    expect(subscribe).not.toHaveBeenCalled()
    expect(subscribeToFullNotice).not.toHaveBeenCalled()
  })

  it('si no se puede guardar, el motivo sale en línea y el botón sigue', async () => {
    subscribeToFullNotice.mockResolvedValueOnce({ ok: false, error: 'No pudimos activar el aviso.' })
    await render()
    await act(async () => boton()!.click())

    expect(host.querySelector('[role="alert"]')?.textContent).toBe('No pudimos activar el aviso.')
    expect(boton()).toBeDefined()
  })
})
