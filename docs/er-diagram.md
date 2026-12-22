# Модель данных и ER-диаграмма (T1.3)

> Статус: **актуальная схема** этапа M1. Реализована миграциями `server/src/db/migrations/001_init.sql` и `002_search_indexes.sql`.  
> СУБД: PostgreSQL 16. Драйвер: `pg`, доступ через параметризованные SQL-запросы (T2.1).  
> Связанные документы: `docs/requirements.md`, `docs/openapi.yaml`, `docs/adr/ADR-001-architecture.md`.

## 1. ER-диаграмма

```mermaid
erDiagram
    USERS ||--o{ REFRESH_TOKENS : "имеет сессии"
    USERS ||--o{ LOANS : "читатель (reader_id)"
    USERS ||--o{ LOANS : "выдал (issued_by)"
    USERS ||--o{ RESERVATIONS : "бронирует"
    USERS ||--o{ AUDIT_LOG : "совершает действия"
    BOOKS ||--o{ BOOK_AUTHORS : "написана"
    AUTHORS ||--o{ BOOK_AUTHORS : "является автором"
    GENRES ||--o{ BOOKS : "классифицирует"
    BOOKS ||--o{ BOOK_COPIES : "имеет экземпляры"
    BOOK_COPIES ||--o{ LOANS : "выдаётся по"
    BOOKS ||--o{ RESERVATIONS : "бронируется"
    LOANS ||--o| RESERVATIONS : "закрывает (fulfilled_loan_id)"
```

## 2. Таблицы и ограничения

### 2.1 `users` — пользователи

| Поле                       | Тип            | Ограничения / примечание                                                                                       |
| -------------------------- | -------------- | -------------------------------------------------------------------------------------------------------------- |
| `id`                       | `UUID`         | PK, `DEFAULT gen_random_uuid()`                                                                                |
| `email`                    | `VARCHAR(255)` | `NOT NULL`, `UNIQUE (users_email_key)`, `CHECK (email = lower(email))` — сервер нормализует к нижнему регистру |
| `password_hash`            | `TEXT`         | `NOT NULL`, только argon2id-хеш (T2.3)                                                                         |
| `full_name`                | `VARCHAR(150)` | `NOT NULL`, `CHECK (btrim(full_name) <> '')`                                                                   |
| `phone`                    | `VARCHAR(20)`  | nullable                                                                                                       |
| `role`                     | `VARCHAR(10)`  | `NOT NULL DEFAULT 'reader'`, `CHECK (role IN ('reader','admin'))`                                              |
| `is_active`                | `BOOLEAN`      | `NOT NULL DEFAULT TRUE`; заблокированный пользователь не входит и не получает выдач                            |
| `created_at`, `updated_at` | `TIMESTAMPTZ`  | `NOT NULL DEFAULT now()`; `updated_at` — триггером                                                             |

Индекс: `users_role_active_idx (role, is_active)`; триграммные индексы ФИО и email — в `002_search_indexes.sql`.

### 2.2 `refresh_tokens` — сессии

