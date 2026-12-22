import { minSquadFor } from './constants'
import type { SideSize } from './types'

/** Techo de cordura del cupo de una fecha por link; el mismo que el CHECK `matchdays_signup_cap_range` (0128). */
export const MAX_SIGNUP_CAP = 64

/**
 * "¿Este cupo sirve para una fecha por link?", o `null`.
 *
 * Tiene que alcanzar para UN partido de la disciplina (`minSquadFor`), ser par
 * si los lados son de a dos —un cupo impar deja a alguien sin pareja— y no
 * pasar de `MAX_SIGNUP_CAP`.
 */
export function signupCapError(cap: number, sideSize: SideSize): string | null {
  if (!Number.isInteger(cap)) return 'El cupo tiene que ser un número entero.'
  const min = minSquadFor(sideSize)
  if (cap < min) return `El cupo tiene que ser de ${min} jugadores o más.`
  if (sideSize === 2 && cap % 2 !== 0) return 'El cupo tiene que ser un número par.'
  if (cap > MAX_SIGNUP_CAP) return `El cupo puede ser de ${MAX_SIGNUP_CAP} jugadores como mucho.`
  return null
}

/**
 * El cupo con que arranca "Por link" al abrir una fecha: el plantel de la
 * disciplina si ya es un cupo válido; si no, el válido más cercano para arriba
 * (el piso, o el par siguiente si se juega de a dos), sin pasar el techo.
 *
 * Por equipos (`teams`, fútbol y básquet) arranca en 10, cinco por lado, sea
 * cual sea el plantel: el grupo de fútbol es más grande que los que juegan.
 */
export function defaultSignupCap(squadSize: number, sideSize: SideSize, teams = false): number {
  if (teams) return 10
  const cap = Math.max(squadSize, minSquadFor(sideSize))
  const even = sideSize === 2 && cap % 2 !== 0 ? cap + 1 : cap
  return Math.min(even, MAX_SIGNUP_CAP)
}
