# Library Management System

![CI](https://github.com/VityaBB/library-lms/actions/workflows/ci.yml/badge.svg)

Full-stack web application for managing a library: a REST API on Node.js / Express 5 with PostgreSQL and a React 19 + TypeScript SPA.

Course project in «Software Engineering» at BSUIR (Faculty of Computer Systems and Networks), 2026.

## Overview

The application covers the daily work of a library:

- **Catalog:** search by title, author and ISBN, filters by genre / author / availability, sorting and pagination.
- **Reference data:** authors, genres, books (with several authors and valid ISBN-10 / ISBN-13) and physical copies with inventory numbers and condition.
- **Circulation:** issue a copy, return, one-time renewal, computed overdue status.
- **Reservations:** queue when no copy is available (7-day reservation, automatic closing when the book is issued).
- **Reader cabinet:** active loans, reservations and profile.
- **Admin panel:** dashboard with summary statistics, overdue list, management of books, copies, readers, loans and reservations.
- **Security:** JWT access token + opaque refresh token in an `httpOnly` cookie, argon2id password hashing, `reader` / `admin` roles, rate limiting and security headers.

## Tech stack

| Layer | Stack |
| --- | --- |
| Backend | Node.js 22, TypeScript (strict), Express 5, PostgreSQL (`pg`), zod, pino, helmet, argon2, JWT |
| Frontend | React 19, Vite, React Router, TanStack Query, React Hook Form, zod, CSS Modules |
| Database | PostgreSQL 16, hand-written SQL migrations, pg_trgm GIN indexes for substring search, seed script |
| Testing | Vitest, Supertest, Testing Library, MSW, Playwright |
| Infrastructure | Docker, Docker Compose, nginx, GitHub Actions |
| Code quality | ESLint 9 (`--max-warnings=0`), Prettier, TypeScript strict, husky, lint-staged, commitlint |

## Architecture

Monorepo with independent packages:

```text
library-lms/
├── server/   REST API: modules auth, users, authors, genres, books, copies, loans, reservations, reports, health
├── client/   SPA: catalog, authentication, reader cabinet, admin panel
├── e2e/      Playwright scenarios against the real Docker stack
├── docs/     requirements, ERD, OpenAPI, ADRs, test plan, security audit, performance report, wireframes
├── docker/   PostgreSQL init scripts
└── scripts/  load smoke test (autocannon) and EXPLAIN helpers
```

The backend is organized by domain modules (`*.routes.ts`, `*.controller.ts`, `*.service.ts`, `*.repository.ts`, validation schemas). SQL migrations are applied automatically on server start (`001_init.sql`, `002_search_indexes.sql`).

## Security

- Short-lived access JWT (15 minutes, HS256 with issuer and audience checks); refresh token (7 days) is an opaque random value stored **hashed** (SHA-256) in the database and sent only in an `httpOnly`, `SameSite=Lax` cookie (`Secure` behind HTTPS).
- Refresh-token rotation: reusing an already revoked or concurrently used refresh token revokes all user sessions; logout revokes the current refresh token; blocked users (`is_active = false`) lose access and active sessions.
- argon2id password hashing with OWASP-recommended parameters.
- Role-based access (`reader`, `admin`) plus ownership checks on user-owned resources.
- Per-IP and per-endpoint rate limits, Helmet, CORS allow-list, strict CSP and security headers on the nginx side.
- Unified JSON error envelope (`{ "error": { "code", "message", "details", "requestId" } }`), structured JSON logging with request IDs, `zod` validation on both server and client.
- `npm audit --audit-level=high`: no high / critical findings at the time of the audit (see `docs/security-audit.md`).

## Testing and quality

**123 automated tests in 28 files:**

| Level | Tools | Scope | Tests |
| --- | --- | --- | ---: |
| Backend unit & integration | Vitest + Supertest + PostgreSQL `library_test` | auth, users, authors/genres, books/copies, loans (including concurrent issue), reservations/reports, health, seed; unit tests for argon2id, JWT/refresh hashing, rate limiting | 83 |
| Frontend component | Vitest + Testing Library + MSW | routing, auth, catalog, book details, reader cabinet, admin sections | 34 |
| E2E | Playwright in the Docker Compose stack | auth, catalog & reservation, loans, overdue | 6 |

CI (`.github/workflows/ci.yml`) runs on every push and pull request:

1. **server** — lint, typecheck, tests against a PostgreSQL service, build;
2. **client** — lint, typecheck, tests, build;
3. **docker** — `docker compose config` and image builds;
4. **e2e** — full stack via Docker Compose, seed, Playwright tests, report artifact on failure.

## Performance

Load smoke with `autocannon` on a local Docker Desktop demo dataset (5 s per scenario, `docs/performance.md`):

| Scenario | Throughput | Latency | Errors |
| --- | ---: | ---: | ---: |
| `GET /api/books` (catalog, pagination, sorting) | 616 RPS | p97.5 **25 ms** | 0 |
| `GET /api/loans` (active loans) | 628 RPS | p97.5 **22 ms** | 0 |
| `POST /api/loans` (issue, with return in the loop) | 244 RPS | p95 **14.6 ms** | 0 |

The non-functional target is p95 < 300 ms; key queries were checked with `EXPLAIN (ANALYZE, BUFFERS)`, catalog substring search uses pg_trgm GIN indexes (`002_search_indexes.sql`).

## Getting started

Requirements: Docker with Compose v2 (for the containerized setup) and Node.js 22.12+ (for local development).

```bash
cp .env.example .env
# Set your own secrets in .env: POSTGRES_PASSWORD, JWT_ACCESS_SECRET (openssl rand -base64 48),
# SEED_ADMIN_PASSWORD and other values.
docker compose up -d --build
```

- Application (SPA + nginx proxy to the API): <http://localhost:8080>
- Health check: <http://localhost:8080/api/health>
- Load demo data (admin account and sample library):

```bash
docker compose exec server node dist/db/seed.js
```

### Useful commands

Run from the repository root:

```bash
npm run lint        # ESLint for server and client
npm run typecheck   # TypeScript check for server and client
npm test            # server + client tests (see docs/test-plan.md for test DB setup)
npm run build       # build server and client
npm run e2e         # Playwright against the running Docker stack
npm run load-smoke  # autocannon load smoke test
```

## Documentation

| Document | Contents |
| --- | --- |
| [`docs/scope.md`](docs/scope.md) | Project boundaries, MVP scope, assumptions and glossary |
| [`docs/requirements.md`](docs/requirements.md) | Functional requirements, non-functional requirements, business rules |
| [`docs/er-diagram.md`](docs/er-diagram.md) | Database schema and ER diagram |
| [`docs/openapi.yaml`](docs/openapi.yaml) | OpenAPI 3 specification (26 paths, 41 operations) |
| [`docs/adr/ADR-001-architecture.md`](docs/adr/ADR-001-architecture.md) | Architecture decisions (monorepo, Express 5, `pg`, auth, Docker, testing) |
| [`docs/test-plan.md`](docs/test-plan.md) | Test levels, traceability matrix, E2E scenarios, acceptance criteria |
| [`docs/security-audit.md`](docs/security-audit.md) | Security and quality audit |
| [`docs/performance.md`](docs/performance.md) | Load smoke results and `EXPLAIN` analysis |
| [`docs/wireframes.md`](docs/wireframes.md) | UI wireframes |
| [`docs/http/library-lms.http`](docs/http/library-lms.http) | Ready-to-run HTTP requests for the API |

## Project context

Academic course project; not intended for production use without additional hardening. The repository is kept public as a portfolio piece: backend architecture, database design, automated testing and CI/CD in one place.
