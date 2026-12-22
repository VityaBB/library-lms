# E2E-тесты Library LMS (Playwright)

Интеграционные E2E-сценарии в реальном Docker-стеке: `client` (nginx + SPA) → `server` (Express API) → `db` (PostgreSQL 16). Конфигурация — `playwright.config.ts`, браузер — Chromium (desktop 1440×900), локаль `ru-RU`.

## Предварительные условия

1. Установлены Node.js 22+, Docker и браузер Playwright:

   ```bash
   npm --prefix e2e ci
   npm --prefix e2e exec -- playwright install chromium
   ```

2. Стек поднят и демо-данные созданы (нужен администратор `admin@library.local`):

   ```bash
   cp .env.example .env          # PowerShell: Copy-Item .env.example .env
   docker compose up --build -d --wait
   docker compose exec -T server node dist/db/seed.js
   ```

3. Для фикстуры просрочки тесты подключаются к PostgreSQL стенда (по умолчанию `postgresql://library_app:change_me_postgres_password@127.0.0.1:5432/library`; переопределяется `E2E_DATABASE_URL`). Порт `127.0.0.1:5432` опубликован в `docker-compose.yml` для локальной разработки/тестов.

## Запуск

```bash
# из корня library-lms/
npm run e2e                 # = npm --prefix e2e test
npm run e2e:typecheck       # tsc --noEmit
npm --prefix e2e run test:headed
npm --prefix e2e run report
```

Переменные окружения:

| Переменная                              | По умолчанию                                                                  | Назначение                                          |
| --------------------------------------- | ----------------------------------------------------------------------------- | --------------------------------------------------- |
| `E2E_BASE_URL`                          | `http://localhost:8080`                                                       | Базовый URL SPA/nginx (API — `${E2E_BASE_URL}/api`) |
| `E2E_ADMIN_EMAIL`, `E2E_ADMIN_PASSWORD` | `admin@library.local` / `bubich1234`                                          | Начальный администратор для bootstrap-токена        |
| `E2E_DATABASE_URL`                      | `postgresql://library_app:change_me_postgres_password@127.0.0.1:5432/library` | Прямое подключение `pg` для фикстуры даты просрочки |

## Сценарии

- `tests/auth.spec.ts` — регистрация читателя → вход → каталог → поиск → бронь; проверка, что читатель не попадает в `/admin` (`/403`).
- `tests/catalog-reservation.spec.ts` — гость ищет книгу и после входа возвращается в её карточку (`from`); бронь становится «Доступна к выдаче» после возврата экземпляра и отменяется через подтверждение.
- `tests/loans.spec.ts` — администратор создаёт автора, книгу, экземпляр через UI, выдаёт книгу читателю, читатель продлевает, администратор возвращает, проверяются история и вкладка «Возвращённые».
- `tests/overdue.spec.ts` — выдача переводится в просрочку через `pg`-фикстуру даты: читатель видит «Просрочено» и не может продлить, администратор видит просрочку на дашборде и в разделе «Выдачи», возврат освобождает экземпляр и делает бронь другого читателя доступной к выдаче.

## Особенности и изоляция

- Тесты полностью параллельны (`fullyParallel: true`) и идемпотентны: email, названия книг, инвентарные номера и жанры получают уникальный суффикс (`Date.now()` + `randomUUID`), поэтому не конфликтуют между собой и с демо-данными.
- `fixtures/global-setup.ts` проверяет `/api/health` и один раз логинит начального администратора, сохраняя access-токен в `test-results/.admin-session.json`; API-хелперы переиспользуют его, а для UI-входов тесты создают собственных администраторов/читателей с уникальными email. Это не расходует лимит `login` (10/15 мин на IP+email).
- **Повторные локальные прогоны:** регистрация через UI ограничена 5 попытками в час на IP, поэтому при частых перезапусках без пересоздания контейнера перезапустите `docker compose restart server` (счётчики rate limit хранятся в памяти) или пересоздайте стек. В CI всегда используется чистый стек.
- Нет `sleep`/`waitForTimeout`: только автоожидающие проверки Playwright, доступные роли/лейблы и `data-testid` (`book-card`, `my-loan-card`, `my-reservation-card`).
- При ошибке сохраняются trace, screenshot и video в `test-results/`; HTML-отчёт — в `playwright-report/` (оба каталога в `.gitignore`).

## CI

Job `e2e` в `.github/workflows/ci.yml` поднимает стек через `docker compose up -d --build --wait`, выполняет seed, ставит зависимости и Chromium, запускает typecheck и тесты; при падении загружает `e2e/playwright-report` и `e2e/test-results`, в конце всегда выполняет `docker compose down -v`.
