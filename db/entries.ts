/**
 * El plantel, desde Ajustes: agregar, renombrar, sacar y desvincular asientos.
 *
 * Ninguna de estas funciones toca `config.squadSize` ni `config.points`. Eso se
 * edita en la sección Formato, y mientras las dos cosas no coincidan la pantalla
 * lo dice llamando a `validateConfig` con la cantidad real de asientos. Ajustar
 * la config desde acá dejaría una config inválida a mitad de camino, que es lo
 * que `assertValidConfig` existe para impedir.
 *
 * La guardia real depende del verbo, y desde 0086 ya no es una sola:
 *
 *   - `update` (`renameSeat`, `unlinkSeat`) sigue apoyado en RLS:
 *     `entries_write` (0002_rls.sql) pide `is_season_admin(season_id)`.
 *   - `insert` (`addSquadSeat` → `add_squad_seat`, 0013) y `delete`
 *     (`removeSeat` → `remove_squad_seat`, 0086) NO pasan por RLS: las dos
 *     funciones son `security definer`, así que RLS no las filtra y el guard
 *     es el `is_season_admin` explícito de cada una. Por eso avisan con un
 *     `raise` en castellano y no con `count: 'exact'`.
 */
import type { Client } from './client'
import { EdgeError, writeErrorMessage } from './errors'

/**
 * Agrega un asiento al plantel. `beforeEntryId` es "antes de este asiento": el
 * default `null` agrega al final, y el RESULTADO es el mismo de siempre para
 * quien ignora el selector nuevo. El camino no: la autorización se mudó de RLS
 * al `is_season_admin` explícito de la función (que corre `security definer`),
 * los viajes a la base pasaron de dos a uno, y por eso mismo los mensajes de
 * error cambian — una denegación que antes leía "No se pudo agregar el
 * jugador: new row violates row-level security policy…" ahora es "Sólo quien
 * organiza la temporada puede agregar un asiento."
 *
 * No es una posición numérica: `removeSeat` deja huecos en `seed_position` a
 * propósito, así que "posición 3" es ambigua y queda vieja apenas alguien más
 * entra o sale. "Antes de Juan" no.
 *
 * Elegir el lugar y correr la cola son dos pasos que tienen que viajar juntos
 * en UNA transacción, y el cliente de Supabase no tiene eso — por eso los dos
 * pasos viven en `add_squad_seat` (0013_squad_seat_position.sql) y acá queda
 * una sola llamada.
 */
export async function addSquadSeat(
  supabase: Client,
  seasonId: string,
  displayName: string,
  beforeEntryId: string | null = null,
): Promise<string> {
  const name = displayName.trim()
  if (name.length === 0) throw new EdgeError('El asiento necesita un nombre.')

  const { data, error } = await supabase.rpc('add_squad_seat', {
    p_season: seasonId,
    p_name: name,
    // `p_before` es opcional en el tipo generado (tiene default en SQL), no
    // nullable: `undefined` omite la clave y deja que el default de la
    // función decida, que es exactamente "al final".
    p_before: beforeEntryId ?? undefined,
  })
  // El mensaje pasa DERECHO, sin prefijo, igual que el resto de las llamadas a
  // RPC (`claim_seat` acá abajo, todo `db/matchday.ts`): los `raise` de
  // `add_squad_seat` ya están escritos en castellano y para que los lea el
  // admin. Prefijarlos daba "No se pudo agregar el jugador: Ese jugador no
  // está en el plantel." — dos oraciones peleadas — y, cuando el error no era
  // uno de los nuestros, pegaba el inglés crudo de Postgres atrás de una
  // frase en castellano.
  if (error !== null) throw new EdgeError(writeErrorMessage(error))
  // `data === null` con `error === null` no debería pasar —la función devuelve
  // el uuid del asiento— pero interpolarlo daba literalmente "undefined".
  if (data === null) throw new EdgeError('No se pudo agregar el jugador.')
  return data
}

/**
 * Promueve al invitado que ya jugó a un asiento del plantel, sin recalcular
 * nada: si su pareja de esa fecha tiene un award congelado, se lo copia
 * entero; si no —pareja toda invitada, o nunca quedó en ninguna pareja—, no
 * se inventa ni se saltea nada más que eso.
 *
 * `beforeEntryId` es el mismo mecanismo de posicionamiento que
 * `addSquadSeat`: "antes de este asiento", default `null` = al final. Los dos
 * pasos —trabar la fecha CLOSED, correr la cola si hace falta, y sólo
 * entonces copiar el award— tienen que viajar en UNA transacción, y por eso
 * viven en `promote_guest` (0014_promote_guest.sql) y acá queda una sola
 * llamada.
 */
