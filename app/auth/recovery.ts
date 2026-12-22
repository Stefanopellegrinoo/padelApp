import type { Client } from '@/db/client'

/** Lo que dura el permiso para elegir la clave nueva después de tocar el link. */
const RECOVERY_SECONDS = 15 * 60

/**
 * El mail de quien entró recién con el link de recuperar contraseña, o `null`.
 *
 * Tener sesión no alcanza: con el celular desbloqueado de otro bastaría abrir
 * `/login/nueva-clave` para quedarse con la cuenta. Supabase firma en el token
 * cómo se entró y cuándo (`amr`), y refrescar la sesión no lo cambia. `otp` es
 * el link del mail: la app no tiene otra forma de entrar que lo use.
 */
export async function recoveryEmail(supabase: Client): Promise<string | null> {
  const { data } = await supabase.auth.getClaims()
  const since = Date.now() / 1000 - RECOVERY_SECONDS
  const fromLink = (data?.claims.amr ?? []).some(
    (entry) => typeof entry === 'object' && entry.method === 'otp' && entry.timestamp > since,
  )
  return fromLink ? (data?.claims.email ?? '') : null
}
