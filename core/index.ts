/**
 * The public surface of `core/`.
 *
 * Everything the rest of the app is meant to use goes through here. Importing
 * a deep path like `core/pairing` still works — TypeScript cannot forbid it —
 * but this file is the declared boundary, and anything missing from it is an
 * implementation detail that may change without warning.
 *
 * `core/` is pure: no database, no network, no framework, and no `Date`,
 * `Math.random`, `fetch` or `process` anywhere. Every function takes data and
 * returns data. That is what lets a closed matchday be recomputed months later
 * and come out exactly as it did the night it was played.
 */

// ── The format's fixed limits ────────────────────────────────────────────────
// Not configuration. There is no flat headcount limit any more
// (docs/plan-piso-y-techo-del-plantel.md Task 3 deleted it entirely): what
// is left is the match-count cap per discipline, the pairing engine's CPU
// ceiling, and the Masters' fixed size, whose three rotating matches exist
// because there are exactly four players.
export { MAX_PAIRING_POOL, defaultMaxMatches, maxMatchesOf, MASTERS_SIZE, MASTERS_MATCHES } from './constants'

//── El piso real: la gente que hace falta para que exista UN partido ────────
// Deriva del `sideSize` de la disciplina (docs/tipos-de-torneo.md §3.3) en vez
// de un plano — ver el docblock de `minSquadFor`.
export { minSquadFor } from './constants'

//── El slug de una disciplina en la URL (PR 10, REQ-NR-5) ────────────────────
// Derivado, no persistido: no hay columna `slug`.
export type { SluggableDiscipline } from './discipline-slug'
export { disciplineSlugs, resolveDisciplineBySlug } from './discipline-slug'

// ── Domain types ─────────────────────────────────────────────────────────────
// `EntryId` is a seat in a season, never a player. Matches reference the seat,
// so claiming a profile is one update and the tournament's history is untouched.
export type {
  EntryId,
  DisciplineId,
  MatchFormat,
  SeasonConfig,
  SideSize,
  DisciplineShape,
  Side,
  SetScore,
  Phase,
  MatchdayFormat,
  MatchdayFormatSetting,
  MatchFormatOwn,
  FirstFecha,
  MatchResult,
  SideStanding,
  DayScoring,
  Award,
  AwardLine,
  RankingRow,
  TeamPoints,
} from './types'
// `PHASE_ORDER` sale del barrel para su test estructural
// (`db/match-phase.db.test.ts`): las seis fases están escritas también en el
// `check` de `matches.fase` y en el `array_position` de `matchday_phase`
// (0039_match_phase.sql) — sin un test que las ate, las tres pueden driftear
// en silencio.
export { PHASE_ORDER } from './types'

//── Un lado de 1 o 2 (decisión de producto #5, REQ-D5-1/2) ──────────────────
// `Side` es una unión discriminada: leer `.b` sin angostar `size` a `2` es
// error de compilación. **PR19 borró `Pair`, `sideOf`, `pairOf` y
// `core/pair-compat.ts` enteros**: ya no hay adaptador ni tipo paralelo, y
// `Side` es la única forma de nombrar un lado en todo el repo.
export { single, pair, members, includes, partnerOf, sameSide, sideOfRow } from './side'
export type { Duo } from './side'

// ── Season configuration ─────────────────────────────────────────────────────
// `validateConfig` RETURNS its problems in Spanish, it never throws — so it
// only protects callers who actually read the result. Call it at every edge.
// Skipping it is not merely untidy: `tiebreakSnapshotEvery: 0` makes the
// snapshot chain loop forever.
// `disciplineProfile` es la ÚNICA fuente de "con qué marcador nace una
// disciplina de este tipo": la usan los dos caminos que crean una (el wizard y
// "+ Agregar disciplina" de Ajustes), que antes armaban los dos su config con
// `defaultConfig` y hacían nacer una liga de FIFA siendo pádel con otro nombre.
// `fichaSeed` es la ÚNICA lectura de la ficha de un deporte al crear una disciplina.
export type { DisciplineSeed } from './config'
export { validateConfig, defaultConfig, disciplineProfile, effectiveMatchFormat, fichaSeed, pointsCountError, pointsErrors } from './config'

