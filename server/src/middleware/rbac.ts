import type { RequestHandler } from 'express';
import { AppError } from '../shared/AppError.js';
import type { UserRole } from '../shared/user.js';

export function requireRole(...roles: UserRole[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) {
      next(new AppError('UNAUTHORIZED', 401, 'Требуется аутентификация'));
      return;
    }

    if (!roles.includes(req.user.role)) {
      next(new AppError('FORBIDDEN', 403, 'Недостаточно прав для выполнения операции'));
      return;
    }

    next();
  };
}
