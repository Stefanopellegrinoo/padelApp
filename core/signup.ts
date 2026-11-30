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
