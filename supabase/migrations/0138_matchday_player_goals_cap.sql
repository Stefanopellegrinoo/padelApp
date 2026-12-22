-- ── El tope: nunca más goles que el equipo (odd/tasks/goles-por-jugador.md, T1) ──
-- Vale para cualquier escritura, también la que va derecho a la tabla, y en las
-- dos direcciones: anotar goles (0137) y tocar el resultado (0134). Los
-- triggers son DIFERIDOS: miran cómo queda la fecha al confirmar, así borrar
-- la fecha entera (que se lleva resultado y goles) no choca consigo misma.
--
-- El candado por fecha hace que dos transacciones se chequeen de a una, y cada
-- consulta de después ya ve lo que confirmó la otra (read committed). Es un
-- advisory lock y no la fila de `matchdays` porque con invoker un jugador no la
-- puede bloquear. La app escribe los goles sólo con 0140, que toma el candado
-- antes de tocar filas; quien escriba derecho en la tabla a la vez puede chocar
-- con ella: Postgres corta a uno de los dos, y el tope vale igual.
--
-- Seguro para los datos que ya existen: sin goles anotados no rechaza nada.
create or replace function public.check_matchday_player_goals()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_matchday uuid;
  v_unit     text;
  v_team     text;
  v_noted    int;
  v_score    int;
begin
  -- Mudar una fila a otra fecha toca las dos; siempre en el mismo orden.
  for v_matchday in
    select distinct touched.id
      from unnest(array[
        case when tg_op <> 'INSERT' then old.matchday_id end,
        case when tg_op <> 'DELETE' then new.matchday_id end
      ]) as touched(id)
     where touched.id is not null
     order by touched.id
  loop
    perform pg_advisory_xact_lock(hashtextextended(v_matchday::text, 0));

    for v_team, v_noted in
      select tm.team, sum(g.goals)
        from public.matchday_player_goals g
        join public.matchday_team_members tm using (matchday_id, entry_id)
       where g.matchday_id = v_matchday
       group by tm.team
       order by tm.team
    loop
      -- El resultado son los dos equipos: con uno solo, todavía no hay.
      v_score := (
        select case when count(*) = 2 then max(s.goals) filter (where s.team = v_team) end
          from public.matchday_team_scores s
         where s.matchday_id = v_matchday
      );
      if v_score is not null and v_noted <= v_score then
        continue;
      end if;

      v_unit := (
        select case d.kind when 'BASQUET' then 'puntos' else 'goles' end
          from public.matchdays m
          join public.disciplines d on d.id = m.discipline_id
         where m.id = v_matchday
      );
      if tg_table_name = 'matchday_player_goals' then
        if v_score is null then
          raise exception 'Falta cargar el resultado de los equipos.';
        end if;
        raise exception 'El equipo % hizo % %: no puede haber más.', v_team, v_score,
          case when v_score <> 1 then v_unit when v_unit = 'puntos' then 'punto' else 'gol' end;
      end if;
      if v_noted = 1 then
        raise exception 'El % anotado del equipo % suma 1. Corregilo antes de bajar el resultado.',
          case v_unit when 'puntos' then 'punto' else 'gol' end, v_team;
      end if;
      raise exception 'Los % anotados del equipo % suman %. Corregilos antes de bajar el resultado.',
        v_unit, v_team, v_noted;
    end loop;
  end loop;
  return null;
end;
$$;

revoke execute on function public.check_matchday_player_goals() from public, anon;

create constraint trigger matchday_player_goals_cap
  after insert or update on public.matchday_player_goals
  deferrable initially deferred
  for each row execute function public.check_matchday_player_goals();

create constraint trigger matchday_team_scores_goals_cap
  after insert or update or delete on public.matchday_team_scores
  deferrable initially deferred
  for each row execute function public.check_matchday_player_goals();
