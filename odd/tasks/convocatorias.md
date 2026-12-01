# Convocatorias: anotarse a una fecha por link, con cupo

Pieza 1 de 3 del pedido "partidos del grupo" (2: equipos de N; 3: estadísticas por jugador).
Una fecha se puede llenar a mano, como hoy, o con un link donde los del plantel se anotan hasta un cupo; cuando se llena, se avisa al organizador. Rama `feat/convocatorias`.

## Specs

- S1. Pedido textual (L1): "uno de los miembros quiere organizar un partido de algun deporte y que pueda generar un link y tirarlo por el grupo par aque los miembtsos vayan ocupando el cupo, cuando se llena le avisa al organizador que ya esta lleno."
- S2. Pedido textual (L2): "Tipo el admin del grupo quiere oranizar una fecha de padel, en vez de marcar uno x uno quien viene(esta opcion igual me gusta no la scaria), manda el link y pasa lo de los cupos. Pero tambien sirve para otros deportes." Marcar a mano sigue exactamente igual que hoy.
- S3. Encuadre aceptado (L3, "si"): no hay entidad Grupo; el torneo es el contenedor, con su plantel, su link de invitación y sus fechas. Los partidos casuales entre dos quedan afuera: "Si A y B juegan un partido entre ellos, esto se anoa por afuera en su historial, en grupos no tiene que apareceer."
- S4. Diseño aceptado (L4, "dale todo como decis"), tal cual se propuso:
  - Quién se anota: "el link es sólo para los del plantel, y no pide nada más que tocar "Me anoto"." "Si no está en el plantel, no puede anotarse."
  - Quién organiza: "El admin del torneo, como hoy".
  - Modo de la fecha: "Al abrirla: **a mano** (como hoy) o **por link**, indicando el cupo".
  - Cupo: "Tiene que alcanzar el mínimo de jugadores del deporte. Si se juega de a dos, tiene que ser par".
  - El link: "El de invitación del torneo, apuntando a esa fecha. Si alguien no eligió su nombre, lo elige y queda anotado en el mismo paso".
  - Bajarse: "Cualquiera se puede bajar mientras la fecha está en armado, y su lugar se libera".
  - Cuando se llena: "Ya no se puede anotar nadie más. El admin sí puede seguir tocando la lista a mano".
  - Cierre: "Cuando el admin arma la fecha ya nadie puede anotarse ni bajarse. Eso ya lo controla la base de datos hoy".
  - El último lugar: "Lo resuelve la base con la fila de la fecha bloqueada. Si dos tocan a la vez, entra uno solo".
  - Aviso al organizador: "Un cartel de "Completa" en la app, y además una notificación al celular".
- S5. Fuera de esta pieza (aceptado en L4): "**Lista de espera.** Si alguien se baja, el lugar se libera, pero no se le avisa a nadie." "**Que un miembro anote a un invitado.** Hoy los invitados los agrega el admin, y así sigue."
- S6. Notificación (aceptado en L4): "La notificación al celular va como último paso, separado, para que la puedas cortar." Usa la librería `web-push` y un par de claves en Vercel; en iPhone sólo anda con la app agregada a la pantalla de inicio. "Si en algún momento no convence, queda el cartel de "Completa" en la app y la pieza igual funciona."

## Decisiones del orquestador (para que el usuario corrija si no le cierran)

