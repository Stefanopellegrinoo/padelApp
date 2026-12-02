# Equipos: fechas de fútbol y básquet, dos equipos por fecha

Pieza 2 de 3 del pedido "partidos del grupo" (1: convocatorias, ya en producción; 3: estadísticas por jugador).
Una disciplina de fútbol o básquet juega cada fecha en dos equipos que se arman ese día; cada jugador suma para la tabla de la temporada. Rama `feat/equipos`.

## Specs

- S1. Pedido textual (L1): "Tenes un grupo de amigos que juegan futbol todoas las semanas, 2 equipos de n jugadorees, entonces creas esta entidad o lo que sea en la app, puede ser torneo, hay que verlo. y mandas el link entonces todos se anotona, y despues podes marcar los resultados, si queres otras estadisticas, tipo goles, qcto. entonces te queda todo guardado"
- S2. Enfoque aceptado (L3, "si"): una fecha "por equipos", aparte, como el bowling, sin tocar el corazón del torneo (las parejas y los partidos de pádel y FIFA). La tabla de la temporada, que ya es por jugador, se reusa tal cual.
- S3. Diseño aceptado (L3, "si"), tal cual se propuso:
  - Deportes: "Fútbol y básquet pasan a poder jugarse en un torneo".
  - Equipos por fecha: "2 (A y B), un partido".
  - Quién viene: "A mano o por link con cupo (la pieza 1). Cupo sugerido para fútbol: 10".
  - Cómo se arman: "La app propone equipos parejos según la tabla. En la primera fecha, como todavía no hay tabla, los arma al azar. El admin puede pasar jugadores de un equipo al otro".
  - Si son impares: "Un equipo queda con uno más (6 contra 5)".
  - Invitados: "El admin suma invitados para completar. Juegan pero no suman puntos, como en pádel".
  - Resultado: "Los goles de cada equipo; puede haber empate".
  - Puntos: "Por jugador: ganar 3, empatar 1, perder 0 (se puede cambiar en las reglas)".
  - Tabla: "La de la temporada, por jugador, como ya existe".
- S4. Fuera de esta pieza (aceptado en L3): "más de 2 equipos por fecha, equipos fijos todo el año, Masters para fútbol y las estadísticas por jugador (eso es la pieza 3)".

## Decisiones del orquestador (para que el usuario corrija si no le cierran)

- Modelo, con el molde del bowling (`formato.kind = 'RANKING'`, migraciones 0109-0111): un `formato.kind = 'TEAMS'` nuevo, sólo para disciplinas individuales (`pair_size = 1`, como `RANKING`); una tabla `matchday_team_members(matchday_id, entry_id, team 'A'|'B')`, una fila por jugador (N-aria, como `casual_match_players`); y el resultado por equipo en una tabla propia. Nada de `pairs` ni `matches`: una fecha por equipos no tiene parejas ni partidos en esas tablas.
- `open_matchday` y `close_matchday` suman una rama `TEAMS` y no cambian para los otros formatos (restatement de su última versión, una función por migración).
- Abrir una fecha por equipos exige los dos equipos con al menos un jugador, que cada presente del plantel esté en un equipo y que en los equipos no haya nadie que no viene. Los invitados de esa fecha van en un equipo y no cobran.
- Cerrarla exige los goles de los dos equipos. Puntos: cada jugador del plantel del equipo ganador cobra "ganar"; con empate, los de los dos cobran "empatar"; los perdedores, "perder". Un 0 no se guarda (`awards.points > 0`). En básquet no hay empate (`allowsDraw: false`).
- Los tres valores (ganar, empatar, perder) viven en la config de la disciplina, por defecto 3, 1 y 0, y se cambian en "Personalizar reglas". El reglamento los dice con esas palabras.
- Equipos parejos: se ordena a los presentes del plantel por puntos de la temporada y se reparten en serpiente (A, B, B, A, A, B…), así el total de cada equipo queda parecido. Si nadie tiene puntos todavía, el orden es al azar. El azar vive fuera de `core/` (que no usa `Math.random`): `core/` recibe el orden ya mezclado. Los invitados se suman al equipo con menos jugadores. "Volver a armar" propone de nuevo; tocar un jugador lo pasa al otro equipo.
- Cargan el resultado el admin, o cualquiera del torneo si el torneo lo permite (`players_can_score`), igual que los partidos de hoy.
- Fútbol y básquet se crean como deporte del torneo con una sola modalidad, "Equipos que cambian cada fecha", sin Masters, con un plantel sugerido de 10 y el formato de fecha `TEAMS`. El cupo por link, con lados de uno, no pide número par.
- Textos (en las pantallas de la fecha): "Equipo A" y "Equipo B"; "Armar equipos" y "Volver a armar"; el resultado como "A 5 – 3 B"; "Ganó el equipo A" o "Empate". Un equipo con uno más no lleva aviso.
- Quedan sin cubrir, a propósito: el historial entre amigos (cuenta sólo partidos de pádel y de a uno) y el torneo rápido.
- Una migración por función (`db/migrations.unit.test.ts`), numeradas desde la 0133.

## Tasks

