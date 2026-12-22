import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import * as authorsApi from '../api/authors.api';
import * as booksApi from '../api/books.api';
import * as genresApi from '../api/genres.api';
import { queryKeys } from '../api/queryKeys';
import { BookFilters } from '../components/books/BookFilters';
import { BookGrid } from '../components/books/BookGrid';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorState } from '../components/ui/ErrorState';
import { Pagination } from '../components/ui/Pagination';
import { Skeleton } from '../components/ui/Spinner';
import { useDebounce } from '../hooks/useDebounce';
import { getErrorMessage } from '../lib/format';
import type { BookSortField, BooksQuery, SortOrder } from '../types/api';
import styles from './CatalogPage.module.css';

const PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 350;

function parseSort(value: string | null): BookSortField {
  return value === 'publicationYear' || value === 'createdAt' ? value : 'title';
}

function parseOrder(value: string | null): SortOrder {
  return value === 'desc' ? 'desc' : 'asc';
}

function parsePage(value: string | null): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
}

function CatalogSkeleton() {
  return (
    <div className={styles.skeletonGrid} role="status" aria-label="Загрузка каталога">
      {Array.from({ length: 6 }, (_, index) => (
        <div key={index} className={styles.skeletonCard}>
          <Skeleton height="220px" />
          <Skeleton height="1.2rem" width="80%" />
          <Skeleton height="0.9rem" width="60%" />
          <Skeleton height="0.9rem" width="45%" />
        </div>
      ))}
    </div>
  );
}

export function CatalogPage() {
  const [searchParams, setSearchParams] = useSearchParams();

  const q = searchParams.get('q') ?? '';
  const genreId = searchParams.get('genreId') ?? '';
  const authorId = searchParams.get('authorId') ?? '';
  const availableOnly = searchParams.get('available') === 'true';
  const sort = parseSort(searchParams.get('sort'));
  const order = parseOrder(searchParams.get('order'));
  const page = parsePage(searchParams.get('page'));

  const [searchInput, setSearchInput] = useState(q);
  const debouncedSearch = useDebounce(searchInput, SEARCH_DEBOUNCE_MS);
  const appliedSearchRef = useRef(q);

  useEffect(() => {
    // Синхронизация поля поиска с URL: «Назад/Вперёд», сброс фильтров, прямые ссылки.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSearchInput(q);
    appliedSearchRef.current = q;
  }, [q]);

  const updateParams = useCallback(
    (changes: Record<string, string | null>) => {
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          for (const [key, value] of Object.entries(changes)) {
            if (value === null || value === '') {
              next.delete(key);
            } else {
              next.set(key, value);
            }
          }
          next.delete('page');
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  useEffect(() => {
    const nextQ = debouncedSearch.trim();
    if (nextQ === appliedSearchRef.current) {
      return;
    }
    appliedSearchRef.current = nextQ;
    updateParams({ q: nextQ || null });
  }, [debouncedSearch, updateParams]);

  const handlePageChange = useCallback(
    (nextPage: number) => {
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          if (nextPage <= 1) {
            next.delete('page');
          } else {
            next.set('page', String(nextPage));
          }
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const handleReset = () => {
    setSearchInput('');
    appliedSearchRef.current = '';
    setSearchParams(new URLSearchParams(), { replace: true });
  };

  const filters: BooksQuery = {
    q: q || undefined,
    genreId: genreId || undefined,
    authorId: authorId || undefined,
    available: availableOnly ? true : undefined,
    page,
    limit: PAGE_SIZE,
    sort,
    order,
  };

  const booksQuery = useQuery({
    queryKey: queryKeys.books(filters),
    queryFn: () => booksApi.listBooks(filters),
    placeholderData: keepPreviousData,
  });

  const genresQuery = useQuery({
    queryKey: queryKeys.genres,
    queryFn: genresApi.listGenres,
    staleTime: 5 * 60 * 1000,
  });

  const authorsQuery = useQuery({
    queryKey: queryKeys.authors({ limit: 100, sort: 'lastName', order: 'asc' }),
    queryFn: () => authorsApi.listAuthors({ limit: 100, sort: 'lastName', order: 'asc' }),
    staleTime: 5 * 60 * 1000,
  });

  const hasActiveFilters =
    q !== '' ||
    genreId !== '' ||
    authorId !== '' ||
    availableOnly ||
    sort !== 'title' ||
    order !== 'asc' ||
    searchInput.trim() !== '';

  const books = booksQuery.data?.data ?? [];
  const meta = booksQuery.data?.meta;

  return (
    <section className={styles.page} aria-labelledby="catalog-title">
      <header className={styles.hero}>
        <p className={styles.eyebrow}>Каталог библиотеки</p>
        <h1 id="catalog-title" className={styles.title}>
          Каталог книг
        </h1>
        <p className={styles.lead}>
          Ищите книги, проверяйте наличие и бронируйте издание, если все экземпляры сейчас заняты.
        </p>
      </header>

      <BookFilters
        search={searchInput}
        onSearchChange={setSearchInput}
        genreId={genreId}
        onGenreChange={(value) => updateParams({ genreId: value || null })}
        authorId={authorId}
        onAuthorChange={(value) => updateParams({ authorId: value || null })}
        availableOnly={availableOnly}
        onAvailableChange={(checked) => updateParams({ available: checked ? 'true' : null })}
        sort={sort}
        onSortChange={(value) => updateParams({ sort: value === 'title' ? null : value })}
        order={order}
        onOrderChange={(value) => updateParams({ order: value === 'asc' ? null : value })}
        genres={genresQuery.data ?? []}
        authors={authorsQuery.data?.data ?? []}
        hasActiveFilters={hasActiveFilters}
        onReset={handleReset}
      />

      <div className={styles.resultsHeader} aria-live="polite">
        {meta ? (
          <p className={styles.resultsCount}>
            Найдено книг: <strong>{meta.total}</strong>
            {booksQuery.isFetching ? ' · обновление…' : ''}
          </p>
        ) : null}
      </div>

      {booksQuery.isPending ? (
        <CatalogSkeleton />
      ) : booksQuery.isError ? (
        <ErrorState
          message={getErrorMessage(booksQuery.error)}
          onRetry={() => {
            void booksQuery.refetch();
          }}
        />
      ) : books.length === 0 ? (
        <EmptyState
          title="Книги не найдены"
          description="Попробуйте изменить поисковый запрос или сбросить выбранные фильтры."
          action={
            <Button variant="secondary" onClick={handleReset} disabled={!hasActiveFilters}>
              Сбросить фильтры
            </Button>
          }
        />
      ) : (
        <div aria-busy={booksQuery.isFetching || undefined}>
          <BookGrid books={books} />
          {meta ? (
            <Pagination page={meta.page} totalPages={meta.totalPages} onChange={handlePageChange} />
          ) : null}
        </div>
      )}
    </section>
  );
}
