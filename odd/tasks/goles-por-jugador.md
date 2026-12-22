# Goles por jugador: quién hizo cuántos en una fecha por equipos

Pieza 3 de 3 del pedido "partidos del grupo" (1: convocatorias; 2: equipos, `odd/tasks/equipos.md`; las dos en producción).
En una fecha de fútbol o básquet se puede anotar, opcional, cuántos goles (o puntos) hizo cada jugador. Rama `feat/goles-por-jugador`.

## Specs

- S1. Pedido textual (L1): "despues podes marcar los resultados, si queres otras estadisticas, tipo goles, qcto. entonces te queda todo guardado". Es opcional: una fecha se carga y se cierra igual sin goles por jugador.
- S2. Qué se anota (L3): "Sólo goles / puntos": "Goles en fútbol y puntos en básquet. Lo más rápido de cargar; después se pueden sumar otras."
- S3. Quién carga (L3): "Igual que el resultado": "El organizador, o también los jugadores si el torneo ya les permite cargar resultados."
- S4. Si no coincide (L3), ante "Si el equipo A hizo 5 goles y los de sus jugadores suman 4": "Avisa y deja guardar": "Sirve para goles en contra o cuando nadie se acuerda. No deja anotar más goles que los del equipo."

## Decisiones del orquestador (para que el usuario corrija si no le cierran)

- Modelo: tabla nueva `matchday_player_goals(matchday_id, entry_id, season_id, goals)`, una fila por jugador con al menos 1; un 0 no se guarda. FK compuesta a `matchday_team_members` con `on delete cascade`: si se vuelven a armar los equipos, los goles se van con ellos. No se toca `awards`, `open_matchday` ni `close_matchday`: los goles no dan puntos de la tabla.
- Permisos: el espejo de `matchday_team_scores` (0134): lee el participante; escribe el admin, o un participante con `players_can_score`; sólo con la fecha por equipos EN JUEGO. Cerrada, para corregir hay que reabrir, igual que el resultado.
- El tope de S4 vale en la base y no sólo en la pantalla, también con dos personas cargando a la vez: los goles de los jugadores de un equipo nunca superan los del equipo, ni al guardar goles ni al bajar el resultado después. Se guardan todos juntos y de forma atómica (todo o nada).
- Hace falta el resultado cargado para anotar goles. Con 0 a 0 no hay tarjeta: no hay nada que repartir.
- Los invitados pueden tener goles: cuentan para el tope del equipo y se ven en la fecha, pero no entran en las estadísticas de la temporada.
- Pantalla de la fecha en juego: debajo del resultado ya guardado, una tarjeta "¿Quién hizo los goles?" ("¿Quién hizo los puntos?" en básquet), con "Opcional", los jugadores por equipo y un `Stepper` por jugador en fútbol; en básquet, donde van de a decenas, un campo numérico. Botón "Guardar goles" / "Guardar puntos". Si faltan: "Falta anotar 1 gol del equipo A." / "Faltan anotar 2 goles del equipo A.", sin impedir guardar. Sin nada anotado no avisa: es opcional. Si se pasa: "El equipo A hizo 5 goles: no puede haber más." y no guarda.
- Bajar el resultado por debajo de lo anotado: "Los goles anotados del equipo A suman 5. Corregilos antes de bajar el resultado." (en básquet, "puntos").
- Fecha en juego y cerrada: cada jugador con goles lo dice al lado de su nombre ("2 goles", "1 gol"; "12 puntos", "1 punto").
- Temporada, sólo fechas cerradas: en Stats General la sección "Goleadores" (básquet: "Más puntos"), de mayor a menor, sin quien tiene 0, y sin sección si nadie tiene; en Mías y en la página del jugador, un dato "Goles" ("Puntos anotados" en básquet, para no confundirlo con los puntos de la tabla).
- Migraciones desde la 0137, una función por migración (`db/migrations.unit.test.ts`), aditivas.
- Fuera de esta pieza: asistencias, figura de la fecha, tarjetas, bowling y demás deportes.

