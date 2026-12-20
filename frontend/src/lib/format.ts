export function formatPrice(price: number) {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0
  }).format(Number(price));
}

export function formatAppointmentDateTime(value: string | undefined) {
  if (!value) {
    return '';
  }

  return new Intl.DateTimeFormat('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  }).format(new Date(value));
}

export function formatLongDate(value: string) {
  return new Intl.DateTimeFormat('es-AR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long'
  }).format(new Date(value));
}

// "Joel", "Joel y Facu", "Joel, Facu y Gino" (o con "o" para alternativas).
export function formatNameList(names: string[], type: 'conjunction' | 'disjunction' = 'conjunction') {
  if (names.length <= 1) {
    return names[0] ?? '';
  }

  const last = names[names.length - 1];
  const word = type === 'conjunction' ? ' y ' : ' o ';
  return `${names.slice(0, -1).join(', ')}${word}${last}`;
}