- Modelo: una columna, `matchdays.signup_cap int null`. `null` es "a mano": todo igual que hoy, sin fila de asistencia es "viene". Con número es "por link": sin fila es "no viene", y viene quien tiene fila `PLAYING`.
- `seedAttendances` no hace nada en una fecha por link (si sembrara, la fecha se llenaría sola apenas el admin toca algo).
- El modo se elige al abrir la fecha y no cambia después; para cambiarlo, se borra la fecha y se abre de nuevo. El cupo sí se cambia mientras la fecha está en armado, pero no por debajo de los ya anotados: "Ya hay N anotados."
- Vale para las fechas regulares, de partidos y de bowling. El Masters no tiene asistencia: no aplica.
- Cupo válido: al menos el piso de la disciplina (`minSquadFor` del tamaño de lado), par si los lados son de 2, y como mucho 64 (techo de cordura en el CHECK).
- `set_my_attendance` en una fecha por link: `PLAYING` sólo si queda lugar, contado con la fila de la fecha bloqueada (`for update`); si no, "La fecha está completa." Bajarse (`ABSENT`) siempre se puede mientras está en armado. A quien no juega esa disciplina le dice "No jugás este deporte en este torneo." en vez del error de clave foránea. En una fecha a mano, sigue igual que hoy.
- Las marcas del admin (`setAttendance`) no miran el cupo.
- El link es `/unirse/<token>?fecha=<matchdayId>`. Si la fecha no es de ese torneo, se ignora y el link se porta como el de invitación de siempre. Con asiento ya elegido, va a la fecha. Sin asiento, elige su nombre y en el mismo paso queda anotado si hay lugar; cae en la fecha. Sin sesión, pasa por registro o login y vuelve al mismo link, con `?fecha=`.
- Textos:
  - "Abrir fecha": "Quién viene", con "A mano" y "Por link"; con "Por link", un stepper "Cupo".
  - Armado del admin, por link: "Anotados", "7 de 10" con cuadraditos; "Compartir link para anotarse" (menú del sistema, o copiar, como `CopiarLink`), con el texto "Anotate para la fecha 5 de Fútbol"; el cupo editable con stepper; lleno: "Completa".
  - Jugador, fecha por link en armado: la lista "Anotados" con "7 de 10" y los nombres; botón "Me anoto" o "Me bajo"; lleno y sin lugar: "Completa" y "Ya no quedan lugares."; si lo rechaza la base: "La fecha está completa."
  - Lista de fechas: en vez de "Armando", "Anotados 7 de 10" o "Completa".
  - Inicio: "7 de 10 anotados" y "Faltan 3" o "Completa"; los cuadraditos son el cupo.
  - Notificación: título "Fecha 5 completa", cuerpo "Se anotaron los 10 de Fútbol en <torneo>." Tocarla abre la fecha.
  - Botón de la notificación, en el armado por link: "Avisame cuando se llene"; ya suscripto: "Te aviso cuando se llene". No aparece donde el navegador no soporta notificaciones ni sin claves configuradas.
- La notificación sale una sola vez por fecha (`matchdays.full_notified_at`), la primera vez que se llena. La recibe el admin del torneo, en todos los dispositivos donde la activó. La manda la server action de quien completó el cupo; si el envío falla, la anotación igual queda.
- Una migración por función (`db/migrations.unit.test.ts`), numeradas desde la 0128.

## Tasks

- [x] T1 · S2, S4 · worker · Base y dominio: `signup_cap` (migración + CHECK), restatement de `set_my_attendance` (cupo con lock, mensaje de disciplina), `seedAttendances` sin efecto por link, `createMatchday` con cupo, `setSignupCap`, validación pura del cupo en `core/`, lectura de anotados y cupo; tests de base, incluida la carrera por el último lugar. Riesgo: concurrencia y permisos. Commit: d3b40f8
- [x] T2 · S2, S4 · worker · Admin: "Abrir fecha" con modo y cupo; armado (parejas y bowling) con la tarjeta de anotados, compartir link, editar cupo y "Completa"; la lista de asientos con la semántica por link. Commit: 72d8109
- [x] T3 · S1, S4 · worker · Jugador: tarjeta para anotarse en la fecha ("Me anoto", "Me bajo", "Completa"); `/unirse/<token>?fecha=` (elegir nombre y anotarse en un paso); lista de fechas e Inicio con anotados y cupo. Commit: 1bc6499
- [x] T4 · S1, S6 · worker · Notificación: `push_subscriptions` con RLS, `take_full_notice`, `sw.js` (push y click), botón "Avisame cuando se llene", envío con `web-push`, variables y `docs/despliegue.md`. Riesgo: dependencia nueva y permisos. Commit: 7e8f341 (y el timeout en ccb725e). `.env.example` lo actualizó el usuario: 66d154d.
- [x] T5 · S1–S6 · verify · Verificación independiente (concurrencia, permisos, dependencia): typecheck, unit, base, build y recorrida en el navegador. Veredicto: S1–S6 cumplidos en código y base; recorrida en el navegador y aviso en un celular real sin hacer (ver L9).

## Log

