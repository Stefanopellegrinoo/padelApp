-- ── Quien cambia de equipo pierde sus goles (odd/tasks/goles-por-jugador.md, T1) ──
-- Los equipos se mueven en DRAFT, con la fecha vuelta al armado: los goles que
-- tenía los hizo para el otro equipo, y sumarlos al nuevo podría pasarlo del
-- resultado. Definer porque en DRAFT la RLS de 0137 no deja escribir los goles;
-- quién puede mover ya lo decidió `matchday_team_members_write` (0133).
--
-- Seguro para los datos que ya existen: sólo actúa al cambiar `team`.
create or replace function public.forget_moved_player_goals()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.matchday_player_goals
   where matchday_id = old.matchday_id and entry_id = old.entry_id;
  return null;
end;
$$;

revoke execute on function public.forget_moved_player_goals() from public, anon;

create trigger matchday_team_members_forget_goals
  after update of team on public.matchday_team_members
  for each row when (old.team is distinct from new.team)
  execute function public.forget_moved_player_goals();
