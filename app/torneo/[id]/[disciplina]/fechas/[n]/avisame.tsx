'use client'

import { useEffect, useState, useTransition } from 'react'
import { button } from '@/app/ui/button'
import { subscribeToFullNotice } from './actions'

/**
 * "Avisame cuando se llene" (odd/tasks/convocatorias.md, T4), dentro de la
 * tarjeta "Anotados": suscribe ESTE dispositivo al aviso de fecha completa.
 *
 * No aparece sin la clave pública VAPID, en un navegador sin notificaciones
 * o sin el service worker registrado (`app/service-worker.tsx` lo registra
 * sólo en producción, así que en `next dev` no se ve). En iPhone eso pasa
 * sólo con la app agregada a la pantalla de inicio.
 *
 * "Te aviso" se decide con la suscripción del navegador: es por dispositivo,
 * igual que el aviso.
 */
export function Avisame() {
  const [registration, setRegistration] = useState<ServiceWorkerRegistration | null>(null)
  const [subscribed, setSubscribed] = useState(false)
  const [blocked, setBlocked] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  // Se mira después de montar: en el servidor no hay `navigator`.
  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY) return
    if (!('PushManager' in window) || !('Notification' in window) || !('serviceWorker' in navigator)) return
    navigator.serviceWorker
      .getRegistration()
      .then(async (found) => {
        if (found === undefined) return
        setSubscribed((await found.pushManager.getSubscription()) !== null)
        setRegistration(found)
      })
      .catch(() => {})
  }, [])

  if (registration === null) return null

  function activate(sw: ServiceWorkerRegistration) {
    setError(null)
    startTransition(async () => {
      try {
        // Primero y sin esperar nada antes: Safari sólo lo deja pedir en el toque.
        const permission = await Notification.requestPermission()
        if (permission === 'denied') {
          setBlocked(true)
          return
        }
        if (permission !== 'granted') return
        const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? ''
        // La clave viene en base64url y `subscribe` la quiere en bytes.
        const applicationServerKey = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
        const subscription = await sw.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })
        const result = await subscribeToFullNotice(subscription.toJSON())
        if (result.ok) setSubscribed(true)
        else setError(result.error)
      } catch {
        setError('No pudimos activar el aviso.')
      }
    })
  }

  if (subscribed) return <p className="text-[15px] font-semibold text-muted">Te aviso cuando se llene</p>

  return (
    <>
      {blocked ? (
        <p className="text-[15px] font-semibold text-muted">Las notificaciones están bloqueadas en este navegador.</p>
      ) : (
        <button type="button" disabled={pending} onClick={() => activate(registration)} className={button('secondary', { full: true })}>
          Avisame cuando se llene
        </button>
      )}
      {error !== null && (
        <p role="alert" className="rounded-btn bg-live-bg px-3 py-2.5 text-[15px] font-semibold text-live">
          {error}
        </p>
      )}
    </>
  )
}
