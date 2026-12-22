import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as reservationsApi from '../api/reservations.api';
import { isApiError } from '../api/http';
import { queryKeys } from '../api/queryKeys';
import { Badge, type BadgeTone } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorState } from '../components/ui/ErrorState';
import { Pagination } from '../components/ui/Pagination';
import { Spinner } from '../components/ui/Spinner';
import { useToast } from '../components/ui/toastContext';
import { formatDate, getErrorMessage } from '../lib/format';
import type { Reservation } from '../types/api';
import styles from './Cabinet.module.css';

const PAGE_SIZE = 20;
const HISTORY_LIMIT = 100;

type ReservationsView = 'active' | 'history';

function getReservationStatusMeta(reservation: Reservation): { tone: BadgeTone; label: string } {
  if (reservation.status === 'active') {
    return reservation.readyForPickup
      ? { tone: 'success', label: 'Доступна к выдаче' }
      : { tone: 'info', label: 'В очереди' };
  }
  if (reservation.status === 'fulfilled') {
    return { tone: 'success', label: 'Выполнена' };
  }
  if (reservation.status === 'cancelled') {
    return { tone: 'neutral', label: 'Отменена' };
  }
  return { tone: 'warning', label: 'Истекла' };
}

export function MyReservationsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [view, setView] = useState<ReservationsView>('active');
  const [page, setPage] = useState(1);
  const [reservationToCancel, setReservationToCancel] = useState<Reservation | null>(null);

  const activeQuery = useQuery({
    queryKey: queryKeys.myReservations({ status: 'active', page, limit: PAGE_SIZE }),
    queryFn: () => reservationsApi.listMyReservations({ status: 'active', page, limit: PAGE_SIZE }),
    enabled: view === 'active',
    placeholderData: keepPreviousData,
  });

  const allQuery = useQuery({
    queryKey: queryKeys.myReservations({ limit: HISTORY_LIMIT }),
    queryFn: () => reservationsApi.listMyReservations({ limit: HISTORY_LIMIT }),
    enabled: view === 'history',
  });

  const cancelMutation = useMutation({
    mutationFn: (reservationId: string) => reservationsApi.cancelReservation(reservationId),
    onSuccess: () => {
      showToast('Бронь отменена', 'success');
      void queryClient.invalidateQueries({ queryKey: ['myReservations'] });
    },
    onError: (error) => {
      showToast(getErrorMessage(error), 'error');
      if (isApiError(error) && error.status === 409) {
        void queryClient.invalidateQueries({ queryKey: ['myReservations'] });
      }
    },
  });

  const currentQuery = view === 'active' ? activeQuery : allQuery;
  const reservations =
    view === 'active'
      ? (activeQuery.data?.data ?? [])
      : (allQuery.data?.data ?? []).filter((reservation) => reservation.status !== 'active');
  const meta = activeQuery.data?.meta;

  const changeView = (nextView: ReservationsView) => {
    setView(nextView);
    setPage(1);
  };

  return (
    <section className={styles.page} aria-labelledby="my-reservations-title">
      <header className={styles.header}>
        <p className={styles.eyebrow}>Личный кабинет</p>
        <h1 id="my-reservations-title" className={styles.title}>
          Мои брони
        </h1>
        <p className={styles.lead}>
          Бронь действует 7 дней и ставит вас в очередь на книгу, все экземпляры которой заняты.
        </p>
      </header>

      <div className={styles.tabs} role="tablist" aria-label="Разделы бронирований">
        <button
          type="button"
          role="tab"
          aria-selected={view === 'active'}
          className={[styles.tab, view === 'active' ? styles.tabActive : ''].join(' ')}
          onClick={() => changeView('active')}
        >
          Активные
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === 'history'}
          className={[styles.tab, view === 'history' ? styles.tabActive : ''].join(' ')}
          onClick={() => changeView('history')}
        >
          История
        </button>
      </div>

      {currentQuery.isPending ? (
        <div className={styles.loader}>
          <Spinner label="Загрузка бронирований" />
        </div>
      ) : currentQuery.isError ? (
        <ErrorState
          message={getErrorMessage(currentQuery.error)}
          onRetry={() => {
            void currentQuery.refetch();
          }}
        />
      ) : reservations.length === 0 ? (
        <EmptyState
          title={view === 'active' ? 'У вас нет активных броней' : 'История броней пуста'}
          description={
            view === 'active'
              ? 'Если все экземпляры книги заняты, откройте её карточку в каталоге и оформите бронь.'
              : 'Здесь появятся выполненные, отменённые и истёкшие брони.'
          }
          action={
            <Button variant="secondary" onClick={() => navigate('/')}>
              Перейти в каталог
            </Button>
          }
        />
      ) : (
        <>
          <ul className={styles.list}>
            {reservations.map((reservation) => {
              const statusMeta = getReservationStatusMeta(reservation);
              return (
                <li key={reservation.id} className={styles.card} data-testid="my-reservation-card">
                  <div className={styles.cardHeader}>
                    <h2 className={styles.bookTitle}>{reservation.book.title}</h2>
                    <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
                  </div>

                  {reservation.status === 'active' && reservation.readyForPickup ? (
                    <p className={styles.ready}>
                      Экземпляр свободен — обратитесь к библиотекарю, чтобы получить книгу.
                    </p>
                  ) : null}

                  <dl className={styles.meta}>
                    <div className={styles.metaItem}>
                      <dt className={styles.metaLabel}>Создана</dt>
                      <dd className={styles.metaValue}>{formatDate(reservation.createdAt)}</dd>
                    </div>
                    <div className={styles.metaItem}>
                      <dt className={styles.metaLabel}>Действует до</dt>
                      <dd className={styles.metaValue}>{formatDate(reservation.expiresAt)}</dd>
                    </div>
                  </dl>

                  {reservation.status === 'active' ? (
                    <div className={styles.actions}>
                      <Button
                        variant="secondary"
                        onClick={() => setReservationToCancel(reservation)}
                      >
                        Отменить бронь
                      </Button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>

          {view === 'active' && meta ? (
            <Pagination page={meta.page} totalPages={meta.totalPages} onChange={setPage} />
          ) : null}
        </>
      )}

      <ConfirmDialog
        open={reservationToCancel !== null}
        title="Отменить бронь?"
        message={
          reservationToCancel
            ? `Бронь на книгу «${reservationToCancel.book.title}» будет отменена. Вы потеряете место в очереди.`
            : ''
        }
        confirmLabel="Отменить бронь"
        cancelLabel="Оставить"
        tone="danger"
        loading={cancelMutation.isPending}
        onCancel={() => {
          if (!cancelMutation.isPending) {
            setReservationToCancel(null);
          }
        }}
        onConfirm={() => {
          if (reservationToCancel) {
            cancelMutation.mutate(reservationToCancel.id, {
              onSettled: () => setReservationToCancel(null),
            });
          }
        }}
      />
    </section>
  );
}
