'use client'

import { useEffect, useState, useTransition } from 'react'
import { MAX_SIGNUP_CAP, minSquadFor, type SideSize } from '@/core'
import { button } from '@/app/ui/button'
import { Stepper } from '@/app/stepper'
import { changeSignupCap } from './actions'
import { Avisame } from './avisame'

export interface ConvocatoriaProps {
  seasonId: string
  matchdayId: string
  matchdayNumber: number
  /** El nombre del deporte, para el texto que se comparte: "Anotate para la fecha 5 de Fútbol". */
  sport: string
  sideSize: SideSize
  /** El token del link de invitación del torneo (`seasonInviteToken`, sólo el admin lo ve). */
  token: string
  /** `matchdays.signup_cap`. */
  cap: number
  /** Los que vienen hoy: en una fecha por link, los que tienen fila `PLAYING`. */
  signed: number
}

/**
 * La tarjeta "Anotados" del armado de una fecha por link, arriba de "Quién
 * viene" (partidos y bowling): cuántos van del cupo, con los cuadraditos del
 * inicio, "Completa" al llenarse, el link para anotarse y el cupo editable.
 *
 * El link es el de invitación del torneo apuntando a esta fecha. Se comparte
 * como `CopiarLink`: menú del sistema si hay, si no se copia.
 */
export function Convocatoria({ seasonId, matchdayId, matchdayNumber, sport, sideSize, token, cap, signed }: ConvocatoriaProps) {
  const [value, setValue] = useState(cap)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [pending, startTransition] = useTransition()
  // Igual que `CopiarLink`: se decide después de montar, en el servidor no hay `navigator`.
  const [canShare, setCanShare] = useState(false)
  useEffect(() => setCanShare(typeof navigator.share === 'function'), [])

  function share() {
    const url = `${window.location.origin}/unirse/${token}?fecha=${matchdayId}`
    if (canShare) {
      // Cancelar el menú también rechaza: no es un error.
      navigator.share({ text: `Anotate para la fecha ${matchdayNumber} de ${sport}`, url }).catch(() => {})
      return
    }
    void navigator.clipboard.writeText(url)
    setCopied(true)
  }

  function changeCap(next: number) {
    const previous = value
    setValue(next)
    setError(null)
    startTransition(async () => {
      const result = await changeSignupCap(seasonId, matchdayId, matchdayNumber, next).catch(() => ({
        ok: false as const,
        error: 'No pudimos guardar el cambio. Probá de nuevo.',
      }))
      if (!result.ok) {
        setValue(previous)
        setError(result.error)
      }
    })
  }

  const full = signed >= value

  return (
    <section className="flex flex-col gap-3 rounded-block bg-surface p-5">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-titulo text-[22px]">Anotados</h2>
        {full && (
          <span className="rounded-pill bg-sport-tint px-3 py-1 text-[15px] font-bold">Completa</span>
        )}
      </div>
      <p className="font-cond text-[32px]">{`${signed} de ${value}`}</p>
      {/* Los cuadraditos del inicio (`HeroFecha`): hasta 16 entran en un renglón de 320 px. */}
      {value <= 16 && (
        <span aria-hidden="true" className="flex flex-wrap gap-1">
          {Array.from({ length: value }, (_, i) => (
            <i
              key={i}
              className={`h-3 w-3 rounded-[3px] ${i < signed ? 'bg-text' : 'shadow-[inset_0_0_0_1.5px_var(--color-muted)]'}`}
            />
          ))}
        </span>
      )}
      <button type="button" onClick={share} className={button('primary', { full: true })}>
        {copied ? 'Copiado ✓' : 'Compartir link para anotarse'}
      </button>
      <Avisame />
      <div className="flex items-center justify-between gap-3">
        <span className="text-[17px] font-bold">Cupo</span>
        <div role="group" aria-label="Cupo" aria-busy={pending}>
          <Stepper value={value} min={minSquadFor(sideSize)} max={MAX_SIGNUP_CAP} step={sideSize} onChange={changeCap} />
        </div>
      </div>
      {error !== null && (
        <p role="alert" className="rounded-btn bg-live-bg px-3 py-2.5 text-[15px] font-semibold text-live">
          {error}
        </p>
      )}
    </section>
  )
}
