import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { requireRole } from '../../middleware/rbac.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../shared/asyncHandler.js';
import { idParamSchema } from '../../shared/schemas.js';
import * as loansController from './loans.controller.js';
import { issueLoanSchema, listLoansQuerySchema, listMyLoansQuerySchema } from './loans.schemas.js';

export const loansRouter: Router = Router();

loansRouter.use(authenticate);

loansRouter.get(
  '/',
  requireRole('admin'),
  validate({ query: listLoansQuerySchema }),
  asyncHandler(loansController.listLoans),
);
loansRouter.post(
  '/',
  requireRole('admin'),
  validate({ body: issueLoanSchema }),
  asyncHandler(loansController.issueLoan),
);
loansRouter.get(
  '/my',
  validate({ query: listMyLoansQuerySchema }),
  asyncHandler(loansController.listMyLoans),
);
loansRouter.get('/:id', validate({ params: idParamSchema }), asyncHandler(loansController.getLoan));
loansRouter.post(
  '/:id/return',
  requireRole('admin'),
  validate({ params: idParamSchema }),
  asyncHandler(loansController.returnLoan),
);
loansRouter.post(
  '/:id/renew',
  validate({ params: idParamSchema }),
  asyncHandler(loansController.renewLoan),
);
