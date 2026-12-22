import { createApp } from './app.js';
import { env } from './config/env.js';
import { checkDatabaseConnection, pool } from './db/pool.js';
import { logger } from './shared/logger.js';

async function start(): Promise<void> {
  try {
    await checkDatabaseConnection();
  } catch (error) {
    logger.fatal(
      { err: error },
      'Не удалось подключиться к базе данных. Проверьте DATABASE_URL и доступность PostgreSQL',
    );
    process.exit(1);
  }

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    logger.info({ port: env.PORT, nodeEnv: env.NODE_ENV }, 'API server started');
  });

  let shuttingDown = false;

  const shutdown = (signal: string): void => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    logger.info({ signal }, 'Shutting down API server');

    server.close((closeError) => {
      void (async () => {
        try {
          if (closeError) {
            logger.error({ err: closeError }, 'Error while closing HTTP server');
            process.exitCode = 1;
          }
          await pool.end();
        } catch (poolError) {
          logger.error({ err: poolError }, 'Error while closing PostgreSQL pool');
          process.exitCode = 1;
        }
        process.exit(process.exitCode ?? 0);
      })();
    });

    setTimeout(() => {
      logger.error('Forced shutdown after timeout');
      process.exit(1);
    }, 10_000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

void start().catch((error: unknown) => {
  logger.fatal({ err: error }, 'Не удалось запустить сервер');
  process.exit(1);
});
