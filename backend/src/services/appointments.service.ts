import { DateTime } from 'luxon';
import { z } from 'zod';
import { env } from '../config/env.js';
import { randomUUID } from 'node:crypto';
import { getNextStamps, stampFor } from './loyalty.service.js';
import { demoAppointments, demoStaff } from '../lib/demoData.js';
import { supabase } from '../lib/supabase.js';
import { calculateAvailability, getActiveServicesByIds } from './availability.service.js';
import { priceServicesForStaff } from './pricing.service.js';
import { defaultSettings, getShopSettings } from './settings.service.js';
import { HttpError } from '../utils/httpError.js';
import { isMissingSchemaError } from '../utils/supabaseError.js';
import { sendNewAppointmentPush } from './push.service.js';

const createAppointmentSchema = z.object({
  serviceIds: z.array(z.string().uuid()).min(1).max(5),
  staffId: z.string().uuid(),
  startsAt: z.string().datetime(),
  client: z.object({
    firstName: z.string().trim().min(2).max(60),
    lastName: z.string().trim().min(2).max(60),
    phone: z.string().trim().min(6).max(25),
    email: z.string().trim().email().max(120).optional().or(z.literal('')),
    notes: z.string().trim().max(500).optional()
  }),
  notes: z.string().trim().max(500).optional()
});

// Turno cargado a mano por el barbero (por ejemplo, alguien que pidió por WhatsApp):
// el teléfono es opcional, queda confirmado y el barbero decide si pide seña.
const createAdminAppointmentSchema = createAppointmentSchema.extend({
  client: createAppointmentSchema.shape.client.extend({
    phone: z.string().trim().max(25).default('')
  }),
  depositRequired: z.boolean().optional()
});

export type CreateAppointmentInput = z.infer<typeof createAppointmentSchema>;

type BookingMode = { admin: false } | { admin: true; depositRequired?: boolean };

export async function createAppointment(rawInput: unknown) {
  return bookAppointment(createAppointmentSchema.parse(rawInput), { admin: false });
}

export async function createAdminAppointment(rawInput: unknown) {
  const { depositRequired, ...input } = createAdminAppointmentSchema.parse(rawInput);
  return bookAppointment(input, { admin: true, depositRequired });
}

