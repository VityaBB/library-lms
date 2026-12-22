import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../shared/AppError.js';
import { logger } from '../shared/logger.js';
import { formatZodIssues } from './validate.js';

interface JsonSyntaxError extends SyntaxError {
  status?: number;
}

interface PgErrorLike extends Error {
  code?: string;
  constraint?: string;
  detail?: string;
}

interface UniqueConstraintMapping {
  code: string;
  message: string;
}

const UNIQUE_CONSTRAINT_MAP: Record<string, UniqueConstraintMapping> = {
  users_email_key: {
    code: 'EMAIL_ALREADY_EXISTS',
    message: 'Пользователь с таким email уже существует',
  },
  books_isbn_key: {
    code: 'BOOK_ISBN_EXISTS',
    message: 'Книга с таким ISBN уже существует',
  },
  genres_name_lower_uidx: {
    code: 'GENRE_EXISTS',
    message: 'Жанр с таким названием уже существует',
  },
  book_copies_inventory_number_key: {
    code: 'INVENTORY_NUMBER_EXISTS',
    message: 'Экземпляр с таким инвентарным номером уже существует',
  },
  loans_one_active_per_copy: {
    code: 'COPY_NOT_AVAILABLE',
    message: 'Экземпляр уже выдан',
  },
  reservations_one_active_per_reader_book: {
    code: 'RESERVATION_EXISTS',
    message: 'У вас уже есть активная бронь этой книги',
  },
};

function isPgError(error: unknown): error is PgErrorLike {
  if (!(error instanceof Error)) {
    return false;
  }
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code);
}

function mapPgError(error: PgErrorLike): AppError | null {
  switch (error.code) {
    case '23505': {
      const mapped = error.constraint ? UNIQUE_CONSTRAINT_MAP[error.constraint] : undefined;
      if (mapped) {
        return new AppError(mapped.code, 409, mapped.message);
      }
      return new AppError('CONFLICT', 409, 'Конфликт данных: запись уже существует');
    }
    case '23503':
      return new AppError('CONFLICT', 409, 'Операция нарушает ссылочную целостность данных');
    case '23514':
    case '23502':
      return new AppError('VALIDATION_ERROR', 400, 'Некорректные данные запроса');
    case '22P02':
      return new AppError(
        'VALIDATION_ERROR',
        400,
        'Некорректный формат идентификатора или значения',
      );
    case '40001':
    case '40P01':
      return new AppError('CONFLICT', 409, 'Конфликт транзакций. Повторите операцию');
    default:
      return null;
  }
}

export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  if (res.headersSent) {
    next(err);
    return;
  }

  let error: AppError;

  if (err instanceof AppError) {
    error = err;
    if (error.statusCode >= 500) {
      logger.error({ err, requestId: req.id }, error.message);
    }
  } else if (err instanceof ZodError) {
    error = new AppError('VALIDATION_ERROR', 400, 'Ошибка валидации запроса', formatZodIssues(err));
  } else if (err instanceof SyntaxError && (err as JsonSyntaxError).status === 400) {
    error = new AppError('VALIDATION_ERROR', 400, 'Некорректный JSON в теле запроса');
  } else if (isPgError(err)) {
    const mapped = mapPgError(err);
    if (mapped) {
      error = mapped;
    } else {
      logger.error({ err, requestId: req.id }, 'Unhandled database error');
      error = new AppError('INTERNAL_ERROR', 500, 'Внутренняя ошибка сервера');
    }
  } else {
    logger.error({ err, requestId: req.id }, 'Unhandled error');
    error = new AppError('INTERNAL_ERROR', 500, 'Внутренняя ошибка сервера');
  }

  res.status(error.statusCode).json({
    error: {
      code: error.code,
      message: error.message,
      details: error.details,
      requestId: req.id,
    },
  });
};
