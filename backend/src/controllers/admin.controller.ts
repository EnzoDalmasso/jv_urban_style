import type { Request, Response } from 'express';
import { z } from 'zod';
import {
  createFixedAppointment,
  createService,
  createStaff,
  deactivateService,
  deactivateStaff,
  deleteFixedAppointment,
  deleteSpecialHours,
  getAdminSummary,
  saveBusinessHours,
  saveSpecialHours,
  updateAppointmentClient,
  updateAppointmentDeposit,
  updateAppointmentStatus,
  updateFixedAppointment,
  updateService,
  updateStaff,
  updateSettings
} from '../services/admin.service.js';
import { createAdminAppointment } from '../services/appointments.service.js';
import { getPushPublicConfig, savePushSubscription, sendTestPushToSubscription } from '../services/push.service.js';

export async function getSummary(req: Request, res: Response) {
  const query = z.object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
  }).parse(req.query);

  const summary = await getAdminSummary(query.date);
  res.json(summary);
}

export async function patchSettings(req: Request, res: Response) {
  const settings = await updateSettings(req.body);
  res.json({ settings });
}

export async function patchService(req: Request, res: Response) {
  const params = z.object({ id: z.string().uuid() }).parse(req.params);
  const service = await updateService(params.id, req.body);
  res.json({ service });
}

export async function postService(req: Request, res: Response) {
  const service = await createService(req.body);
  res.status(201).json({ service });
}

export async function removeService(req: Request, res: Response) {
  const params = z.object({ id: z.string().uuid() }).parse(req.params);
  const service = await deactivateService(params.id);
  res.json({ service });
}

export async function patchStaff(req: Request, res: Response) {
  const params = z.object({ id: z.string().uuid() }).parse(req.params);
  const staff = await updateStaff(params.id, req.body);
  res.json({ staff });
}

export async function postStaff(req: Request, res: Response) {
  const staff = await createStaff(req.body);
  res.status(201).json({ staff });
}

export async function removeStaff(req: Request, res: Response) {
  const params = z.object({ id: z.string().uuid() }).parse(req.params);
  const staff = await deactivateStaff(params.id);
  res.json({ staff });
}

export async function putBusinessHours(req: Request, res: Response) {
  const businessHours = await saveBusinessHours(req.body);
  res.json({ businessHours });
}

export async function postSpecialHours(req: Request, res: Response) {
  const specialHours = await saveSpecialHours(req.body);
  res.status(201).json({ specialHours });
}

export async function removeSpecialHours(req: Request, res: Response) {
  const params = z.object({ id: z.string().uuid() }).parse(req.params);
  const result = await deleteSpecialHours(params.id);
  res.json(result);
}

export async function postFixedAppointment(req: Request, res: Response) {
  const fixedAppointment = await createFixedAppointment(req.body);
  res.status(201).json({ fixedAppointment });
}

export async function patchFixedAppointment(req: Request, res: Response) {
  const params = z.object({ id: z.string().uuid() }).parse(req.params);
  const fixedAppointment = await updateFixedAppointment(params.id, req.body);
  res.json({ fixedAppointment });
}

export async function removeFixedAppointment(req: Request, res: Response) {
  const params = z.object({ id: z.string().uuid() }).parse(req.params);
  const result = await deleteFixedAppointment(params.id);
  res.json(result);
}

export async function patchAppointmentStatus(req: Request, res: Response) {
  const params = z.object({ id: z.string().uuid() }).parse(req.params);
  const appointment = await updateAppointmentStatus(params.id, req.body);
  res.json({ appointment });
}

export async function patchAppointmentDeposit(req: Request, res: Response) {
  const params = z.object({ id: z.string().uuid() }).parse(req.params);
  const appointment = await updateAppointmentDeposit(params.id, req.body);
  res.json({ appointment });
}

export async function getPushConfig(_req: Request, res: Response) {
  res.json(getPushPublicConfig());
}

export async function postPushSubscription(req: Request, res: Response) {
  const result = await savePushSubscription(req.body, req.header('user-agent'));
  res.status(201).json(result);
}

export async function postPushTest(req: Request, res: Response) {
  const result = await sendTestPushToSubscription(req.body);
  res.json(result);
}

export async function patchAppointmentClient(req: Request, res: Response) {
  const params = z.object({ id: z.string().uuid() }).parse(req.params);
  const appointment = await updateAppointmentClient(params.id, req.body);
  res.json({ appointment });
}

export async function postAdminAppointment(req: Request, res: Response) {
  res.status(201).json(await createAdminAppointment(req.body));
}
