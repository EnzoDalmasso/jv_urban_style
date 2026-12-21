import { demoStaff } from '../lib/demoData.js';
import { supabase } from '../lib/supabase.js';
import { HttpError } from '../utils/httpError.js';
import { normalizeStaffName } from '../utils/staffNames.js';
import { isMissingSchemaError } from '../utils/supabaseError.js';

export type StaffPrice = {
  staff_id: string;
  staff_name: string;
  price: number;
};

type PricedService = { id: string; price: number | string };

type StaffPriceRow = {
  staff_id: string;
  service_id: string;
  price: number | string | null;
  staff: { full_name: string } | null;
};

// Precios cargados en modo demo: "servicio:profesional" -> precio.
const demoPrices = new Map<string, number>();

// Agrega a cada servicio lo que cobra cada profesional activo. Quien no tiene un precio
// propio cobra el del servicio.
export async function withStaffPrices<T extends PricedService>(services: T[]): Promise<Array<T & { staff_prices: StaffPrice[] }>> {
  if (services.length === 0) {
    return [];
  }

  if (!supabase) {
    return services.map((service) => ({
      ...service,
      staff_prices: demoStaff.map((person) => ({
        staff_id: person.id,
        staff_name: person.full_name,
        price: demoPrices.get(`${service.id}:${person.id}`) ?? Number(service.price)
      }))
    }));
  }

  const { data, error } = await supabase
    .from('staff_services')
    .select('staff_id, service_id, price, staff!inner(full_name)')
    .in('service_id', services.map((service) => service.id))
    .eq('staff.is_active', true)
    .returns<StaffPriceRow[]>();

  if (error) {
    // Sin la migración todavía no hay precios propios: vale el del servicio para todos.
    if (isMissingSchemaError(error)) {
      return services.map((service) => ({ ...service, staff_prices: [] }));
    }

    throw new HttpError(502, 'No se pudieron obtener los precios.', error);
  }

  return services.map((service) => ({
    ...service,
    staff_prices: (data ?? [])
      .filter((row) => row.service_id === service.id)
      .map((row) => ({
        staff_id: row.staff_id,
        staff_name: normalizeStaffName(row.staff?.full_name ?? ''),
        price: Number(row.price ?? service.price)
      }))
      .sort((a, b) => a.staff_name.localeCompare(b.staff_name, 'es'))
  }));
}

// Los mismos servicios, con el precio que cobra el profesional elegido.
export async function priceServicesForStaff<T extends PricedService>(services: T[], staffId: string) {
  const priced = await withStaffPrices(services);

  return priced.map((service) => ({
    ...service,
    price: service.staff_prices.find((item) => item.staff_id === staffId)?.price ?? Number(service.price)
  }));
}

export async function saveStaffPrices(serviceId: string, prices: Array<{ staffId: string; price: number }>) {
  if (!supabase) {
    prices.forEach((item) => demoPrices.set(`${serviceId}:${item.staffId}`, item.price));
    return;
  }

  const { error } = await supabase
    .from('staff_services')
    .upsert(
      prices.map((item) => ({ staff_id: item.staffId, service_id: serviceId, price: item.price })),
      { onConflict: 'staff_id,service_id' }
    );

  if (error) {
    throw isMissingSchemaError(error)
      ? new HttpError(409, 'Falta ejecutar la migración SQL de precios por barbero en Supabase.', error)
      : new HttpError(502, 'No se pudieron guardar los precios.', error);
  }
}
