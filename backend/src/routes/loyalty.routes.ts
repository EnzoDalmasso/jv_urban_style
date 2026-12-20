import { Router } from 'express';
import { getLoyalty, getLoyaltyCardForClient } from '../controllers/loyalty.controller.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { rateLimit } from '../middleware/rateLimit.js';

export const loyaltyRouter = Router();

loyaltyRouter.get('/', asyncHandler(getLoyalty));

// Limitado para que no se pueda recorrer la base probando nombres.
loyaltyRouter.get('/card', rateLimit({
  keyPrefix: 'loyalty-card',
  windowMs: 15 * 60 * 1000,
  max: 20
}), asyncHandler(getLoyaltyCardForClient));
