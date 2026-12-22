import Link from 'next/link'
import { button } from '@/app/ui/button'
import { Hero } from '@/app/ui/hero'

/**
 * Lo que ve quien llega a recuperar contraseña con un link que ya no sirve, o
 * sin link. Lo comparten `/auth/confirm` y `/login/nueva-clave`.
 */
export default function LinkVencido() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col bg-bg pb-8 text-text">
      <Hero back={{ href: '/login', label: 'Entrar' }} title="El link venció" />
      <div className="flex flex-col gap-5 px-4 pt-6">
        <p className="text-[17px]">Pedí uno nuevo para elegir tu contraseña.</p>
        <Link href="/login/recuperar" className={button('primary', { size: 'lg', full: true })}>
          Pedir otro link
        </Link>
      </div>
    </main>
  )
}
