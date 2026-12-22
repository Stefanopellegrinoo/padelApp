'use client'

import { useActionState, useState } from 'react'
import { setNewPassword, type FormState } from '@/app/auth/actions'
import { CampoClave, etiqueta, mensajeError } from '@/app/login/campo'
import { button } from '@/app/ui/button'
import { Hero } from '@/app/ui/hero'

const MIN_PASSWORD = 6

const INITIAL_STATE: FormState = { error: null }

export default function NuevaClaveForm({ email }: { email: string }) {
  const [state, formAction, pending] = useActionState(setNewPassword, INITIAL_STATE)
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)

  const passwordError =
    password.length > 0 && password.length < MIN_PASSWORD ? `Mínimo ${MIN_PASSWORD} caracteres.` : null
  const canSubmit = password.length >= MIN_PASSWORD && !pending

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col bg-bg pb-8 text-text">
      <Hero title="Elegí tu contraseña nueva" subtitle={email === '' ? undefined : `Para ${email}.`} />
      <div className="px-4 pt-6">
        <form action={formAction} className="flex flex-col gap-4">
          {/* Para que el gestor de contraseñas guarde la clave nueva en la cuenta
              correcta: lo busca en un campo de usuario dentro del mismo form. */}
          <input type="email" autoComplete="username" value={email} readOnly hidden />
          <div className="flex flex-col gap-1.5">
            <label htmlFor="password" className={etiqueta}>
              Contraseña nueva
            </label>
            <CampoClave
              id="password"
              name="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              show={showPassword}
              onToggle={() => setShowPassword((value) => !value)}
              error={passwordError !== null}
            />
            {passwordError !== null && <p className={mensajeError}>{passwordError}</p>}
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
            Guardar y entrar
          </button>
        </form>
      </div>
    </main>
  )
}
