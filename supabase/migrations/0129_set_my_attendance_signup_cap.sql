-- Convocatorias (odd/tasks/convocatorias.md, T1): restatement de
-- `set_my_attendance` (última versión: 0024_attendances_discipline_fk.sql).
--
-- Dos cambios, el resto igual a 0024:
--
-- 1. Fecha por link (`signup_cap` no nulo, 0128): anotarse (`PLAYING`) sólo si
--    queda lugar. La fila de la fecha se lee `for no key update`, así que dos
--    que tocan "Me anoto" a la vez por el último lugar se encolan y entra uno
--    solo; el otro cuenta de nuevo y recibe "La fecha está completa.".
--    `no key` y no `for update`: no choca con el `key share` que toma la FK
--    de cada insert que cuelga de la fecha (la tilde del admin en
--    `attendances`, las parejas). Con `for update`, el admin tildando al mismo
--    jugador que se anota en ese instante era un deadlock. Quien
--    ya está `PLAYING` y lo reenvía no ocupa otro lugar. Bajarse (`ABSENT`)
--    se puede siempre mientras la fecha está en armado.
-- 2. A quien no juega la disciplina de la fecha le dice eso, en vez del error
--    de la FK `attendances_entry_discipline` (0024). Vale también a mano.
--
-- En una fecha a mano (`signup_cap` nulo) no hay cupo: se comporta como 0024.
create or replace function public.set_my_attendance(p_matchday uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_season     uuid;
  v_discipline uuid;
  v_status     text;
  v_cap        int;
  v_entry      uuid;
  v_playing    int;
begin
  if p_status not in ('PLAYING', 'ABSENT') then
    raise exception 'El presentismo sólo puede ser PLAYING o ABSENT.';
  end if;

  select season_id, discipline_id, status, signup_cap
    into v_season, v_discipline, v_status, v_cap
    from public.matchdays where id = p_matchday
    for no key update;
  if v_season is null then
    raise exception 'La fecha no existe.';
  end if;

  if v_status <> 'DRAFT' then
    raise exception 'La fecha ya está armada: hablá con quien organiza.';
  end if;

  select e.id into v_entry
    from public.entries e
    join public.players p on p.id = e.player_id
   where e.season_id = v_season
     and e.kind = 'SQUAD'
     and p.user_id = (select auth.uid());

  if v_entry is null then
    raise exception 'No tenés lugar en esta temporada.';
  end if;

  if not exists (
    select 1 from public.discipline_entries
     where discipline_id = v_discipline and entry_id = v_entry
  ) then
    raise exception 'No jugás este deporte en este torneo.';
  end if;

  if v_cap is not null and p_status = 'PLAYING' and not exists (
    select 1 from public.attendances
     where matchday_id = p_matchday and entry_id = v_entry and status = 'PLAYING'
  ) then
    select count(*) into v_playing
      from public.attendances
     where matchday_id = p_matchday and status = 'PLAYING';
    if v_playing >= v_cap then
      raise exception 'La fecha está completa.';
    end if;
  end if;

  insert into public.attendances (matchday_id, entry_id, season_id, discipline_id, status)
  values (p_matchday, v_entry, v_season, v_discipline, p_status)
  on conflict (matchday_id, entry_id) do update set status = excluded.status;
end;
$$;

revoke execute on function public.set_my_attendance(uuid, text) from public, anon;
grant  execute on function public.set_my_attendance(uuid, text) to authenticated;
