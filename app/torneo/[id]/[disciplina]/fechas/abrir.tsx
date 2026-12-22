'use client'

import { useEffect, useState, useTransition } from 'react'
import { MAX_SIGNUP_CAP, defaultSignupCap, minSquadFor, type DisciplineId, type SideSize } from '@/core'
import { button } from '@/app/ui/button'
import { CampoFecha } from '@/app/ui/campo-fecha'
import { Stepper } from '@/app/stepper'
import { openNextMatchday } from '../../actions'

/**
 * Hoy, en el `YYYY-MM-DD` que pide el campo de fecha (`CampoFecha`), armado con los
 * componentes locales: `toISOString()` es UTC y con huso negativo devuelve ayer.
 *
 * Se exporta para poder probarla: lo que hay que garantizar es que use los
 * componentes LOCALES y no `toISOString()`, que con huso negativo devuelve
 * ayer.
 *
 * El techo que este comentario declaraba —"el default lo calcula quien
 * renderiza primero"— YA NO ES TEÓRICO y por eso se cerró: `vercel.json`
 * existe y `docs/despliegue.md` documenta el deploy, y las funciones de Vercel
 * corren en UTC (la región `gru1` es latencia, no huso). Con Argentina en
 * UTC-3, entre las 21:00 y la medianoche el servidor calculaba MAÑANA. El
 * arreglo es el que el propio comentario nombraba: recalcularlo en un efecto
 * después de montar, que corre siempre en el navegador.
 */
export function today(): string {
  const now = new Date()
  const month = `${now.getMonth() + 1}`.padStart(2, '0')
  const day = `${now.getDate()}`.padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

interface AbrirFechaProps {
  seasonId: string
  disciplineId: DisciplineId
  /** El número que va a tener la fecha: el mismo `max(number) + 1` que hace `createMatchday`. */
  number: number
  /** Sólo con 2+ deportes en la temporada: "Abrir fecha 3 de Ping pong". Con uno, no hay nada que aclarar. */
  sportName?: string
  /** De a cuántos es un lado: fija el piso del cupo y si va de a 2. */
  sideSize: SideSize
  /** El plantel de la disciplina: el cupo con que arranca "Por link". */
  squadSize: number
  /** Fechas por equipos (fútbol, básquet): el cupo arranca en 10 (`defaultSignupCap`). */
  teams?: boolean
}

export function AbrirFecha({ seasonId, disciplineId, number, sportName, sideSize, squadSize, teams = false }: AbrirFechaProps) {
  const [playedOn, setPlayedOn] = useState(today)
  // "A mano" es lo de siempre y no manda cupo; "Por link" manda el del stepper.
  const [byLink, setByLink] = useState(false)
  const [cap, setCap] = useState(() => defaultSignupCap(squadSize, sideSize, teams))
  const [error, setError] = useState<string | null>(null)
  // El `useState` de arriba corre TAMBIÉN en el servidor (este componente es
  // cliente, pero Next igual lo renderiza del lado del server para el HTML
  // inicial), y ahí el huso es el de Vercel: UTC. Este efecto corre sólo en el
  // navegador y pisa el valor con el día LOCAL de quien está mirando.
  //
  // Sin dependencias: corre una vez al montar. Si el servidor ya había
  // acertado, `setPlayedOn` recibe el mismo string y no re-renderiza nada. Y
  // no pisa lo que el usuario elija, porque para cuando puede elegir el efecto
  // ya corrió.
  useEffect(() => {
    setPlayedOn(today())
  }, [])
  const [pending, startTransition] = useTransition()

  const blocked = pending || playedOn === ''

  const open = () => {
    setError(null)
    startTransition(async () => {
      const result = byLink
        ? await openNextMatchday(seasonId, disciplineId, playedOn, cap)
        : await openNextMatchday(seasonId, disciplineId, playedOn)
      if (!result.ok) setError(result.error)
    })
  }

  return (
    <div className="flex flex-col gap-2">
      {/* El día arriba, a lo ancho, y el botón abajo: uno al lado del otro no
          entran en un teléfono de 320 px. */}
      <CampoFecha value={playedOn} onChange={setPlayedOn} label="Día de la fecha" kicker="Se juega el" />
      <p className="mt-2 text-[15px] font-semibold text-muted">Quién viene</p>
      <div role="radiogroup" aria-label="Quién viene" className="flex gap-2">
        {[false, true].map((option) => (
          <button
            key={String(option)}
            type="button"
            role="radio"
            aria-checked={byLink === option}
            onClick={() => setByLink(option)}
            className={`${button(byLink === option ? 'primary' : 'secondary')} flex-1`}
          >
            {option ? 'Por link' : 'A mano'}
          </button>
        ))}
      </div>
      {byLink && (
        <div className="flex items-center justify-between gap-3">
          <span className="text-[17px] font-bold">Cupo</span>
          <div role="group" aria-label="Cupo">
            <Stepper
              value={cap}
              min={minSquadFor(sideSize)}
              max={MAX_SIGNUP_CAP}
              step={sideSize}
              onChange={setCap}
            />
          </div>
        </div>
      )}
      <button
        type="button"
        onClick={open}
        disabled={blocked}
        className={`${button('primary', { size: 'lg', full: true })} flex-col gap-0 leading-tight`}
      >
        Abrir fecha {number}
        {/* Renglón propio y más chico: el nombre del deporte puede ser largo. */}
        {sportName !== undefined && <span className="block text-[14px] font-semibold"> de {sportName}</span>}
      </button>

      {error !== null && (
        <p role="alert" className="rounded-btn bg-live-bg px-3 py-2.5 text-[15px] font-semibold text-live">
          {error}
        </p>
      )}
    </div>
  )
}
