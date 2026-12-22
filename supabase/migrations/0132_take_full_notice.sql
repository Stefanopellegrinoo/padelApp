-- Convocatorias (odd/tasks/convocatorias.md, T4): a quién avisarle que la
-- fecha se llenó. La llama la server action de quien acaba de anotarse
-- (`notifyIfFull`, db/push.ts), que no es el admin y no puede leer sus
-- dispositivos por RLS (0130): por eso es `security definer`.
--
-- Marca `full_notified_at` (0131) y devuelve los dispositivos del admin del
-- torneo (`seasons.created_by`) con lo que necesita el mensaje, sólo si:
--   - quien llama tiene asiento SQUAD en el torneo,
--   - la fecha es por link (`signup_cap` no nulo) y está en armado,
--   - los `PLAYING` llegaron al cupo,
--   - y todavía no se avisó.
-- Si no, no devuelve nada y no escribe nada.
--
-- Es un solo update condicional: si dos completan a la vez, el segundo espera
-- el lock de la fila, vuelve a mirar el `where` con `full_notified_at` ya
-- puesto y no actualiza nada. El aviso lo manda uno solo.
--
-- Si el admin no activó el aviso en ningún dispositivo, la fecha igual queda
-- marcada: el aviso ya no tiene a quién salir.
create function public.take_full_notice(p_matchday uuid)
returns table (
  endpoint        text,
  p256dh          text,
  auth            text,
  season_id       uuid,
  season_name     text,
  matchday_number int,
  signup_cap      int,
  discipline_id   uuid
)
language sql
security definer
set search_path = ''
as $$
  with taken as (
    update public.matchdays m
       set full_notified_at = now()
     where m.id = p_matchday
       and m.status = 'DRAFT'
       and m.signup_cap is not null
       and m.full_notified_at is null
       and exists (
         select 1
           from public.entries e
           join public.players p on p.id = e.player_id
          where e.season_id = m.season_id
            and e.kind = 'SQUAD'
            and p.user_id = (select auth.uid())
       )
       and (
         select count(*) from public.attendances a
          where a.matchday_id = m.id and a.status = 'PLAYING'
       ) >= m.signup_cap
    returning m.season_id, m.number, m.signup_cap, m.discipline_id
  )
  select ps.endpoint, ps.p256dh, ps.auth, s.id, s.name, t.number, t.signup_cap, t.discipline_id
    from taken t
    join public.seasons s on s.id = t.season_id
    join public.push_subscriptions ps on ps.user_id = s.created_by;
$$;

revoke execute on function public.take_full_notice(uuid) from public, anon;
grant  execute on function public.take_full_notice(uuid) to authenticated;
