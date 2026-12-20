import type { Request, Response } from 'express';
import { getLoyaltyCard, getLoyaltyConfig, searchLoyaltyClients, updateLoyaltyConfig } from '../services/loyalty.service.js';

export async function getLoyalty(_req: Request, res: Response) {
  res.json({ loyalty: await getLoyaltyConfig() });
}

export async function getLoyaltyCardForClient(req: Request, res: Response) {
  res.json({ card: await getLoyaltyCard(req.query) });
}

export async function putLoyalty(req: Request, res: Response) {
  res.json({ loyalty: await updateLoyaltyConfig(req.body) });
}

export async function getLoyaltyClients(req: Request, res: Response) {
  res.json({ clients: await searchLoyaltyClients(req.query) });
}
