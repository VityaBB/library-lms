import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { isApiError } from '../api/http';
import * as booksApi from '../api/books.api';
import * as loansApi from '../api/loans.api';
import { queryKeys } from '../api/queryKeys';
import * as reservationsApi from '../api/reservations.api';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorState } from '../components/ui/ErrorState';
import { Skeleton, Spinner } from '../components/ui/Spinner';
import { useToast } from '../components/ui/toastContext';
import { useAuth } from '../hooks/useAuth';
import { formatAuthors, formatDate, getErrorMessage } from '../lib/format';
import styles from './BookDetailsPage.module.css';

export function BookDetailsPage() {
  const { id: bookId } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const { user, status: authStatus } = useAuth();
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);

  const isReader = user?.role === 'reader';

  const bookQuery = useQuery({
    queryKey: queryKeys.book(bookId ?? ''),
    queryFn: () => booksApi.getBook(bookId ?? ''),
    enabled: Boolean(bookId),
  });

  const myReservationsQuery = useQuery({
    queryKey: queryKeys.myReservations({ status: 'active', limit: 100 }),
    queryFn: () => reservationsApi.listMyReservations({ status: 'active', limit: 100 }),
    enabled: isReader,
  });

  const myLoansQuery = useQuery({
    queryKey: queryKeys.myLoans({ status: 'active', limit: 100 }),
    queryFn: () => loansApi.listMyLoans({ status: 'active', limit: 100 }),
    enabled: isReader,
  });

  const refreshBookData = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['myReservations'] }),
      queryClient.invalidateQueries({ queryKey: queryKeys.book(bookId ?? '') }),
    ]);
  };

  const createReservationMutation = useMutation({
    mutationFn: () => reservationsApi.createReservation(bookId ?? ''),
    onSuccess: () => {
      showToast('Книга забронирована. Срок брони — 7 дней.', 'success');
      void refreshBookData();
    },
    onError: (error) => {
      showToast(getErrorMessage(error), 'error');
      if (isApiError(error) && error.status === 409) {
        void refreshBookData();
      }
    },
  });

  const cancelReservationMutation = useMutation({
    mutationFn: (reservationId: string) => reservationsApi.cancelReservation(reservationId),
    onSuccess: () => {
      showToast('Бронь отменена', 'success');
      void refreshBookData();
    },
    onError: (error) => {
      showToast(getErrorMessage(error), 'error');
      if (isApiError(error) && error.status === 409) {
        void refreshBookData();
      }
    },
  });

  if (bookQuery.isPending) {
    return (
      <div className={styles.skeleton} role="status" aria-label="Загрузка книги">
        <Skeleton height="360px" />
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <Skeleton height="1rem" width="30%" />
          <Skeleton height="2.4rem" width="70%" />
          <Skeleton height="1.1rem" width="50%" />
          <Skeleton height="1rem" width="40%" />
          <Skeleton height="6rem" />
        </div>
      </div>
    );
  }

  if (bookQuery.isError) {
    const notFound = isApiError(bookQuery.error) && bookQuery.error.status === 404;
    if (notFound) {
      return (
        <EmptyState
          title="Книга не найдена"
          description="Возможно, книга была удалена или ссылка содержит ошибку."
          action={
            <Button variant="secondary" onClick={() => navigate('/')}>
              Вернуться в каталог
            </Button>
          }
        />
      );
    }
    return (
      <ErrorState
        message={getErrorMessage(bookQuery.error)}
        onRetry={() => {
          void bookQuery.refetch();
        }}
      />
    );
  }

  const book = bookQuery.data;
  const activeReservation = myReservationsQuery.data?.data.find(
    (reservation) => reservation.bookId === book.id && reservation.status === 'active',
  );
  const activeLoan = myLoansQuery.data?.data.find(
    (loan) => loan.book.id === book.id && loan.status === 'active',
  );
  const readerQueriesPending =
    isReader && (myReservationsQuery.isPending || myLoansQuery.isPending);
  const readerQueriesError = isReader && (myReservationsQuery.isError || myLoansQuery.isError);
  const available = book.availableCopies > 0;
  const metaParts = [book.genre?.name, book.publisher].filter(Boolean).join(' · ');

  return (
    <article className={styles.page} aria-labelledby="book-title">
      <Link to="/" className={styles.backLink}>
        ← Вернуться в каталог
      </Link>

      <div className={styles.book}>
        <div>
          {book.coverUrl ? (
            <img src={book.coverUrl} alt="" className={styles.cover} />
          ) : (
            <div className={styles.coverPlaceholder} aria-hidden="true">
              Обложка отсутствует
            </div>
          )}
        </div>

        <div className={styles.info}>
          <p className={styles.eyebrow}>{metaParts || 'Каталог книг'}</p>
          <h1 id="book-title" className={styles.title}>
            {book.title}
          </h1>
          <p className={styles.authors}>
            {book.authors.length > 0 ? formatAuthors(book.authors) : 'Автор не указан'}
          </p>

          <div className={styles.availability}>
            <Badge tone={available ? 'success' : 'neutral'}>
              {available
                ? `Доступно: ${book.availableCopies} из ${book.totalCopies}`
                : 'Нет в наличии'}
            </Badge>
            {book.publicationYear ? <span>Год: {book.publicationYear}</span> : null}
          </div>

          <dl className={styles.metaList}>
            {book.publisher ? (
              <>
                <dt>Издательство</dt>
                <dd>{book.publisher}</dd>
              </>
            ) : null}
            {book.isbn ? (
              <>
                <dt>ISBN</dt>
                <dd>{book.isbn}</dd>
              </>
            ) : null}
            {book.genre ? (
              <>
                <dt>Жанр</dt>
                <dd>{book.genre.name}</dd>
              </>
            ) : null}
            <dt>Экземпляры</dt>
            <dd>
              {book.totalCopies > 0
                ? `${book.availableCopies} доступно из ${book.totalCopies}`
                : 'Экземпляры ещё не добавлены'}
            </dd>
          </dl>

          <section className={styles.actions} aria-label="Бронирование книги">
            {authStatus === 'loading' ? (
              <Spinner label="Проверка сессии" />
            ) : !user ? (
              <>
                <Button
                  onClick={() => navigate(`/login?from=${encodeURIComponent(`/books/${book.id}`)}`)}
                >
                  Забронировать
                </Button>
                <p className={styles.actionsHint}>Войдите, чтобы забронировать книгу.</p>
              </>
            ) : user.role !== 'reader' ? (
              <p>Бронирование книг доступно читателям.</p>
            ) : readerQueriesPending ? (
              <Spinner label="Проверка ваших броней и выдач" />
            ) : readerQueriesError ? (
              <>
                <p>Не удалось проверить ваши брони и выдачи.</p>
                <Button
                  variant="secondary"
                  onClick={() => {
                    void myReservationsQuery.refetch();
                    void myLoansQuery.refetch();
                  }}
                >
                  Повторить
                </Button>
              </>
            ) : activeLoan ? (
              <p>
                Книга уже выдана вам. Срок возврата: {formatDate(activeLoan.dueAt)}
                {activeLoan.isOverdue ? ' (просрочено)' : ''}.
              </p>
            ) : activeReservation ? (
              <>
                <Badge tone={activeReservation.readyForPickup ? 'success' : 'info'}>
                  {activeReservation.readyForPickup ? 'Доступна к выдаче' : 'Вы в очереди на книгу'}
                </Badge>
                <p>
                  Бронь активна до {formatDate(activeReservation.expiresAt)}.{' '}
                  {activeReservation.readyForPickup
                    ? 'Экземпляр свободен — обратитесь к библиотекарю.'
                    : 'Мы сообщим, когда появится свободный экземпляр.'}
                </p>
                <Button variant="secondary" onClick={() => setCancelDialogOpen(true)}>
                  Отменить бронь
                </Button>
              </>
            ) : available ? (
              <p>
                Свободные экземпляры есть в наличии — обратитесь к библиотекарю для получения книги.
              </p>
            ) : (
              <>
                <Button
                  loading={createReservationMutation.isPending}
                  onClick={() => createReservationMutation.mutate()}
                >
                  Забронировать
                </Button>
                <p className={styles.actionsHint}>
                  Все экземпляры заняты. Бронь поставит вас в очередь на 7 дней.
                </p>
              </>
            )}
          </section>
        </div>
      </div>

      <section className={styles.description} aria-labelledby="book-description-title">
        <h2 id="book-description-title">Описание</h2>
        <p>{book.description || 'Описание не указано.'}</p>
      </section>

      <ConfirmDialog
        open={cancelDialogOpen}
        title="Отменить бронь?"
        message={`Бронь на книгу «${book.title}» будет отменена. Вы потеряете место в очереди.`}
        confirmLabel="Отменить бронь"
        cancelLabel="Оставить"
        tone="danger"
        loading={cancelReservationMutation.isPending}
        onCancel={() => {
          if (!cancelReservationMutation.isPending) {
            setCancelDialogOpen(false);
          }
        }}
        onConfirm={() => {
          if (activeReservation) {
            cancelReservationMutation.mutate(activeReservation.id, {
              onSettled: () => setCancelDialogOpen(false),
            });
          }
        }}
      />
    </article>
  );
}
