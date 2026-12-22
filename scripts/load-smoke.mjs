#!/usr/bin/env node
/**
 * Smoke- и нагрузочная проверка Library LMS (T6.7, NFR-02).
 *
 * Измеряет:
 *   - GET /api/books  (autocannon, публичный каталог);
 *   - GET /api/loans  (autocannon, админ, активные выдачи);
 *   - POST /api/loans (цикл выдача→возврат с ротацией экземпляров и читателей:
 *     autocannon не умеет менять body между запросами, а выдача расходует экземпляр).
 *
 * Запуск против prod-подобного стека с временно поднятыми rate-limit'ами:
 *   docker compose -f docker-compose.yml -f docker-compose.load.yml up -d server client
 *   npm run load-smoke
 *   docker compose up -d server client
 *
 * Переменные окружения: LOAD_BASE_URL, LOAD_ADMIN_EMAIL, LOAD_ADMIN_PASSWORD,
 * LOAD_DURATION_SEC (по умолчанию 5), LOAD_CONNECTIONS (10), LOAD_POST_CONCURRENCY (5).
 */
import autocannon from 'autocannon';

const BASE_URL = (process.env.LOAD_BASE_URL ?? 'http://localhost:8080').replace(/\/$/, '');
const API_URL = `${BASE_URL}/api`;
const ADMIN_EMAIL = process.env.LOAD_ADMIN_EMAIL ?? 'admin@library.local';
const ADMIN_PASSWORD = process.env.LOAD_ADMIN_PASSWORD ?? 'bubich1234';
const DURATION_SEC = Number(process.env.LOAD_DURATION_SEC ?? 5);
const CONNECTIONS = Number(process.env.LOAD_CONNECTIONS ?? 10);
const POST_CONCURRENCY = Number(process.env.LOAD_POST_CONCURRENCY ?? 5);
const REQUEST_TIMEOUT_MS = 30_000;

class HttpError extends Error {
  constructor(method, path, status, body) {
    super(`${method} ${path} -> HTTP ${status}: ${body}`);
    this.status = status;
  }
}

async function apiRequest(path, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new HttpError(method, path, response.status, text.slice(0, 300));
  }

  if (response.status === 204) {
    return undefined;
  }
  return response.json();
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const rank = Math.ceil((p / 100) * sorted.length);
  const index = Math.min(sorted.length - 1, Math.max(0, rank - 1));
  return sorted[index] ?? 0;
}

