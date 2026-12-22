-- ── Goles por jugador (odd/tasks/goles-por-jugador.md, T1) ──────────────────
-- Cuántos goles (o puntos) hizo cada uno en una fecha por equipos. Opcional:
-- una fila por jugador con al menos 1, un 0 no se guarda. No toca `awards`: los
-- goles no dan puntos de la tabla. El tope contra el resultado va en 0138, el
-- cambio de equipo en 0139 y el guardado de la fecha entera en 0140.
--
-- Seguro para los datos que ya existen: tabla nueva, nace vacía, y el unique
-- sobre los equipos agrega una columna a lo que ya era clave primaria.
alter table public.matchday_team_members
  add constraint matchday_team_members_season_key unique (matchday_id, entry_id, season_id);

create table public.matchday_player_goals (
  matchday_id uuid not null,
  entry_id    uuid not null,
  season_id   uuid not null,
  goals       int  not null constraint matchday_player_goals_range check (goals between 1 and 999),
  primary key (matchday_id, entry_id),
  -- Sólo tiene goles quien está en un equipo; volver a armarlos, sacar a un
  -- invitado o borrar la fecha se los lleva.
  foreign key (matchday_id, entry_id, season_id)
    references public.matchday_team_members (matchday_id, entry_id, season_id) on delete cascade
);

grant select, insert, update, delete on public.matchday_player_goals to authenticated, service_role;
revoke all on public.matchday_player_goals from anon;

alter table public.matchday_player_goals enable row level security;

create policy matchday_player_goals_read on public.matchday_player_goals
  for select to authenticated using (public.is_participant(public.matchday_season(matchday_id)));

-- El espejo de `matchday_team_scores_write` (0134): mismas personas y mismo
-- momento, la fecha por equipos EN JUEGO.
create policy matchday_player_goals_write on public.matchday_player_goals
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