| Поле         | Тип           | Ограничения / примечание                                                      |
| ------------ | ------------- | ----------------------------------------------------------------------------- |
| `id`         | `UUID`        | PK                                                                            |
| `user_id`    | `UUID`        | `NOT NULL`, FK → `users(id) ON DELETE CASCADE`                                |
| `token_hash` | `CHAR(64)`    | `NOT NULL`, `UNIQUE`, `CHECK` — 64 hex-символа SHA-256; сам токен не хранится |
| `expires_at` | `TIMESTAMPTZ` | `NOT NULL`, `CHECK (expires_at > created_at)`                                 |
| `revoked_at` | `TIMESTAMPTZ` | nullable; заполняется при ротации/выходе/отзыве                               |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()`                                                      |

Индексы: `refresh_tokens_user_idx (user_id)`, `refresh_tokens_expires_idx (expires_at)`.

### 2.3 `authors` — авторы

| Поле                       | Тип            | Ограничения / примечание                           |
| -------------------------- | -------------- | -------------------------------------------------- |
| `id`                       | `UUID`         | PK                                                 |
| `first_name`, `last_name`  | `VARCHAR(100)` | `NOT NULL`, непустые после `btrim`                 |
| `bio`                      | `TEXT`         | nullable                                           |
| `birth_year`               | `SMALLINT`     | nullable, `CHECK` 1000…2100                        |
| `created_at`, `updated_at` | `TIMESTAMPTZ`  | `NOT NULL DEFAULT now()`; `updated_at` — триггером |

Триграммные индексы по имени и фамилии — в `002_search_indexes.sql`.

### 2.4 `genres` — жанры

| Поле                       | Тип            | Ограничения / примечание                           |
| -------------------------- | -------------- | -------------------------------------------------- |
| `id`                       | `UUID`         | PK                                                 |
| `name`                     | `VARCHAR(100)` | `NOT NULL`, непустое после `btrim`                 |
| `created_at`, `updated_at` | `TIMESTAMPTZ`  | `NOT NULL DEFAULT now()`; `updated_at` — триггером |

Уникальность: `CREATE UNIQUE INDEX genres_name_lower_uidx ON genres (lower(name))` — названия уникальны без учёта регистра.

### 2.5 `books` — библиографические карточки

| Поле                       | Тип            | Ограничения / примечание                                                      |
| -------------------------- | -------------- | ----------------------------------------------------------------------------- |
| `id`                       | `UUID`         | PK                                                                            |
| `title`                    | `VARCHAR(255)` | `NOT NULL`, непустое после `btrim`                                            |
| `isbn`                     | `VARCHAR(17)`  | nullable, `UNIQUE (books_isbn_key)`; формат `^([0-9]{9}[0-9X]                 | [0-9]{13})$` (ISBN-10/13 без дефисов, X в верхнем регистре) |
| `description`              | `TEXT`         | nullable                                                                      |
| `publication_year`         | `SMALLINT`     | nullable, `CHECK` 1000…2100 (прикладная валидация — не позже следующего года) |
| `publisher`                | `VARCHAR(150)` | nullable                                                                      |
| `genre_id`                 | `UUID`         | nullable, FK → `genres(id) ON DELETE RESTRICT`                                |
| `cover_url`                | `TEXT`         | nullable, `CHECK` начинается с `http://` или `https://`, без пробелов         |
| `created_at`, `updated_at` | `TIMESTAMPTZ`  | `NOT NULL DEFAULT now()`; `updated_at` — триггером                            |

Индексы: `books_genre_idx (genre_id)`; триграммные `books_title_trgm_idx`, `books_isbn_trgm_idx` — в `002_search_indexes.sql`.

### 2.6 `book_authors` — связь M:N

| Поле        | Тип    | Ограничения                                       |
| ----------- | ------ | ------------------------------------------------- |
| `book_id`   | `UUID` | `NOT NULL`, FK → `books(id) ON DELETE CASCADE`    |
| `author_id` | `UUID` | `NOT NULL`, FK → `authors(id) ON DELETE RESTRICT` |

PK `(book_id, author_id)`; индекс `book_authors_author_idx (author_id)`.

### 2.7 `book_copies` — физические экземпляры

| Поле                       | Тип           | Ограничения / примечание                                                        |
| -------------------------- | ------------- | ------------------------------------------------------------------------------- |
| `id`                       | `UUID`        | PK                                                                              |
| `book_id`                  | `UUID`        | `NOT NULL`, FK → `books(id) ON DELETE CASCADE`                                  |
| `inventory_number`         | `VARCHAR(50)` | `NOT NULL`, `UNIQUE (book_copies_inventory_number_key)`, непустое после `btrim` |
| `status`                   | `VARCHAR(15)` | `NOT NULL DEFAULT 'available'`, `CHECK IN ('available','loaned','written_off')` |
| `condition`                | `VARCHAR(10)` | `NOT NULL DEFAULT 'good'`, `CHECK IN ('new','good','fair','poor')`              |
| `created_at`, `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()`; `updated_at` — триггером                              |

Индекс: `book_copies_book_status_idx (book_id, status)`.

> Примечание: `book_id` использует `ON DELETE CASCADE`, но сервис удаления книги (T3.3) сначала проверяет наличие любой истории выдач по её экземплярам и возвращает `409 BOOK_HAS_LOAN_HISTORY`; FK `loans.copy_id ON DELETE RESTRICT` служит второй линией защиты.

### 2.8 `loans` — выдачи

