import { confirmRecovery } from '@/app/auth/actions'
import LinkVencido from '@/app/login/link-vencido'
import { Hero } from '@/app/ui/hero'
import ConfirmButton from './confirm-button'

/**
 * A dónde lleva el link del mail de recuperar contraseña
 * (`supabase/templates/recovery.html`). Muestra un botón y nada más: el token
 * se usa al tocarlo (`confirmRecovery`), no al abrir la página. Los escáneres
 * de correo (Outlook Safe Links, antivirus) abren los links antes que la
 * persona, y si abrir la página gastara el token, le llegaría ya vencido.
 */
export default async function ConfirmPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { token_hash: tokenHash, type } = await searchParams
  // Por ahora el único mail con link es el de recuperar contraseña.
  if (typeof tokenHash !== 'string' || tokenHash === '' || type !== 'recovery') return <LinkVencido />

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col bg-bg pb-8 text-text">
      <Hero title="Recuperar contraseña" subtitle="Tocá el botón para elegir tu contraseña nueva." />
      <form action={confirmRecovery} className="flex flex-col px-4 pt-6">
        <input type="hidden" name="token_hash" value={tokenHash} />
        <ConfirmButton />
      </form>
    </main>
  )
}
