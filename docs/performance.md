# Smoke- и нагрузочная проверка (T6.7, NFR-02)

- **Дата прогона:** 2026-12-19
- **Стенд:** Docker Desktop on Windows 11, Docker Engine 29.4.2; контейнеры `library-lms-client` (nginx:1.27-alpine, ~20 МиБ), `library-lms-server` (node:22-bookworm-slim, ~84 МиБ, non-root), `library-lms-db` (postgres:16-alpine); доступ к API — через nginx `http://localhost:8080/api`
- **Данные:** после `npm run seed` / `docker compose exec -T server node dist/db/seed.js`: 17 пользователей (админ, библиотекарь, 15 читателей), 10 жанров, 20 авторов, 100 книг, 300 экземпляров (260 доступных, 35 выданных, 5 списанных), 535 выдач (35 активных, из них 5 просроченных; 500 возвращённых), 10 активных броней. Нагрузочный скрипт в ходе прогона добавляет служебных читателей и возвращённые выдачи (для POST-сценария) — после прогона объём БД больше; для повторного чистого замера пересоздайте том (`docker compose down -v`).
- **Инструменты:** `autocannon@9.0.0` (GET-сценарии) и `scripts/load-smoke.mjs` (POST-сценарий выдача→возврат); Node.js 22.12.

## 1. Воспроизведение

```bash
cp .env.example .env          # Windows PowerShell: Copy-Item .env.example .env
docker compose up -d --build
docker compose exec -T server node dist/db/seed.js

# Временно поднимаем rate-limit'ы ТОЛЬКО для нагрузочного замера
docker compose -f docker-compose.yml -f docker-compose.load.yml up -d server client
npm run load-smoke

# Возвращаем штатные лимиты (300/15 мин глобально, 10/15 мин логин и т.д.)
docker compose up -d server client
```

`docker-compose.load.yml` не является production-конфигурацией: он нужен, чтобы измерять пропускную способность API, а не ответы `429 TOO_MANY_REQUESTS` от штатного rate limiter (300 запросов/15 мин на IP). Переменные замера: `LOAD_DURATION_SEC` (по умолчанию 5), `LOAD_CONNECTIONS` (10), `LOAD_POST_CONCURRENCY` (5), `LOAD_BASE_URL`, `LOAD_ADMIN_EMAIL`, `LOAD_ADMIN_PASSWORD`.

## 2. Методика

- **GET `/api/books?limit=20&sort=title&order=asc`** — публичный каталог, 10 соединений autocannon, 5 с, `pipelining=1`.
- **GET `/api/loans?status=active&limit=20&sort=dueAt&order=asc`** — админская выборка активных выдач с JWT в `Authorization: Bearer`, 10 соединений, 5 с.
- **POST `/api/loans`** — выдача книги читателю. Так как выдача переводит экземпляр в `loaned`, а `autocannon` не меняет тело запроса между итерациями, используется эквивалентный по concurrency цикл: 5 воркеров, у каждого свой читатель и свой доступный экземпляр; воркер выполняет `POST /api/loans` (замеряется latency выдачи), затем `POST /api/loans/:id/return`, и повторяет цикл 5 с. Возврат в p95 не входит (его p95 указан отдельно).
- `autocannon` отдаёт процентили `p50/p90/p97.5/p99`, но не `p95`; в таблице для GET приведён **p97.5 как консервативная верхняя граница p95** (`p95 ≤ p97.5`), поэтому выполнение условия `p95 < 300 мс` доказано с запасом. Для POST p95 посчитана точно по массиву измеренных latency.
- Учитываются `errors`, `timeouts`, `non2xx` и ответы `429`.

## 3. Результаты (5 с на сценарий)

| Сценарий                                                     | Запросов |    RPS | p50, мс | p95 / p95≤p97.5, мс | p99, мс | max, мс | Ошибки / non2xx / 429 |
| ------------------------------------------------------------ | -------: | -----: | ------: | ------------------: | ------: | ------: | --------------------: |
| `GET /api/books?limit=20&sort=title&order=asc`               |     3082 |  616.4 |      15 |      **25** (p97.5) |      29 |      72 |             0 / 0 / 0 |
| `GET /api/loans?status=active&limit=20&sort=dueAt&order=asc` |     3138 |  627.6 |      15 |      **22** (p97.5) |      25 |      33 |             0 / 0 / 0 |
| `POST /api/loans` (выдача; + возврат в цикле)                |     1222 | 244.01 |   11.21 |     **14.61** (p95) |   18.30 |   23.16 |             0 / 0 / 0 |

Дополнительно для POST-цикла: возврат `POST /api/loans/:id/return` — p95 = 11.51 мс, выдач/возвратов 1222/1222. В обоих GET-сценариях все ответы `200` (`statusCodeStats: {"200": {...}}`), таймаутов и ресетов нет. Итог: **p95 каталога, списка выдач и выдачи книги — существенно ниже 300 мс** (запас 12–20×), NFR-02 по latency выполнен. (Повторный прогон на том же стенде дал близкие значения: 588–687 RPS и p97.5 22–30 мс для GET, 210–244 RPS и p95 15–18 мс для POST — результаты стабильны, разброс связан с фоновой нагрузкой Docker Desktop.)

## 4. `EXPLAIN (ANALYZE, BUFFERS)` ключевых запросов

Скрипт: `scripts/explain-key-queries.sql` (запуск на чистом демо-наборе после seed):