- L1. Pedido original: "Quiero agregar una nueva funcionalidad pero quiero que vayamos lentos y lo pensemos bien como encarar, es tipo grupos de amigos, entonces se pueden organizar desde ahi, es mas tipo una liga que un torneo, y la idea es que sirva para organizar partidos entre los miembros. Por ejemplo, uno de los miembros quiere organizar un partido de algun deporte y que pueda generar un link y tirarlo por el grupo par aque los miembtsos vayan ocupando el cupo, cuando se llena le avisa al organizador que ya esta lleno. despus pueden llenar los resultados y despende el deporte las metricas que se quieran asi queda todo guardado en el grupo. que pensas? quiero darle una vuelta de rosca y ahcerlo bien"
- L2. "vamos paso a paso. Es que esto de grupos lo veo mas para deportes de varias personas. Tipo si hay un gripo de A,B,..,M . Si A y B juegan un partido entre ellos, esto se anoa por afuera en su historial, en grupos no tiene que apareceer. pensemos bien las entidades y como podemos juntar todo para que tenga sentido estan las 3 formas que existen hoy. y tambien esta lo de torneos multi disciplinas. Capaz no es vrear un grupos, sino que se una forma extra para los torneos. Tipo el admin del grupo quiere oranizar una fecha de padel, en vez de marcar uno x uno quien viene(esta opcion igual me gusta no la scaria), manda el link y pasa lo de los cupos. Pero tambien sirve para otros deportes. Aca esta para el caso principal que pense. Tenes un grupo de amigos que juegan futbol todoas las semanas, 2 equipos de n jugadorees, entonces creas esta entidad o lo que sea en la app, puede ser torneo, hay que verlo. y mandas el link entonces todos se anotona, y despues podes marcar los resultados, si queres otras estadisticas, tipo goles, qcto. entonces te queda todo guardado"
- L3. "si" — a: el torneo como contenedor, sin entidad Grupo, y las tres piezas en orden (link con cupo; equipos de N; estadísticas por jugador).
- L4. "dale todo como decis" — a: sólo los del plantel, el link también deja elegir el nombre, y el resto del diseño de la pieza 1 con las recomendaciones (S4, S5, S6).
- L5. "dale" — autoriza implementar la pieza 1.
- L7. T1: el lock de `set_my_attendance` es `for no key update`, no `for update`: no choca con el `key share` de la FK de `attendances`, y así el admin tildando al mismo jugador que se anota en ese instante no es un deadlock. Tests: `db/convocatorias.db.test.ts` 14/14, `npm run test:db` 846/846, `npm test` 2510/2510, typecheck limpio. Entrega: un commit por tarea (T1 quedó en 604 líneas con tests y este documento, una sola unidad de riesgo alto); si se abre PR, uno por tarea encadenados.
- L8. T4: `web-push@4.0.0` y `@types/web-push@3.6.4`. Se agregó el CHECK `push_subscriptions_endpoint_service` (0130): la tabla acepta inserts directos por la API, y el servidor le hace un POST al `endpoint` cuando una fecha se llena; sólo se aceptan los hosts de Google, Mozilla, Apple y Microsoft (cierra un SSRF). Localmente se borraron las filas de test con `https://push.example/` antes de agregar el CHECK. Tests: `db/push.db.test.ts` + `db/convocatorias.db.test.ts` 25/25, `npm test` 2593/2593, typecheck limpio, `npm run build` sin variables VAPID pasó (worker).
- L9. T5 (gentle-ai-verify): typecheck limpio, `npm test` 2593/2593, `npm run test:db` 857/857, build sin variables VAPID ok. Sin defectos bloqueantes. Arreglado: `sendNotification` con `timeout: 5000` (un servicio colgado dejaba esperando a quien se anotaba). Queda para decidir el usuario: `take_full_notice` le devuelve a quien completa el cupo los dispositivos del admin; sin la clave privada VAPID no sirven para mandar nada, pero un miembro puede marcar la fecha como avisada sin que salga el aviso. Arreglarlo del todo pide `service_role` en Vercel, que hoy la app no usa (comentario `ponytail:` en `db/push.ts`). Sin hacer: recorrida en el navegador (la sesión muere por memoria con Next + Chromium) y el aviso en un celular real.
- L10. "hace tod lo que puedas vos. tene cuidado con los datos de prod" y, ante la pregunta de rutas fuera del repo, "Sí, todo". Producción, 2026-11-30: backup completo en `/home/stefano/backups/padelapp-prod/2026-11-30-193625/`; `db push --linked --dry-run` listó sólo 0128-0132; aplicadas; el segundo dump dio los datos idénticos salvo las columnas nuevas de `matchdays` (nulas) y `push_subscriptions` vacía. Claves VAPID en `/home/stefano/backups/padelapp-prod/vapid-2026-11-30.env` (0600); cargarlas en Vercel queda del usuario (no hay CLI ni acceso a ese scope).
- L11. "listo": el usuario cargó las variables VAPID en Vercel y pusheó `.env.example` (66d154d). CI de 66d154d en verde y Vercel "Deployment has completed" (2026-12-01). Falta sólo probarlo en un celular.
- L6. Hallazgo: `set_my_attendance` (0007, restatement en 0024) y `setMyAttendance` (`db/matchday.ts:575`) ya existen, pero ninguna pantalla los usa. La asistencia de hoy es "sin fila = viene" (`seedAttendances`, `db/matchday.ts:605`; `squadSeats` en `fechas/[n]/page.tsx`; `estadoDe` en `app/torneos/page.tsx`).
