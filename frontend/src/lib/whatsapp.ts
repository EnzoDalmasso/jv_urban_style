// wa.me necesita el numero en formato internacional sin "+". En Argentina un celular es
// 54 + 9 + caracteristica + numero; la gente suele cargarlo como "3471526878" o "03471 526878".
export function normalizeWhatsappPhone(phone: string | undefined) {
  let digits = (phone ?? '').replace(/\D/g, '');

  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }

  if (digits.startsWith('0')) {
    digits = digits.slice(1);
  }

  if (digits.length === 10) {
    return `549${digits}`;
  }

  if (digits.length === 12 && digits.startsWith('54') && !digits.startsWith('549')) {
    return `549${digits.slice(2)}`;
  }

  return digits;
}

export function buildWhatsappUrl(phone: string | undefined, message: string) {
  const normalizedPhone = normalizeWhatsappPhone(phone);

  if (!normalizedPhone) {
    return null;
  }

  return `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(message)}`;
}