```bash
docker compose exec -T db psql -U library_app -d library -v ON_ERROR_STOP=1 < scripts/explain-key-queries.sql
```

|   № | Запрос / операция                                                                        | План и индексы                                                                                                                                                                                                                                                                                      | Execution Time |
| --: | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------: |
|   1 | `GET /api/books`: страница каталога, сортировка `lower(title)`, limit 20                 | `Seq Scan books` (100 строк) + `top-N heapsort` 32 КБ; агрегат экземпляров — `Index Only Scan book_copies_book_status_idx` (100 циклов); авторы — `Bitmap Index Scan book_authors_pkey` (20 циклов); жанры — hash join по 10 строкам                                                                |       1.343 мс |
|   2 | `GET /api/books?q=...`: поиск `ILIKE` по названию/ISBN/автору                            | `Seq Scan books` (100 строк) + seq scan `authors` (20 строк) — на демо-объёме планировщик выбирает seq scan; GIN `pg_trgm`-индексы (`books_title_trgm_idx`, `books_isbn_trgm_idx`, `authors_last_name_trgm_idx`, `authors_first_name_trgm_idx`) созданы в `002_search_indexes.sql` для роста объёма |       0.258 мс |
|   3 | `GET /api/loans?status=active`: активные выдачи, сортировка по `due_at`                  | `Bitmap Index Scan loans_active_due_idx` (частичный индекс `WHERE status='active'`) → `Bitmap Heap Scan`; `Index Scan books_pkey`; hash join пользователей                                                                                                                                          |       0.250 мс |
|   4 | `GET /api/loans?status=overdue`: просроченные выдачи                                     | `Index Scan loans_active_due_idx` с `Index Cond: due_at < now()` + `Incremental Sort` по `due_at, id`; вложенные `Index Scan book_copies_pkey`, `books_pkey`, `users_pkey`                                                                                                                          |       0.174 мс |
|   5 | `GET /api/loans/my`: история читателя (`status='returned'`, сортировка `issued_at desc`) | `Index Scan loans_reader_status_idx` по `(reader_id, status)`                                                                                                                                                                                                                                       |       0.070 мс |
|   6 | `POST /api/loans`: подсчёт активных выдач читателя                                       | `Index Only Scan loans_reader_status_idx` по `(reader_id, status='active')`                                                                                                                                                                                                                         |       0.090 мс |
|   7 | `POST /api/loans`: блокировка экземпляра `SELECT ... FOR UPDATE`                         | `LockRows` + `Index Scan book_copies_pkey` по `id`                                                                                                                                                                                                                                                  |       0.063 мс |
|   8 | `POST /api/loans`: карточка выдачи после insert                                          | `Index Scan loans_pkey` + `book_copies_pkey`, `books_pkey`, `users_pkey`                                                                                                                                                                                                                            |       0.159 мс |
|   9 | `POST /api/reservations`: очередь активных броней книги                                  | `Index Scan reservations_queue_idx` (частичный `WHERE status='active'`) по `book_id`, фильтр `expires_at > now()`                                                                                                                                                                                   |       0.021 мс |

Планы подтверждают отсутствие N+1 на уровне приложения: списки книг и выдач выполняются двумя SQL-запросами (`SELECT` + `COUNT(*)`), а вложенные сущности (авторы, экземпляры, книга/читатель) собираются в том же SQL через агрегаты/`JOIN`. Для `GET /api/loans` и `GET /api/books` в коде считаются `rows` и `total` параллельно (`Promise.all`).

## 5. Узкие места и рекомендации

- **Каталог:** при 100 книгах сортировка `top-N heapsort` занимает доли миллисекунды; при росте фонда (десятки тысяч книг) стоит добавить индекс `CREATE INDEX books_title_lower_idx ON books (lower(title));` и, при необходимости, индексы под `publicationYear`/`createdAt`. Сейчас индекс не добавлен, т.к. на демо-объёме он не меняет план, а NFR-02 выполнен с запасом.
- **Поиск:** `ILIKE '%...%'` по названию/ISBN/автору на демо-объёме идёт seq scan; pg_trgm GIN-индексы уже заведены. При больших объёмах стоит также рассмотреть отдельный поисковый индекс/материализованное представление для ФИО авторов (сейчас поиск по ФИО идёт через `EXISTS` по `book_authors`).
- **POST `/api/loans`:** ~210–244 выдачи/с (p95 15–18 мс) при 5 конкурентных воркерах — транзакция с `SELECT ... FOR UPDATE` и два round-trip (выдача + возврат в тесте) являются ожидаемым ограничением; для демо-нагрузки этого достаточно. Конкурентная выдача одного экземпляра корректно отклоняется (`409 COPY_NOT_AVAILABLE`) и покрыта интеграционным тестом.
- **Rate limit:** штатный лимит 300 запросов/15 мин на IP рассчитан на защиту от abuse, а не на нагрузочный benchmark; для реальной эксплуатации за nginx с несколькими клиентами лимит стоит настраивать через `RATE_LIMIT_GLOBAL_MAX`/внешнее хранилище (см. `docs/security-audit.md`).
- **Демо-данные после нагрузочного прогона:** скрипт создаёт служебных читателей и возвращённые выдачи; для чистой демонстрации пересоздайте том (`docker compose down -v && docker compose up -d --build && docker compose exec -T server node dist/db/seed.js`).
