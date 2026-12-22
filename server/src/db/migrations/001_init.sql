-- 001_init.sql
-- Базовая схема БД веб-приложения для управления библиотекой (T1.3).
-- Целевая СУБД: PostgreSQL 16.
-- Миграция применяется раннером в транзакции (T2.1); файл не содержит BEGIN/COMMIT.

-- ---------------------------------------------------------------------------
-- Пользователи и сессии
-- ---------------------------------------------------------------------------

CREATE TABLE users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email         VARCHAR(255) NOT NULL,
  password_hash TEXT NOT NULL,
  full_name     VARCHAR(150) NOT NULL,
  phone         VARCHAR(20),
  role          VARCHAR(10) NOT NULL DEFAULT 'reader',
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT users_email_key UNIQUE (email),
  CONSTRAINT users_email_lower_chk CHECK (email = lower(email)),
  CONSTRAINT users_full_name_not_blank_chk CHECK (btrim(full_name) <> ''),
  CONSTRAINT users_role_chk CHECK (role IN ('reader', 'admin'))
);

CREATE INDEX users_role_active_idx ON users (role, is_active);

CREATE TABLE refresh_tokens (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  token_hash  CHAR(64) NOT NULL,
  expires_at  TIMESTAMPTZ NOT NULL,
  revoked_at  TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT refresh_tokens_token_hash_key UNIQUE (token_hash),
  CONSTRAINT refresh_tokens_token_hash_format_chk CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT refresh_tokens_expires_chk CHECK (expires_at > created_at)
);

CREATE INDEX refresh_tokens_user_idx ON refresh_tokens (user_id);
CREATE INDEX refresh_tokens_expires_idx ON refresh_tokens (expires_at);

-- ---------------------------------------------------------------------------
-- Справочники и каталог
-- ---------------------------------------------------------------------------

CREATE TABLE authors (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  first_name  VARCHAR(100) NOT NULL,
  last_name   VARCHAR(100) NOT NULL,
  bio         TEXT,
  birth_year  SMALLINT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT authors_first_name_not_blank_chk CHECK (btrim(first_name) <> ''),
  CONSTRAINT authors_last_name_not_blank_chk CHECK (btrim(last_name) <> ''),
  CONSTRAINT authors_birth_year_chk CHECK (birth_year IS NULL OR birth_year BETWEEN 1000 AND 2100)
);

CREATE TABLE genres (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        VARCHAR(100) NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT genres_name_not_blank_chk CHECK (btrim(name) <> '')
);

-- Названия жанров уникальны без учёта регистра: «Фантастика» и «фантастика» — дубль.
CREATE UNIQUE INDEX genres_name_lower_uidx ON genres (lower(name));

CREATE TABLE books (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title             VARCHAR(255) NOT NULL,
  isbn              VARCHAR(17),
  description       TEXT,
  publication_year  SMALLINT,
  publisher         VARCHAR(150),
  genre_id          UUID REFERENCES genres (id) ON DELETE RESTRICT,
  cover_url         TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT books_isbn_key UNIQUE (isbn),
  CONSTRAINT books_title_not_blank_chk CHECK (btrim(title) <> ''),
  -- ISBN-10: 9 цифр + цифра или X; ISBN-13: 13 цифр. Хранится нормализованным (без дефисов).
  CONSTRAINT books_isbn_format_chk CHECK (isbn IS NULL OR isbn ~ '^([0-9]{9}[0-9X]|[0-9]{13})$'),
  CONSTRAINT books_publication_year_chk CHECK (
    publication_year IS NULL OR publication_year BETWEEN 1000 AND 2100
  ),
  CONSTRAINT books_cover_url_chk CHECK (
    cover_url IS NULL OR cover_url ~* '^https?://[^[:space:]]+$'
  )
);

CREATE INDEX books_genre_idx ON books (genre_id);

CREATE TABLE book_authors (
  book_id    UUID NOT NULL REFERENCES books (id) ON DELETE CASCADE,
  author_id  UUID NOT NULL REFERENCES authors (id) ON DELETE RESTRICT,
  PRIMARY KEY (book_id, author_id)
);

CREATE INDEX book_authors_author_idx ON book_authors (author_id);

CREATE TABLE book_copies (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  book_id           UUID NOT NULL REFERENCES books (id) ON DELETE CASCADE,
  inventory_number  VARCHAR(50) NOT NULL,
  status            VARCHAR(15) NOT NULL DEFAULT 'available',
  condition         VARCHAR(10) NOT NULL DEFAULT 'good',
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT book_copies_inventory_number_key UNIQUE (inventory_number),
  CONSTRAINT book_copies_inventory_number_not_blank_chk CHECK (btrim(inventory_number) <> ''),
  CONSTRAINT book_copies_status_chk CHECK (status IN ('available', 'loaned', 'written_off')),
  CONSTRAINT book_copies_condition_chk CHECK (condition IN ('new', 'good', 'fair', 'poor'))
);

CREATE INDEX book_copies_book_status_idx ON book_copies (book_id, status);