## Tasks

- [x] T1 · S1-S4 · worker · Base y dominio: tabla, RLS, guardado atómico con el tope, guarda al bajar el resultado, tipos, funciones de `core/` y `db/` y tests de base. Riesgo: item 2 (RLS y funciones `security definer`) e item 4 (concurrencia). Commit: 5850261
- [x] T2 · S1-S4 · worker · Pantallas: carga en la fecha, goles junto al nombre, Stats, Mías y página del jugador, y documentación. Commit: 8d1e6fa
- [x] T3 · S1-S4 · verify · Verificación independiente con recorrida en el navegador. Commit: 8feebd7

## Log

- L1. Pedido original (2026-11-30): "Tenes un grupo de amigos que juegan futbol todoas las semanas, 2 equipos de n jugadorees, entonces creas esta entidad o lo que sea en la app, puede ser torneo, hay que verlo. y mandas el link entonces todos se anotona, y despues podes marcar los resultados, si queres otras estadisticas, tipo goles, qcto. entonces te queda todo guardado"
- L2. "dale" (2026-12-22) — a publicar los arreglos de la recorrida y seguir con las estadísticas por jugador.
- L3. Respuestas (2026-12-22): "Sólo goles / puntos (Recomendado)"; "Igual que el resultado (Recomendado)"; "Avisa y deja guardar (Recomendado)".
- L4. T1 (gentle-ai-worker): migraciones 0137 (tabla y RLS), 0138 (el tope, con triggers diferidos y un candado por fecha), 0139 (cambiar de equipo borra los goles de ese jugador; la única `security definer`) y 0140 (`save_player_goals`, invoker). `savePlayerGoals`, `matchdayPlayerGoalsOf`, `closedPlayerGoalsOf`, `goalTotals`, `scoreCount`. Typecheck limpio, `npm test` 2712/2712, `test:db` 907/907. Volver a armar los equipos borra todos los goles. Conocido y sin acción: `close_matchday` no toma el candado, así que un guardado simultáneo al cierre puede confirmar justo después; ni los premios ni el tope cambian.
- L5. T2 (gentle-ai-worker y ajustes del padre): `GolesPorJugador` en la fecha en juego, goles bajo el nombre, "Goleadores"/"Más puntos" en Stats, "Goles"/"Puntos anotados" en Mías y en el perfil. `Stepper` suma un `label` opcional que nombra − y +. Typecheck limpio, `npm test` 2742/2742. Básquet sin recorrer en el navegador todavía.
- L6. T3 (gentle-ai-verify): 71 ataques a la base como usuarios reales, 27 pasos en el navegador (fútbol y básquet, 390 y 320 px) y pádel sin cambios. Permisos: ninguno pasó. Defectos, arreglados con test en rojo primero: (1) mudar una fila del resultado a otra fecha en juego dejaba goles sin resultado: 0138 mira las dos fechas; (2) con el resultado de un solo equipo se podía escribir derecho en la tabla: 0138 exige los dos; (3) el lector de pantalla decía "1 goles" en Goleadores; (4) la tarjeta aparecía con 0 a 0. Aceptado: escribir derecho en la tabla a la vez que `save_player_goals` puede dar un deadlock; Postgres corta a uno, el tope vale igual, y la app no escribe así. Repetidos los ataques: 69 de 71, los dos restantes son ese deadlock.
- L7. Revisión nativa (riesgo y confiabilidad) de main..8feebd7: aprobada, con una observación, corregida: tocar un número mientras se guardaba decía "Guardado" sin haberlo mandado.
- L8. "ok" — a publicarlo (2026-12-22). PR #52 con CI en verde sobre una base limpia (en local, `test:db` 908/909: `rls.db.test.ts` pasa el límite de 8 s porque la base local acumula 216.810 `entries` de tests). Backup en `/home/stefano/backups/padelapp-prod/2026-12-22-175847/`; 0137-0140 aplicadas; el segundo volcado dio los datos idénticos salvo `matchday_player_goals`, nueva y vacía. Después, merge a `main`.