async function bookAppointment(input: CreateAppointmentInput, mode: BookingMode) {
  const startsAt = DateTime.fromISO(input.startsAt, { setZone: true });

  if (!startsAt.isValid) {
    throw new HttpError(400, 'Horario invalido.');
  }

  const date = startsAt.setZone(env.BUSINESS_TIMEZONE).toISODate();

  if (!date) {
    throw new HttpError(400, 'Fecha invalida.');
  }

  const availability = await calculateAvailability({
    date,
    serviceIds: input.serviceIds,
    staffId: input.staffId
  });

  const requestedStart = startsAt.toUTC().toMillis();
  const matchingSlot = availability.slots.find((slot) => (
    DateTime.fromISO(slot.startsAt).toUTC().toMillis() === requestedStart
      && slot.staffId === input.staffId
  ));

  if (!matchingSlot) {
    throw new HttpError(409, 'Ese horario no esta dentro de la agenda disponible.');
  }

  if (!matchingSlot.isAvailable) {
    throw new HttpError(409, 'Ese turno ya esta reservado.');
  }

  if (!supabase) {
    const person = { firstName: input.client.firstName, lastName: input.client.lastName };
    const loyalty = stampFor(await getNextStamps([person]), person);
    const demoPriced = await priceServicesForStaff(await getActiveServicesByIds(input.serviceIds), input.staffId);
    return { appointment: { ...buildDemoAppointmentResponse(input, matchingSlot, mode, demoPriced).appointment, loyalty } };
  }

  const services = await priceServicesForStaff(await getActiveServicesByIds(input.serviceIds), input.staffId);
  const totalDuration = services.reduce((sum, service) => sum + Number(service.duration_minutes), 0);
  const totalPrice = services.reduce((sum, service) => sum + Number(service.price), 0);
  const settings = await getShopSettings();
  const staffInfo = await getStaffBookingInfo(input.staffId);
  // La seña general es la llave maestra; cada profesional puede no pedirla.
  const defaultDeposit = Boolean(settings.require_deposit_for_late_cancellation) && staffInfo.requiresDeposit;
  const depositRequired = mode.admin && mode.depositRequired !== undefined ? mode.depositRequired : defaultDeposit;
  const depositAmount = roundMoney(totalPrice * (Number(settings.deposit_percentage) / 100));
  const cancellationCutoffAt = startsAt
    .minus({ minutes: Number(settings.cancellation_notice_minutes) })
    .toUTC()
    .toISO();
  const transfer = buildTransferDetails(settings);
  const staffWhatsappPhone = staffInfo.phone;

  const { data: client, error: clientError } = await supabase
    .from('clients')
    .insert({
      first_name: input.client.firstName,
      last_name: input.client.lastName,
      phone: input.client.phone,
      email: input.client.email || null,
      notes: input.client.notes || null
    })
    .select('id')
    .single<{ id: string }>();

  if (clientError || !client) {
    throw new HttpError(502, 'No se pudo crear el cliente.', clientError);
  }

  const baseAppointmentPayload = {
    client_id: client.id,
    staff_id: input.staffId,
    starts_at: matchingSlot.startsAt,
    ends_at: matchingSlot.endsAt,
    status: mode.admin ? 'confirmed' : 'pending',
    notes: input.notes || null,
    total_duration_minutes: totalDuration,
    total_price: totalPrice
  };

  const appointmentPayload = {
    ...baseAppointmentPayload,
    deposit_required: depositRequired,
    deposit_amount: depositRequired ? depositAmount : 0,
    deposit_status: depositRequired ? 'pending' : 'not_required',
    cancellation_cutoff_at: cancellationCutoffAt
  };

  let { data: appointment, error: appointmentError } = await supabase
    .from('appointments')
    .insert(appointmentPayload)
    .select('id, public_code, starts_at, ends_at, total_price, deposit_required, deposit_amount, deposit_status')
    .single();

  if (appointmentError && isMissingSchemaError(appointmentError)) {
    const retry = await supabase
      .from('appointments')
      .insert(baseAppointmentPayload)
      .select('id, public_code, starts_at, ends_at, total_price')
      .single();

    appointment = retry.data
      ? {
          ...retry.data,
          deposit_required: depositRequired,
          deposit_amount: depositRequired ? depositAmount : 0,
          deposit_status: depositRequired ? 'pending' : 'not_required'
        }
      : null;
    appointmentError = retry.error;
  }

  if (appointmentError || !appointment) {
    throw new HttpError(409, 'No se pudo reservar el turno. Es posible que alguien haya tomado ese horario.', appointmentError);
  }

  const appointmentServices = services.map((service, index) => ({
    appointment_id: appointment.id,
    service_id: service.id,
    position: index + 1,
    service_name_at_booking: service.name,
    duration_minutes: Number(service.duration_minutes),
    price_at_booking: Number(service.price)
  }));

  const { error: appointmentServicesError } = await supabase
    .from('appointment_services')
    .insert(appointmentServices);

  if (appointmentServicesError) {
    await supabase.from('appointments').delete().eq('id', appointment.id);
    throw new HttpError(502, 'No se pudieron asociar los servicios al turno.', appointmentServicesError);
  }

  // El barbero que lo carga ya sabe del turno: solo se avisa en las reservas de la web.
  // Sello que suma este corte (los turnos pendientes no cuentan como visita todavía).
  const person = { firstName: input.client.firstName, lastName: input.client.lastName };
  const loyalty = stampFor(await getNextStamps([person]), person);

  if (!mode.admin) {
    try {
      await sendNewAppointmentPush({
        loyaltyReward: loyalty?.reward ?? null,
        clientName: `${input.client.firstName} ${input.client.lastName}`.trim(),
        startsAt: appointment.starts_at,
        staffId: input.staffId,
        staffName: matchingSlot.staffName,
        services,
        depositRequired
      });
    } catch (error) {
      console.warn('No se pudo enviar la notificacion push de nuevo turno.', error);
    }
  }

  return {
    appointment: {
      publicCode: appointment.public_code,
      startsAt: appointment.starts_at,
      endsAt: appointment.ends_at,
      staffName: matchingSlot.staffName,
      totalPrice,
      depositRequired: appointment.deposit_required,
      depositAmount: Number(appointment.deposit_amount),
      depositStatus: appointment.deposit_status,
      cancellationCutoffAt,
      transfer,
      businessWhatsappPhone: settings.whatsapp_phone || '',
      staffWhatsappPhone,
      loyalty
    }
  };
}

