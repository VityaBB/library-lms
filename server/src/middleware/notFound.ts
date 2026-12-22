import type { RequestHandler } from 'express';
import { AppError } from '../shared/AppError.js';

export const notFound: RequestHandler = (req, _res, next) => {
  next(new AppError('NOT_FOUND', 404, `Маршрут ${req.method} ${req.path} не найден`));
};
