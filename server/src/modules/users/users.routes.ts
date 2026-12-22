import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { requireRole } from '../../middleware/rbac.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../shared/asyncHandler.js';
import { idParamSchema } from '../../shared/schemas.js';
import * as usersController from './users.controller.js';
import {
  changePasswordSchema,
  createUserSchema,
  listUsersQuerySchema,
  updateMeSchema,
  updateUserSchema,
} from './users.schemas.js';

export const usersRouter: Router = Router();

usersRouter.use(authenticate);

usersRouter.get('/me', asyncHandler(usersController.getMe));
usersRouter.patch(
  '/me',
  validate({ body: updateMeSchema }),
  asyncHandler(usersController.updateMe),
);
usersRouter.post(
  '/me/password',
  validate({ body: changePasswordSchema }),
  asyncHandler(usersController.changePassword),
);

usersRouter.get(
  '/',
  requireRole('admin'),
  validate({ query: listUsersQuerySchema }),
  asyncHandler(usersController.listUsers),
);
usersRouter.post(
  '/',
  requireRole('admin'),
  validate({ body: createUserSchema }),
  asyncHandler(usersController.createUser),
);
usersRouter.get(
  '/:id',
  requireRole('admin'),
  validate({ params: idParamSchema }),
  asyncHandler(usersController.getUser),
);
usersRouter.patch(
  '/:id',
  requireRole('admin'),
  validate({ params: idParamSchema, body: updateUserSchema }),
  asyncHandler(usersController.updateUser),
);
