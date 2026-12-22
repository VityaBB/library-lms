import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { requireRole } from '../../middleware/rbac.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../shared/asyncHandler.js';
import { bookIdParamSchema, idParamSchema } from '../../shared/schemas.js';
import * as copiesController from './copies.controller.js';
import { copyInputSchema, copyUpdateSchema } from './copies.schemas.js';

export const copiesRouter: Router = Router();

copiesRouter.get(
  '/books/:bookId/copies',
  authenticate,
  requireRole('admin'),
  validate({ params: bookIdParamSchema }),
  asyncHandler(copiesController.listCopies),
);
copiesRouter.post(
  '/books/:bookId/copies',
  authenticate,
  requireRole('admin'),
  validate({ params: bookIdParamSchema, body: copyInputSchema }),
  asyncHandler(copiesController.createCopy),
);
copiesRouter.patch(
  '/copies/:id',
  authenticate,
  requireRole('admin'),
  validate({ params: idParamSchema, body: copyUpdateSchema }),
  asyncHandler(copiesController.updateCopy),
);
copiesRouter.delete(
  '/copies/:id',
  authenticate,
  requireRole('admin'),
  validate({ params: idParamSchema }),
  asyncHandler(copiesController.deleteCopy),
);
