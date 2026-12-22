'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import type { DisciplineId, MatchdayFormatSetting, MatchFormatOwn, SetScore, Team, TeamScore } from '@/core'
import { EdgeError } from '@/db/errors'
import { promoteGuest } from '@/db/entries'
import {
  addGuest,
  addLooseGuestSeat,
  addTeamGuest,
  advancePhase,
  cancelMatchday,
  clearPairs,
  closeMatchday,
  createMasters,
  generateMastersPairs,
  generatePairs,
  lockPair,
  moveToOtherTeam,
  nameGuest,
  openMatchday,
  proposeTeams,
  redraftMatchday,
  removeGuest,
  removeLooseGuestSeat,
  removeTeamGuest,
  reopenMatchday,
  savePlayerGoals,
  saveResult,
  saveScore,
  saveTeamScore,
  seedAttendances,
  setAttendance,
  setMatchdayDate,
  setMatchdayFormat,
  setMatchFormat,
  setMyAttendance,
  setSignupCap,
  syncGuestSeat,
  unlockPair,
} from '@/db/matchday'
import { notifyIfFull, savePushSubscription } from '@/db/push'
import { pairLocksOf } from '@/db/read'
import { serverClient } from '@/db/server'

export type WriteResult = { ok: true } | { ok: false; error: string }

/**
 * Todas las acciones del armado empiezan por `seedAttendances`.
 *
 * La pantalla dibuja "sin fila = viene" y `playingEntryIds` cuenta filas
 * PLAYING existentes: sin la siembra, el panel diría "10 confirmados" y la
 * fecha tendría 0 presentes. El admin puede además no haber tocado un solo
 * tilde, así que "Generar parejas" y "Confirmar fecha" también la llaman.
 *
 * El `finally` no es cosmético: `work` compone varias escrituras —
 * `setGuestPartner` destraba ANTES de trabar— y si la última rebota, las
 * anteriores YA están en la base. Revalidando sólo en el camino feliz, la
 * pantalla se quedaba mostrando el compañero viejo que la base ya no tiene.
 * Revalidar siempre cuesta un render y deja pantalla y base de acuerdo.
 */
async function inDraft(
  seasonId: string,
  matchdayId: string,
  matchdayNumber: number,
  work: (supabase: Awaited<ReturnType<typeof serverClient>>) => Promise<void>,
): Promise<WriteResult> {
  try {
    const supabase = await serverClient()
    await seedAttendances(supabase, matchdayId)
    await work(supabase)
    return { ok: true }
  } catch (error) {
    if (error instanceof EdgeError) return { ok: false, error: error.message }
    throw error
  } finally {
    // PR 10: la fecha real vive bajo `[disciplina]/fechas/{n}`, y esta acción no
    // conoce el slug. `'layout'` revalida esa ruta (y `/fechas`, la lista, sin
    // moverse) de una sola vez sin necesitarlo — las dos rutas planas que había
    // acá antes ya no existen.
    //
    // En el `finally` y no en el camino feliz (PR #16): `setGuestPartner`
    // destraba ANTES de trabar, así que si la última escritura rebota las
    // anteriores YA están en la base, y revalidando sólo al salir bien la
    // pantalla se quedaba mostrando el compañero viejo.
    revalidatePath(`/torneo/${seasonId}`, 'layout')
  }
}

/**
 * Un tilde. El orden es `seedAttendances` → `setAttendance` → `syncGuestSeat`,
 * y no es negociable: el asiento de invitado aparece o desaparece según la
 * paridad de los confirmados, así que se decide DESPUÉS de escribir el tilde.
 */
export async function toggleAttendance(
  seasonId: string,
  matchdayId: string,
  matchdayNumber: number,
  entryId: string,
  status: 'PLAYING' | 'ABSENT',
): Promise<WriteResult> {
  return inDraft(seasonId, matchdayId, matchdayNumber, async (supabase) => {
    await setAttendance(supabase, matchdayId, entryId, status)
    await syncGuestSeat(supabase, matchdayId)
  })
}

