import type { Request, Response } from 'express';
import * as reportsService from './reports.service.js';

export async function getSummary(_req: Request, res: Response): Promise<void> {
  const summary = await reportsService.getSummary();
  res.status(200).json({ data: summary });
}
