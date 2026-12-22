'use client'

import { useState, useTransition } from 'react'
import { button } from '@/app/ui/button'
import { setMySignup } from './actions'

export interface AnotarseProps {
  seasonId: string
  matchdayId: string
  /** `matchdays.signup_cap`. */
  cap: number
  /** Los que vienen, en el orden del plantel: en una fecha por link, los que tienen fila `PLAYING`. */
  players: { name: string; vos: boolean }[]
  /**
   * Quien mira: anotado (`playing`), con asiento en este deporte y sin anotarse
   * (`free`), con asiento en el torneo pero no en este deporte (`otherSport`), o
   * sin asiento (`null`).
   */
  seat: 'playing' | 'free' | 'otherSport' | null
}

/**
 * Lo que ve el jugador de una fecha por link en armado: quiénes se anotaron,
 * cuántos van del cupo, y "Me anoto" o "Me bajo". El cupo lo cuida la base
 * (`set_my_attendance`, con la fila de la fecha bloqueada): si dos tocan por
 * el último lugar entra uno, y al otro le sale el motivo acá.
 */
export function Anotarse({ seasonId, matchdayId, cap, players, seat }: AnotarseProps) {
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const full = players.length >= cap

  function toggle(playing: boolean) {
    setError(null)
    startTransition(async () => {
      const result = await setMySignup(seasonId, matchdayId, playing).catch(() => ({
        ok: false as const,
        error: 'No pudimos guardar el cambio. Probá de nuevo.',
      }))
      if (!result.ok) setError(result.error)
    })
  }

  return (
    <section className="flex flex-col gap-3 rounded-block bg-surface p-5">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-titulo text-[22px]">Anotados</h2>
        {full && <span className="rounded-pill bg-sport-tint px-3 py-1 text-[15px] font-bold">Completa</span>}
      </div>
      <p className="font-cond text-[32px]">{`${players.length} de ${cap}`}</p>
      {players.length > 0 && (
        <ul className="flex flex-col gap-1 text-[17px]">
          {players.map((player, i) => (
            <li key={i}>{player.vos ? <span className="marca-vos">{player.name}</span> : player.name}</li>
          ))}
        </ul>
      )}
      {seat === 'playing' && (
        <button type="button" disabled={pending} onClick={() => toggle(false)} className={button('secondary', { full: true })}>
          Me bajo
        </button>
      )}
      {seat === 'free' &&
        (full ? (
          <p className="text-[15px] text-muted">Ya no quedan lugares.</p>
        ) : (
          <button type="button" disabled={pending} onClick={() => toggle(true)} className={button('primary', { full: true })}>
            Me anoto
          </button>
        ))}
      {seat === 'otherSport' && <p className="text-[15px] text-muted">No jugás este deporte en este torneo.</p>}
      {error !== null && (
        <p role="alert" className="rounded-btn bg-live-bg px-3 py-2.5 text-[15px] font-semibold text-live">
          {error}
        </p>
      )}
    </section>
  )
}
