-- WhatsApp de cada profesional: al reservar, el cliente le avisa al barbero que eligio.
alter table public.staff
  add column if not exists phone text not null default '';

-- Tarjeta de fidelidad: cada turno marcado como "Vino" suma un sello.
-- loyalty_rewards: premios por numero de sello, por ejemplo [{"stamp":5,"label":"50% OFF"}].
alter table public.shop_settings
  add column if not exists loyalty_enabled boolean not null default true,
  add column if not exists loyalty_stamps integer not null default 10,
  add column if not exists loyalty_rewards jsonb not null
    default '[{"stamp": 5, "label": "50% OFF"}, {"stamp": 10, "label": "GRATIS"}]'::jsonb;

alter table public.shop_settings
  drop constraint if exists shop_settings_loyalty_stamps_range;
alter table public.shop_settings
  add constraint shop_settings_loyalty_stamps_range check (loyalty_stamps between 2 and 30);

-- Visitas de una persona para la tarjeta: compara nombre y apellido sin distinguir tildes,
-- mayusculas ni espacios de mas ("Agustin" = "Agustín"). Solo la usa el backend (service role).
create extension if not exists unaccent with schema extensions;

create or replace function public.loyalty_visits(p_first_name text, p_last_name text)
returns integer
language sql
stable
security definer
set search_path = public, extensions
as $$
  select count(*)::integer
  from public.appointments appointment
  join public.clients client on client.id = appointment.client_id
  where appointment.status = 'completed'
    and lower(unaccent(regexp_replace(trim(client.first_name), '\s+', ' ', 'g')))
      = lower(unaccent(regexp_replace(trim(p_first_name), '\s+', ' ', 'g')))
    and lower(unaccent(regexp_replace(trim(client.last_name), '\s+', ' ', 'g')))
      = lower(unaccent(regexp_replace(trim(p_last_name), '\s+', ' ', 'g')));
$$;

revoke all on function public.loyalty_visits(text, text) from public, anon, authenticated;

notify pgrst, 'reload schema';
