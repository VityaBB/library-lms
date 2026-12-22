import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ADMIN_EMAIL, ADMIN_PASSWORD, API_URL, BASE_URL, loginViaApi } from './api';

export default async function globalSetup(): Promise<void> {
  const healthUrl = `${API_URL}/health`;
  try {
    const response = await fetch(healthUrl, { signal: AbortSignal.timeout(10_000) });
    if (!response.ok) {
      throw new Error(`GET ${healthUrl} returned HTTP ${response.status}`);
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Стек E2E недоступен по адресу ${BASE_URL} (${reason}).\n` +
        'Запустите: docker compose up --build -d, затем docker compose exec -T server node dist/db/seed.js',
    );
  }

  // Один вход начального администратора на весь прогон: токен переиспользуется API-хелперами.
  const session = await loginViaApi(ADMIN_EMAIL, ADMIN_PASSWORD);
  const authDir = path.resolve(process.cwd(), 'test-results');
  await mkdir(authDir, { recursive: true });
  await writeFile(
    path.join(authDir, '.admin-session.json'),
    JSON.stringify({ token: session.token }),
    'utf8',
  );
}
