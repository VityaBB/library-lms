-- EXPLAIN ANALYZE ключевых запросов Library LMS (T6.5, NFR-02).
-- Запуск: docker compose exec -T db psql -U library_app -d library -v ON_ERROR_STOP=1 < scripts/explain-key-queries.sql
\set ON_ERROR_STOP on

SELECT id AS copy_id FROM book_copies WHERE status = 'available' ORDER BY inventory_number LIMIT 1 \gset
SELECT id AS reader_id FROM users WHERE role = 'reader' ORDER BY created_at LIMIT 1 \gset
SELECT id AS loan_id FROM loans WHERE status = 'active' ORDER BY due_at LIMIT 1 \gset
SELECT id AS book_id FROM books ORDER BY created_at LIMIT 1 \gset
SELECT substring(title, 1, 8) AS q FROM books ORDER BY created_at LIMIT 1 \gset

\echo '=== 1. GET /api/books: catalog page (sort by title, limit 20) ==='
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT b.id, b.title, g.name AS genre_name,
       COALESCE((
         SELECT json_agg(json_build_object('id', a.id, 'lastName', a.last_name) ORDER BY a.last_name, a.first_name, a.id)
         FROM book_authors ba JOIN authors a ON a.id = ba.author_id
         WHERE ba.book_id = b.id
       ), '[]'::json) AS authors_json,
       c.available_copies, c.total_copies
FROM books b
LEFT JOIN genres g ON g.id = b.genre_id
LEFT JOIN LATERAL (
  SELECT COUNT(*) FILTER (WHERE bc.status = 'available')::int AS available_copies,
         COUNT(*)::int AS total_copies
  FROM book_copies bc WHERE bc.book_id = b.id
) c ON TRUE
ORDER BY lower(b.title) ASC NULLS LAST, b.id ASC
LIMIT 20 OFFSET 0;

\echo '=== 2. GET /api/books?q=...: search by title/ISBN/author (ILIKE) ==='
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT b.id, b.title
FROM books b
WHERE (
  b.title ILIKE '%' || :'q' || '%'
  OR COALESCE(b.isbn, '') ILIKE '%' || :'q' || '%'
  OR EXISTS (
    SELECT 1
    FROM book_authors ba_search JOIN authors a_search ON a_search.id = ba_search.author_id
    WHERE ba_search.book_id = b.id AND (
      a_search.first_name ILIKE '%' || :'q' || '%'
      OR a_search.last_name ILIKE '%' || :'q' || '%'
      OR (a_search.first_name || ' ' || a_search.last_name) ILIKE '%' || :'q' || '%'
      OR (a_search.last_name || ' ' || a_search.first_name) ILIKE '%' || :'q' || '%'
    )
  )
)
ORDER BY lower(b.title) ASC NULLS LAST, b.id ASC
LIMIT 20 OFFSET 0;

\echo '=== 3. GET /api/loans?status=active: active loans page ==='
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT l.id, l.due_at, l.status, c.inventory_number, b.title, u.full_name
FROM loans l
JOIN book_copies c ON c.id = l.copy_id
JOIN books b ON b.id = c.book_id
JOIN users u ON u.id = l.reader_id
WHERE l.status = 'active'
ORDER BY l.due_at ASC NULLS LAST, l.id ASC
LIMIT 20 OFFSET 0;

\echo '=== 4. GET /api/loans?status=overdue: overdue loans page ==='
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT l.id, l.due_at, l.status, c.inventory_number, b.title, u.full_name
FROM loans l
JOIN book_copies c ON c.id = l.copy_id
JOIN books b ON b.id = c.book_id
JOIN users u ON u.id = l.reader_id
WHERE l.status = 'active' AND l.due_at < now()
ORDER BY l.due_at ASC NULLS LAST, l.id ASC
LIMIT 20 OFFSET 0;

\echo '=== 5. GET /api/loans/my: reader loans history ==='
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT l.id, l.issued_at, l.due_at, l.status
FROM loans l
WHERE l.reader_id = :'reader_id' AND l.status = 'returned'
ORDER BY l.issued_at DESC
LIMIT 20 OFFSET 0;

\echo '=== 6. POST /api/loans: count active loans of reader ==='
PREPARE q_active_count(uuid) AS
SELECT COUNT(*)::int AS count FROM loans WHERE reader_id = $1 AND status = 'active';
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) EXECUTE q_active_count(:'reader_id');
DEALLOCATE q_active_count;

\echo '=== 7. POST /api/loans: copy row lock FOR UPDATE by PK ==='
PREPARE q_copy_lock(uuid) AS
SELECT id, book_id, status FROM book_copies WHERE id = $1 FOR UPDATE;
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) EXECUTE q_copy_lock(:'copy_id');
DEALLOCATE q_copy_lock;

\echo '=== 8. POST /api/loans: loan card by PK after insert ==='
PREPARE q_loan_by_id(uuid) AS
SELECT l.id, l.due_at, c.inventory_number, b.title, u.full_name
FROM loans l
JOIN book_copies c ON c.id = l.copy_id
JOIN books b ON b.id = c.book_id
JOIN users u ON u.id = l.reader_id
WHERE l.id = $1;
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) EXECUTE q_loan_by_id(:'loan_id');
DEALLOCATE q_loan_by_id;

\echo '=== 9. POST /api/reservations: active reservations queue for book ==='
PREPARE q_reservation_queue(uuid) AS
SELECT id, created_at FROM reservations
WHERE book_id = $1 AND status = 'active' AND expires_at > now()
ORDER BY created_at ASC
LIMIT 5;
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) EXECUTE q_reservation_queue(:'book_id');
DEALLOCATE q_reservation_queue;
