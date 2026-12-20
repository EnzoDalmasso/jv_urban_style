import webPush from 'web-push';
import { DateTime } from 'luxon';
import { z } from 'zod';
import { env } from '../config/env.js';
import { supabase } from '../lib/supabase.js';
import { HttpError } from '../utils/httpError.js';
import { isMissingSchemaError } from '../utils/supabaseError.js';

const pushSubscriptionSchema = z.object({
  endpoint: z.string().url(),
  expirationTime: z.number().nullable().optional(),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1)
  })
});

type PushSubscriptionInput = z.infer<typeof pushSubscriptionSchema>;

// staffId: de qué profesional son los avisos de este dispositivo; null = todos los turnos.
const savePushSubscriptionSchema = pushSubscriptionSchema.extend({
  staffId: z.string().uuid().nullable().optional()
});

type NewAppointmentPushInput = {
  clientName: string;
  startsAt: string;
  staffId: string;
  staffName: string;
  services: Array<{ name: string }>;
  depositRequired: boolean;
  // Premio de la tarjeta de fidelidad que le toca en este corte (por ejemplo "50% OFF").
  loyaltyReward?: string | null;
};

type PushSubscriptionRow = {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
};

type PushPayload = {
  title: string;
  body: string;
  url: string;
  tag: string;
};

let configured = false;

function configureWebPush() {
  if (configured) {
    return true;
  }

  if (!env.WEB_PUSH_PUBLIC_KEY || !env.WEB_PUSH_PRIVATE_KEY) {
    return false;
  }

  webPush.setVapidDetails(
    env.WEB_PUSH_SUBJECT,
    env.WEB_PUSH_PUBLIC_KEY,
    env.WEB_PUSH_PRIVATE_KEY
  );
  configured = true;
  return true;
}

export function getPushPublicConfig() {
  return {
    publicKey: env.WEB_PUSH_PUBLIC_KEY ?? '',
    enabled: Boolean(env.WEB_PUSH_PUBLIC_KEY && env.WEB_PUSH_PRIVATE_KEY)
  };
}

export async function savePushSubscription(rawInput: unknown, userAgent?: string) {
  const subscription = savePushSubscriptionSchema.parse(rawInput);

  if (!supabase) {
    return { saved: true };
  }

  const row = {
    endpoint: subscription.endpoint,
    p256dh: subscription.keys.p256dh,
    auth: subscription.keys.auth,
    user_agent: userAgent ?? null,
    last_seen_at: new Date().toISOString()
  };
  const upsert = (values: Record<string, unknown>) => supabase!
    .from('push_subscriptions')
    .upsert(values, { onConflict: 'endpoint' })
    .select('id')
    .single();

  let { data, error } = await upsert({ ...row, staff_id: subscription.staffId ?? null });

  // Sin la columna staff_id (migración pendiente) se guarda igual, para todos los turnos.
  if (error && isMissingSchemaError(error)) {
    ({ data, error } = await upsert(row));
  }

  if (error) {
    if (isMissingSchemaError(error)) {
      throw new HttpError(409, 'Falta ejecutar la migracion SQL de notificaciones push en Supabase.', error);
    }

    throw new HttpError(502, 'No se pudo guardar el dispositivo para notificaciones.', error);
  }

  return { saved: true, id: data?.id };
}

export async function sendNewAppointmentPush(input: NewAppointmentPushInput) {
  const startsAt = DateTime.fromISO(input.startsAt)
    .setZone(env.BUSINESS_TIMEZONE)
    .toFormat('dd/MM HH:mm');
  const serviceText = input.services.map((service) => service.name).join(', ');

  return sendPushToSavedDevices({
    title: 'Nuevo turno solicitado',
    body: `${input.clientName} pidio ${serviceText} con ${input.staffName} para ${startsAt}. ${input.depositRequired ? 'Pendiente de seña.' : 'Pendiente de aceptacion.'}${input.loyaltyReward ? ` Este corte tiene ${input.loyaltyReward} por la tarjeta de fidelidad.` : ''}`,
    url: '/admin',
    tag: `new-appointment-${input.startsAt}`
  }, undefined, input.staffId);
}

