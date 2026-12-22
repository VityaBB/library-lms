import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { requireRole } from '../../middleware/rbac.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../shared/asyncHandler.js';
import { idParamSchema } from '../../shared/schemas.js';
import * as booksController from './books.controller.js';
import { bookInputSchema, listBooksQuerySchema } from './books.schemas.js';

export const booksRouter: Router = Router();

booksRouter.get(
  '/',
  validate({ query: listBooksQuerySchema }),
  asyncHandler(booksController.listBooks),
);
booksRouter.get('/:id', validate({ params: idParamSchema }), asyncHandler(booksController.getBook));

booksRouter.post(
  '/',
  authenticate,
  requireRole('admin'),
  validate({ body: bookInputSchema }),
  asyncHandler(booksController.createBook),
);
booksRouter.put(
  '/:id',
  authenticate,
  requireRole('admin'),
  validate({ params: idParamSchema, body: bookInputSchema }),
  asyncHandler(booksController.updateBook),
);
booksRouter.delete(
  '/:id',
  authenticate,
  requireRole('admin'),
  validate({ params: idParamSchema }),
  asyncHandler(booksController.deleteBook),
);
