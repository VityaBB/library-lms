import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { Pool, type PoolClient } from 'pg';

// Фиксированный ключ advisory lock для миграций Library LMS.
const MIGRATION_LOCK_KEY = 734091234567890;

const CREATE_MIGRATIONS_TABLE_SQL = `
  CREATE TABLE IF NOT EXISTS schema_migrations (
    version    VARCHAR(255) PRIMARY KEY,
    name       VARCHAR(255) NOT NULL,
    checksum   CHAR(64) NOT NULL,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )
`;

interface MigrationFile {
  version: string;
  sql: string;
  checksum: string;
}

interface AppliedMigrationRow {
  version: string;
  checksum: string;
}

export function resolveMigrationsDir(): string {
  const candidates: string[] = [];
  if (process.env.MIGRATIONS_DIR) {
    candidates.push(path.resolve(process.env.MIGRATIONS_DIR));
  }
  candidates.push(
    path.resolve(process.cwd(), 'src/db/migrations'),
    path.resolve(process.cwd(), 'migrations'),
    path.resolve(process.cwd(), '../migrations'),
  );

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }

  throw new Error(
    `Каталог миграций не найден. Проверьте MIGRATIONS_DIR. Просмотрены пути: ${candidates.join(', ')}`,
  );
}

function loadMigrationFiles(migrationsDir: string): MigrationFile[] {
  return readdirSync(migrationsDir)
    .filter((file) => file.endsWith('.sql'))
    .sort((left, right) => left.localeCompare(right))
    .map((file) => {
      const sql = readFileSync(path.join(migrationsDir, file), 'utf8');
      const checksum = createHash('sha256').update(sql).digest('hex');
      return { version: file, sql, checksum };
    });
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Применяет неприменённые SQL-миграции из migrationsDir по порядку.
 * Каждая миграция выполняется в отдельной транзакции; применённые версии и контрольные суммы
 * фиксируются в schema_migrations. Повторный запуск идемпотентен.
 */
export async function runMigrations(
  databaseUrl: string,
  migrationsDir: string = resolveMigrationsDir(),
): Promise<string[]> {
  const migrationPool = new Pool({
    connectionString: databaseUrl,
    max: 1,
    connectionTimeoutMillis: 5_000,
    application_name: 'library-lms-migrator',
  });

  let client: PoolClient | undefined;

  try {
    try {
      client = await migrationPool.connect();
    } catch (error) {
      throw new Error(`Не удалось подключиться к базе данных для миграций: ${errorMessage(error)}`);
    }

    await client.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK_KEY]);

    try {
      await client.query(CREATE_MIGRATIONS_TABLE_SQL);

      const appliedResult = await client.query<AppliedMigrationRow>(
        'SELECT version, checksum FROM schema_migrations',
      );
      const applied = new Map(appliedResult.rows.map((row) => [row.version, row.checksum]));
      const files = loadMigrationFiles(migrationsDir);
      const newlyApplied: string[] = [];

      for (const file of files) {
        const appliedChecksum = applied.get(file.version);
        if (appliedChecksum) {
          if (appliedChecksum !== file.checksum) {
            throw new Error(
              `Контрольная сумма применённой миграции ${file.version} изменилась. ` +
                'Не редактируйте уже применённые миграции — создайте новую.',
            );
          }
          continue;
        }

        await client.query('BEGIN');
        try {
          await client.query(file.sql);
          await client.query(
            'INSERT INTO schema_migrations (version, name, checksum) VALUES ($1, $2, $3)',
            [file.version, file.version.replace(/\.sql$/i, ''), file.checksum],
          );
          await client.query('COMMIT');
          newlyApplied.push(file.version);
        } catch (error) {
          await client.query('ROLLBACK');
          throw new Error(`Ошибка применения миграции ${file.version}: ${errorMessage(error)}`);
        }
      }

      return newlyApplied;
    } finally {
      await client.query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK_KEY]);
    }
  } finally {
    client?.release();
    await migrationPool.end().catch(() => undefined);
  }
}
