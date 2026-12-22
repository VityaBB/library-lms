import { Router } from 'express';
import { env } from '../../config/env.js';
import { pool, query } from '../../db/pool.js';
import { AppError } from '../../shared/AppError.js';
import { asyncHandler } from '../../shared/asyncHandler.js';
import { logger } from '../../shared/logger.js';

export const healthRouter: Router = Router();

healthRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    try {
      await query(pool, 'SELECT 1');
    } catch (error) {
      logger.warn({ err: error, requestId: req.id }, 'Health check: database is unavailable');
      throw new AppError('SERVICE_UNAVAILABLE', 503, 'База данных недоступна');
    }

    res.status(200).json({
      status: 'ok',
      db: 'up',
      version: env.APP_VERSION,
      timestamp: new Date().toISOString(),
    });
  }),
);
