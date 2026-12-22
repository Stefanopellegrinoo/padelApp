'use client'

import { useOptimistic, useState, useTransition } from 'react'
import { MAX_TEAM_GOALS, playerGoalsCheck, type Team, type TeamScore } from '@/core'
import { Stepper } from '@/app/stepper'
import { Avatar } from '@/app/ui/avatar'
import { button } from '@/app/ui/button'
import { Vos } from '@/app/torneo/[id]/[disciplina]/jugador/piezas'
import {
  addGuestToTeam,
  confirmMatchday,
  moveToTheOtherTeam,
  proposeTheTeams,
  removeTheTeamGuest,
  saveThePlayerGoals,
  saveTheTeamScore,
  toggleAttendance,
  type WriteResult,
} from './actions'
import { Asiento } from './armado'
import { applySeatTick, type SeatVM } from './armado-state'
import { BorrarFecha } from './borrar'
import { Convocatoria, type ConvocatoriaProps } from './convocatoria'
import { equiposDesactualizados, leerGoles, pasarDeEquipo, type EquiposVM, type MiembroVM } from './equipos-state'
import { mensajeDeFalla } from './sin-conexion'

/**
 * Una fecha por equipos (fútbol, básquet; odd/tasks/equipos.md): sin parejas
 * ni partidos. En el armado se dice quién viene y se arman los dos equipos
 * (`ArmadoEquipos`); en juego se cargan los goles de cada uno
 * (`ResultadoEquipos`); los equipos se ven igual en las tres caras
 * (`Equipos`).
 */

const ALERTA = 'rounded-btn bg-live-bg px-3 py-2.5 text-[15px] font-semibold text-live'
/** Un botón principal apagado: se lee (no se atenúa), como en el armado de pinos. */
const APAGADO =
  'flex min-h-[56px] w-full items-center justify-center rounded-btn bg-chip px-5 text-[17px] font-bold text-muted disabled:opacity-100'

const otro = (team: Team): Team => (team === 'A' ? 'B' : 'A')

/**
 * Los dos equipos, uno al lado del otro. Con `onMove`, cada jugador es un
 * botón que lo pasa al otro equipo; con `onRemove`, el invitado lleva su ✕.
 * Sin ninguno de los dos (en juego, cerrada), es sólo para leer.
 */
