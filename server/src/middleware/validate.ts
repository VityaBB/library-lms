import type { Request, RequestHandler } from 'express';
import { ZodError, type ZodType } from 'zod';
import { AppError } from '../shared/AppError.js';

export interface ValidationSchemas {
  body?: ZodType;
  query?: ZodType;
  params?: ZodType;
}

export interface ValidationIssue {
  path: string;
  message: string;
}

export function formatZodIssues(error: ZodError): ValidationIssue[] {
  return error.issues.map((issue) => ({
    path: issue.path.map((segment) => String(segment)).join('.'),
    message: issue.message,
  }));
}

/**
 * Валидирует body/query/params по zod-схемам и складывает результат в req.validated.
 * При ошибке передаёт в errorHandler AppError('VALIDATION_ERROR', 400, ..., details).
 */
export function validate(schemas: ValidationSchemas): RequestHandler {
  return (req, _res, next) => {
    try {
      const validated = req.validated ?? {};

      if (schemas.body) {
        validated.body = schemas.body.parse(req.body);
      }
      if (schemas.query) {
        validated.query = schemas.query.parse(req.query);
      }
      if (schemas.params) {
        validated.params = schemas.params.parse(req.params);
      }

      req.validated = validated;
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        next(
          new AppError('VALIDATION_ERROR', 400, 'Ошибка валидации запроса', formatZodIssues(error)),
        );
        return;
      }
      next(error);
    }
  };
}

export function getValidated<T>(req: Request, source: 'body' | 'query' | 'params'): T {
  const value = req.validated?.[source];

  if (value === undefined) {
    throw new AppError('INTERNAL_ERROR', 500, 'Внутренняя ошибка сервера');
  }

  return value as T;
}
