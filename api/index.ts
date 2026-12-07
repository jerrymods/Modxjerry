import type { Request, Response } from 'express';
import { createApiApp } from '../server/app.ts';
import { ensureBootstrapped } from '../server/db.ts';

const apiApp = createApiApp();

export default async function handler(req: Request, res: Response) {
  await ensureBootstrapped();
  return apiApp(req, res);
}