/**
 * El cupo de una fecha por link. Pasa por `inDraft` como el resto del armado
 * (ahí la siembra no hace nada) y la base rebota si queda por debajo de los
 * anotados: "Ya hay 9 anotados."
 */
export async function changeSignupCap(
  seasonId: string,
  matchdayId: string,
  matchdayNumber: number,
  cap: number,
): Promise<WriteResult> {
  return inDraft(seasonId, matchdayId, matchdayNumber, (supabase) => setSignupCap(supabase, matchdayId, cap))
}

/**
 * El jugador se anota (o se baja) solo en una fecha por link. No pasa por
 * `inDraft`: ése siembra asistencias con permisos de admin, y acá quien toca
 * es cualquiera del plantel. El cupo lo cuida `set_my_attendance`: "La fecha
 * está completa." vuelve como error.
 *
 * Si con esta anotación se llenó, avisa al organizador (`notifyIfFull`, T4).
 * El aviso no tira: la anotación queda aunque el envío falle.
 */
export async function setMySignup(seasonId: string, matchdayId: string, playing: boolean): Promise<WriteResult> {
  try {
    const supabase = await serverClient()
    await setMyAttendance(supabase, matchdayId, playing ? 'PLAYING' : 'ABSENT')
    if (playing) await notifyIfFull(supabase, matchdayId)
  } catch (error) {
    if (error instanceof EdgeError) return { ok: false, error: error.message }
    throw error
  }

  // La fecha, la lista de fechas e Inicio muestran cuántos van.
  revalidatePath(`/torneo/${seasonId}`, 'layout')
  revalidatePath('/torneos')
  return { ok: true }
}

/** "Avisame cuando se llene": guarda este dispositivo para el aviso de fecha completa. */
export async function subscribeToFullNotice(subscription: unknown): Promise<WriteResult> {
  try {
    await savePushSubscription(await serverClient(), subscription)
    return { ok: true }
  } catch (error) {
    if (error instanceof EdgeError) return { ok: false, error: error.message }
    throw error
  }
}

/**
 * El nombre del invitado, y después `syncGuestSeat` — que acá es la única
 * salida de un caso real: con número par y un invitado YA NOMBRADO,
 * `syncGuestSeat` lo deja (alguien lo puso a propósito) y la fecha queda impar
 * y sin poder generarse. Borrar el nombre es la forma de decir "ya no viene", y
 * sin este sync el asiento no se iría hasta el próximo tilde de asistencia.
 */
export async function saveGuestName(
  seasonId: string,
  matchdayId: string,
  matchdayNumber: number,
  entryId: string,
  displayName: string,
): Promise<WriteResult> {
  return inDraft(seasonId, matchdayId, matchdayNumber, async (supabase) => {
    await nameGuest(supabase, entryId, displayName)
    await syncGuestSeat(supabase, matchdayId)
  })
}

/**
 * Con quién juega el invitado (spec 2.6). Las DOS opciones del invitado pasan
 * por acá: un asiento del torneo lo traba con ése, y `null` lo manda al sorteo
 * —destraba y decide `buildPairs`—. En la pantalla es "El que salga en el
 * sorteo".
 *
 * Borra las parejas ya generadas por el mismo motivo que las borra un cambio de
 * asistencia: quedaron contestando otra pregunta. `openMatchday` sólo compara
 * quiénes están, no con quién, así que sin este `clearPairs` el admin podría
 * confirmar una fecha donde el invitado NO juega con el que eligió.
 */
