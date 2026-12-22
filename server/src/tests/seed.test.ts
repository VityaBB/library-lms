import { describe, expect, it } from 'vitest';
import { pool, query } from '../db/pool.js';
import { seedAll } from '../db/seed.js';

async function countRows(table: string): Promise<number> {
  const result = await query<{ count: string }>(
    pool,
    `SELECT COUNT(*)::text AS count FROM ${table}`,
  );
  return Number(result.rows[0]?.count ?? '0');
}

describe('seed демонстрационных данных', () => {
  it('создаёт полный демо-набор и повторный запуск не добавляет дублей', async () => {
    const first = await seedAll();

    expect(first.admin).toMatchObject({ email: 'admin@library.local', created: true });
    expect(first.demo.seeded).toBe(true);
    expect(first.demo.counts).toEqual({
      users: 17,
      genres: 10,
      authors: 20,
      books: 100,
      copies: 300,
      loans: 535,
      reservations: 10,
    });

    const statuses = await query<{ status: string; count: string }>(
      pool,
      'SELECT status, COUNT(*)::text AS count FROM loans GROUP BY status ORDER BY status',
    );
    expect(statuses.rows).toEqual([
      { status: 'active', count: '35' },
      { status: 'returned', count: '500' },
    ]);

    const overdue = await query<{ count: string }>(
      pool,
      "SELECT COUNT(*)::text AS count FROM loans WHERE status = 'active' AND due_at < now()",
    );
    expect(overdue.rows[0]?.count).toBe('5');

    const futureReturns = await query<{ count: string }>(
      pool,
      'SELECT COUNT(*)::text AS count FROM loans WHERE returned_at > now()',
    );
    expect(futureReturns.rows[0]?.count).toBe('0');

    const activeReservations = await query<{ count: string }>(
      pool,
      "SELECT COUNT(*)::text AS count FROM reservations WHERE status = 'active' AND expires_at > now()",
    );
    expect(activeReservations.rows[0]?.count).toBe('10');

    const copyStatuses = await query<{ status: string; count: string }>(
      pool,
      'SELECT status, COUNT(*)::text AS count FROM book_copies GROUP BY status ORDER BY status',
    );
    expect(copyStatuses.rows).toEqual([
      { status: 'available', count: '260' },
      { status: 'loaned', count: '35' },
      { status: 'written_off', count: '5' },
    ]);

    const second = await seedAll();
    expect(second.admin.created).toBe(false);
    expect(second.demo.seeded).toBe(false);
    expect(await countRows('users')).toBe(17);
    expect(await countRows('books')).toBe(100);
    expect(await countRows('loans')).toBe(535);
    expect(await countRows('reservations')).toBe(10);
  });
});