| Поле            | Тип           | Ограничения / примечание                                                                       |
| --------------- | ------------- | ---------------------------------------------------------------------------------------------- |
| `id`            | `UUID`        | PK                                                                                             |
| `copy_id`       | `UUID`        | `NOT NULL`, FK → `book_copies(id) ON DELETE RESTRICT`                                          |
| `reader_id`     | `UUID`        | `NOT NULL`, FK → `users(id) ON DELETE RESTRICT`; читатель с ролью `reader` (проверка сервисом) |
| `issued_by`     | `UUID`        | `NOT NULL`, FK → `users(id) ON DELETE RESTRICT`; администратор, оформивший выдачу              |
| `issued_at`     | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()`                                                                       |
| `due_at`        | `TIMESTAMPTZ` | `NOT NULL`, `CHECK (due_at > issued_at)`                                                       |
| `returned_at`   | `TIMESTAMPTZ` | nullable                                                                                       |
| `renewed_count` | `SMALLINT`    | `NOT NULL DEFAULT 0`, `CHECK` 0…1                                                              |
| `status`        | `VARCHAR(10)` | `NOT NULL DEFAULT 'active'`, `CHECK IN ('active','returned')`; просрочка **не** хранится       |
| `notes`         | `TEXT`        | nullable                                                                                       |

Согласованность: `CHECK ((status = 'returned') = (returned_at IS NOT NULL))`.

Индексы и ограничения:

- `loans_one_active_per_copy` — частичный уникальный индекс `(copy_id) WHERE status = 'active'`: запрет двух активных выдач одного экземпляра;
- `loans_copy_status_idx (copy_id, status)` — история экземпляра и проверки удаления;
- `loans_reader_status_idx (reader_id, status)` — активные выдачи/лимит читателя;
- `loans_reader_issued_idx (reader_id, issued_at DESC)` — история читателя;
- `loans_active_due_idx (due_at) WHERE status = 'active'` — просрочки и ближайшие сроки;
- `loans_issued_at_idx (issued_at DESC)` — общие списки и отчёты.

### 2.9 `reservations` — бронирования

| Поле                | Тип           | Ограничения / примечание                                                             |
| ------------------- | ------------- | ------------------------------------------------------------------------------------ |
| `id`                | `UUID`        | PK                                                                                   |
| `book_id`           | `UUID`        | `NOT NULL`, FK → `books(id) ON DELETE CASCADE`                                       |
| `reader_id`         | `UUID`        | `NOT NULL`, FK → `users(id) ON DELETE CASCADE`                                       |
| `fulfilled_loan_id` | `UUID`        | nullable, FK → `loans(id) ON DELETE SET NULL`; выдача, закрывшая бронь               |
| `status`            | `VARCHAR(12)` | `NOT NULL DEFAULT 'active'`, `CHECK IN ('active','fulfilled','cancelled','expired')` |
| `created_at`        | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()`                                                             |
| `expires_at`        | `TIMESTAMPTZ` | `NOT NULL`, `CHECK (expires_at > created_at)`; срок брони 7 дней                     |
| `updated_at`        | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()`; триггер                                                    |

Индексы:

- `reservations_one_active_per_reader_book` — частичный `UNIQUE (book_id, reader_id) WHERE status = 'active'`;
- `reservations_queue_idx (book_id, created_at) WHERE status = 'active'` — очередь по книге;
- `reservations_reader_idx (reader_id, status)` — брони читателя;
- `reservations_active_expires_idx (expires_at) WHERE status = 'active'` — истечение броней.

### 2.10 `audit_log` — журнал аудита (P1)

| Поле          | Тип           | Ограничения                                                      |
| ------------- | ------------- | ---------------------------------------------------------------- |
| `id`          | `BIGSERIAL`   | PK                                                               |
| `user_id`     | `UUID`        | nullable, FK → `users(id) ON DELETE SET NULL`                    |
| `action`      | `VARCHAR(60)` | `NOT NULL`, непустое                                             |
| `entity_type` | `VARCHAR(40)` | nullable                                                         |
| `entity_id`   | `UUID`        | nullable                                                         |
| `meta`        | `JSONB`       | `NOT NULL DEFAULT '{}'`, `CHECK (jsonb_typeof(meta) = 'object')` |
| `created_at`  | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()`                                         |

Индексы: `audit_log_created_at_idx (created_at DESC)`, `audit_log_user_idx (user_id)`, `audit_log_entity_idx (entity_type, entity_id)`. В MVP аудит пишется в структурированные логи (`pino`, T2.2/T3); таблица готова для P1-реализации.

## 3. Триггеры

