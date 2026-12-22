-- 002_search_indexes.sql
-- Индексы для поиска по подстроке (ILIKE '%q%') в каталоге и админских списках (T1.3).
-- Требуется расширение pg_trgm (входит в стандартную поставку PostgreSQL contrib).

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX books_title_trgm_idx ON books USING gin (title gin_trgm_ops);
CREATE INDEX books_isbn_trgm_idx ON books USING gin (isbn gin_trgm_ops);
CREATE INDEX authors_last_name_trgm_idx ON authors USING gin (last_name gin_trgm_ops);
CREATE INDEX authors_first_name_trgm_idx ON authors USING gin (first_name gin_trgm_ops);
CREATE INDEX users_full_name_trgm_idx ON users USING gin (full_name gin_trgm_ops);
CREATE INDEX users_email_trgm_idx ON users USING gin (email gin_trgm_ops);
