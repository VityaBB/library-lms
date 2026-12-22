import { defineConfig } from 'vitest/config';

const testDatabaseUrl =
  process.env.TEST_DATABASE_URL ??
  'postgresql://library_app:change_me_postgres_password@127.0.0.1:5432/library_test';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    globalSetup: ['./src/tests/globalSetup.ts'],
    setupFiles: ['./src/tests/setup.ts'],
    fileParallelism: false,
    env: {
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      DATABASE_URL: testDatabaseUrl,
      JWT_ACCESS_SECRET: 'test-access-secret-0123456789abcdef0123456789',
      ACCESS_TOKEN_TTL: '15m',
      REFRESH_TOKEN_TTL_DAYS: '7',
      CORS_ORIGIN: 'http://localhost:5173',
      SEED_ADMIN_EMAIL: 'admin@library.local',
      SEED_ADMIN_PASSWORD: 'bubich1234',
    },
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: ['src/**/*.ts'],
      exclude: ['src/server.ts', 'src/tests/**', 'src/types/**'],
    },
  },
});