export async function setGuestPartner(
  seasonId: string,
  matchdayId: string,
  matchdayNumber: number,
  guestEntryId: string,
  partnerEntryId: string | null,
): Promise<WriteResult> {
  return inDraft(seasonId, matchdayId, matchdayNumber, async (supabase) => {
    const locks = await pairLocksOf(supabase, matchdayId)
    for (const lock of locks) {
      if (lock.a === guestEntryId || lock.b === guestEntryId) {
        await unlockPair(supabase, lock.id)
      }
    }
    if (partnerEntryId !== null) {
      await lockPair(supabase, matchdayId, guestEntryId, partnerEntryId)
    }
    await clearPairs(supabase, matchdayId)
  })
}

/**
 * Arma a mano una pareja de dos del plantel. Lo que no se arme a mano sale del
 * sorteo; si se arman todas, la fecha queda entera a mano. Borra las parejas
 * ya sorteadas por el mismo motivo que `setGuestPartner`.
 */
export async function lockHandPair(
  seasonId: string,
  matchdayId: string,
  matchdayNumber: number,
  entryA: string,
  entryB: string,
): Promise<WriteResult> {
  return inDraft(seasonId, matchdayId, matchdayNumber, async (supabase) => {
    await lockPair(supabase, matchdayId, entryA, entryB)
    await clearPairs(supabase, matchdayId)
  })
}

/** Deshace una pareja a mano: los dos vuelven al sorteo. */
export async function unlockHandPair(
  seasonId: string,
  matchdayId: string,
  matchdayNumber: number,
  lockId: string,
): Promise<WriteResult> {
  return inDraft(seasonId, matchdayId, matchdayNumber, async (supabase) => {
    await unlockPair(supabase, lockId)
    await clearPairs(supabase, matchdayId)
  })
}

/**
 * Lo mismo que `inDraft` pero sin sembrar asistencias: la fecha ya no está en
 * armado y `seedAttendances` rebotaría con "El presentismo sólo se toca con la
 * fecha en armado".
 */
async function onMatchday(
  seasonId: string,
  matchdayNumber: number,
  work: (supabase: Awaited<ReturnType<typeof serverClient>>) => Promise<void>,
): Promise<WriteResult> {
  try {
    const supabase = await serverClient()
    await work(supabase)
    // Mismo criterio que `inDraft`: cerrar y reabrir mueven la fecha (ahora
    // bajo `[disciplina]/`), la lista y la tabla de la temporada entera — un
    // solo `'layout'` cubre las tres sin conocer el slug.
    revalidatePath(`/torneo/${seasonId}`, 'layout')
    return { ok: true }
  } catch (error) {
    if (error instanceof EdgeError) return { ok: false, error: error.message }
    throw error
  }
}

/** El resultado de un partido, entero. `saveResult` reemplaza los sets: nunca se llama de a un set. */
export async function saveMatchResult(
  seasonId: string,
  matchdayNumber: number,
  matchId: string,
  sets: SetScore[],
): Promise<WriteResult> {
  return onMatchday(seasonId, matchdayNumber, async (supabase) => {
    await saveResult(supabase, matchId, sets)
  })
}

/** Los pinos de un presente en una fecha por ranking (bowling, S4). `saveScore` reemplaza el total anterior. */
export async function saveMatchdayScore(
  seasonId: string,
  matchdayNumber: number,
  matchdayId: string,
  entryId: string,
  score: number,
): Promise<WriteResult> {
  return onMatchday(seasonId, matchdayNumber, async (supabase) => {
    await saveScore(supabase, matchdayId, entryId, score)
  })
}

/** Los goles de los dos equipos en una fecha por equipos (odd/tasks/equipos.md). `saveTeamScore` reemplaza los anteriores. */
export async function saveTheTeamScore(
  seasonId: string,
  matchdayNumber: number,
  matchdayId: string,
  score: TeamScore,
): Promise<WriteResult> {
  return onMatchday(seasonId, matchdayNumber, async (supabase) => {
    await saveTeamScore(supabase, matchdayId, score)
  })
}

