create extension if not exists pgcrypto;
create extension if not exists btree_gist;

do $$
begin
  if not exists (select 1 from pg_type where typname = 'appointment_status') then
    create type appointment_status as enum (
      'pending',
      'confirmed',
      'cancelled',
      'completed',
      'no_show'
    );
  end if;
end $$;

create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  first_name text not null,
  last_name text not null,
  phone text not null,
  email text,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.services (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  duration_minutes integer not null check (duration_minutes > 0),
  price numeric(10,2) not null check (price >= 0),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.staff (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  role text not null default 'barber',
  bio text,
  avatar_url text,
  timezone text not null default 'America/Argentina/Buenos_Aires',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.staff_services (
  staff_id uuid not null references public.staff(id) on delete cascade,
  service_id uuid not null references public.services(id) on delete cascade,
  primary key (staff_id, service_id)
);

create table if not exists public.shop_settings (
  id boolean primary key default true,
  cancellation_notice_minutes integer not null default 120 check (cancellation_notice_minutes >= 0),
  deposit_percentage numeric(5,2) not null default 50 check (deposit_percentage >= 0 and deposit_percentage <= 100),
  require_deposit_for_late_cancellation boolean not null default true,
  transfer_holder text not null default 'Urban Style Barberia',
  transfer_alias text not null default 'JVURBANSTYLE',
  transfer_cbu text not null default 'Configurar en admin',
  whatsapp_phone text not null default '',
  updated_at timestamptz not null default now(),
  constraint shop_settings_singleton check (id)
);

create table if not exists public.business_hours (
  id bigserial primary key,
  staff_id uuid references public.staff(id) on delete cascade,
  day_of_week smallint not null check (day_of_week between 0 and 6),
  opens_at time not null,
  closes_at time not null,
  is_closed boolean not null default false,
  constraint business_hours_valid_range check (opens_at < closes_at)
);

create table if not exists public.special_business_hours (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid references public.staff(id) on delete cascade,
  date date not null,
  opens_at time not null default time '10:00',
  closes_at time not null default time '19:00',
  is_closed boolean not null default false,
  reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint special_business_hours_valid_range check (is_closed = true or opens_at < closes_at)
);

create table if not exists public.time_off (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.staff(id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  reason text,
  created_at timestamptz not null default now(),
  constraint time_off_valid_range check (starts_at < ends_at)
);

create table if not exists public.fixed_appointments (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.staff(id) on delete cascade,
  day_of_week smallint not null check (day_of_week between 0 and 6),
  starts_at time not null,
  duration_minutes integer not null check (duration_minutes > 0),
  client_name text not null,
  note text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete restrict,
  staff_id uuid not null references public.staff(id) on delete restrict,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status appointment_status not null default 'pending',
  public_code text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  notes text,
  total_duration_minutes integer not null check (total_duration_minutes > 0),
  total_price numeric(10,2) not null check (total_price >= 0),
  deposit_required boolean not null default false,
  deposit_amount numeric(10,2) not null default 0 check (deposit_amount >= 0),
  deposit_status text not null default 'not_required'
    check (deposit_status in ('not_required', 'pending', 'paid', 'waived')),
  cancellation_cutoff_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint appointments_valid_range check (starts_at < ends_at),
  constraint appointments_no_overlap exclude using gist (
    staff_id with =,
    tstzrange(starts_at, ends_at, '[)') with &&
  )
  where (status in ('pending', 'confirmed'))
);

create table if not exists public.appointment_services (
  appointment_id uuid not null references public.appointments(id) on delete cascade,
  service_id uuid not null references public.services(id) on delete restrict,
  position smallint not null default 1,
  service_name_at_booking text not null,
  duration_minutes integer not null check (duration_minutes > 0),
  price_at_booking numeric(10,2) not null check (price_at_booking >= 0),
  primary key (appointment_id, service_id)
);

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create index if not exists services_active_sort_idx
  on public.services (is_active, sort_order, name);

create index if not exists staff_active_name_idx
  on public.staff (is_active, full_name);

create unique index if not exists business_hours_staff_day_unique_idx
  on public.business_hours (staff_id, day_of_week)
  where staff_id is not null;

create unique index if not exists business_hours_global_day_unique_idx
  on public.business_hours (day_of_week)
  where staff_id is null;

create unique index if not exists special_business_hours_staff_date_unique_idx
  on public.special_business_hours (staff_id, date)
  where staff_id is not null;

create unique index if not exists special_business_hours_global_date_unique_idx
  on public.special_business_hours (date)
  where staff_id is null;

create index if not exists appointments_staff_time_idx
  on public.appointments (staff_id, starts_at, ends_at)
  where status in ('pending', 'confirmed');

create index if not exists appointments_day_lookup_idx
  on public.appointments (starts_at, ends_at, status);

create index if not exists time_off_staff_time_idx
  on public.time_off (staff_id, starts_at, ends_at);

create index if not exists fixed_appointments_lookup_idx
  on public.fixed_appointments (staff_id, day_of_week, starts_at)
  where is_active = true;

create unique index if not exists fixed_appointments_staff_day_start_unique_idx
  on public.fixed_appointments (staff_id, day_of_week, starts_at)
  where is_active = true;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists appointments_set_updated_at on public.appointments;
create trigger appointments_set_updated_at
before update on public.appointments
for each row execute function public.set_updated_at();

drop trigger if exists shop_settings_set_updated_at on public.shop_settings;
create trigger shop_settings_set_updated_at
before update on public.shop_settings
for each row execute function public.set_updated_at();

drop trigger if exists special_business_hours_set_updated_at on public.special_business_hours;
create trigger special_business_hours_set_updated_at
before update on public.special_business_hours
for each row execute function public.set_updated_at();

drop trigger if exists fixed_appointments_set_updated_at on public.fixed_appointments;
create trigger fixed_appointments_set_updated_at
before update on public.fixed_appointments
for each row execute function public.set_updated_at();

drop trigger if exists push_subscriptions_set_updated_at on public.push_subscriptions;
create trigger push_subscriptions_set_updated_at
before update on public.push_subscriptions
for each row execute function public.set_updated_at();

insert into public.shop_settings (id)
values (true)
on conflict (id) do nothing;

alter table public.clients enable row level security;
alter table public.services enable row level security;
alter table public.staff enable row level security;
alter table public.staff_services enable row level security;
alter table public.shop_settings enable row level security;
alter table public.business_hours enable row level security;
alter table public.special_business_hours enable row level security;
alter table public.time_off enable row level security;
alter table public.fixed_appointments enable row level security;
alter table public.appointments enable row level security;
alter table public.appointment_services enable row level security;
alter table public.push_subscriptions enable row level security;

drop policy if exists "Public can read active services" on public.services;
create policy "Public can read active services"
on public.services for select
to anon, authenticated
using (is_active = true);

drop policy if exists "Public can read active staff" on public.staff;
create policy "Public can read active staff"
on public.staff for select
to anon, authenticated
using (is_active = true);

drop policy if exists "Public can read staff services" on public.staff_services;
create policy "Public can read staff services"
on public.staff_services for select
to anon, authenticated
using (true);

drop policy if exists "Public can read business hours" on public.business_hours;
create policy "Public can read business hours"
on public.business_hours for select
to anon, authenticated
using (true);

drop policy if exists "Public can read special business hours" on public.special_business_hours;
create policy "Public can read special business hours"
on public.special_business_hours for select
to anon, authenticated
using (true);

-- Sin lectura publica: incluye client_name y note. El backend lee con la service role.
drop policy if exists "Public can read active fixed appointments" on public.fixed_appointments;

-- Reservas, clientes, bloqueos y dashboard deben escribirse/consultarse via backend
-- usando SUPABASE_SERVICE_ROLE_KEY. La service role bypassa RLS.

-- Galeria de trabajos administrable desde el panel.
-- Los archivos viven en el bucket publico "gallery" de Supabase Storage; esta tabla
-- guarda que se muestra, en que orden y con que descripcion.

create table if not exists public.gallery_items (
  id uuid primary key default gen_random_uuid(),
  media_type text not null check (media_type in ('photo', 'video')),
  storage_path text not null unique,
  poster_path text,
  alt text not null default '',
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists gallery_items_order_idx
  on public.gallery_items (sort_order, created_at);

-- Sin policies: solo el backend (service role) lee y escribe la tabla.
alter table public.gallery_items enable row level security;

drop trigger if exists gallery_items_set_updated_at on public.gallery_items;
create trigger gallery_items_set_updated_at
before update on public.gallery_items
for each row execute function public.set_updated_at();

-- Bucket publico: cualquiera puede ver los archivos (son la galeria de la web),
-- pero solo se puede subir con URLs firmadas que genera el backend.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'gallery',
  'gallery',
  true,
  52428800,
  array['image/webp', 'image/jpeg', 'image/png', 'video/mp4', 'video/quicktime', 'video/webm']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;


-- Telefono de profesionales y tarjeta de fidelidad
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

-- Busqueda de clientes para consultar su tarjeta de fidelidad desde el panel admin.
-- Agrupa por nombre y apellido sin distinguir tildes, mayusculas ni espacios de mas,
-- igual que loyalty_visits, y devuelve los cortes realizados de cada persona.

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

-- Notificaciones por barbero (null = avisos de todos los turnos).
alter table public.push_subscriptions
  add column if not exists staff_id uuid references public.staff(id) on delete set null;

-- Seña por profesional y profesionales por trabajo de la galería
-- Seña por profesional: cada barbero elige si pide seña. La opción general "Pedir seña"
-- de shop_settings sigue siendo la llave maestra: si está apagada, nadie pide seña.
alter table public.staff
  add column if not exists requires_deposit boolean not null default true;

-- Quién hizo cada trabajo de la galería (uno o varios profesionales).
alter table public.gallery_items
  add column if not exists staff_ids uuid[] not null default '{}';


-- Precio de cada servicio por profesional. Arranca con el precio actual del servicio
-- y desde ahí cada uno se cambia por separado. Un precio vacío usa el del servicio.
alter table public.staff_services
  add column if not exists price numeric(10,2) check (price >= 0);

update public.staff_services
set price = services.price
from public.services
where services.id = staff_services.service_id
  and staff_services.price is null;

