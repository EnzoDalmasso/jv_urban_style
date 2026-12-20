-- Seña por profesional: cada barbero elige si pide seña. La opción general "Pedir seña"
-- de shop_settings sigue siendo la llave maestra: si está apagada, nadie pide seña.
alter table public.staff
  add column if not exists requires_deposit boolean not null default true;

-- Quién hizo cada trabajo de la galería (uno o varios profesionales).
alter table public.gallery_items
  add column if not exists staff_ids uuid[] not null default '{}';

notify pgrst, 'reload schema';