function round(value, digits = 2) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function runAutocannon(name, path, { headers = {} } = {}) {
  const url = `${BASE_URL}${path}`;
  return new Promise((resolve, reject) => {
    autocannon(
      {
        url,
        method: 'GET',
        headers,
        connections: CONNECTIONS,
        duration: DURATION_SEC,
        pipelining: 1,
        timeout: REQUEST_TIMEOUT_MS,
      },
      (error, result) => {
        if (error) {
          reject(error);
          return;
        }
        const status429 = Number(result.statusCodeStats?.['429']?.count ?? 0);
        resolve({
          name,
          method: 'GET',
          path,
          durationSec: result.duration,
          requestsTotal: result.requests.total,
          rps: result.requests.average,
          latencyAvgMs: result.latency.average,
          latencyP50Ms: result.latency.p50,
          // autocannon отдаёт p90/p97.5/p99 без p95; p97.5 — консервативная верхняя граница p95.
          latencyP95UpperMs: result.latency.p97_5,
          latencyP97_5Ms: result.latency.p97_5,
          latencyP99Ms: result.latency.p99,
          latencyMaxMs: result.latency.max,
          errors: result.errors,
          timeouts: result.timeouts,
          non2xx: result.non2xx,
          status429,
          statusCodeStats: result.statusCodeStats,
        });
      },
    );
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runPostLoansBenchmark(adminToken) {
  const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

  // Отдельные читатели и экземпляры на каждого воркера: выдача+возврат не конфликтуют.
  const readers = [];
  for (let index = 0; index < POST_CONCURRENCY; index += 1) {
    const response = await apiRequest('/users', {
      method: 'POST',
      token: adminToken,
      body: {
        fullName: `Нагрузка Читатель ${index + 1} ${suffix}`,
        email: `load-${suffix}-${index + 1}@library.local`,
        password: 'LoadPass123',
        role: 'reader',
      },
    });
    readers.push(response.data);
  }

  const copies = [];
  const booksResponse = await apiRequest('/books?available=true&limit=100&sort=title&order=asc');
  for (const book of booksResponse.data) {
    if (copies.length >= POST_CONCURRENCY) break;
    const copiesResponse = await apiRequest(`/books/${book.id}/copies`, { token: adminToken });
    for (const copy of copiesResponse.data) {
      if (copy.status === 'available') {
        copies.push(copy);
        if (copies.length >= POST_CONCURRENCY) break;
      }
    }
  }
  if (copies.length < POST_CONCURRENCY) {
    throw new Error(
      `Недостаточно доступных экземпляров для POST-теста: нужно ${POST_CONCURRENCY}, найдено ${copies.length}`,
    );
  }

  const issueLatencies = [];
  const returnLatencies = [];
  const errors = [];
  let issued = 0;
  let returned = 0;
  const startedAt = Date.now();
  const deadline = startedAt + DURATION_SEC * 1000;

  await Promise.all(
    readers.map(async (reader, index) => {
      const copy = copies[index];
      while (Date.now() < deadline) {
        try {
          const issueStarted = performance.now();
          const issueResponse = await apiRequest('/loans', {
            method: 'POST',
            token: adminToken,
            body: { copyId: copy.id, readerId: reader.id },
          });
          issueLatencies.push(performance.now() - issueStarted);
          issued += 1;

          const returnStarted = performance.now();
          await apiRequest(`/loans/${issueResponse.data.id}/return`, {
            method: 'POST',
            token: adminToken,
          });
          returnLatencies.push(performance.now() - returnStarted);
          returned += 1;
        } catch (error) {
          errors.push(error instanceof Error ? error.message : String(error));
          if (errors.length >= 20) break;
          await sleep(100);
        }
      }
    }),
  );

  const elapsedSec = Math.max(0.001, (Date.now() - startedAt) / 1000);
  const sortedIssues = [...issueLatencies].sort((a, b) => a - b);
  const sortedReturns = [...returnLatencies].sort((a, b) => a - b);

  return {
    name: 'POST /api/loans (issue; +return в цикле)',
    method: 'POST',
    path: '/api/loans',
    durationSec: round(elapsedSec),
    concurrency: POST_CONCURRENCY,
    requestsTotal: issued,
    returnsTotal: returned,
    rps: round(issued / elapsedSec),
    latencyAvgMs: round(
      sortedIssues.reduce((sum, value) => sum + value, 0) / Math.max(1, sortedIssues.length),
    ),
    latencyP50Ms: round(percentile(sortedIssues, 50)),
    latencyP95Ms: round(percentile(sortedIssues, 95)),
    latencyP95UpperMs: round(percentile(sortedIssues, 95)),
    latencyP99Ms: round(percentile(sortedIssues, 99)),
    latencyMaxMs: round(sortedIssues.at(-1) ?? 0),
    returnLatencyP95Ms: round(percentile(sortedReturns, 95)),
    errors: errors.length,
    timeouts: 0,
    non2xx: errors.length,
    status429: 0,
    errorSamples: errors.slice(0, 3),
  };
}

function formatRow(result) {
  const columns = [
    result.name,
    String(result.requestsTotal),
    round(result.rps),
    round(result.latencyP50Ms),
    round(result.latencyP95UpperMs),
    round(result.latencyP99Ms),
    round(result.latencyMaxMs),
    result.errors,
    result.non2xx,
  ];
  return columns.join(' | ');
}

async function main() {
  const health = await apiRequest('/health');
  if (health.db !== 'up') {
    throw new Error(`База данных недоступна: ${JSON.stringify(health)}`);
  }

  const login = await apiRequest('/auth/login', {
    method: 'POST',
    body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
  });
  const token = login.data.accessToken;

  const results = [];

  console.log(
    `Load smoke: ${BASE_URL}, duration=${DURATION_SEC}s, GET connections=${CONNECTIONS}, POST concurrency=${POST_CONCURRENCY}`,
  );

  results.push(
    await runAutocannon(
      'GET /api/books?limit=20&sort=title&order=asc',
      '/api/books?limit=20&sort=title&order=asc',
    ),
  );

  results.push(
    await runAutocannon(
      'GET /api/loans?status=active&limit=20&sort=dueAt&order=asc',
      '/api/loans?status=active&limit=20&sort=dueAt&order=asc',
      { headers: { Authorization: `Bearer ${token}` } },
    ),
  );

  results.push(await runPostLoansBenchmark(token));

  console.log(
    'Endpoint | Requests | RPS | p50 ms | p95<=p97.5 ms* | p99 ms | max ms | errors | non2xx',
  );
  console.log('* для autocannon GET указана p97.5 (верхняя оценка p95); для POST — точная p95.');
  console.log('---|---|---:|---:|---:|---:|---:|---:|---:|---:');
  for (const result of results) {
    console.log(formatRow(result));
  }

  const rateLimited = results.reduce((sum, result) => sum + result.status429, 0);
  if (rateLimited > 0) {
    console.warn(
      `\nОбнаружены ответы 429 (${rateLimited}). Для нагрузочного прогона поднимите лимиты: docker compose -f docker-compose.yml -f docker-compose.load.yml up -d server client`,
    );
  }
  if (results.some((result) => result.non2xx > 0 || result.errors > 0)) {
    process.exitCode = 1;
  }

  console.log(`LOAD_SMOKE_JSON:${JSON.stringify({ baseUrl: BASE_URL, results })}`);
}

main().catch((error) => {
  console.error('Load smoke failed:', error);
  process.exitCode = 1;
});