// WhatsApp del profesional elegido y si pide seña. Si las columnas todavía no existen
// (migración pendiente) se usa el WhatsApp del local y la seña general.
async function getStaffBookingInfo(staffId: string) {
  const fallback = { phone: '', requiresDeposit: true };

  if (!supabase) {
    return fallback;
  }

  const { data, error } = await supabase
    .from('staff')
    .select('phone, requires_deposit')
    .eq('id', staffId)
    .maybeSingle<{ phone: string | null; requires_deposit: boolean | null }>();

  if (error) {
    if (!isMissingSchemaError(error)) {
      console.warn('No se pudieron obtener los datos del profesional.', error);
      return fallback;
    }

    const { data: legacy } = await supabase
      .from('staff')
      .select('phone')
      .eq('id', staffId)
      .maybeSingle<{ phone: string | null }>();
    return { phone: legacy?.phone ?? '', requiresDeposit: true };
  }

  return { phone: data?.phone ?? '', requiresDeposit: data?.requires_deposit ?? true };
}

export async function cancelAppointment(publicCode: string) {
  if (!supabase) {
    return { cancelled: true };
  }

  const { data: appointment, error } = await supabase
    .from('appointments')
    .select('id, starts_at, status, deposit_required, deposit_amount, cancellation_cutoff_at')
    .eq('public_code', publicCode.toUpperCase())
    .maybeSingle();

  if (error) {
    throw new HttpError(502, 'No se pudo buscar el turno.', error);
  }

  if (!appointment) {
    throw new HttpError(404, 'Turno no encontrado.');
  }

  if (appointment.status === 'cancelled') {
    return { cancelled: true };
  }

  const cutoff = appointment.cancellation_cutoff_at
    ? DateTime.fromISO(appointment.cancellation_cutoff_at)
    : DateTime.fromISO(appointment.starts_at).minus({ minutes: 120 });

  if (DateTime.utc() >= cutoff.toUTC()) {
    throw new HttpError(409, 'No se puede cancelar online dentro del plazo mínimo. Contactá al local para resolver la seña.', {
      depositRequired: appointment.deposit_required,
      depositAmount: appointment.deposit_amount
    });
  }

  const { error: updateError } = await supabase
    .from('appointments')
    .update({ status: 'cancelled' })
    .eq('id', appointment.id);

  if (updateError) {
    throw new HttpError(502, 'No se pudo cancelar el turno.', updateError);
  }

  return { cancelled: true };
}

function buildDemoAppointmentResponse(input: CreateAppointmentInput, slot: { startsAt: string; endsAt: string; staffName: string }, mode: BookingMode, services: Array<{ name: string; duration_minutes: number; price: number }>) {
  const totalPrice = services.reduce((sum, service) => sum + service.price, 0);
  const depositAmount = roundMoney(totalPrice * 0.5);
  const person = demoStaff.find((item) => item.id === input.staffId);
  const depositRequired = mode.admin && mode.depositRequired !== undefined ? mode.depositRequired : person?.requires_deposit !== false;

  // En modo demo los turnos anotados desde el panel quedan en memoria para poder probarlos.
  if (mode.admin) {
    demoAppointments.push({
      id: randomUUID(),
      publicCode: 'DEMO1234',
      startsAt: slot.startsAt,
      endsAt: slot.endsAt,
      status: 'confirmed',
      notes: null,
      totalDurationMinutes: 45,
      totalPrice,
      depositRequired,
      depositAmount: depositRequired ? depositAmount : 0,
      depositStatus: depositRequired ? 'pending' : 'not_required',
      clientName: `${input.client.firstName} ${input.client.lastName}`,
      clientFirstName: input.client.firstName,
      clientLastName: input.client.lastName,
      clientPhone: input.client.phone,
      staffId: input.staffId,
      staffName: slot.staffName,
      services: services.map((service) => ({ name: service.name, durationMinutes: service.duration_minutes, price: service.price }))
    });
  }

  return {
    appointment: {
      publicCode: 'DEMO1234',
      startsAt: slot.startsAt,
      endsAt: slot.endsAt,
      staffName: slot.staffName,
      totalPrice,
      depositRequired,
      depositAmount: depositRequired ? depositAmount : 0,
      depositStatus: depositRequired ? 'pending' : 'not_required',
      cancellationCutoffAt: DateTime.fromISO(slot.startsAt).minus({ minutes: 120 }).toUTC().toISO(),
      transfer: buildTransferDetails(defaultSettings),
      businessWhatsappPhone: defaultSettings.whatsapp_phone,
      staffWhatsappPhone: person?.phone ?? ''
    }
  };
}

function buildTransferDetails(settings: {
  transfer_holder?: string | null;
  transfer_alias?: string | null;
  transfer_cbu?: string | null;
}) {
  return {
    holder: settings.transfer_holder || defaultSettings.transfer_holder,
    alias: settings.transfer_alias || defaultSettings.transfer_alias,
    cbu: settings.transfer_cbu || defaultSettings.transfer_cbu
  };
}

function roundMoney(value: number) {
  return Math.round(value * 100) / 100;
}
