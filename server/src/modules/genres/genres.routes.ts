import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { requireRole } from '../../middleware/rbac.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../shared/asyncHandler.js';
import { idParamSchema } from '../../shared/schemas.js';
import * as genresController from './genres.controller.js';
import { genreInputSchema } from './genres.schemas.js';

export const genresRouter: Router = Router();

genresRouter.get('/', asyncHandler(genresController.listGenres));

genresRouter.post(
  '/',
  authenticate,
  requireRole('admin'),
  validate({ body: genreInputSchema }),
  asyncHandler(genresController.createGenre),
);
genresRouter.put(
  '/:id',
  authenticate,
  requireRole('admin'),
  validate({ params: idParamSchema, body: genreInputSchema }),
  asyncHandler(genresController.updateGenre),
);
genresRouter.delete(
  '/:id',
  authenticate,
  requireRole('admin'),
  validate({ params: idParamSchema }),
  asyncHandler(genresController.deleteGenre),
);
