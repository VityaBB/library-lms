import { query, type Db } from '../../db/pool.js';
import { toIsoString } from '../../shared/dates.js';
import type { LoanDto, LoanStatus } from '../../shared/dto.js';
import { getOffset } from '../../shared/pagination.js';

export type LoanRow = {
  id: string;
  copy_id: string;
  reader_id: string;
  issued_by: string;
  issued_at: Date;
  due_at: Date;
  returned_at: Date | null;
  renewed_count: number;
  status: LoanStatus;
  notes: string | null;
  inventory_number: string;
  book_id: string;
  book_title: string;
  book_publication_year: number | null;
  book_cover_url: string | null;
  reader_full_name: string;
  reader_email: string;
};

export type LoanBaseRow = {
  id: string;
  copy_id: string;
  reader_id: string;
  issued_by: string;
  issued_at: Date;
  due_at: Date;
  returned_at: Date | null;
  renewed_count: number;
  status: LoanStatus;
  notes: string | null;
};

const LOAN_FROM_SQL = `
  FROM loans l
  JOIN book_copies c ON c.id = l.copy_id
  JOIN books b ON b.id = c.book_id
  JOIN users u ON u.id = l.reader_id
`;

const LOAN_SELECT_SQL = `
  SELECT
    l.id,
    l.copy_id,
    l.reader_id,
    l.issued_by,
    l.issued_at,
    l.due_at,
    l.returned_at,
    l.renewed_count,
    l.status,
    l.notes,
    c.inventory_number,
    b.id AS book_id,
    b.title AS book_title,
    b.publication_year AS book_publication_year,
    b.cover_url AS book_cover_url,
    u.full_name AS reader_full_name,
    u.email AS reader_email
  ${LOAN_FROM_SQL}
`;

export function mapLoanRow(row: LoanRow): LoanDto {
  const dueAt = new Date(row.due_at);
  const isOverdue = row.status === 'active' && dueAt.getTime() < Date.now();

  return {
    id: row.id,
    copyId: row.copy_id,
    readerId: row.reader_id,
    issuedBy: row.issued_by,
    issuedAt: toIsoString(row.issued_at),
    dueAt: dueAt.toISOString(),
    returnedAt: row.returned_at ? toIsoString(row.returned_at) : null,
    renewedCount: row.renewed_count === 1 ? 1 : 0,
    status: row.status,
    isOverdue,
    notes: row.notes,
    copy: { id: row.copy_id, inventoryNumber: row.inventory_number },
    book: {
      id: row.book_id,
      title: row.book_title,
      publicationYear: row.book_publication_year,
      coverUrl: row.book_cover_url,
    },
    reader: { id: row.reader_id, fullName: row.reader_full_name, email: row.reader_email },
  };
}

export type LoanStatusFilter = 'active' | 'returned' | 'overdue';
export type LoanSortField = 'issuedAt' | 'dueAt' | 'returnedAt';

export interface LoanListFilters {
  status?: LoanStatusFilter | undefined;
  readerId?: string | undefined;
  bookId?: string | undefined;
  q?: string | undefined;
  sort: LoanSortField;
  order: 'asc' | 'desc';
  page: number;
  limit: number;
}

const LOAN_SORT_COLUMNS: Record<LoanSortField, string> = {
  issuedAt: 'l.issued_at',
  dueAt: 'l.due_at',
  returnedAt: 'l.returned_at',
};

function buildLoanFilterSql(
  filters: Pick<LoanListFilters, 'status' | 'readerId' | 'bookId' | 'q'>,
): { whereSql: string; params: unknown[] } {
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (filters.status === 'active') {
    conditions.push("l.status = 'active'");
  } else if (filters.status === 'returned') {
    conditions.push("l.status = 'returned'");
  } else if (filters.status === 'overdue') {
    conditions.push("l.status = 'active' AND l.due_at < now()");
  }

  if (filters.readerId) {
    params.push(filters.readerId);
    conditions.push(`l.reader_id = $${params.length}`);
  }

  if (filters.bookId) {
    params.push(filters.bookId);
    conditions.push(`b.id = $${params.length}`);
  }

  if (filters.q) {
    params.push(`%${filters.q}%`);
    const placeholder = `$${params.length}`;
    conditions.push(
      `(b.title ILIKE ${placeholder} OR c.inventory_number ILIKE ${placeholder} ` +
        `OR u.full_name ILIKE ${placeholder} OR u.email ILIKE ${placeholder})`,
    );
  }

  return {
    whereSql: conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '',
    params,
  };
}

