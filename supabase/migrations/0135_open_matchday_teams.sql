-- ── open_matchday abre una fecha por equipos (odd/tasks/equipos.md, T1) ─────
-- Restatement de la ÚLTIMA versión (`0110_open_matchday_ranking.sql`, la única
-- función de ese archivo), byte a byte salvo una rama: una fecha `TEAMS` no
-- arma parejas —juega en dos equipos, `matchday_team_members` (0133)—, así que
-- en vez de exigir parejas exige los dos equipos con al menos un jugador, que
-- cada presente del plantel esté en un equipo y que en los equipos no haya
-- nadie que no viene. Para cualquier otro `formato` el chequeo y el mensaje
-- son los de siempre.
create or replace function public.open_matchday(p_matchday uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_season     uuid;
  v_discipline uuid;
  v_status     text;
  v_formato    jsonb;
begin
  v_season := public.matchday_season(p_matchday);
  if v_season is null then
    raise exception 'La fecha no existe.';
  end if;
  if not public.is_season_admin(v_season) then
    raise exception 'Sólo quien organiza la temporada puede abrir una fecha.';
  end if;

  select discipline_id, status, formato into v_discipline, v_status, v_formato
    from public.matchdays where id = p_matchday for update;
  if v_status <> 'DRAFT' then
    raise exception 'Esta fecha ya no está en armado.';
  end if;

  if v_formato ->> 'kind' = 'RANKING' then
    -- Con uno solo no hay ranking: ganaría sin competir.
    if (select count(*) from public.attendances
         where matchday_id = p_matchday and status = 'PLAYING') < 2 then
      raise exception 'Hacen falta al menos dos presentes para abrir la fecha.';
    end if;
  elsif v_formato ->> 'kind' = 'TEAMS' then
    -- Un partido necesita dos equipos con alguien adentro.
    if not exists (select 1 from public.matchday_team_members where matchday_id = p_matchday and team = 'A')
       or not exists (select 1 from public.matchday_team_members where matchday_id = p_matchday and team = 'B') then
      raise exception 'Los dos equipos necesitan al menos un jugador.';
    end if;
    -- Cada presente del plantel juega en un equipo: si no, se queda sin cobrar
    -- una fecha a la que vino.
    if exists (
      select 1 from public.attendances a
       where a.matchday_id = p_matchday
         and a.status = 'PLAYING'
         and not exists (
           select 1 from public.matchday_team_members tm
            where tm.matchday_id = p_matchday and tm.entry_id = a.entry_id
         )
    ) then
      raise exception 'Hay presentes sin equipo. Volvé a armar los equipos.';
    end if;
    -- Y en los equipos sólo hay quien viene: un presente del plantel o un
    -- invitado de ESTA fecha.
    if exists (
      select 1 from public.matchday_team_members tm
       where tm.matchday_id = p_matchday
         and not exists (
           select 1 from public.attendances a
            where a.matchday_id = p_matchday and a.entry_id = tm.entry_id and a.status = 'PLAYING'
         )
         and not exists (
           select 1 from public.entries e
            where e.id = tm.entry_id and e.kind = 'GUEST' and e.matchday_id = p_matchday
         )
    ) then
      raise exception 'En los equipos hay alguien que no viene. Volvé a armar los equipos.';
    end if;
  elsif not exists (select 1 from public.pairs where matchday_id = p_matchday) then
    raise exception 'Generá las parejas antes de abrir la fecha.';
  end if;

  update public.matchdays set status = 'OPEN' where id = p_matchday;

  -- El mismo trinquete, a nivel disciplina: su propio calendario es el que
  -- arranca, no el de sus hermanas. `seasons.status` ya no se toca acá.
  update public.disciplines set status = 'ACTIVE' where id = v_discipline and status = 'SETUP';
end;
$$;

revoke execute on function public.open_matchday(uuid) from public, anon;
grant  execute on function public.open_matchday(uuid) to authenticated;
