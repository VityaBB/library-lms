import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { errorHandler } from '../../middleware/errorHandler.js';
import { createLoginRateLimiter } from '../../middleware/rateLimit.js';
import { requestId } from '../../middleware/requestId.js';
import { bodyAs, type ErrorPayload } from '../helpers.js';

function buildRateLimitApp(limit: number): express.Express {
  const app = express();
  app.use(requestId);
  app.use(express.json());
  app.post('/login', createLoginRateLimiter({ windowMs: 60_000, limit }), (_req, res) => {
    res.status(200).json({ ok: true });
  });
  app.use(errorHandler);
  return app;
}

describe('login rate limiter', () => {
  it('returns unified 429 after limit exceeded for the same IP and email', async () => {
    const app = buildRateLimitApp(2);

    await request(app).post('/login').send({ email: 'User@Example.com' }).expect(200);
    await request(app).post('/login').send({ email: 'user@example.com' }).expect(200);

    const blocked = await request(app).post('/login').send({ email: 'USER@example.com' });
    const body = bodyAs<ErrorPayload>(blocked);

    expect(blocked.status).toBe(429);
    expect(body.error).toMatchObject({ code: 'TOO_MANY_REQUESTS', details: [] });
    expect(body.error.requestId).toBeTypeOf('string');
    expect(blocked.headers['retry-after']).toBe('60');

    // Другой email с того же IP не попадает под тот же лимит.
    await request(app).post('/login').send({ email: 'other@example.com' }).expect(200);
  });
});