Функция `set_updated_at()` и триггеры `BEFORE UPDATE` для таблиц `users`, `authors`, `genres`, `books`, `book_copies`, `reservations` автоматически выставляют `updated_at = now()`. В `loans` и `refresh_tokens` отдельного `updated_at` нет: время событий фиксируется полями `issued_at`/`returned_at`/`revoked_at`.

## 4. Миграции

| Файл                     | Содержание                                                                                                   |
| ------------------------ | ------------------------------------------------------------------------------------------------------------ |
| `001_init.sql`           | Все таблицы, PK/FK/UNIQUE/CHECK, индексы, триггеры `updated_at`, комментарии к таблицам и ключевым индексам  |
| `002_search_indexes.sql` | Расширение `pg_trgm` и GIN-индексы `gin_trgm_ops` для поиска `ILIKE '%q%'` по книгам, авторам, пользователям |

Правила применения (реализуются раннером в T2.1):

- каждая миграция применяется в отдельной транзакции; при ошибке — откат;
- раннер удерживает advisory lock, чтобы параллельные экземпляры сервера не применяли миграции одновременно;
- применённые версии фиксируются в таблице `schema_migrations`; повторный запуск идемпотентен;
- миграции прямые (forward-only); для тестов используется отдельная БД, которая пересоздаётся/очищается между прогонами.

## 5. Соответствие бизнес-правилам

| Правило                                                    | Где обеспечивается                                                                                                         |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Одна активная выдача экземпляра                            | `loans_one_active_per_copy` + транзакция с `SELECT … FOR UPDATE` в сервисе выдачи (T3.5)                                   |
| Лимит 5 активных выдач                                     | Проверка `COUNT(*)` в транзакции выдачи; индекс `loans_reader_status_idx`                                                  |
| Просрочка                                                  | Вычисляется: `status = 'active' AND due_at < now()`; индекс `loans_active_due_idx`                                         |
| Однократное продление                                      | `renewed_count CHECK (0..1)` + проверка сервисом                                                                           |
| Одна активная бронь на книгу/читателя                      | `reservations_one_active_per_reader_book`                                                                                  |
| Очередь броней                                             | `reservations_queue_idx` + сортировка `created_at ASC`                                                                     |
| Уникальность email/ISBN/инвентарного номера/названия жанра | UNIQUE-ограничения/индекс `lower(name)`; сервис маппит `23505` в `409` с доменным кодом                                    |
| Защита истории                                             | `loans.reader_id/issued_by/copy_id` — `ON DELETE RESTRICT`; пользователи не удаляются, книга с историей выдач не удаляется |
| Целостность ISBN/URL/статусов                              | CHECK-ограничения + zod-валидация (T2.2/T3)                                                                                |

## 6. Результаты проверки миграций (19.12.2026)

Проверка выполнена на чистом PostgreSQL 16 (`postgres:16-alpine`, временная БД `library_m1_test`):

| Проверка                                                                                   | Результат                                                 |
| ------------------------------------------------------------------------------------------ | --------------------------------------------------------- |
| Применение `001_init.sql` + `002_search_indexes.sql` в транзакции с последующим `ROLLBACK` | Успешно; таблиц в `public` после отката — `0`             |
| Применение на чистую БД (`psql --single-transaction`)                                      | Успешно, код выхода `0`                                   |
| Количество таблиц / индексов / триггеров                                                   | `10` / `40` / `6`                                         |
| Расширение `pg_trgm`                                                                       | Установлено                                               |
| `users_email_lower_chk`, `users_email_key`                                                 | Срабатывают (check/unique)                                |
| `genres_name_lower_uidx`                                                                   | Срабатывает (уникальность без учёта регистра)             |
| `books_isbn_format_chk`, `books_cover_url_chk`                                             | Срабатывают                                               |
| `book_copies_inventory_number_key`                                                         | Срабатывает                                               |
| `loans_one_active_per_copy`                                                                | Срабатывает (вторая активная выдача экземпляра отклонена) |
| `loans_returned_consistency_chk`                                                           | Срабатывает                                               |
| `reservations_one_active_per_reader_book`, `reservations_expires_chk`                      | Срабатывают                                               |
| `ON DELETE RESTRICT` для жанра, автора, читателя, экземпляра с историей                    | Срабатывает (`foreign_key_violation`)                     |
| Триггер `updated_at` (`users`)                                                             | Значение обновляется при `UPDATE` в новой транзакции      |

Временная проверочная БД и скрипт после прогона удалены; в репозитории остаются только миграции `001_init.sql` и `002_search_indexes.sql`.
