-- Convocatorias (odd/tasks/convocatorias.md, T4): el aviso de "fecha completa"
-- sale una sola vez por fecha, la primera vez que se llena. Si alguien se baja
-- y otro completa de nuevo, no se vuelve a avisar.
--
-- Sólo la escribe `take_full_notice` (0132), `security definer`: no se le da
-- update de esta columna a nadie.
alter table public.matchdays
  add column full_notified_at timestamptz;
