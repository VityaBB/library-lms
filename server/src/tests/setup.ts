import { afterAll, beforeEach } from 'vitest';
import { pool, query } from '../db/pool.js';

const TRUNCATE_SQL =
  'TRUNCATE TABLE audit_log, reservations, loans, book_copies, book_authors, books, genres, authors, refresh_tokens, users RESTART IDENTITY CASCADE';

beforeEach(async () => {
  await query(pool, TRUNCATE_SQL);
});

afterAll(async () => {
  await pool.end();
});
