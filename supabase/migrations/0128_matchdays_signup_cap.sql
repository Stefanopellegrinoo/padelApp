-- Convocatorias (odd/tasks/convocatorias.md, T1): una fecha se puede llenar a
-- mano, como siempre, o "por link", donde los del plantel se anotan solos
-- hasta un cupo. El modo vive en una sola columna:
--
--   `null`   = a mano. Todo igual que antes: sin fila de asistencia es "viene".
--   número   = por link, con ese cupo. Sin fila es "no viene"; viene quien
--              tiene fila `PLAYING`.
--
-- El piso por disciplina y la paridad de los lados de a dos los valida la app
-- (`signupCapError`, core/signup.ts): la base no sabe de qué tamaño es un
-- lado sin mirar otra tabla. Acá queda sólo un rango de cordura.
alter table public.matchdays
  add column signup_cap int,
  add constraint matchdays_signup_cap_range check (signup_cap is null or signup_cap between 2 and 64);

-- La escribe quien organiza, al abrir la fecha y al cambiar el cupo, vía RLS
-- (`matchdays_write`) — mismo camino que `formato` (0040) y `match_format` (0096).
grant insert (signup_cap) on public.matchdays to authenticated;
grant update (signup_cap) on public.matchdays to authenticated;
