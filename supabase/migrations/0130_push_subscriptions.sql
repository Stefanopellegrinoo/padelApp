-- Convocatorias (odd/tasks/convocatorias.md, T4): el aviso al celular cuando
-- una fecha por link se llena. Cada fila es un dispositivo donde alguien tocó
-- "Avisame cuando se llene": la dirección del servicio de notificaciones de
-- su navegador (`endpoint`) y las dos claves con las que se cifra el mensaje.
--
-- `user_id` cuelga de `auth.users` con cascada, igual que `friend_invites`
-- (0112): borrar la cuenta (`delete_my_account`, 0108) se lleva sus avisos sin
-- reescribirla. Lo pone el default desde `auth.uid()`; la política de insert
-- impide guardarlo a nombre de otro.
--
-- La lee `take_full_notice` (0132), que es `security definer`: quien completa
-- el cupo no ve las filas del admin, sólo se las pasa al envío del servidor.
--
-- `endpoint` sólo puede ser de un servicio de notificaciones de verdad
-- (Google en Chrome/Android, Mozilla, Apple, Microsoft en Edge). Cualquiera
-- puede insertar su fila directo por la API, sin pasar por la app, y el
-- servidor le hace un POST a esa dirección cuando una fecha se llena: sin
-- esta lista, una fila con `https://169.254.169.254/...` o un host interno
-- convierte el aviso en un SSRF. Un navegador con otro servicio no puede
-- activar el aviso; se suma su host acá cuando aparezca.
create table public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  endpoint   text not null,
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz not null default now(),
  unique (user_id, endpoint),
  constraint push_subscriptions_endpoint_service check (
    endpoint ~ '^https://(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)/'
  )
);

alter table public.push_subscriptions enable row level security;

-- ── permisos ────────────────────────────────────────────────────────────────
-- Lo de siempre (0009, 0070): en la nube `anon` nace con todo sobre cada tabla
-- nueva, así que se le saca. `authenticated` lee, guarda y borra lo suyo; sin
-- update, un dispositivo se reemplaza borrando y guardando de nuevo.
revoke all on public.push_subscriptions from anon, authenticated;
grant select, insert, delete on public.push_subscriptions to authenticated;
grant all on public.push_subscriptions to service_role;

-- ── políticas ───────────────────────────────────────────────────────────────
create policy push_subscriptions_read on public.push_subscriptions
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy push_subscriptions_insert on public.push_subscriptions
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy push_subscriptions_delete on public.push_subscriptions
  for delete to authenticated
  using (user_id = (select auth.uid()));
