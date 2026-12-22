-- ── Guardar los goles de una fecha, todos juntos (odd/tasks/goles-por-jugador.md, T1) ──
-- Reemplaza los de la fecha en una transacción: todo o nada. `p_goals` es
-- `{ entry_id: goles }`; un 0 no se guarda. Invoker: escribe con la RLS de 0137
-- y el tope lo exige el trigger de 0138. Los chequeos de acá son para el
-- mensaje, y porque borrar lo que la RLS no deja da cero filas sin error.
create or replace function public.save_player_goals(p_matchday uuid, p_goals jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_season uuid := public.matchday_season(p_matchday);
  v_unit   text;
begin
  if v_season is null or not (
    public.is_season_admin(v_season)
    or (public.is_participant(v_season) and public.players_can_score(v_season))
  ) then
    raise exception 'No podés cargar en esta fecha.';
  end if;

  -- El mismo candado que el trigger del tope (0138), tomado ANTES de tocar
  -- filas: dos que guardan a la vez van de a uno.
  perform pg_advisory_xact_lock(hashtextextended(p_matchday::text, 0));

  if not public.matchday_team_score_is_open(p_matchday) then
    raise exception 'Sólo se anota con una fecha por equipos en juego.';
  end if;
  if (select count(*) from public.matchday_team_scores where matchday_id = p_matchday) < 2 then
    raise exception 'Falta cargar el resultado de los equipos.';
  end if;

  select case d.kind when 'BASQUET' then 'puntos' else 'goles' end into v_unit
    from public.matchdays m
    join public.disciplines d on d.id = m.discipline_id
   where m.id = p_matchday;

  if jsonb_typeof(p_goals) is distinct from 'object' then
    raise exception 'La lista de % llegó mal formada.', v_unit;
  end if;
  if exists (
    select 1 from jsonb_each(p_goals) g
     where jsonb_typeof(g.value) <> 'number' or g.value::text !~ '^[0-9]{1,3}$'
  ) then
    raise exception 'Los % van de 0 a 999, sin decimales.', v_unit;
  end if;
  if exists (
    select 1 from jsonb_object_keys(p_goals) k
     where not exists (
       select 1 from public.matchday_team_members tm
        where tm.matchday_id = p_matchday and tm.entry_id::text = k
     )
  ) then
    raise exception 'Hay % para alguien que no jugó esta fecha.', v_unit;
  end if;

  delete from public.matchday_player_goals where matchday_id = p_matchday;
  insert into public.matchday_player_goals (matchday_id, entry_id, season_id, goals)
  select p_matchday, g.key::uuid, v_season, g.value::text::int
    from jsonb_each(p_goals) g
   where g.value::text::int > 0;
end;
$$;

revoke execute on function public.save_player_goals(uuid, jsonb) from public, anon;
grant  execute on function public.save_player_goals(uuid, jsonb) to authenticated;
