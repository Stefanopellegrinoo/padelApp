import { recoveryEmail } from '@/app/auth/recovery'
import LinkVencido from '@/app/login/link-vencido'
import { serverClient } from '@/db/server'
import NuevaClaveForm from './nueva-clave-form'

/**
 * A dónde lleva el link del mail de recuperar contraseña, ya con la sesión
 * que dejó `confirmRecovery`. Sin ella —el link venció, o alguien llegó acá a
 * mano, aunque tenga la sesión abierta— no hay contraseña que cambiar: se manda a pedir otro.
 */
export default async function NuevaClavePage() {
  const supabase = await serverClient()
  const email = await recoveryEmail(supabase)
  if (email === null) return <LinkVencido />

  return <NuevaClaveForm email={email} />
}