/** Los goles por jugador de una fecha por equipos (odd/tasks/goles-por-jugador.md): todos juntos, reemplazan. */
export async function saveThePlayerGoals(
  seasonId: string,
  matchdayNumber: number,
  matchdayId: string,
  goals: Record<string, number>,
): Promise<WriteResult> {
  return onMatchday(seasonId, matchdayNumber, async (supabase) => {
    await savePlayerGoals(supabase, matchdayId, new Map(Object.entries(goals)))
  })
}

/** `OPEN → CLOSED`, con los puntos congelados. Es lo que escribe la historia. */
export async function closeTheMatchday(
  seasonId: string,
  matchdayId: string,
  matchdayNumber: number,
): Promise<WriteResult> {
  return onMatchday(seasonId, matchdayNumber, async (supabase) => {
    await closeMatchday(supabase, matchdayId)
  })
}

/**
 * Cierra la fase actual y arma la siguiente (REQ-D7-2). Sólo tiene sentido con
 * `formato.kind === 'GROUPS_KNOCKOUT'`: `advancePhase` tira si la fecha es
 * `ROUND_ROBIN` o si la fase actual todavía tiene partidos sin jugar — el
 * botón de la pantalla ya se apaga en ese caso (`phaseIsComplete`), así que
 * llegar acá rebotando sería un bug de la pantalla, no algo que este wrapper
 * tenga que prevenir de nuevo.
 */
export async function closePhase(
  seasonId: string,
  matchdayId: string,
  matchdayNumber: number,
): Promise<WriteResult> {
  return onMatchday(seasonId, matchdayNumber, async (supabase) => {
    await advancePhase(supabase, matchdayId)
  })
}

/**
 * Crea la jornada del Masters. Es una fecha más —con `kind = 'MASTERS'`— y por
 * eso no tiene ruta propia: se juega en `/fechas/{n}` como cualquier otra.
 *
 * El número lo decide `create_masters` con el mismo `max(number) + 1`, así que
 * la pantalla no lo manda ni lo adivina.
 */
export async function buildMasters(
  seasonId: string,
  disciplineId: DisciplineId,
  playedOn: string,
): Promise<WriteResult> {
  try {
    const supabase = await serverClient()
    await createMasters(supabase, disciplineId, playedOn)
    // 'layout': PR13c movió la lista a `[disciplina]/fechas`, y esta acción no
    // conoce el slug — mismo criterio que `inDraft`/`onMatchday` más abajo.
    revalidatePath(`/torneo/${seasonId}`, 'layout')
    return { ok: true }
  } catch (error) {
    if (error instanceof EdgeError) return { ok: false, error: error.message }
    throw error
  }
}

/** Los 3 partidos con compañeros rotativos. Los 4 salen del ranking, no de asistencias. */
export async function drawMastersPairs(
  seasonId: string,
  matchdayId: string,
  matchdayNumber: number,
): Promise<WriteResult> {
  return onMatchday(seasonId, matchdayNumber, async (supabase) => {
    await generateMastersPairs(supabase, matchdayId)
  })
}

/** `CLOSED → OPEN`, borrando los awards. Sólo la última cerrada, y eso lo decide `reopen_matchday`. */
export async function reopenTheMatchday(
  seasonId: string,
  matchdayId: string,
  matchdayNumber: number,
): Promise<WriteResult> {
  return onMatchday(seasonId, matchdayNumber, async (supabase) => {
    await reopenMatchday(supabase, matchdayId)
  })
}

/**
 * `OPEN → DRAFT`. Las parejas quedan como están: lo que se corrige es quién juega.
 *
 * Pasa por `onMatchday`, no por `inDraft`, aunque la fecha va PARA el armado:
 * `inDraft` siembra asistencias ANTES de `work()`, y `seedAttendances` rebota
 * con "El presentismo sólo se toca con la fecha en armado" en cualquier estado
 * que no sea DRAFT — y acá todavía es OPEN cuando la acción arranca. Sembrar
 * pasa a ser trabajo de la próxima pantalla de armado, no de esta transición.
 */
