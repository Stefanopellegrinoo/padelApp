'use client'

import { useFormStatus } from 'react-dom'
import { button } from '@/app/ui/button'

// Deshabilitado mientras se procesa: un doble toque usaría el token dos veces,
// y el segundo intento —ya vencido— mandaría a pedir otro link.
export default function ConfirmButton() {
  const { pending } = useFormStatus()
  return (
    <button
      type="submit"
      disabled={pending}
      className={button('primary', { size: 'lg', full: true })}
    >
      Elegir contraseña nueva
    </button>
  )
}
