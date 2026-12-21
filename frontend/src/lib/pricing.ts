import type { Service } from '../types';
import { formatPrice } from './format';

// Lo que cobra un barbero por un servicio; sin precio propio, vale el del servicio.
export function priceForStaff(service: Service, staffId: string) {
  const own = service.staff_prices?.find((item) => item.staff_id === staffId);
  return Number(own?.price ?? service.price);
}

export function hasDifferentPrices(service: Service) {
  return new Set((service.staff_prices ?? []).map((item) => Number(item.price))).size > 1;
}

// "$ 11.000" si todos cobran igual; "Desde $ 11.000" si depende del barbero.
export function priceLabel(service: Service) {
  const prices = (service.staff_prices ?? []).map((item) => Number(item.price));
  const lowest = prices.length > 0 ? Math.min(...prices) : Number(service.price);
  return hasDifferentPrices(service) ? `Desde ${formatPrice(lowest)}` : formatPrice(lowest);
}
