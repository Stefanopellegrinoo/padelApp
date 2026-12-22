'use client'

import { useSearchParams } from 'next/navigation'
import { useActionState, useState } from 'react'
import { requestPasswordReset, type ResetState } from '@/app/auth/actions'
import { campoClase, etiqueta, mensajeError } from '@/app/login/campo'
import { button } from '@/app/ui/button'
import { Hero } from '@/app/ui/hero'

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

const INITIAL_STATE: ResetState = { error: null, sent: false }

export default function RecuperarForm() {
  const [state, formAction, pending] = useActionState(requestPasswordReset, INITIAL_STATE)
  const [email, setEmail] = useState('')
  const linkExpired = useSearchParams().get('error') === 'link'

  const emailError =
    email.length > 0 && !EMAIL.test(email) ? 'Escribí un mail válido, con @ y dominio.' : null
  const canSubmit = EMAIL.test(email) && !pending

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col bg-bg pb-8 text-text">
      <Hero
        back={{ href: '/login', label: 'Entrar' }}
        title="Recuperar contraseña"
        subtitle="Te mandamos un link a tu mail para que elijas una nueva."
      />
      <div className="flex flex-col gap-5 px-4 pt-6">
        {state.sent ? (
          // El mail que escribió va a la vista: si lo escribió mal, es acá
          // donde lo ve, y no esperando un mail que nunca llega.
          <p role="status" className="text-[17px] [overflow-wrap:anywhere]">
            Listo. Si <strong>{email}</strong> tiene cuenta, te llega un link para elegir una contraseña nueva. Mirá
            también en spam.
          </p>
        ) : (
          <form action={formAction} className="flex flex-col gap-4">
            {linkExpired && <p className={mensajeError}>El link venció o ya se usó. Pedí uno nuevo.</p>}

            <div className="flex flex-col gap-1.5">
              <label htmlFor="email" className={etiqueta}>
                Mail
              </label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                value={email}
                // Mientras sale el mail no cambia: "Listo" muestra a dónde se mandó.
                readOnly={pending}
                onChange={(event) => setEmail(event.target.value)}
                className={campoClase(emailError !== null)}
              />
              {emailError !== null && <p className={mensajeError}>{emailError}</p>}
            </div>

            {state.error !== null && (
              <p role="alert" className={mensajeError}>
                {state.error}
              </p>
            )}

            <button
              type="submit"
              disabled={!canSubmit}
              className={`${button('primary', { size: 'lg', full: true })} mt-1 disabled:bg-chip disabled:text-muted ${
                pending ? '' : 'disabled:opacity-100'
              }`}
            >
              Mandarme el link
            </button>
          </form>
        )}
      </div>
    </main>
  )
}
