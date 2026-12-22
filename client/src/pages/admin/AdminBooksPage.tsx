import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as booksApi from '../../api/books.api';
import * as genresApi from '../../api/genres.api';
import { isApiError } from '../../api/http';
import { queryKeys } from '../../api/queryKeys';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { DataTable, type DataTableColumn } from '../../components/ui/DataTable';
import { ErrorState } from '../../components/ui/ErrorState';
import { Input } from '../../components/ui/Input';
import { Pagination } from '../../components/ui/Pagination';
import { Select } from '../../components/ui/Select';
import { Spinner } from '../../components/ui/Spinner';
import { useToast } from '../../components/ui/toastContext';
import { useDebounce } from '../../hooks/useDebounce';
import { formatAuthors, getErrorMessage } from '../../lib/format';
import type { Book } from '../../types/api';
import styles from './AdminPages.module.css';

const PAGE_SIZE = 20;

export function AdminBooksPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [searchInput, setSearchInput] = useState('');
  const [genreFilter, setGenreFilter] = useState('');
  const [page, setPage] = useState(1);
  const [deleteTarget, setDeleteTarget] = useState<Book | null>(null);
  const debouncedSearch = useDebounce(searchInput, 350);

  const filters = {
    q: debouncedSearch.trim() || undefined,
    genreId: genreFilter || undefined,
    page,
    limit: PAGE_SIZE,
    sort: 'title' as const,
    order: 'asc' as const,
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

  const deleteMutation = useMutation({
    mutationFn: (id: string) => booksApi.deleteBook(id),
    onSuccess: () => {
      showToast('Книга удалена', 'success');
      setDeleteTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['books'] });
    },
    onError: (error) => {
      showToast(getErrorMessage(error), 'error');
      setDeleteTarget(null);
      if (isApiError(error)) {
        void queryClient.invalidateQueries({ queryKey: ['books'] });
      }
    },
  });

  const columns: Array<DataTableColumn<Book>> = [
    {
      key: 'book',
      header: 'Книга',
      render: (book) => (
        <div>
          <strong>{book.title}</strong>
          {book.isbn ? <div className={styles.muted}>ISBN {book.isbn}</div> : null}
        </div>
      ),
    },
    {
      key: 'authors',
      header: 'Авторы',
      render: (book) =>
        book.authors.length > 0 ? (
          formatAuthors(book.authors)
        ) : (
          <span className={styles.muted}>—</span>
        ),
    },
    {
      key: 'genre',
      header: 'Жанр',
      render: (book) => book.genre?.name ?? <span className={styles.muted}>—</span>,
    },
    {
      key: 'copies',
      header: 'Экземпляры',
      render: (book) => `${book.availableCopies} доступно / ${book.totalCopies} всего`,
    },
    {
      key: 'actions',
      header: 'Действия',
      render: (book) => (
        <div className={styles.cellActions}>
          <Button
            variant="secondary"
            aria-label={`Редактировать книгу ${book.title}`}
            onClick={() => navigate(`/admin/books/${book.id}/edit`)}
          >
            Изменить
          </Button>
          <Button
            variant="ghost"
            aria-label={`Удалить книгу ${book.title}`}
            onClick={() => setDeleteTarget(book)}
          >
            Удалить
          </Button>
        </div>
      ),
    },
  ];

  const books = booksQuery.data?.data ?? [];
  const meta = booksQuery.data?.meta;

  return (
    <section className={styles.page} aria-labelledby="admin-books-title">
      <header className={styles.header}>
        <div className={styles.headerText}>
          <p className={styles.eyebrow}>Администрирование</p>
          <h1 id="admin-books-title" className={styles.title}>
            Книги
          </h1>
          <p className={styles.lead}>
            Управляйте карточками книг, авторами, жанрами и физическими экземплярами.
          </p>
        </div>
        <div className={styles.headerActions}>
          <Button onClick={() => navigate('/admin/books/new')}>Добавить книгу</Button>
        </div>
      </header>

      <div className={styles.toolbar}>
        <div className={styles.searchField}>
          <Input
            label="Поиск книг"
            type="search"
            placeholder="Название, автор или ISBN"
            value={searchInput}
            onChange={(event) => {
              setSearchInput(event.target.value);
              setPage(1);
            }}
          />
        </div>
        <Select
          label="Жанр"
          value={genreFilter}
          onChange={(event) => {
            setGenreFilter(event.target.value);
            setPage(1);
          }}
        >
          <option value="">Все жанры</option>
          {(genresQuery.data ?? []).map((genre) => (
            <option key={genre.id} value={genre.id}>
              {genre.name}
            </option>
          ))}
        </Select>
      </div>

      {booksQuery.isPending ? (
        <div className={styles.loader}>
          <Spinner label="Загрузка книг" />
        </div>
      ) : booksQuery.isError ? (
        <ErrorState
          message={getErrorMessage(booksQuery.error)}
          onRetry={() => {
            void booksQuery.refetch();
          }}
        />
      ) : (
        <>
          <DataTable
            columns={columns}
            rows={books}
            getRowKey={(book) => book.id}
            emptyMessage="Книги не найдены"
          />
          {meta ? (
            <Pagination page={meta.page} totalPages={meta.totalPages} onChange={setPage} />
          ) : null}
        </>
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Удалить книгу?"
        message={
          deleteTarget
            ? `Книга «${deleteTarget.title}» и её экземпляры будут удалены. Если по экземплярам есть история выдач, удаление будет отклонено.`
            : ''
        }
        confirmLabel="Удалить"
        tone="danger"
        loading={deleteMutation.isPending}
        onCancel={() => {
          if (!deleteMutation.isPending) {
            setDeleteTarget(null);
          }
        }}
        onConfirm={() => {
          if (deleteTarget) {
            deleteMutation.mutate(deleteTarget.id);
          }
        }}
      />
    </section>
  );
}
