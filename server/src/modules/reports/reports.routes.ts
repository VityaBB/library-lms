import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { requireRole } from '../../middleware/rbac.js';
import { asyncHandler } from '../../shared/asyncHandler.js';
import * as reportsController from './reports.controller.js';

export const reportsRouter: Router = Router();

reportsRouter.get(
  '/summary',
  authenticate,
  requireRole('admin'),
  asyncHandler(reportsController.getSummary),
);
