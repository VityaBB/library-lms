import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { bodyAs, type ErrorPayload } from './helpers.js';

interface HealthBody {
  status: string;
  db: string;
  version: string;
  timestamp: string;
}

describe('GET /api/health', () => {
  it('returns 200 with ok status, database up and request id header', async () => {
    const response = await request(createApp()).get('/api/health');
    const body = bodyAs<HealthBody>(response);

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ status: 'ok', db: 'up', version: '0.1.0' });
    expect(new Date(body.timestamp).toString()).not.toBe('Invalid Date');
    expect(response.headers['x-request-id']).toBeTypeOf('string');
    expect(response.headers['x-powered-by']).toBeUndefined();
  });

  it('propagates a valid incoming X-Request-Id', async () => {
    const response = await request(createApp())
      .get('/api/health')
      .set('X-Request-Id', 'test-request-id-123');

    expect(response.headers['x-request-id']).toBe('test-request-id-123');
  });
});

describe('error handling', () => {
  it('returns unified 404 error for unknown routes', async () => {
    const response = await request(createApp()).get('/api/unknown');
    const body = bodyAs<ErrorPayload>(response);

    expect(response.status).toBe(404);
    expect(body.error).toMatchObject({ code: 'NOT_FOUND', details: [] });
    expect(body.error.requestId).toBeTypeOf('string');
  });

  it('returns unified 400 error for malformed JSON', async () => {
    const response = await request(createApp())
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"broken": ');
    const body = bodyAs<ErrorPayload>(response);

    expect(response.status).toBe(400);
    expect(body.error).toMatchObject({ code: 'VALIDATION_ERROR', details: [] });
  });
});
