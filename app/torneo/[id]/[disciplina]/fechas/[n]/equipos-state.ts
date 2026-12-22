import { teamGoalsError, type Team } from '@/core'
import type { SeatVM } from './armado-state'

/**
 * Lo puro de una fecha por equipos (odd/tasks/equipos.md): pasar a alguien de
 * equipo, darse cuenta de que cambió quién viene y leer los goles. Aparte de
 * `equipos.tsx` para tener test sin montar nada, como `pinos-state.ts`.
 */

/** Alguien de un equipo: del plantel o invitado de esta fecha. */
export interface MiembroVM {
  entryId: string
  name: string
  /** Invitado: juega pero no suma puntos. */
  guest: boolean
  /** Quien mira: lleva la marca de "vos". */
  vos: boolean
  /** Con la fecha cerrada, lo que cobró ("3 pts"); los invitados no tienen. */
  pts?: string
  /** Lo que anotó ("2 goles", "1 punto"); sin nada anotado, no está. */
  goles?: string
}

export interface EquiposVM {
  A: MiembroVM[]
  B: MiembroVM[]
}

/**
 * Un toque sobre alguien de un equipo: va a `to`. Absoluto y no "dalo vuelta",
 * por lo mismo que `applySeatTick`: `useOptimistic` vuelve a aplicar lo que
 * está en vuelo sobre lo que llega del servidor, y un "dalo vuelta" reaplicado
 * sobre una base que ya lo trae lo devolvería al equipo de antes.
 */
export function pasarDeEquipo(equipos: EquiposVM, move: { entryId: string; to: Team }): EquiposVM {
  const from: Team = move.to === 'A' ? 'B' : 'A'
  const miembro = equipos[from].find((candidate) => candidate.entryId === move.entryId)
  if (miembro === undefined) return equipos
  const next = { ...equipos }
  next[from] = equipos[from].filter((candidate) => candidate.entryId !== move.entryId)
  next[move.to] = [...equipos[move.to], miembro]
  return next
}

/**
 * Cambió quién viene después de armar: alguien que viene no tiene equipo, o
 * alguien del plantel en un equipo ya no viene. Cambiar la asistencia no
 * borra los equipos (`open_matchday` los rechaza hasta que se vuelvan a armar),
 * así que la pantalla lo dice. Sin equipos todavía no hay nada que avisar.
 */
export function equiposDesactualizados(seats: readonly SeatVM[], equipos: EquiposVM): boolean {
  const enEquipo = new Set([...equipos.A, ...equipos.B].map((miembro) => miembro.entryId))
  if (enEquipo.size === 0) return false
  return seats.some((seat) => seat.playing !== enEquipo.has(seat.entryId))
}

/** `null` si no hay nada escrito; los goles de un equipo; o por qué no se pueden guardar. */
export function leerGoles(text: string): { goals: number } | { error: string } | null {
  const trimmed = text.trim()
  if (trimmed === '') return null
  if (!/^\d+$/.test(trimmed)) return { error: 'Sólo números.' }
  const goals = Number(trimmed)
  const error = teamGoalsError(goals)
  return error === null ? { goals } : { error }
}
