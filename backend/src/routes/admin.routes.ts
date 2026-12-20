import { Router } from 'express';
import {
  getSummary,
  getPushConfig,
  patchAppointmentClient,
  postAdminAppointment,
  patchAppointmentDeposit,
  patchAppointmentStatus,
  patchFixedAppointment,
  patchService,
  patchStaff,
  patchSettings,
  postFixedAppointment,
  postPushSubscription,
  postPushTest,
  postService,
  postStaff,
  postSpecialHours,
  putBusinessHours,
  removeFixedAppointment,
  removeService,
  removeStaff,
  removeSpecialHours
} from '../controllers/admin.controller.js';
import {
  getAdminGallery,
  patchGalleryItem,
  postGalleryItem,
  postGalleryUploadUrl,
  putGalleryOrder,
  removeGalleryItem
} from '../controllers/gallery.controller.js';
import { getLoyalty, getLoyaltyClients, putLoyalty } from '../controllers/loyalty.controller.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { requireAdmin } from '../middleware/adminAuth.js';
import { rateLimit } from '../middleware/rateLimit.js';

export const adminRouter = Router();

adminRouter.use(rateLimit({
  keyPrefix: 'admin',
  windowMs: 15 * 60 * 1000,
  max: 120
}));
adminRouter.use(requireAdmin);
adminRouter.get('/summary', asyncHandler(getSummary));
adminRouter.get('/push-config', asyncHandler(getPushConfig));
adminRouter.post('/push-subscriptions', asyncHandler(postPushSubscription));
adminRouter.post('/push-test', asyncHandler(postPushTest));
adminRouter.patch('/settings', asyncHandler(patchSettings));
adminRouter.post('/services', asyncHandler(postService));
adminRouter.patch('/services/:id', asyncHandler(patchService));
adminRouter.delete('/services/:id', asyncHandler(removeService));
adminRouter.post('/staff', asyncHandler(postStaff));
adminRouter.patch('/staff/:id', asyncHandler(patchStaff));
adminRouter.delete('/staff/:id', asyncHandler(removeStaff));
adminRouter.put('/business-hours', asyncHandler(putBusinessHours));
adminRouter.post('/special-hours', asyncHandler(postSpecialHours));
adminRouter.delete('/special-hours/:id', asyncHandler(removeSpecialHours));
adminRouter.post('/fixed-appointments', asyncHandler(postFixedAppointment));
adminRouter.patch('/fixed-appointments/:id', asyncHandler(patchFixedAppointment));
adminRouter.delete('/fixed-appointments/:id', asyncHandler(removeFixedAppointment));
adminRouter.post('/appointments', asyncHandler(postAdminAppointment));
adminRouter.patch('/appointments/:id/deposit', asyncHandler(patchAppointmentDeposit));
adminRouter.patch('/appointments/:id/status', asyncHandler(patchAppointmentStatus));
adminRouter.patch('/appointments/:id/client', asyncHandler(patchAppointmentClient));
adminRouter.get('/gallery', asyncHandler(getAdminGallery));
adminRouter.post('/gallery/upload-url', asyncHandler(postGalleryUploadUrl));
adminRouter.post('/gallery', asyncHandler(postGalleryItem));
adminRouter.put('/gallery/order', asyncHandler(putGalleryOrder));
adminRouter.patch('/gallery/:id', asyncHandler(patchGalleryItem));
adminRouter.delete('/gallery/:id', asyncHandler(removeGalleryItem));
adminRouter.get('/loyalty', asyncHandler(getLoyalty));
adminRouter.put('/loyalty', asyncHandler(putLoyalty));
adminRouter.get('/loyalty/clients', asyncHandler(getLoyaltyClients));
