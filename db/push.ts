import { sendNotification } from 'web-push'
import { sportLabel } from '@/core'
import type { Client } from './client'
import { EdgeError } from './errors'
import { matchdayPathOf, seasonHeaderOrNull, seasonMatchdaysOf, type MatchdaySummary, type SeasonHeader } from './read'

/**
 * El aviso al celular cuando una fecha por link se llena (odd/tasks/convocatorias.md, T4).
 *
 * Sólo del servidor: `web-push` firma con la clave privada VAPID, que nunca
 * sale de acá. Lo importan las server actions, nunca un componente de cliente.
 */

/** Lo que devuelve `take_full_notice` (0132): un dispositivo del admin y los datos del mensaje. */
export interface FullNoticeRow {
  endpoint: string
  p256dh: string
  auth: string
  season_id: string
  season_name: string
  matchday_number: number
  signup_cap: number
  discipline_id: string
}

export interface FullNotice {
  title: string
  body: string
  url: string
}

/** "Fecha 5 completa" / "Se anotaron los 10 de Fútbol en Los Jueves.", y tocarla abre la fecha. */
export function fullNoticeOf(
  row: Pick<FullNoticeRow, 'season_id' | 'season_name' | 'matchday_number' | 'signup_cap' | 'discipline_id'>,
  header: Pick<SeasonHeader, 'id' | 'disciplines'> | null,
  matchdays: readonly MatchdaySummary[],
  matchdayId: string,
): FullNotice {
  const kind = header?.disciplines.find((discipline) => discipline.id === row.discipline_id)?.kind
  const sport = kind === undefined ? '' : ` de ${sportLabel(kind)}`
  return {
    title: `Fecha ${row.matchday_number} completa`,
    body: `Se anotaron los ${row.signup_cap}${sport} en ${row.season_name}.`,
    url: matchdayPathOf(header, matchdays, matchdayId) ?? `/torneo/${row.season_id}`,
  }
}

/**
 * Si quien acaba de anotarse completó el cupo, le avisa al admin en cada
 * dispositivo donde lo activó. Se llama después de una anotación que ya salió:
 * cualquier error se traga acá y la anotación queda igual.
 *
 * Sin las tres variables VAPID no hace nada, ni siquiera marca la fecha: si se
 * configuran después, las fechas que se llenen avisan.
 */
export async function notifyIfFull(supabase: Client, matchdayId: string): Promise<void> {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
  const privateKey = process.env.VAPID_PRIVATE_KEY
  const subject = process.env.VAPID_SUBJECT
  if (!publicKey || !privateKey || !subject) return

  try {
    // ponytail: `take_full_notice` corre con la sesión de quien completó el cupo,
    // así que esa persona puede pedirla directo y recibir los dispositivos del
    // admin (`endpoint`, `p256dh`, `auth`). Sin la clave privada VAPID no le
    // sirven para mandarle nada, pero sí para marcar la fecha como avisada sin
    // que el aviso salga. Si importa: leerlos del lado del servidor con
    // `service_role` (hoy la app no lo usa en producción, docs/despliegue.md).
    const { data, error } = await supabase.rpc('take_full_notice', { p_matchday: matchdayId })
    if (error !== null || data === null || data.length === 0) return
    const first = data[0]!
    // El aviso ya quedó tomado: si estas lecturas fallan, sale igual, sin deporte y al torneo.
    const [header, matchdays] = await Promise.all([
      seasonHeaderOrNull(supabase, first.season_id).catch(() => null),
      seasonMatchdaysOf(supabase, first.season_id).catch(() => []),
    ])
    const payload = JSON.stringify(fullNoticeOf(first, header, matchdays, matchdayId))
    // ponytail: un dispositivo muerto (404/410) no se borra; sigue recibiendo un
    // intento por fecha llena. Si se acumulan, borrarlo acá con `service_role`.
    await Promise.allSettled(
      data.map((row) =>
        // Con tiempo límite: el envío se espera dentro de la acción de quien se
        // anotó, y un servicio de notificaciones colgado no puede dejarlo esperando.
        sendNotification({ endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } }, payload, {
          vapidDetails: { subject, publicKey, privateKey },
          timeout: 5000,
        }),
      ),
    )
  } catch {
    // Mejor esfuerzo: el aviso nunca deshace ni rompe la anotación.
  }
}

/**
 * Guarda el dispositivo de quien tocó "Avisame cuando se llene". Llega del
 * navegador (`PushSubscription.toJSON()`), así que se valida: sólo https, para
 * que el servidor no termine mandando a cualquier dirección. Si ya estaba
 * guardado (único `(user_id, endpoint)`), no es un error.
 */
export async function savePushSubscription(supabase: Client, subscription: unknown): Promise<void> {
  const { endpoint, keys } = (subscription ?? {}) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } }
  if (
    typeof endpoint !== 'string' ||
    !endpoint.startsWith('https://') ||
    typeof keys?.p256dh !== 'string' ||
    typeof keys.auth !== 'string'
  ) {
    throw new EdgeError('No pudimos activar el aviso.')
  }
  const { error } = await supabase.from('push_subscriptions').insert({ endpoint, p256dh: keys.p256dh, auth: keys.auth })
  if (error !== null && error.code !== '23505') throw new EdgeError('No pudimos activar el aviso.')
}