- [x] T1 · S2, S3 · worker · Base y dominio: `formato` `TEAMS` en los checks, `matchday_team_members` y el resultado por equipo con RLS, ramas `TEAMS` de `open_matchday` y `close_matchday`, `core/` (equipos parejos en serpiente y puntos ganar/empatar/perder), funciones de `db/` (armar, mover, invitado, cargar resultado, abrir y cerrar) y tests de base. Riesgo: migraciones y funciones `security definer`. Commit: 5d8ccce
- [x] T2 · S3 · worker · Registro y reglas: fútbol y básquet en torneos (ficha con la modalidad de equipos, plantel 10, sin Masters), crear el torneo con ellos, los tres puntos en "Personalizar reglas" y el reglamento. Commit: 8e37690 (el "plantel 10" quedó como cupo sugerido de 10: la ficha no tiene tamaño de plantel; el plantel son los nombres que se cargan).
- [x] T3 · S1, S3 · worker · Pantallas de la fecha: armado con los dos equipos (proponer, mover, invitados), carga del resultado, fecha cerrada, lista de fechas, Inicio, y que la tabla, el jugador y las estadísticas no se rompan con fechas por equipos. Commit: 43d0f34
- [x] T4 · S1–S4 · verify · Verificación independiente (migraciones y funciones `security definer`): typecheck, unit, base y build. Veredicto: S1–S4 cumplidos, sin defectos bloqueantes; recorrida en el navegador sin hacer (ver L7).

## Log

- L1. Pedido original de la pieza (del mensaje del 2026-11-30): "Tenes un grupo de amigos que juegan futbol todoas las semanas, 2 equipos de n jugadorees, entonces creas esta entidad o lo que sea en la app, puede ser torneo, hay que verlo. y mandas el link entonces todos se anotona, y despues podes marcar los resultados, si queres otras estadisticas, tipo goles, qcto. entonces te queda todo guardado"
- L2. "dale" — arrancar la pieza 2.
- L3. "si" — a la propuesta: fecha por equipos aparte, como el bowling, y la tabla de diseño de S3 y S4.
- L8. "dale" — a subirla a producción con el mismo procedimiento. 2026-12-01: backup completo en `/home/stefano/backups/padelapp-prod/2026-12-01-230954/`; `db push --linked --dry-run` listó sólo 0133-0136; aplicadas; el segundo dump dio los datos idénticos salvo `matchday_team_members` y `matchday_team_scores`, nuevas y vacías. Después, merge a `main` y push.
- L7. T4 (gentle-ai-verify): typecheck limpio, `npm test` 2697/2697, `npm run test:db` 888/888, build ok. 0135 y 0136 son idénticas a 0110 y 0111 salvo la rama `TEAMS`; RLS y grants como `matchday_scores`; los caminos de parejas (`generatePairs`, `setMatchdayFormat`, Masters, `promote_guest`, `remove_squad_seat`) rechazan una fecha por equipos sin romper datos. Arreglado: sacar del plantel a alguien que está en un equipo de una fecha en armado decía "ya jugó alguna fecha"; ahora dice "Este jugador está en un equipo de una fecha en armado: marcalo como que no viene y volvé a armar los equipos antes de sacarlo." (`db/entries.ts`). Se sumaron tres tests a `db/teams.db.test.ts` (award repetido, sacar un asiento en un equipo en armado, reabrir y volver a cerrar). Notas sin acción: Estadísticas muestra "Racha más larga" para equipos; `promote_guest` de un invitado de equipos en una fecha cerrada habla de "pareja". Sin hacer: recorrida en el navegador.
- L6. T2 (8e37690) y T3 (43d0f34) hechos. `npm test` 2697/2697, typecheck limpio, build ok, `db/teams.db.test.ts` 30/30. Notas: el botón dice "Abrir la fecha" como en bowling; sin imagen para compartir en fechas por equipos; en básquet un empate lo rechaza la base con "Esta fecha no admite empate." y se ve en línea, y la página del jugador muestra "Empatados" siempre en 0. La tabla de la temporada no cambió: sólo lee `awards`.
- L5. T1 hecho. Migraciones 0133 (checks de `formato` con `TEAMS` sólo con `pair_size = 1`, `matchday_team_members` con RLS: leen los participantes, escribe el admin sólo en armado), 0134 (`matchday_team_scores`, goles 0..999, RLS como `matchday_scores`), 0135 (`open_matchday` con la rama `TEAMS`) y 0136 (`close_matchday` con la rama `TEAMS`, que verifica cada punto contra el resultado). `core/teams.ts`: `splitTeams`, `computeTeamAwards`, `teamPointsOf` (`SeasonConfig.teamPoints`, 3/1/0 por defecto, ganar >= empatar >= perder). `db/`: `proposeTeams`, `moveToOtherTeam`, `addTeamGuest`, `removeTeamGuest`, `saveTeamScore`, `matchdayTeamsOf`, `matchdayTeamScoreOf`, y las ramas `TEAMS` de `openMatchday`/`closeMatchday`. Tests: `db/teams.db.test.ts` 28/28, `npm run test:db` 885/885, `npm test` 2609/2609, typecheck limpio. Para T2: falta `{ kind: 'TEAMS' }` en la unión `MatchdayFormat` (`core/types.ts`); sumarlo rompe `app/deporte/personalizar-reglas-state.ts:36`, `app/format.ts:81`, `core/knockout.ts:506` y `core/reglamento.ts:105`, que hay que arreglar en el mismo cambio. Cambiar la asistencia después de armar los equipos no los borra: `open_matchday` rechaza hasta que se vuelvan a armar.
- L4. Mapa (gentle-ai-explore): `Side` y `pairs` fijan lados de 1 o 2 en el tipo, en `pairs_side_shape` y en las FKs compuestas (`0028`), y `promote_guest` tiene unas 11 versiones que copian al compañero; abrir eso es la "cirugía de 484 lugares" de `docs/hacia-una-app-de-torneos.md`. `computeAwards` paga por puesto a cada miembro del lado y `computeRanking` es por jugador. El bowling se enchufó en cuatro puntos (checks de `formato`, tabla propia con RLS, ramas en `open_matchday` y `close_matchday`) con 57 archivos y unas 3.600 líneas (98cc11b).
