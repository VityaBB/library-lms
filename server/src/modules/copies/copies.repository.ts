import { query, type Db } from '../../db/pool.js';
import { toIsoString } from '../../shared/dates.js';
import type { CopyCondition, CopyDto, CopyStatus } from '../../shared/dto.js';

export type CopyRow = {
  id: string;
  book_id: string;
  inventory_number: string;
  status: CopyStatus;
  condition: CopyCondition;
  created_at: Date;
  updated_at: Date;
};

export function mapCopyRow(row: CopyRow): CopyDto {
  return {
    id: row.id,
    bookId: row.book_id,
    inventoryNumber: row.inventory_number,
    status: row.status,
    condition: row.condition,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  };
}

export async function listCopiesByBook(db: Db, bookId: string): Promise<CopyRow[]> {
  const result = await query<CopyRow>(
    db,
    'SELECT * FROM book_copies WHERE book_id = $1 ORDER BY inventory_number ASC, id ASC',
    [bookId],
  );
  return result.rows;
}

export async function findCopyById(db: Db, id: string): Promise<CopyRow | undefined> {
  const result = await query<CopyRow>(db, 'SELECT * FROM book_copies WHERE id = $1', [id]);
  return result.rows[0];
}

export async function findCopyByIdForUpdate(db: Db, id: string): Promise<CopyRow | undefined> {
  const result = await query<CopyRow>(db, 'SELECT * FROM book_copies WHERE id = $1 FOR UPDATE', [
    id,
  ]);
  return result.rows[0];
}

export interface InsertCopyInput {
  bookId: string;
  inventoryNumber: string;
  condition: CopyCondition;
}

export async function insertCopy(db: Db, input: InsertCopyInput): Promise<CopyRow> {
  const result = await query<CopyRow>(
    db,
    `INSERT INTO book_copies (book_id, inventory_number, condition)
     VALUES ($1, $2, $3)
     RETURNING *`,
    [input.bookId, input.inventoryNumber, input.condition],
  );
  const row = result.rows[0];
  if (!row) {
    throw new Error('Не удалось создать экземпляр');
  }
  return row;
}

export interface CopyUpdatePatch {
  inventoryNumber?: string | undefined;
  condition?: CopyCondition | undefined;
  status?: CopyStatus | undefined;
}

export async function updateCopyRow(
  db: Db,
  id: string,
  patch: CopyUpdatePatch,
): Promise<CopyRow | undefined> {
  const params: unknown[] = [id];
  const assignments: string[] = [];

  if (patch.inventoryNumber !== undefined) {
    params.push(patch.inventoryNumber);
    assignments.push(`inventory_number = $${params.length}`);
  }
  if (patch.condition !== undefined) {
    params.push(patch.condition);
    assignments.push(`condition = $${params.length}`);
  }
  if (patch.status !== undefined) {
    params.push(patch.status);
    assignments.push(`status = $${params.length}`);
  }

  if (assignments.length === 0) {
    return findCopyById(db, id);
  }

  const result = await query<CopyRow>(
    db,
    `UPDATE book_copies SET ${assignments.join(', ')} WHERE id = $1 RETURNING *`,
    params,
  );
  return result.rows[0];
}

export async function copyHasLoans(db: Db, copyId: string): Promise<boolean> {
  const result = await query<{ has_loans: boolean }>(
    db,
    'SELECT EXISTS (SELECT 1 FROM loans WHERE copy_id = $1) AS has_loans',
    [copyId],
  );
  return result.rows[0]?.has_loans ?? false;
}

export async function deleteCopyById(db: Db, id: string): Promise<void> {
  await query(db, 'DELETE FROM book_copies WHERE id = $1', [id]);
}