export async function redraftTheMatchday(
  seasonId: string,
  matchdayId: string,
  matchdayNumber: number,
): Promise<WriteResult> {
  return onMatchday(seasonId, matchdayNumber, async (supabase) => {
    await redraftMatchday(supabase, matchdayId)
  })
}

/**
 * Borra la fecha entera y vuelve a la lista de fechas.
 *
 * No pasa por `onMatchday`: ésa revalida `/fechas/{n}`, la página que la
 * fecha acaba de dejar de existir — no tiene nada que mostrar. Sigue el
 * patrón de `removeTournament` (ajustes/actions.ts): `redirect` va FUERA del
 * try porque tira por dentro para cortar el render, y adentro el catch se lo
 * comería.
 */
export async function cancelTheMatchday(seasonId: string, matchdayId: string, disciplina: string): Promise<WriteResult> {
  try {
    const supabase = await serverClient()
    await cancelMatchday(supabase, matchdayId)
  } catch (error) {
    if (error instanceof EdgeError) return { ok: false, error: error.message }
    throw error
  }

  // 'layout' cubre la lista (bajo `[disciplina]/`) y la tabla en un solo
  // llamado — mismo criterio que `inDraft`/`onMatchday` más arriba.
  revalidatePath(`/torneo/${seasonId}`, 'layout')
  revalidatePath('/torneos')
  // Antes redirigía al stub sin disciplina, que
  // reenvía a la disciplina [0] de la temporada — no necesariamente la de la
  // fecha borrada. `disciplina` ahora viaja desde `[n]/page.tsx` (ya la tiene
  // en `params`) hasta acá, así que la lista de destino es SIEMPRE la suya.
  redirect(`/torneo/${seasonId}/${disciplina}/fechas`)
}

/**
 * Suma una pareja invitada: dos asientos que juegan juntos y **no cobran
 * ninguno de los dos**. Es el equipo que viene de visita a la fecha.
 *
 * Van trabados desde el momento cero, y no es un detalle: `orderPool` manda a
 * los invitados al fondo del pool y `buildPairs` empareja primero-con-último,
 * así que dos invitados sueltos salen en DOS parejas mixtas. Que jueguen juntos
 * es una pareja fija, como los defensores, no un efecto automático — y sin el
 * lock `assertPointsCoverMatchday` rebota la fecha, porque quedarían más
 * parejas del torneo que valores de puntos.
 *
 * Suman dos, así que no cambian la paridad: el invitado suelto que aparece
 * cuando el plantel da impar sigue siendo cosa de `syncGuestSeat`.
 */
export async function addGuestPair(
  seasonId: string,
  matchdayId: string,
  matchdayNumber: number,
): Promise<WriteResult> {
  return inDraft(seasonId, matchdayId, matchdayNumber, async (supabase) => {
    await clearPairs(supabase, matchdayId)
    const one = await addGuest(supabase, matchdayId, { displayName: '' })
    const two = await addGuest(supabase, matchdayId, { displayName: '' })
    await lockPair(supabase, matchdayId, one, two)
    await syncGuestSeat(supabase, matchdayId)
  })
}

/**
 * Suma un invitado suelto: un asiento más que juega con alguien del torneo, y
 * ese compañero sí cobra (spec 2.6). No viene trabado con nadie al crearse, a
 * diferencia de la pareja invitada, que se traba consigo misma.
 *
 * A cualquiera de ellos lo empareja el sorteo si el admin no le elige
 * compañero, y el sorteo los SEPARA: `orderPool` los manda al fondo del pool y
 * `buildPairs` empareja el fondo con la cabeza, así que cada uno sale con un
 * jugador del torneo distinto. El tope es ése —cuántos jugadores del torneo
 * quedan libres—, y lo pone `assertSquadCoversLooseGuests`; pasado el tope la
 * pantalla apaga "Generar parejas" en vez de dejar que la fecha rebote.
 *
 * Antes sólo podía existir un suelto: el que agrega `syncGuestSeat` cuando el
 * plantel da impar. Este botón es la forma de sumar OTRO a mano — el caso de
 * dos confirmados que se bajan después de armada la fecha por equipos, y cada
 * hueco se tapa con un invitado propio.
 */
