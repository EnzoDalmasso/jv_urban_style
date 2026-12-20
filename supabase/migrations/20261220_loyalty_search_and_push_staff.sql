-- Busqueda de clientes para consultar su tarjeta de fidelidad desde el panel admin.
-- Agrupa por nombre y apellido sin distinguir tildes, mayusculas ni espacios de mas,
-- igual que loyalty_visits, y devuelve los cortes realizados de cada persona.
create extension if not exists unaccent with schema extensions;

create or replace function public.loyalty_search(p_query text)
returns table (first_name text, last_name text, visits integer, last_visit timestamptz)
language sql
stable
security definer
set search_path = public, extensions
as $$
  with people as (
    select
      lower(unaccent(regexp_replace(trim(client.first_name), '\s+', ' ', 'g'))) as first_key,
      lower(unaccent(regexp_replace(trim(client.last_name), '\s+', ' ', 'g'))) as last_key,
      client.first_name,
      client.last_name,
      appointment.starts_at
    from public.appointments appointment
    join public.clients client on client.id = appointment.client_id
    where appointment.status = 'completed'
  )
  select
    min(people.first_name),
    min(people.last_name),
    count(*)::integer,
    max(people.starts_at)
  from people
  where people.first_key || ' ' || people.last_key
    like '%' || lower(unaccent(regexp_replace(trim(p_query), '\s+', ' ', 'g'))) || '%'
  group by people.first_key, people.last_key
  order by max(people.starts_at) desc
  limit 20;
$$;

revoke all on function public.loyalty_search(text) from public, anon, authenticated;

-- Notificaciones por barbero: cada dispositivo puede quedar asociado a un profesional.
-- Sin profesional (null) recibe los avisos de todos los turnos, como el dispositivo del dueño.
alter table public.push_subscriptions
  add column if not exists staff_id uuid references public.staff(id) on delete set null;

notify pgrst, 'reload schema';