//── El cupo de una fecha por link (odd/tasks/convocatorias.md) ──────────────
// Lo valida `createMatchday`/`setSignupCap` (db/matchday.ts) y el stepper de
// "Abrir fecha" con la misma función, para que digan lo mismo.
export { MAX_SIGNUP_CAP, defaultSignupCap, signupCapError } from './signup'

// ── Building a matchday ──────────────────────────────────────────────────────
// `buildSides` (PR16, design PUNTO 5) is the Side-native entry point: with
// `sideSize=2` it is `buildPairs`, que desde PR19 ya devuelve `Side[]` solo.
// `buildPairs`/`PairingInput` stay exported for `core/`-internal callers and
// tests (`buildSides` itself, `core/pairing.test.ts`) — N27 (
// ronda 12): `db/matchday.ts` no llama `buildPairs` directo desde PR18a, sólo
// `buildSides`/`type PairingInput`.
export type { PairingInput, SideBuildInput } from './pairing'
export { buildPairs, buildSides } from './pairing'
export { buildFixture } from './fixture'

// ── El contexto que hereda una fecha de las anteriores ───────────────────────
// Quién defiende no se guarda nunca (spec 3.3): se deriva de las dos fechas
// previas, acá adentro y no en la capa de datos.
export type { MatchdayHistory, PreviousContext } from './history'
export { previousContext } from './history'

// ── Scoring a matchday ───────────────────────────────────────────────────────
// `usesSetsDiff` sale a la superficie porque el criterio lo comparten tres
// lugares —la tabla, la frase del desempate de la fecha y la página de Reglas—
// y eran tres copias de `setsToWin > 1`. Arreglar una sola las hacía discrepar.
export { computeStandings, dayScoring, usesSetsDiff } from './standings'
// `tallySets` sale ahora (plan-historial-entre-amigos-2a, tarea 1):
// `db/friends.ts` necesita saber quién ganó un partido desde afuera de
// `core/`, y esa regla ya vivía inline en `computeStandings` — mismo criterio
// que `usesSetsDiff` arriba, se extrae en vez de copiarse.
export { tallySets } from './standings'
export { computeAwards } from './awards'

//── Una fecha por ranking (bowling, S4): sin partidos, puestos compartidos ──
// `db/matchday.ts` (cerrar) y la pantalla de la fecha (la tabla en vivo)
// arman la misma tabla con `rankScores`; el torneo rápido también.
export type { EntryScore, RankingTally } from './ranking-fecha'
export {
  rankScores,
  computeRankingAwards,
  rankingScoreError,
  parseRankingScore,
  rankingTallies,
  MAX_RANKING_SCORE,
} from './ranking-fecha'

//── Una fecha por equipos (odd/tasks/equipos.md): dos equipos, un partido ────
// `db/matchday.ts` arma los equipos con `splitTeams` y cierra con
// `computeTeamAwards`; `close_matchday` (0136) verifica lo mismo en SQL.
export type { Team, Teams, TeamResult, TeamScore } from './teams'
export {
  splitTeams,
  computeTeamAwards,
  teamTallies,
  withPlayedLosses,
  goalTotals,
  playerGoalsCheck,
  teamPointsOf,
  teamPointsErrors,
  teamGoalsError,
  DEFAULT_TEAM_POINTS,
  MAX_TEAM_GOALS,
} from './teams'