export async function addLooseGuest(
  seasonId: string,
  matchdayId: string,
  matchdayNumber: number,
): Promise<WriteResult> {
  return inDraft(seasonId, matchdayId, matchdayNumber, async (supabase) => {
    await addLooseGuestSeat(supabase, matchdayId)
  })
}

/** Saca un invitado suelto. El cuerpo vive en `db/matchday.ts`: cierra con `syncGuestSeat`. */
export async function removeLooseGuest(
  seasonId: string,
  matchdayId: string,
  matchdayNumber: number,
  entryId: string,
): Promise<WriteResult> {
  return inDraft(seasonId, matchdayId, matchdayNumber, async (supabase) => {
    await removeLooseGuestSeat(supabase, matchdayId, entryId)
  })
}

/** Saca la pareja invitada entera. El lock se va solo: `pair_locks` cae en cascada con el asiento. */
export async function removeGuestPair(
  seasonId: string,
  matchdayId: string,
  matchdayNumber: number,
  entryA: string,
  entryB: string,
): Promise<WriteResult> {
  return inDraft(seasonId, matchdayId, matchdayNumber, async (supabase) => {
    await clearPairs(supabase, matchdayId)
    await removeGuest(supabase, entryA)
    await removeGuest(supabase, entryB)
    await syncGuestSeat(supabase, matchdayId)
  })
}

/** Sortea, o vuelve a sortear: `generatePairs` borra las anteriores sola. */
export async function drawPairs(
  seasonId: string,
  matchdayId: string,
  matchdayNumber: number,
): Promise<WriteResult> {
  return inDraft(seasonId, matchdayId, matchdayNumber, async (supabase) => {
    await generatePairs(supabase, matchdayId)
  })
}

/**
 * "Armar equipos" y "Volver a armar" (odd/tasks/equipos.md): `proposeTeams`
 * reemplaza los que hubiera. Cambiar quién viene no los toca —`toggleAttendance`
 * no sabe de equipos—: la pantalla avisa y `open_matchday` no abre hasta que
 * se vuelvan a armar.
 */
export async function proposeTheTeams(
  seasonId: string,
  matchdayId: string,
  matchdayNumber: number,
): Promise<WriteResult> {
  return inDraft(seasonId, matchdayId, matchdayNumber, async (supabase) => {
    await proposeTeams(supabase, matchdayId)
  })
}

/** Tocar a alguien de un equipo lo pasa al otro. */
export async function moveToTheOtherTeam(
  seasonId: string,
  matchdayId: string,
  matchdayNumber: number,
  entryId: string,
): Promise<WriteResult> {
  return inDraft(seasonId, matchdayId, matchdayNumber, async (supabase) => {
    await moveToOtherTeam(supabase, matchdayId, entryId)
  })
}

/** Un invitado con nombre, directo a un equipo: juega pero no suma puntos. */
export async function addGuestToTeam(
  seasonId: string,
  matchdayId: string,
  matchdayNumber: number,
  team: Team,
  displayName: string,
): Promise<WriteResult> {
  return inDraft(seasonId, matchdayId, matchdayNumber, async (supabase) => {
    await addTeamGuest(supabase, matchdayId, team, displayName)
  })
}

/** Saca a un invitado de su equipo y de la fecha. */
export async function removeTheTeamGuest(
  seasonId: string,
  matchdayId: string,
  matchdayNumber: number,
  entryId: string,
): Promise<WriteResult> {
  return inDraft(seasonId, matchdayId, matchdayNumber, async (supabase) => {
    await removeTeamGuest(supabase, matchdayId, entryId)
  })
}