export function Equipos({
  equipos,
  onMove,
  onRemove,
}: {
  equipos: EquiposVM
  onMove?: (miembro: MiembroVM, from: Team) => void
  onRemove?: (miembro: MiembroVM) => void
}) {
  return (
    <div className="grid grid-cols-2 gap-2.5">
      {(['A', 'B'] as const).map((team) => (
        <section key={team} aria-label={`Equipo ${team}`} className="flex min-w-0 flex-col rounded-tile bg-surface p-3">
          <h3 className="font-titulo flex items-baseline justify-between gap-2 text-[20px]">
            {`Equipo ${team}`}
            <span className="font-cond text-[22px] text-muted">{equipos[team].length}</span>
          </h3>
          <ul className="mt-1 flex flex-col">
            {equipos[team].map((miembro) => {
              const nombre = (
                <span className="flex min-w-0 flex-1 flex-col text-left">
                  <span className="flex min-w-0 items-center gap-1.5 text-[16px] font-semibold">
                    <span className="truncate">{miembro.name}</span>
                    {miembro.vos && <Vos />}
                  </span>
                  {(miembro.guest || miembro.goles !== undefined) && (
                    <span className="text-[13px] text-muted">
                      {[miembro.guest ? 'invitado' : undefined, miembro.goles].filter(Boolean).join(', ')}
                    </span>
                  )}
                </span>
              )
              return (
                <li key={miembro.entryId} className="flex items-center gap-1 border-t border-line first:border-t-0">
                  {onMove === undefined ? (
                    <span className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2 py-1.5">{nombre}</span>
                  ) : (
                    <button
                      type="button"
                      aria-label={`Pasar a ${miembro.name} al equipo ${otro(team)}`}
                      onClick={() => onMove(miembro, team)}
                      className="press-fila flex min-h-[48px] min-w-0 flex-1 items-center gap-2 py-1.5"
                    >
                      <Avatar name={miembro.name} />
                      {nombre}
                    </button>
                  )}
                  {miembro.pts !== undefined && <span className="font-cond shrink-0 text-[22px]">{miembro.pts}</span>}
                  {miembro.guest && onRemove !== undefined && (
                    <button
                      type="button"
                      aria-label={`Sacar a ${miembro.name}`}
                      onClick={() => onRemove(miembro)}
                      className="press grid h-11 w-11 shrink-0 place-items-center rounded-full text-[18px] text-muted"
                    >
                      ✕
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}

/**
 * El armado de una fecha por equipos: quién viene (a mano o por link, como el
 * de pinos), los equipos y abrirla. Los tildes y los cambios de equipo son
 * optimistas, cada uno con su reducer absoluto (`applySeatTick`,
 * `pasarDeEquipo`). Cambiar quién viene no borra los equipos: si quedaron
 * viejos, una línea lo dice y "Abrir la fecha" devuelve el porqué de la base.
 */
export function ArmadoEquipos({
  seasonId,
  matchdayId,
  disciplina,
  matchdayNumber,
  seats,
  equipos,
  convocatoria,
}: {
  seasonId: string
  matchdayId: string
  disciplina: string
  matchdayNumber: number
  seats: SeatVM[]
  equipos: EquiposVM
  /** Sólo en una fecha por link: la tarjeta "Anotados", como en los otros armados. */
  convocatoria?: Omit<ConvocatoriaProps, 'signed'>
}) {
  const [optimisticSeats, tickSeat] = useOptimistic(seats, applySeatTick)
  const [optimisticEquipos, moveOptimistic] = useOptimistic(equipos, pasarDeEquipo)
  const [, startQuickTransition] = useTransition()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [invitado, setInvitado] = useState('')

  /** Una escritura del armado: su error, o el de la red, queda en la alerta de abajo. */
  const run = (work: () => Promise<WriteResult>, after?: () => void) => {
    setError(null)
    startTransition(async () => {
      const result: WriteResult = await work().catch((falla: unknown) => ({ ok: false as const, error: mensajeDeFalla(falla) }))
      if (!result.ok) setError(result.error)
      else after?.()
    })
  }

  const tick = (seat: SeatVM) => {
    const playing = !seat.playing
    setError(null)
    startQuickTransition(async () => {
      tickSeat({ entryId: seat.entryId, playing })
      const result: WriteResult = await toggleAttendance(
        seasonId,
        matchdayId,
        matchdayNumber,
        seat.entryId,
        playing ? 'PLAYING' : 'ABSENT',
      ).catch((falla: unknown) => ({ ok: false as const, error: mensajeDeFalla(falla) }))
      if (!result.ok) setError(result.error)
    })
  }

  const move = (miembro: MiembroVM, from: Team) => {
    setError(null)
    startQuickTransition(async () => {
      moveOptimistic({ entryId: miembro.entryId, to: otro(from) })
      const result: WriteResult = await moveToTheOtherTeam(seasonId, matchdayId, matchdayNumber, miembro.entryId).catch(
        (falla: unknown) => ({ ok: false as const, error: mensajeDeFalla(falla) }),
      )
      if (!result.ok) setError(result.error)
    })
  }

  const confirmed = optimisticSeats.filter((seat) => seat.playing).length
  const armados = optimisticEquipos.A.length + optimisticEquipos.B.length > 0
  const canOpen = optimisticEquipos.A.length > 0 && optimisticEquipos.B.length > 0 && !pending
  const nombreInvitado = invitado.trim()

  return (
    <div className="flex flex-col gap-6">
      {convocatoria !== undefined && <Convocatoria {...convocatoria} signed={confirmed} />}

      <section className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="font-titulo text-[22px]">Quién viene</h2>
          <span className="font-cond text-[24px] text-muted">
            {confirmed}/{seats.length}
          </span>
        </div>
        {optimisticSeats.map((seat) => (
          <Asiento key={seat.entryId} seat={seat} onTick={() => tick(seat)} />
        ))}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="font-titulo text-[22px]">Equipos</h2>
        {equiposDesactualizados(optimisticSeats, optimisticEquipos) && (
          <p className="rounded-btn bg-warn-bg px-3 py-2.5 text-[15px] font-semibold">
            Cambió quién viene: volvé a armar los equipos.
          </p>
        )}
        <button
          type="button"
          disabled={pending}
          onClick={() => run(() => proposeTheTeams(seasonId, matchdayId, matchdayNumber))}
          className={button(armados ? 'secondary' : 'primary', { full: true })}
        >
          {armados ? 'Volver a armar' : 'Armar equipos'}
        </button>
        {armados && (
          <>
            <p className="text-[15px] text-muted">Tocá a alguien para pasarlo al otro equipo.</p>
            <Equipos
              equipos={optimisticEquipos}
              onMove={move}
              onRemove={(miembro) => run(() => removeTheTeamGuest(seasonId, matchdayId, matchdayNumber, miembro.entryId))}
            />
            {/* Un invitado completa un equipo: juega pero no suma puntos. */}
            <div className="flex flex-col gap-2 rounded-tile bg-surface p-3">
              <label className="flex flex-col gap-1.5">
                <span className="text-[15px] font-semibold">Sumar un invitado</span>
                <input
                  type="text"
                  value={invitado}
                  maxLength={40}
                  autoComplete="off"
                  placeholder="Nombre"
                  aria-label="Nombre del invitado"
                  onChange={(event) => setInvitado(event.target.value)}
                  className="h-11 rounded-btn border-[1.5px] border-line bg-surface-2 px-3 text-[17px] text-text placeholder:text-muted"
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(['A', 'B'] as const).map((team) => (
                  <button
                    key={team}
                    type="button"
                    disabled={nombreInvitado === '' || pending}
                    onClick={() =>
                      run(
                        () => addGuestToTeam(seasonId, matchdayId, matchdayNumber, team, nombreInvitado),
                        () => setInvitado(''),
                      )
                    }
                    className={button('secondary')}
                  >
                    {`Sumar al ${team}`}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
      </section>

      {error !== null && (
        <p role="alert" className={ALERTA}>
          {error}
        </p>
      )}

      <button
        type="button"
        disabled={!canOpen}
        onClick={() => run(() => confirmMatchday(seasonId, matchdayId, matchdayNumber))}
        className={canOpen ? button('primary', { size: 'lg', full: true }) : APAGADO}
      >
        Abrir la fecha
      </button>

      <BorrarFecha seasonId={seasonId} matchdayId={matchdayId} disciplina={disciplina} loadedResults={0} />
    </div>
  )
}

type Estado = { kind: 'idle' } | { kind: 'saved' } | { kind: 'error'; message: string }

/**
 * Los goles de cada equipo, con la fecha en juego: los dos campos y
 * "Guardar resultado". `saveTeamScore` reemplaza lo anterior, así que
 * corregir es volver a guardar. Sin red, lo escrito queda (T17).
 */
export function ResultadoEquipos({
  seasonId,
  matchdayId,
  matchdayNumber,
  score,
  unit,
}: {
  seasonId: string
  matchdayId: string
  matchdayNumber: number
  score: { A: number; B: number } | null
  /** Lo que se cuenta en este deporte (`unitOf`): goles en fútbol, puntos en básquet. */
  unit: string
}) {
  const [values, setValues] = useState({ A: score === null ? '' : String(score.A), B: score === null ? '' : String(score.B) })
  const [estado, setEstado] = useState<Estado>({ kind: 'idle' })
  const [pending, startTransition] = useTransition()
  const leidos = { A: leerGoles(values.A), B: leerGoles(values.B) }
  const problema = [leidos.A, leidos.B].find((leido) => leido !== null && 'error' in leido)
  const listos = leidos.A !== null && 'goals' in leidos.A && leidos.B !== null && 'goals' in leidos.B

  const guardar = () => {
    if (leidos.A === null || !('goals' in leidos.A) || leidos.B === null || !('goals' in leidos.B)) return
    const next = { A: leidos.A.goals, B: leidos.B.goals }
    setEstado({ kind: 'idle' })
    startTransition(async () => {
      const result: WriteResult = await saveTheTeamScore(seasonId, matchdayNumber, matchdayId, next).catch(
        (falla: unknown) => ({ ok: false as const, error: mensajeDeFalla(falla) }),
      )
      setEstado(result.ok ? { kind: 'saved' } : { kind: 'error', message: result.error })
    })
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2.5">
        {(['A', 'B'] as const).map((team) => (
          <label key={team} className="flex flex-col items-center gap-1.5 rounded-tile bg-surface p-3">
            <span className="text-[15px] font-semibold">{`Equipo ${team}`}</span>
            {/* `type="text"` + `inputMode="numeric"`, como los pinos: el numérico deja tipear `e` y `-`. */}
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete="off"
              maxLength={3}
              value={values[team]}
              placeholder="—"
              aria-label={`${unit.charAt(0).toUpperCase()}${unit.slice(1)} del equipo ${team}`}
              onChange={(event) => {
                setValues({ ...values, [team]: event.target.value })
                setEstado({ kind: 'idle' })
              }}
              className="font-cond h-[64px] w-full rounded-btn border-[1.5px] border-line bg-surface-2 px-3 text-center text-[40px] text-text placeholder:text-muted"
            />
          </label>
        ))}
      </div>
      {problema !== undefined && problema !== null && 'error' in problema && <p className={ALERTA}>{problema.error}</p>}
      <button
        type="button"
        disabled={!listos || pending}
        onClick={guardar}
        className={button('primary', { full: true })}
      >
        Guardar resultado
      </button>
      <p aria-live="polite" className="text-center text-[14px] font-semibold text-muted">
        {pending ? 'Guardando…' : estado.kind === 'saved' ? 'Guardado' : ''}
      </p>
      {estado.kind === 'error' && (
        <p role="alert" className={ALERTA}>
          {estado.message}
        </p>
      )}
    </div>
  )
}

/**
 * "¿Quién hizo los goles?" (odd/tasks/goles-por-jugador.md): opcional, con el
 * resultado ya guardado. Faltar sólo avisa; pasarse no deja guardar. En
 * básquet se va de a decenas: campo numérico en vez de `Stepper`.
 */
export function GolesPorJugador({
  seasonId,
  matchdayId,
  matchdayNumber,
  equipos,
  score,
  unit,
  saved,
}: {
  seasonId: string
  matchdayId: string
  matchdayNumber: number
  equipos: EquiposVM
  score: TeamScore
  unit: string
  /** Lo ya guardado, por jugador. */
  saved: Record<string, number>
}) {
  // Sólo lo tocado y sin guardar: el resto sigue a lo que llegue del servidor.
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [estado, setEstado] = useState<Estado>({ kind: 'idle' })
  const [errorFor, setErrorFor] = useState('')
  const [pending, startTransition] = useTransition()

  const jugadores = [...equipos.A, ...equipos.B]
  const textOf = (entryId: string) => draft[entryId] ?? String(saved[entryId] ?? '')
  const goals = new Map<string, number>()
  let problema: string | null = null
  for (const { entryId } of jugadores) {
    const leido = leerGoles(textOf(entryId))
    if (leido === null) continue
    if ('error' in leido) problema = leido.error
    else if (leido.goals > 0) goals.set(entryId, leido.goals)
  }
  const ids = { A: equipos.A.map((m) => m.entryId), B: equipos.B.map((m) => m.entryId) }
  const { over, missing } = playerGoalsCheck(ids, score, goals, unit)
  const errores = problema === null ? over : [problema]
  const titulo = `${unit.charAt(0).toUpperCase()}${unit.slice(1)}`
  const resultado = `${score.A}-${score.B}`

  const cargar = (entryId: string, value: string) => {
    setDraft((current) => ({ ...current, [entryId]: value }))
    setEstado({ kind: 'idle' })
  }

  const guardar = () => {
    const sent = draft
    setEstado({ kind: 'idle' })
    startTransition(async () => {
      const result: WriteResult = await saveThePlayerGoals(
        seasonId,
        matchdayNumber,
        matchdayId,
        Object.fromEntries(goals),
      ).catch((falla: unknown) => ({ ok: false as const, error: mensajeDeFalla(falla) }))
      startTransition(() => {
        setErrorFor(resultado)
        setEstado(result.ok ? { kind: 'saved' } : { kind: 'error', message: result.error })
        // Lo guardado vuelve a mandar el servidor; lo tocado mientras tanto queda.
        if (result.ok) {
          setDraft((current) => Object.fromEntries(Object.entries(current).filter(([id, value]) => sent[id] !== value)))
        }
      })
    })
  }

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-titulo text-[20px]">{`¿Quién hizo los ${unit}?`}</h2>
        <span className="shrink-0 text-[14px] text-muted">Opcional</span>
      </div>
      {(['A', 'B'] as const).map((team) => (
        <div key={team} className="rounded-tile bg-surface p-3">
          <h3 className="font-titulo text-[18px]">{`Equipo ${team}`}</h3>
          <ul>
            {equipos[team].map((miembro) => {
              const label = `${titulo} de ${miembro.name}`
              const nombre = (
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-[16px] font-semibold [overflow-wrap:anywhere]">{miembro.name}</span>
                  {miembro.guest && <span className="text-[13px] text-muted">invitado</span>}
                </span>
              )
              const fila = 'flex min-h-[56px] items-center gap-2 py-1.5'
              return (
                <li key={miembro.entryId} className="border-t border-line first:border-t-0">
                  {unit === 'puntos' ? (
                    <label className={fila}>
                      {nombre}
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        autoComplete="off"
                        maxLength={3}
                        value={textOf(miembro.entryId)}
                        placeholder="0"
                        aria-label={label}
                        onChange={(event) => cargar(miembro.entryId, event.target.value)}
                        className="font-cond h-[48px] w-[88px] shrink-0 rounded-btn border-[1.5px] border-line bg-surface-2 px-3 text-right text-[28px] text-text placeholder:text-muted"
                      />
                    </label>
                  ) : (
                    <div role="group" aria-label={label} className={fila}>
                      {nombre}
                      <Stepper
                        value={goals.get(miembro.entryId) ?? 0}
                        min={0}
                        max={MAX_TEAM_GOALS}
                        label={label}
                        onChange={(next) => cargar(miembro.entryId, String(next))}
                      />
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      ))}
      {errores.map((error) => (
        <p key={error} role="alert" className={ALERTA}>
          {error}
        </p>
      ))}
      {/* Es opcional: sin nada anotado no falta nada. */}
      {problema === null &&
        goals.size > 0 &&
        missing.map((aviso) => (
          <p key={aviso} className="rounded-btn bg-warn-bg px-3 py-2.5 text-[15px] font-semibold">
            {aviso}
          </p>
        ))}
      <button
        type="button"
        disabled={errores.length > 0 || pending}
        onClick={guardar}
        className={button('primary', { full: true })}
      >
        {`Guardar ${unit}`}
      </button>
      <p aria-live="polite" className="text-center text-[14px] font-semibold text-muted">
        {pending ? 'Guardando…' : estado.kind === 'saved' && Object.keys(draft).length === 0 ? 'Guardado' : ''}
      </p>
      {estado.kind === 'error' && errorFor === resultado && (
        <p role="alert" className={ALERTA}>
          {estado.message}
        </p>
      )}
    </section>
  )
}
