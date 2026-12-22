import { env } from '../config/env.js';
import { logger } from '../shared/logger.js';
import { runMigrations } from './migrate.js';

try {
  const applied = await runMigrations(env.DATABASE_URL);
  if (applied.length === 0) {
    logger.info('Миграции не требуются: схема актуальна');
  } else {
    logger.info({ applied }, 'Миграции успешно применены');
  }
} catch (error) {
  logger.error(
    { err: error },
    error instanceof Error ? error.message : 'Ошибка применения миграций',
  );
  process.exitCode = 1;
}
