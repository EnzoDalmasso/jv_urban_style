-- Precio de cada servicio por profesional. Arranca con el precio actual del servicio
-- y desde ahí cada uno se cambia por separado. Un precio vacío usa el del servicio.
alter table public.staff_services
  add column if not exists price numeric(10,2) check (price >= 0);

update public.staff_services
set price = services.price
from public.services
where services.id = staff_services.service_id
  and staff_services.price is null;

notify pgrst, 'reload schema';
