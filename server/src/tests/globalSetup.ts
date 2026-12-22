import { runMigrations } from '../db/migrate.js';

const DEFAULT_TEST_DATABASE_URL =
  'postgresql://library_app:change_me_postgres_password@127.0.0.1:5432/library_test';

export default async function globalSetup(): Promise<void> {
  const databaseUrl = process.env.TEST_DATABASE_URL ?? DEFAULT_TEST_DATABASE_URL;
  const databaseName = new URL(databaseUrl).pathname.replace(/^\//, '');

  if (!databaseName.endsWith('_test')) {
    throw new Error(
      `Интеграционные тесты разрешено запускать только против БД с суффиксом _test. ` +
        `Получено имя БД: ${databaseName}`,
    );
  }

  await runMigrations(databaseUrl);
}