export async function sendTestPush() {
  return sendPushToSavedDevices({
    title: 'Notificaciones activas',
    body: 'Este dispositivo ya puede recibir avisos de nuevos turnos.',
    url: '/admin',
    tag: `push-test-${Date.now()}`
  });
}

export async function sendTestPushToSubscription(rawInput: unknown) {
  const subscription = pushSubscriptionSchema.parse(rawInput);

  return sendPushToSavedDevices({
    title: 'Notificaciones activas',
    body: 'Este dispositivo ya puede recibir avisos de nuevos turnos.',
    url: '/admin',
    tag: `push-test-${Date.now()}`
  }, [subscription]);
}

// Con staffId avisa solo a los dispositivos de ese profesional y a los de "todos los turnos".
async function sendPushToSavedDevices(payloadInput: PushPayload, directSubscriptions?: PushSubscriptionInput[], staffId?: string) {
  if (!configureWebPush() || !supabase) {
    return { sent: 0, failed: 0, error: 'Faltan claves WEB_PUSH en el backend.' };
  }

  const supabaseClient = supabase;
  let subscriptions: Array<PushSubscriptionRow | PushSubscriptionInput> = directSubscriptions ?? [];

  if (!directSubscriptions) {
    const query = () => supabaseClient.from('push_subscriptions').select('id, endpoint, p256dh, auth');
    let { data, error } = staffId
      ? await query().or(`staff_id.is.null,staff_id.eq.${staffId}`).returns<PushSubscriptionRow[]>()
      : await query().returns<PushSubscriptionRow[]>();

    if (error && staffId && isMissingSchemaError(error)) {
      ({ data, error } = await query().returns<PushSubscriptionRow[]>());
    }

    if (error) {
      if (isMissingSchemaError(error)) {
        throw new HttpError(409, 'Falta ejecutar la migracion SQL de notificaciones push en Supabase.', error);
      }

      console.warn('No se pudieron obtener suscripciones push.', error);
      return { sent: 0, failed: 1, error: error.message };
    }

    subscriptions = data ?? [];
  }

  if (subscriptions.length === 0) {
    return { sent: 0, failed: 0, error: 'No hay dispositivos guardados.' };
  }

  const payload = JSON.stringify(payloadInput);
  const results = await Promise.allSettled(subscriptions.map((row) => (
    webPush.sendNotification({
      endpoint: row.endpoint,
      keys: {
        p256dh: 'keys' in row ? row.keys.p256dh : row.p256dh,
        auth: 'keys' in row ? row.keys.auth : row.auth
      }
    }, payload)
  )));

  await Promise.all(results.map(async (result, index) => {
    if (result.status === 'fulfilled') {
      return;
    }

    const row = subscriptions[index];
    const error = result.reason;

    const shouldDeleteSubscription = error?.statusCode === 404
      || error?.statusCode === 410
      || (error?.statusCode === 403 && String(error?.body ?? '').includes('BadJwtToken'));

    if ('id' in row && shouldDeleteSubscription) {
      await supabaseClient.from('push_subscriptions').delete().eq('id', row.id);
    } else {
      console.warn('No se pudo enviar notificacion push.', error);
    }
  }));

  const rejected = results.find((result) => result.status === 'rejected');

  return {
    sent: results.filter((result) => result.status === 'fulfilled').length,
    failed: results.filter((result) => result.status === 'rejected').length,
    error: rejected?.status === 'rejected' ? formatPushError(rejected.reason) : undefined
  };
}

function formatPushError(error: any) {
  const parts = [
    error?.message,
    error?.statusCode ? `status ${error.statusCode}` : null,
    error?.body ? `body ${String(error.body).slice(0, 180)}` : null
  ].filter(Boolean);

  return parts.join(' - ') || 'Error desconocido al enviar push.';
}