export async function promoteGuest(
  supabase: Client,
  entryId: string,
  beforeEntryId: string | null = null,
): Promise<void> {
  const { error } = await supabase.rpc('promote_guest', {
    p_entry: entryId,
    // Mismo motivo que en `addSquadSeat`: `p_before` es opcional en el tipo
    // generado (tiene default en SQL), no nullable — `undefined` omite la
    // clave y deja que el default de la función decida.
    p_before: beforeEntryId ?? undefined,
  })
  // Sin prefijo, igual que `addSquadSeat` y el resto de las llamadas a RPC de
  // este archivo: los `raise` de `promote_guest` ya están en castellano y
  // pensados para que los lea el admin.
  if (error !== null) throw new EdgeError(writeErrorMessage(error))
}

/**
 * Reclama un asiento para quien llama, desde adentro del torneo.
 *
 * Es el mismo `claim_seat` que usa Unirse y no un update propio: ahí vive la
 * atomicidad (el `player_id is null` adentro del where), la regla de un asiento
 * por persona y los mensajes. Un update desde acá sería una segunda forma de
 * reclamar, y la que no se probó es la que se rompe.
 *
 * Existe porque el que crea el torneo no pasa por Unirse: no tiene por qué
 * pegarse su propio link de invitación para jugar el torneo que armó.
 */
export async function claimOwnSeat(supabase: Client, entryId: string): Promise<void> {
  // S8: ya no lee `invite_token` (revocado, 0104) para reusar `claim_seat`.
  // `claim_creator_seat` (0102/0106) es el mismo reclamo del admin sin token,
  // con el mismo guard "ya tenés un lugar en este torneo".
  const { error } = await supabase.rpc('claim_creator_seat', { p_entry: entryId })
  if (error !== null) throw new EdgeError(writeErrorMessage(error))
}

/** Cambia el nombre del asiento. No toca `player_id`: renombrar no desvincula. */
/**
 * Cambia el nombre de un asiento.
 *
 * `count: 'exact'` por el mismo motivo que `setMatchdayDate` (W49):
 * un update que no toca ninguna fila NO es un error
 * en PostgREST. Estas escrituras se apoyan en RLS y no chequean admin por su
 * cuenta, así que a un participante que no organiza le decían que guardó y al
 * recargar volvía el valor viejo. La ronda 15 lo midió con un participante
 * real en las cuatro.
 */
export async function renameSeat(
  supabase: Client,
  entryId: string,
  displayName: string,
): Promise<void> {
  const name = displayName.trim()
  if (name.length === 0) throw new EdgeError('El asiento necesita un nombre.')

  const { error, count } = await supabase
    .from('entries')
    .update({ display_name: name }, { count: 'exact' })
    .eq('id', entryId)
  if (error !== null) throw new EdgeError(`No se pudo cambiar el nombre: ${error.message}`)
  if (count === 0) {
    throw new EdgeError('No se pudo cambiar el nombre: sólo puede hacerlo quien organiza.')
  }
}

/**
 * Suelta el asiento de quien lo reclamó, dejándolo libre para otro. El nombre
 * se queda.
 *
 * `count: 'exact'` por el mismo motivo que `setMatchdayDate` (W49):
 * un update que no toca ninguna fila NO es un error
 * en PostgREST. Estas escrituras se apoyan en RLS y no chequean admin por su
 * cuenta, así que a un participante que no organiza le decían que guardó y al
 * recargar volvía el valor viejo. La ronda 15 lo midió con un participante
 * real en las cuatro.
 */
export async function unlinkSeat(supabase: Client, entryId: string): Promise<void> {
  // S1 (security-hardening): `authenticated` ya no escribe `player_id` directo —
  // el soltado va por `unlink_seat` (security definer, 0101), que además valida
  // que sea el admin y un asiento SQUAD.
  const { error } = await supabase.rpc('unlink_seat', { p_entry: entryId })
  if (error !== null) throw new EdgeError(error.message)
}