export async function listLoans(db: Db, filters: LoanListFilters): Promise<LoanRow[]> {
  const { whereSql, params } = buildLoanFilterSql(filters);
  const sortColumn = LOAN_SORT_COLUMNS[filters.sort];
  const orderSql = filters.order === 'asc' ? 'ASC' : 'DESC';
  params.push(filters.limit, getOffset(filters));

  const result = await query<LoanRow>(
    db,
    `${LOAN_SELECT_SQL}
     ${whereSql}
     ORDER BY ${sortColumn} ${orderSql} NULLS LAST, l.id ASC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );
  return result.rows;
}

export async function countLoans(
  db: Db,
  filters: Pick<LoanListFilters, 'status' | 'readerId' | 'bookId' | 'q'>,
): Promise<number> {
  const { whereSql, params } = buildLoanFilterSql(filters);
  const result = await query<{ count: string }>(
    db,
    `SELECT COUNT(*)::text AS count ${LOAN_FROM_SQL} ${whereSql}`,
    params,
  );
  return Number(result.rows[0]?.count ?? '0');
}

export async function findLoanById(db: Db, id: string): Promise<LoanRow | undefined> {
  const result = await query<LoanRow>(db, `${LOAN_SELECT_SQL} WHERE l.id = $1`, [id]);
  return result.rows[0];
}

export async function findLoanRowForUpdate(db: Db, id: string): Promise<LoanBaseRow | undefined> {
  const result = await query<LoanBaseRow>(db, 'SELECT * FROM loans WHERE id = $1 FOR UPDATE', [id]);
  return result.rows[0];
}

/** Активные выдачи читателя (для карточки пользователя). */
export async function listActiveLoansByReader(db: Db, readerId: string): Promise<LoanDto[]> {
  const result = await query<LoanRow>(
    db,
    `${LOAN_SELECT_SQL}
     WHERE l.reader_id = $1 AND l.status = 'active'
     ORDER BY l.due_at ASC, l.issued_at ASC`,
    [readerId],
  );
  return result.rows.map(mapLoanRow);
}

export async function countActiveLoansByReader(db: Db, readerId: string): Promise<number> {
  const result = await query<{ count: number }>(
    db,
    "SELECT COUNT(*)::int AS count FROM loans WHERE reader_id = $1 AND status = 'active'",
    [readerId],
  );
  return result.rows[0]?.count ?? 0;
}

export interface InsertLoanInput {
  copyId: string;
  readerId: string;
  issuedBy: string;
  issuedAt: Date;
  dueAt: Date;
}

export async function insertLoan(db: Db, input: InsertLoanInput): Promise<string> {
  const result = await query<{ id: string }>(
    db,
    `INSERT INTO loans (copy_id, reader_id, issued_by, issued_at, due_at, status)
     VALUES ($1, $2, $3, $4, $5, 'active')
     RETURNING id`,
    [input.copyId, input.readerId, input.issuedBy, input.issuedAt, input.dueAt],
  );
  const id = result.rows[0]?.id;
  if (!id) {
    throw new Error('Не удалось создать выдачу');
  }
  return id;
}

export async function markLoanReturned(db: Db, id: string): Promise<void> {
  await query(db, "UPDATE loans SET status = 'returned', returned_at = now() WHERE id = $1", [id]);
}

export async function renewLoanRow(db: Db, id: string, newDueAt: Date): Promise<void> {
  await query(db, 'UPDATE loans SET due_at = $2, renewed_count = 1 WHERE id = $1', [id, newDueAt]);
}
