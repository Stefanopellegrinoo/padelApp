// El único service worker de la app, y a propósito no guarda NINGUNA página:
// las pantallas privadas se arman en el servidor detrás de la sesión y no
// pueden quedar en el teléfono. Lo único guardado es `offline.html`, que se
// muestra cuando una navegación falla por falta de red — en vez del error
// genérico de Safari, que es lo que más delata "esto es una web".
//
// También muestra el aviso de "fecha completa" (`push`, db/push.ts) y, al
// tocarlo, abre la fecha (`notificationclick`).
const CACHE = 'offline-v3'

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.add('/offline.html')))
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key)
      // Sin navigation preload: la v1 lo prendía y en el iPhone "Reintentar"
      // no volvía a cargar la app. Se apaga explícito porque queda prendido en
      // el registro aunque el worker nuevo no lo use.
      await self.registration.navigationPreload?.disable()
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate') return
  event.respondWith(
    (async () => {
      try {
        return await fetch(event.request)
      } catch {
        return (await caches.match('/offline.html')) ?? Response.error()
      }
    })(),
  )
})

self.addEventListener('push', (event) => {
  const { title, body, url } = event.data?.json() ?? {}
  if (!title) return
  // `/icon.png` es el favicon de 32 px (`app/icon.png`): en el aviso se ve borroso.
  event.waitUntil(self.registration.showNotification(title, { body, icon: '/icon-192.png', data: { url } }))
})

// Si la app ya está abierta en esa fecha, la trae al frente; si no, la abre.
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL(event.notification.data?.url ?? '/', self.location.origin).href
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const open = windows.find((client) => client.url === url)
      if (open) return open.focus()
      return self.clients.openWindow(url)
    })(),
  )
})