/**
 * Saca un asiento del plantel.
 *
 * Falla —y tiene que fallar— cuando el asiento ya jugó: `pairs` y `awards`
 * referencian `entries` con `on delete no action` (0001_schema.sql) justamente
 * para que dar de baja a alguien no borre las fechas que ya se jugaron. El
 * 23503 se traduce; no se borra en cascada y no se inventa un borrado lógico.
 *
 * El hueco que queda en `seed_position` no molesta: `squadSeedOrder` ordena por
 * esa columna y el índice pide único, no consecutivo. Renumerar sería reescribir
 * el orden de desempate inicial de todos los demás por sacar a uno.
 *
 * **Toma el advisory lock por temporada**, y por eso es una RPC y no un
 * `delete` directo. Era el último escritor del plantel que no coordinaba con
 * nada: la cascada de su `delete` (`entries` → `discipline_entries` y
 * `entries` → `season_seed_order`, las dos `on delete cascade`) se cruzaba
 * con los locks que `shift_seeds_up` (0023) y `shift_season_seeds_up` (0080)
 * ya tenían tomados sobre otras filas de esas mismas tablas, y las dos
 * transacciones se esperaban en círculo.
 *
 * Medido con dos sesiones psql y barrera de arranque
 * (`npm run test:deadlock`), y leelo con cuidado porque las dos filas NO
 * dicen lo mismo:
 *
 *   `add_squad_seat(p_before)` ‖ delete crudo ..... 60/60 deadlock
 *   `add_squad_seat(p_before)` ‖ esta función ..... 0/60   ← cerrado
 *   `shift_seeds_up` suelta    ‖ delete crudo ..... 60/60 deadlock
 *   `shift_seeds_up` suelta    ‖ esta función ..... 60/60  ← SIGUE IGUAL
 *
 * La segunda carrera no se cierra y no se puede cerrar desde acá: el advisory
 * serializa sólo a quien lo PIDE, y `shift_seeds_up` llamada suelta no lo
 * pide. No es alcanzable desde la app —su ACL es `postgres=X/postgres`, y sus
 * dos únicos callers (`add_squad_seat`, `promote_guest`) toman el advisory
 * antes de llamarla—, así que es una llamada que ningún cliente puede hacer.
 * Por eso ese par vive en la batería como CTRL-POS: es el control que prueba
 * que el harness todavía sabe encontrar un deadlock. Si alguna vez se expone
 * un camino que corra el orden de seeds sin tomar el advisory (una pantalla
 * de "reordenar plantel", por ejemplo), esa fila deja de ser un control y
 * pasa a ser un bug.
 *
 * El cliente de Supabase no puede tomar un advisory lock —no tiene
 * transacciones—, así que el lock y el delete viajan juntos en la función,
 * igual que en `addSquadSeat`.
 *
 * La autorización se mudó de RLS al `is_season_admin` explícito de la
 * función, mismo camino que `addSquadSeat`. Eso cambia un mensaje y arregla
 * un silencio: un delete que RLS filtraba NO es un error en PostgREST, así
 * que a quien no organiza se le decía que sacó al jugador mientras el plantel
 * seguía intacto. Ahora rebota.
 */
/** Si el asiento está en un equipo de alguna fecha por equipos todavía en armado. Ante la duda, `false`: queda el mensaje de siempre. */
async function inDraftTeam(supabase: Client, entryId: string): Promise<boolean> {
  const { data: rows } = await supabase.from('matchday_team_members').select('matchday_id').eq('entry_id', entryId)
  const ids = (rows ?? []).map((row) => row.matchday_id)
  if (ids.length === 0) return false
  const { count } = await supabase
    .from('matchdays')
    .select('id', { count: 'exact', head: true })
    .in('id', ids)
    .eq('status', 'DRAFT')
  return (count ?? 0) > 0
}

export async function removeSeat(supabase: Client, entryId: string): Promise<void> {
  const { error } = await supabase.rpc('remove_squad_seat', { p_entry: entryId })
  if (error === null) return

  // La FK se chequea al final de la sentencia y sale de la función con su
  // SQLSTATE intacto, así que este traductor sigue sirviendo tal cual.
  if (error.code === '23503') {
    // Una fecha por equipos en armado también cuelga del asiento
    // (`matchday_team_members`, 0133), y ahí el jugador todavía no jugó nada:
    // la salida es sacarlo de los equipos, no resignarse a dejarlo.
    if (await inDraftTeam(supabase, entryId)) {
      throw new EdgeError(
        'Este jugador está en un equipo de una fecha en armado: marcalo como que no viene y volvé a armar los equipos antes de sacarlo.',
      )
    }
    throw new EdgeError(
      'Este jugador ya jugó alguna fecha, así que no se puede sacar: sus resultados quedarían colgados. Podés desvincular el reclamo y cambiarle el nombre.',
    )
  }
  // Sin prefijo, igual que `addSquadSeat` y `promoteGuest`: los `raise` de
  // `remove_squad_seat` ya están en castellano y escritos para que los lea el
  // admin.
  throw new EdgeError(writeErrorMessage(error))
}
