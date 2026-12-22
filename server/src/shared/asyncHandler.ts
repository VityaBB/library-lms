import type { NextFunction, Request, RequestHandler, Response } from 'express';

/** Оборачивает sync/async обработчик: любые thrown/rejected ошибки передаются в next(error). */
export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => unknown,
): RequestHandler {
  return (req, res, next) => {
    try {
      void Promise.resolve(fn(req, res, next)).catch(next);
    } catch (error) {
      next(error);
    }
  };
}