//── Formato sugerido y grupos de una fecha (REQ-D8-1, PR21) ─────────────────
// `suggestFormat` es la salida real de W32 (decisión #3863): grupos + llave
// en vez de un techo de jugadores nuevo. `MatchdayFormat` (su tipo de
// retorno, exportado arriba desde `./types`) SALE del barrel recién en esta
// rebanada (C1): `generatePairs` (`db/matchday.ts`) ya lo lee de
// `matchday.formato` para decidir cómo armar — es su primer consumidor real,
// publicarlo deja de ser reflejo. `groupSides` sale con él por el mismo
// motivo: es el helper que `generatePairs` usa para repartir los lados antes
// de llamar `buildFixture` una vez por grupo (hallazgo de diseño de esta
// rebanada, el design PUNTO 7 no lo nombraba). Rebanada C2: `currentPhase`/
// `phaseIsComplete`/`faseForCount`/`knockoutMatchups`/`nextRoundMatchups`/
// `losingMatchup` salen ahora — `advancePhase` (`db/matchday.ts`) es su
// primer consumidor real. Rebanada D1: `knockoutPositions` sale ahora —
// `closeMatchday` (`db/matchday.ts`, `standingsFromBracket`) es su primer
// consumidor de producción real.
// `isUnplayedThirdPlace` sale ahora (refactor sobre PR21 D2, sin cambiar
// comportamiento): la regla vivía repetida en dos call sites de TypeScript
// (`closeMatchday` en db/matchday.ts y `remainingMatches` en
// app/torneo/[id]/[disciplina]/fechas/[n]/page.tsx) — mismo remedio que
// `usesSetsDiff`/`scoreDiffLabel` (design #3801, decisión #12): al aparecer
// la tercera copia de una regla, se extrae. Los dos call sites viven fuera de
// core/, así que hace falta el barrel — no es reflejo.
// `drawIsLegal` sale ahora (C30, verify-report-pr21 #4004 / decisión #4005):
// `db/validate.ts` (setError/matchError, vía `db/matchday.ts`) es su primer
// consumidor de producción real, fuera de core/.
// `matchCountForFormat` sale ahora (W72, verify-report-pr21 #4004): el
// armado (`armado-state.ts`, `matchdayShape`) es su primer consumidor real,
// fuera de core/ — antes prometía el número del round robin incluso con
// grupos ya elegidos.
// `offerableFormats` sale ahora (W75, verify-report-pr21 #4004):
// `SelectorDeFormato` (`armado.tsx`) es su primer consumidor real — antes el
// selector sólo dejaba aceptar o rechazar el único formato sugerido, nunca
// elegir "otro" de verdad (REQ-D8-1).
// `KNOCKOUT_GROUP_COUNTS` sale ahora (W81, verify-report-pr21-cierre #4016):
// la fuente única de qué `groups` sabe armar `knockoutMatchups`, de la que
// `offerableFormats` deriva en vez de repetir `[2, 4]` a mano —
// `db/matchday-format.db.test.ts` es su primer consumidor real fuera de
// core/, el tripwire que la ata al check SQL del catálogo.
// `groupPhaseMatches` sale ahora (W85, verify-report-pre-contract #4026): el
// criterio "sólo GRUPO" vivía repetido en `standingsFromBracket`
// (db/matchday.ts) y `fechas/[n]/page.tsx`, y faltaba en `fechas/page.tsx` —
// el récord del campeón salía distinto en las dos pantallas para la misma
// fecha con llave.
// `resolveFormato` sale ahora (docs/torneos-deportes.md §7): `generatePairs`/
// `openMatchday` (`db/matchday.ts`) y el armado resuelven `AUTO` con ella.
export {
  suggestFormat,
  resolveFormato,
  groupSides,
  currentPhase,
  phaseIsComplete,
  faseForCount,
  knockoutMatchups,
  nextRoundMatchups,
  losingMatchup,
  knockoutPositions,
  isUnplayedThirdPlace,
  groupPhaseMatches,
  drawIsLegal,
  matchCountForFormat,
  offerableFormats,
  formatoOfrecible,
  KNOCKOUT_GROUP_COUNTS,
} from './knockout'

// ── The season ───────────────────────────────────────────────────────────────
export { computeRanking } from './ranking'
export { snapshotForMatchday } from './snapshots'

//── La tabla global (REQ-D9-1/2): suma ponderada de cada disciplina ─────────
export type { DisciplineRanking, GlobalRankingRow } from './global-ranking'
export { computeGlobalRanking } from './global-ranking'

// El estado real de un torneo con más de una disciplina: DERIVADO, nunca
// leído de una sola columna. `seasons.status` sigue en dual-write hasta el
// contract (PR 27).
export type { SeasonStatus } from './season'
export { seasonStatusOf } from './season'

// ── The Masters ──────────────────────────────────────────────────────────────
export type { MastersFour } from './masters'
export { mastersQualifiers, mastersFixture, mastersChampion } from './masters'

