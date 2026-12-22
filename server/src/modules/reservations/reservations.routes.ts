import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { requireRole } from '../../middleware/rbac.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../shared/asyncHandler.js';
import { idParamSchema } from '../../shared/schemas.js';
import * as reservationsController from './reservations.controller.js';
import {
  createReservationSchema,
  listMyReservationsQuerySchema,
  listReservationsQuerySchema,
} from './reservations.schemas.js';

export const reservationsRouter: Router = Router();

reservationsRouter.use(authenticate);

reservationsRouter.post(
  '/',
  requireRole('reader'),
  validate({ body: createReservationSchema }),
  asyncHandler(reservationsController.createReservation),
);
reservationsRouter.get(
  '/my',
  validate({ query: listMyReservationsQuerySchema }),
  asyncHandler(reservationsController.listMyReservations),
);
reservationsRouter.get(
  '/',
  requireRole('admin'),
  validate({ query: listReservationsQuerySchema }),
  asyncHandler(reservationsController.listReservations),
);
reservationsRouter.delete(
  '/:id',
  validate({ params: idParamSchema }),
  asyncHandler(reservationsController.cancelReservation),
);