/** `DRAFT → OPEN`. La fecha pasa a estar en juego y esta pantalla cambia de cara. */
export async function confirmMatchday(
  seasonId: string,
  matchdayId: string,
  matchdayNumber: number,
): Promise<WriteResult> {
  return inDraft(seasonId, matchdayId, matchdayNumber, async (supabase) => {
    await openMatchday(supabase, matchdayId)
  })
}

/**
 * El formato elegido en el armado (REQ-D8-1): `matchdayShape` sugiere uno con
 * `suggestFormat`, y esto guarda el que el admin haya tocado — el sugerido u
 * otro. `setMatchdayFormat` (db/matchday.ts) rechaza tocarlo fuera de DRAFT.
 */
export async function changeMatchdayFormat(
  seasonId: string,
  matchdayId: string,
  matchdayNumber: number,
  formato: MatchdayFormatSetting,
): Promise<WriteResult> {
  return inDraft(seasonId, matchdayId, matchdayNumber, async (supabase) => {
    await setMatchdayFormat(supabase, matchdayId, formato)
  })
}

/** A cuánto se juega esta fecha (§7), o `null` para volver al del torneo. `setMatchFormat` rechaza fuera de DRAFT. */
export async function changeMatchFormat(
  seasonId: string,
  matchdayId: string,
  matchdayNumber: number,
  own: MatchFormatOwn | null,
): Promise<WriteResult> {
  return inDraft(seasonId, matchdayId, matchdayNumber, async (supabase) => {
    await setMatchFormat(supabase, matchdayId, own)
  })
}

/**
 * Corrige el día de la fecha.
 *
 * No pasa por `inDraft`: ése siembra asistencias y sólo tiene sentido armando.
 * El día se puede corregir en cualquier estado —es una etiqueta, no entra en
 * ningún cálculo— y hasta ahora no se podía corregir en ninguno: se elegía una
 * sola vez, al abrirla, y quedaba para siempre.
 */
export async function changeMatchdayDate(
  seasonId: string,
  matchdayId: string,
  matchdayNumber: number,
  playedOn: string,
): Promise<WriteResult> {
  try {
    const supabase = await serverClient()
    await setMatchdayDate(supabase, matchdayId, playedOn)
  } catch (error) {
    if (error instanceof EdgeError) return { ok: false, error: error.message }
    throw error
  }

  // La lista de fechas y Mis torneos muestran este día ("próxima fecha"), así
  // que revalidar sólo esta pantalla dejaría el día viejo en las otras dos.
  // `'layout'` cubre la fecha (bajo `[disciplina]/`), la lista y la tabla de
  // la temporada de una vez — `/torneos` es una ruta hermana, aparte.
  revalidatePath(`/torneo/${seasonId}`, 'layout')
  revalidatePath('/torneos')
  return { ok: true }
}

/**
 * Suma un invitado que ya jugó al plantel. No pasa por `inDraft` ni por
 * `onMatchday`: la fecha del invitado está CLOSED —`promote_guest` lo exige
 * del lado de la base— así que no hay asistencias que sembrar ni parejas que
 * rehacer, y un solo `revalidatePath` con `'layout'` alcanza porque el
 * asiento nuevo aparece en tres pantallas a la vez: esta fecha (el invitado
 * sale de la lista), Ajustes › Plantel (que ahora lo tiene) y la tabla de la
 * temporada (que ahora lo cuenta). `onMatchday` revalida esas tres rutas una
 * por una; acá alcanza con el layout que las contiene a todas.
 */
export async function sumarInvitado(
  seasonId: string,
  entryId: string,
  beforeEntryId: string | null,
): Promise<WriteResult> {
  try {
    const supabase = await serverClient()
    await promoteGuest(supabase, entryId, beforeEntryId)
  } catch (error) {
    if (error instanceof EdgeError) return { ok: false, error: error.message }
    throw error
  }

  revalidatePath(`/torneo/${seasonId}`, 'layout')
  return { ok: true }
}