-- ---------------------------------------------------------------------------
-- Выдачи и бронирования
-- ---------------------------------------------------------------------------

CREATE TABLE loans (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  copy_id        UUID NOT NULL REFERENCES book_copies (id) ON DELETE RESTRICT,
  reader_id      UUID NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  issued_by      UUID NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  issued_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  due_at         TIMESTAMPTZ NOT NULL,
  returned_at    TIMESTAMPTZ,
  renewed_count  SMALLINT NOT NULL DEFAULT 0,
  status         VARCHAR(10) NOT NULL DEFAULT 'active',
  notes          TEXT,
  CONSTRAINT loans_status_chk CHECK (status IN ('active', 'returned')),
  CONSTRAINT loans_renewed_count_chk CHECK (renewed_count BETWEEN 0 AND 1),
  CONSTRAINT loans_due_after_issue_chk CHECK (due_at > issued_at),
  CONSTRAINT loans_returned_consistency_chk CHECK (
    (status = 'returned') = (returned_at IS NOT NULL)
  )
);

-- На уровне БД запрещает две активные выдачи одного экземпляра (защита от гонок).
CREATE UNIQUE INDEX loans_one_active_per_copy ON loans (copy_id) WHERE status = 'active';

CREATE INDEX loans_copy_status_idx ON loans (copy_id, status);
CREATE INDEX loans_reader_status_idx ON loans (reader_id, status);
CREATE INDEX loans_reader_issued_idx ON loans (reader_id, issued_at DESC);
CREATE INDEX loans_active_due_idx ON loans (due_at) WHERE status = 'active';
CREATE INDEX loans_issued_at_idx ON loans (issued_at DESC);

CREATE TABLE reservations (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  book_id           UUID NOT NULL REFERENCES books (id) ON DELETE CASCADE,
  reader_id         UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  fulfilled_loan_id UUID REFERENCES loans (id) ON DELETE SET NULL,
  status            VARCHAR(12) NOT NULL DEFAULT 'active',
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at        TIMESTAMPTZ NOT NULL,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT reservations_status_chk CHECK (
    status IN ('active', 'fulfilled', 'cancelled', 'expired')
  ),
  CONSTRAINT reservations_expires_chk CHECK (expires_at > created_at)
);

-- Не более одной активной брони на пару «книга + читатель».
CREATE UNIQUE INDEX reservations_one_active_per_reader_book
  ON reservations (book_id, reader_id)
  WHERE status = 'active';

CREATE INDEX reservations_queue_idx ON reservations (book_id, created_at) WHERE status = 'active';
CREATE INDEX reservations_reader_idx ON reservations (reader_id, status);
CREATE INDEX reservations_active_expires_idx ON reservations (expires_at) WHERE status = 'active';

-- ---------------------------------------------------------------------------
-- Журнал аудита (P1: таблица готова, запись событий — опционально)
-- ---------------------------------------------------------------------------

CREATE TABLE audit_log (
  id           BIGSERIAL PRIMARY KEY,
  user_id      UUID REFERENCES users (id) ON DELETE SET NULL,
  action       VARCHAR(60) NOT NULL,
  entity_type  VARCHAR(40),
  entity_id    UUID,
  meta         JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT audit_log_action_not_blank_chk CHECK (btrim(action) <> ''),
  CONSTRAINT audit_log_meta_object_chk CHECK (jsonb_typeof(meta) = 'object')
);

CREATE INDEX audit_log_created_at_idx ON audit_log (created_at DESC);
CREATE INDEX audit_log_user_idx ON audit_log (user_id);
CREATE INDEX audit_log_entity_idx ON audit_log (entity_type, entity_id);

-- ---------------------------------------------------------------------------
-- Триггер автоматического обновления updated_at
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER users_set_updated_at
  BEFORE UPDATE ON users
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER authors_set_updated_at
  BEFORE UPDATE ON authors
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER genres_set_updated_at
  BEFORE UPDATE ON genres
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER books_set_updated_at
  BEFORE UPDATE ON books
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER book_copies_set_updated_at
  BEFORE UPDATE ON book_copies
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER reservations_set_updated_at
  BEFORE UPDATE ON reservations
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

COMMENT ON TABLE users IS 'Пользователи системы: читатели (reader) и библиотекари-администраторы (admin)';
COMMENT ON TABLE refresh_tokens IS 'Refresh-токены сессий; хранится только SHA-256 хеш токена';
COMMENT ON TABLE books IS 'Библиографические карточки изданий';
COMMENT ON TABLE book_copies IS 'Физические экземпляры книг с инвентарными номерами';
COMMENT ON TABLE loans IS 'Выдачи экземпляров; просрочка вычисляется как status = active AND due_at < now()';
COMMENT ON TABLE reservations IS 'Очередь бронирований книг читателями';
COMMENT ON INDEX loans_one_active_per_copy IS 'Запрет двух активных выдач одного экземпляра';
COMMENT ON INDEX reservations_one_active_per_reader_book IS 'Одна активная бронь книги на читателя';
