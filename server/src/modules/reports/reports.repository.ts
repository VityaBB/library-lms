import { query, type Db } from '../../db/pool.js';
import type { ReportSummaryDto } from '../../shared/dto.js';

type ReportSummaryRow = {
  books: number;
  copies: number;
  available_copies: number;
  readers: number;
  active_loans: number;
  overdue_loans: number;
  active_reservations: number;
  returned_this_month: number;
};

export async function getReportSummary(db: Db): Promise<ReportSummaryDto> {
  const result = await query<ReportSummaryRow>(
    db,
    `SELECT
       (SELECT COUNT(*)::int FROM books) AS books,
       (SELECT COUNT(*)::int FROM book_copies) AS copies,
       (SELECT COUNT(*)::int FROM book_copies WHERE status = 'available') AS available_copies,
       (SELECT COUNT(*)::int FROM users WHERE role = 'reader') AS readers,
       (SELECT COUNT(*)::int FROM loans WHERE status = 'active') AS active_loans,
       (SELECT COUNT(*)::int FROM loans WHERE status = 'active' AND due_at < now()) AS overdue_loans,
       (SELECT COUNT(*)::int FROM reservations WHERE status = 'active' AND expires_at > now()) AS active_reservations,
       (SELECT COUNT(*)::int FROM loans
        WHERE status = 'returned' AND returned_at >= date_trunc('month', now())) AS returned_this_month`,
  );

  const row = result.rows[0];
  if (!row) {
    throw new Error('Не удалось получить сводку');
  }

  return {
    books: row.books,
    copies: row.copies,
    availableCopies: row.available_copies,
    readers: row.readers,
    activeLoans: row.active_loans,
    overdueLoans: row.overdue_loans,
    activeReservations: row.active_reservations,
    returnedThisMonth: row.returned_this_month,
  };
}
