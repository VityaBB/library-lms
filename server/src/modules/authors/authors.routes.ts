import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { requireRole } from '../../middleware/rbac.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../shared/asyncHandler.js';
import { idParamSchema } from '../../shared/schemas.js';
import * as authorsController from './authors.controller.js';
import { authorInputSchema, listAuthorsQuerySchema } from './authors.schemas.js';

export const authorsRouter: Router = Router();

authorsRouter.get(
  '/',
  validate({ query: listAuthorsQuerySchema }),
  asyncHandler(authorsController.listAuthors),
);
authorsRouter.get(
  '/:id',
  validate({ params: idParamSchema }),
  asyncHandler(authorsController.getAuthor),
);

authorsRouter.post(
  '/',
  authenticate,
  requireRole('admin'),
  validate({ body: authorInputSchema }),
  asyncHandler(authorsController.createAuthor),
);
authorsRouter.put(
  '/:id',
  authenticate,
  requireRole('admin'),
  validate({ params: idParamSchema, body: authorInputSchema }),
  asyncHandler(authorsController.updateAuthor),
);
authorsRouter.delete(
  '/:id',
  authenticate,
  requireRole('admin'),
  validate({ params: idParamSchema }),
  asyncHandler(authorsController.deleteAuthor),
);
