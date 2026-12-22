-- ── Fecha por equipos: el resultado (odd/tasks/equipos.md, T1) ─────────────
-- Los goles de cada equipo de una fecha `TEAMS` (0133): una fila por equipo.
-- El resultado del día NO se guarda en otro lado —igual que con
-- `matchday_scores`, se lee de acá— y los puntos quedan congelados en
-- `awards` al cerrar (0136).
--
-- Seguro para los datos que ya existen: tabla nueva, nace vacía.
create table public.matchday_team_scores (
  matchday_id uuid not null,
  team        text not null constraint matchday_team_scores_team check (team in ('A', 'B')),
  season_id   uuid not null,
  -- "Sano" y no el máximo de un deporte: un partido de básquet pasa de 100.
  -- 999 deja entrar cualquier resultado real y frena un dedo de más.
  goals       int  not null constraint matchday_team_scores_goals_range check (goals between 0 and 999),
  updated_at  timestamptz not null default now(),
  primary key (matchday_id, team),
  foreign key (matchday_id, season_id) references public.matchdays (id, season_id) on delete cascade
);

-- ── cuándo se puede cargar el resultado ─────────────────────────────────────
-- Definer, como `matchday_score_is_open` (0109): ¿esta fecha es por equipos y
-- está EN JUEGO? En DRAFT todavía se arman los equipos; en CLOSED los puntos
-- ya están congelados y un resultado nuevo dejaría `awards` diciendo otra cosa.
-- El empate no se mira acá: lo rechazan `saveTeamScore` y el cierre (0136).
create or replace function public.matchday_team_score_is_open(p_matchday uuid)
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
       and m.status = 'OPEN'
       and m.formato ->> 'kind' = 'TEAMS'
  )
$$;

revoke execute on function public.matchday_team_score_is_open(uuid) from public, anon;
grant  execute on function public.matchday_team_score_is_open(uuid) to authenticated;

grant select, insert, update, delete on public.matchday_team_scores to authenticated, service_role;
revoke all on public.matchday_team_scores from anon;

alter table public.matchday_team_scores enable row level security;

create policy matchday_team_scores_read on public.matchday_team_scores
  for select to authenticated using (public.is_participant(public.matchday_season(matchday_id)));

-- El espejo de `matchday_scores_write` (0109): quien organiza, o un
-- participante con "los jugadores cargan los resultados" prendido. El permiso
-- amplía QUIÉN escribe, nunca CUÁNDO.
create policy matchday_team_scores_write on public.matchday_team_scores
  for all to authenticated
  using (
    public.matchday_team_score_is_open(matchday_id)
    and (
      public.is_season_admin(public.matchday_season(matchday_id))
      or (
        public.is_participant(public.matchday_season(matchday_id))
        and public.players_can_score(public.matchday_season(matchday_id))
      )
    )
  )
  with check (
    public.matchday_team_score_is_open(matchday_id)
    and (
      public.is_season_admin(public.matchday_season(matchday_id))
      or (
        public.is_participant(public.matchday_season(matchday_id))
        and public.players_can_score(public.matchday_season(matchday_id))
      )
    )
  );