// ── The rules page ───────────────────────────────────────────────────────────
// Generated from the config, so it can never disagree with what the app does.
export type { RulesSection } from './narrate'
// `formatLabel` NO sale del barrel (S77): narra UNA disciplina, y quedó sin un
// solo consumidor de `app/` cuando las tres pantallas pasaron a `formatsLabel`
// al cerrar W64. Publicarla es dejar abierta la puerta por la que se entra a
// narrar un torneo de dos formatos con uno solo — que es literalmente lo que
// fue W64. Sigue exportada de `./narrate`, para su test y para `formatsLabel`,
// que es su único llamador.
export { formatsLabel, narrateRules, scoreDiffLabel } from './narrate'
// `thirdPlaceNote` (decisión #3990, PR21 D2): la fecha de la [id]/[disciplina]/
// fechas/[n]/page.tsx CERRADA es su primer consumidor real.
export { thirdPlaceNote } from './narrate'
// `bracketOrderNote` (W70, verify-report-pr21 #4004): mismo primer
// consumidor que `thirdPlaceNote`, la fecha CERRADA de la llave — cuenta por
// qué el orden no lo explican `PG` ni la diferencia de games cuando el pie de
// siempre (`tiebreakNote`) se apaga por `orderMoved`.
export { bracketOrderNote } from './narrate'

//── El reglamento en criollo de UNA disciplina (docs/torneos-deportes.md §6) ──
// Una sola función para el paso 4 del wizard, el "Así queda" de "Personalizar
// reglas" y la página Reglas: nunca dicen cosas distintas.
export type { ReglamentoInput, ReglamentoKey, ReglamentoLine } from './reglamento'
export { reglamento, desempateLine, fichaLine } from './reglamento'

// ── Reading the season back ──────────────────────────────────────────────────
// What the read-only screens need on top of the ranking. All derived, nothing
// stored: recomputing is cheap and deterministic, and a stored position would
// drift the first time somebody reopens a matchday.

// Per PLAYER, not per pair: a champion pair plays exactly two matchdays
// together (spec 2.5), so its streak could only ever be 0 or 1.
export type { Streak } from './streak'
export { titleStreaks } from './streak'

// `movement` is null when there is nothing to compare against and 0 when the
// player did not move. The screen draws those two differently.
export type { RankedRow } from './movement'
export { rankingWithMovement } from './movement'

// Counts only. The percentages are the screen's job, which also keeps the
// divide-by-zero decision out of here.
export type { PlayedMatchday, PartnerRecord, PlayerTally, RivalRecord } from './playerstats'
export { tallyPlayers, partnerRecords, bestPair, rivalRecords } from './playerstats'

// ── Splitting a pool into pairs ──────────────────────────────────────────────
// Dejó de ser interno el día que el torneo rápido (`app/rapido`) necesitó
// sortear parejas sin nada de la temporada alrededor: ni puntos, ni snapshot,
// ni defensores. Antes acá abajo decía "Only buildPairs needs it", y era cierto
// hasta ese día — se exporta en vez de dejar a un consumidor de afuera entrando
// por `@/core/matchings`, que es el límite declarado esquivado en silencio.
//
// CUIDADO al usarla: tira por arriba de MAX_PAIRING_POOL, porque (n-1)!! llega a 654
// millones con veinte jugadores. Quien la llame pone su propio techo antes.
export { allMatchings } from './matchings'

//── El registro de deportes: un deporte es dato, la familia de marcador es la estrategia ──
export type { ScoringFamily, Range, SetsSport, GoalsSport, ResultSport, Sport, SportId, SportIcono, SportTono, TournamentSport, Modality, TournamentFicha } from './sports'
export {
  SPORTS,
  RESULT_FORMAT,
  SPORT_TONOS,
  SPORT_IDS,
  TOURNAMENT_SPORTS,
  MODALITY_ORDER,
  isSportId,
  isTournamentSport,
  sportOf,
  sportLabel,
  sportFamily,
  sportFormatError,
  modalityOf,
  modalityShape,
  modalityLabel,
  sideWords,
  unitOf,
} from './sports'
// Aparte del bloque de arriba: lo trajo bowling (S4), sin tocar la lista del registro.
export { isRankingSport, isTeamsSport, scoreCount } from './sports'

// ── Un sorteo reproducible ───────────────────────────────────────────────────
// Fisher-Yates con el `random` inyectado: `core/` no tiene `Math.random`.
export { shuffled } from './order'

/*
 * Deliberately NOT exported — internal to the modules above:
 *
 *   orderByPoints  (order.ts)      sorts by points with the snapshot as
 *                                  tiebreak. Callers want computeRanking,
 *                                  which returns rows already in order.
 */
