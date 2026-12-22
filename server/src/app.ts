import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { env } from './config/env.js';
import { errorHandler } from './middleware/errorHandler.js';
import { notFound } from './middleware/notFound.js';
import {
  createGlobalRateLimiter,
  createLoginRateLimiter,
  createRefreshRateLimiter,
  createRegisterRateLimiter,
} from './middleware/rateLimit.js';
import { requestId } from './middleware/requestId.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { authorsRouter } from './modules/authors/authors.routes.js';
import { booksRouter } from './modules/books/books.routes.js';
import { copiesRouter } from './modules/copies/copies.routes.js';
import { genresRouter } from './modules/genres/genres.routes.js';
import { healthRouter } from './modules/health/health.routes.js';
import { loansRouter } from './modules/loans/loans.routes.js';
import { reportsRouter } from './modules/reports/reports.routes.js';
import { reservationsRouter } from './modules/reservations/reservations.routes.js';
import { usersRouter } from './modules/users/users.routes.js';
import { logger } from './shared/logger.js';

const allowedOrigins = env.CORS_ORIGIN.split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

export interface CreateAppOptions {
  /** По умолчанию включён везде, кроме NODE_ENV=test; юнит-тесты лимитеров включают явно. */
  enableRateLimit?: boolean;
}

export function createApp(options: CreateAppOptions = {}): express.Express {
  const enableRateLimit = options.enableRateLimit ?? env.NODE_ENV !== 'test';
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(requestId);
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => (req as unknown as { id?: string }).id ?? 'unknown',
      customLogLevel: (_req, res, err) => {
        if (err || res.statusCode >= 500) return 'error';
        if (res.statusCode >= 400) return 'warn';
        return 'info';
      },
      serializers: {
        req: (req: { id: string | number | object; method?: string; url?: string }) => ({
          id: req.id,
          method: req.method,
          url: req.url,
        }),
        res: (res: { statusCode?: number }) => ({ statusCode: res.statusCode }),
      },
    }),
  );

  app.use(helmet());
  app.use(
    cors({
      origin: allowedOrigins,
      credentials: true,
    }),
  );

  if (enableRateLimit) {
    app.use('/api', createGlobalRateLimiter({ limit: env.RATE_LIMIT_GLOBAL_MAX }));
  }

  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  if (enableRateLimit) {
    app.use(
      '/api/auth/register',
      createRegisterRateLimiter({ limit: env.RATE_LIMIT_REGISTER_MAX }),
    );
    app.use('/api/auth/login', createLoginRateLimiter({ limit: env.RATE_LIMIT_LOGIN_MAX }));
    app.use('/api/auth/refresh', createRefreshRateLimiter({ limit: env.RATE_LIMIT_REFRESH_MAX }));
  }

  app.use('/api/health', healthRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/users', usersRouter);
  app.use('/api/authors', authorsRouter);
  app.use('/api/genres', genresRouter);
  app.use('/api/books', booksRouter);
  app.use('/api', copiesRouter);
  app.use('/api/loans', loansRouter);
  app.use('/api/reservations', reservationsRouter);
  app.use('/api/reports', reportsRouter);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
