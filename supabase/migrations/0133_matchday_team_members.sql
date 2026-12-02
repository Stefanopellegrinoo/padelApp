-- ── Fecha por equipos: quién juega en qué equipo (odd/tasks/equipos.md, T1) ──
-- Fútbol y básquet juegan cada fecha en dos equipos, A y B, que se arman ese
-- día. Con el molde del bowling (0109-0111): un `formato.kind` nuevo, `TEAMS`,
-- sólo para disciplinas de a uno, y sus propias tablas. Nada de `pairs` ni
-- `matches`: una fecha por equipos no tiene parejas ni partidos en esas tablas.
-- Esta migración trae los checks y los equipos; el resultado va en 0134, abrir
-- en 0135 y cerrar en 0136 (una función por migración, `db/migrations.unit.test.ts`).
--
-- Seguro para los datos que ya existen: los CHECK se ensanchan (todo lo que
-- pasaba sigue pasando) y los nuevos sólo miran filas `TEAMS`, que hasta acá
-- no podían existir. La tabla nace vacía.

-- ── `formato`: un kind más ──────────────────────────────────────────────────
-- Mismo CASE de 0109, más `TEAMS`. `drop constraint` sin `if exists`: si un
-- nombre estuviera mal, que falle fuerte.
alter table public.disciplines
  drop constraint disciplines_formato_default_kind,
  add constraint disciplines_formato_default_kind check (
    case formato_default ->> 'kind'
      when 'AUTO' then true
      when 'ROUND_ROBIN' then true
      when 'RANKING' then true
      when 'TEAMS' then true
      when 'GROUPS_KNOCKOUT' then
        case
          when (formato_default ->> 'groups') ~ '^[0-9]+$'
           and (formato_default ->> 'qualifiersPerGroup') ~ '^[0-9]+$'
          then (formato_default ->> 'groups')::int in (2, 4)
           and (formato_default ->> 'qualifiersPerGroup')::int = 2
          else false
        end
      else false
    end),
  -- Cada jugador va en un equipo y cobra por su cuenta: como el ranking, sólo
  -- de a uno. Una disciplina de parejas por equipos no tendría a quién pagar.
  add constraint disciplines_teams_individual check (formato_default ->> 'kind' <> 'TEAMS' or pair_size = 1);

alter table public.matchdays
  drop constraint matchdays_formato_kind,
  add constraint matchdays_formato_kind check (
    case formato ->> 'kind'
      when 'AUTO' then true
      when 'ROUND_ROBIN' then true
      when 'RANKING' then true
      when 'TEAMS' then true
      when 'GROUPS_KNOCKOUT' then
        case
          when (formato ->> 'groups') ~ '^[0-9]+$'
           and (formato ->> 'qualifiersPerGroup') ~ '^[0-9]+$'
          then (formato ->> 'groups')::int in (1, 2, 4)
           and (formato ->> 'qualifiersPerGroup')::int = 2
          else false
        end
      else false
    end),
  add constraint matchdays_teams_individual check (formato ->> 'kind' <> 'TEAMS' or pair_size = 1);

-- ── matchday_team_members ───────────────────────────────────────────────────
-- Una fila por (fecha, asiento): en qué equipo juega ESA persona en ESA fecha.
-- N-aria, como `casual_match_players`: un equipo tiene los que tenga. Los
-- invitados de la fecha (`entries` GUEST) también van acá; que no cobren lo
-- decide el cierre (0136), no esta tabla.
create table public.matchday_team_members (
  matchday_id uuid not null,
  entry_id    uuid not null,
  season_id   uuid not null,
  team        text not null constraint matchday_team_members_team check (team in ('A', 'B')),
  primary key (matchday_id, entry_id),
  -- La fecha tiene que ser de la MISMA temporada que el asiento (mismo idioma
  -- que `attendances`/`awards`, 0001). Borrar la fecha se lo lleva.
  foreign key (matchday_id, season_id) references public.matchdays (id, season_id) on delete cascade,
  -- `no action`, como `awards` y `matchday_scores`: dar de baja a alguien no
  -- puede borrar con quién jugó una fecha cerrada. Sacar a un invitado borra
  -- primero su fila de acá (`removeTeamGuest`, db/matchday.ts).
  foreign key (entry_id, season_id) references public.entries (id, season_id) on delete no action
);
-- El FK de `entry_id` necesita su índice para que borrar un asiento no recorra la tabla (0087).
create index matchday_team_members_entry_id_idx on public.matchday_team_members (entry_id);

-- ── cuándo se pueden tocar los equipos ──────────────────────────────────────
-- Definer, como `matchday_score_is_open` (0109) y por el mismo motivo: que la
-- política no dependa de la RLS de `matchdays`. Los equipos se arman en DRAFT;
-- una vez en juego ya se está jugando con ellos, y cambiarlos dejaría el
-- resultado diciendo una cosa y los equipos otra. Para corregir, se vuelve al
-- armado (`redraft_matchday`).
create or replace function public.matchday_teams_editable(p_matchday uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.matchdays m
     where m.id = p_matchday
       and m.status = 'DRAFT'
       and m.formato ->> 'kind' = 'TEAMS'
  )
$$;

-- Mismo motivo que en 0002 y 0089: sin sacarle el grant a PUBLIC, cualquiera
-- sin cuenta la ejecuta por PostgREST.
revoke execute on function public.matchday_teams_editable(uuid) from public, anon;
grant  execute on function public.matchday_teams_editable(uuid) to authenticated;

-- Tabla nueva después del grant blanket de 0002: el mismo gotcha que
-- `award_lines` (0047) y `matchday_scores` (0109).
grant select, insert, update, delete on public.matchday_team_members to authenticated, service_role;
revoke all on public.matchday_team_members from anon;

alter table public.matchday_team_members enable row level security;

create policy matchday_team_members_read on public.matchday_team_members
  for select to authenticated using (public.is_participant(public.matchday_season(matchday_id)));

-- Arma los equipos sólo quien organiza, como `pair_locks_write` (0002), y
-- sólo con la fecha en armado.
create policy matchday_team_members_write on public.matchday_team_members
  for all to authenticated
  using (
    public.matchday_teams_editable(matchday_id)
    and public.is_season_admin(public.matchday_season(matchday_id))
  )
  with check (
    public.matchday_teams_editable(matchday_id)
    and public.is_season_admin(public.matchday_season(matchday_id))
  );
