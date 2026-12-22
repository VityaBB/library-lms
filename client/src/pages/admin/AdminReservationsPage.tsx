import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { isApiError } from '../../api/http';
import { queryKeys } from '../../api/queryKeys';
import * as reservationsApi from '../../api/reservations.api';
import { Badge, type BadgeTone } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { DataTable, type DataTableColumn } from '../../components/ui/DataTable';
import { ErrorState } from '../../components/ui/ErrorState';
import { Pagination } from '../../components/ui/Pagination';
import { Select } from '../../components/ui/Select';
import { Spinner } from '../../components/ui/Spinner';
import { useToast } from '../../components/ui/toastContext';
import { formatDate, getErrorMessage } from '../../lib/format';
import type { Reservation, ReservationStatusFilter } from '../../types/api';
import styles from './AdminPages.module.css';

const PAGE_SIZE = 20;

function getReservationMeta(reservation: Reservation): { label: string; tone: BadgeTone } {
  if (reservation.status === 'active') {
    return reservation.readyForPickup
      ? { label: 'Доступна к выдаче', tone: 'success' }
      : { label: 'В очереди', tone: 'info' };
  }
  if (reservation.status === 'fulfilled') {
    return { label: 'Выполнена', tone: 'success' };
  }
  if (reservation.status === 'cancelled') {
    return { label: 'Отменена', tone: 'neutral' };
  }
  return { label: 'Истекла', tone: 'warning' };
}

export function AdminReservationsPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [statusFilter, setStatusFilter] = useState<ReservationStatusFilter | ''>('active');
  const [page, setPage] = useState(1);
  const [cancelTarget, setCancelTarget] = useState<Reservation | null>(null);

  const filters = {
    status: statusFilter || undefined,
    page,
    limit: PAGE_SIZE,
  };

  const reservationsQuery = useQuery({
    queryKey: queryKeys.reservations(filters),
    queryFn: () => reservationsApi.listReservations(filters),
    placeholderData: keepPreviousData,
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) => reservationsApi.cancelReservation(id),
    onSuccess: () => {
      showToast('Бронь отменена', 'success');
      setCancelTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['reservations'] });
      void queryClient.invalidateQueries({ queryKey: ['reportSummary'] });
    },
    onError: (error) => {
      showToast(getErrorMessage(error), 'error');
      setCancelTarget(null);
      if (isApiError(error) && error.status === 409) {
        void queryClient.invalidateQueries({ queryKey: ['reservations'] });
        void queryClient.invalidateQueries({ queryKey: ['reportSummary'] });
      }
    },
  });

  const columns: Array<DataTableColumn<Reservation>> = [
    {
      key: 'book',
      header: 'Книга',
      render: (reservation) => (
        <div>
          <strong>{reservation.book.title}</strong>
          {reservation.book.publicationYear ? (
            <div className={styles.muted}>{reservation.book.publicationYear}</div>
          ) : null}
        </div>
      ),
    },
    {
      key: 'reader',
      header: 'Читатель',
      render: (reservation) => (
        <div>
          <strong>{reservation.reader.fullName}</strong>
          <div className={styles.muted}>{reservation.reader.email}</div>
        </div>
      ),
    },
    {
      key: 'createdAt',
      header: 'Создана',
      render: (reservation) => formatDate(reservation.createdAt),
    },
    {
      key: 'expiresAt',
      header: 'Действует до',
      render: (reservation) => formatDate(reservation.expiresAt),
    },
    {
      key: 'status',
      header: 'Статус',
      render: (reservation) => {
        const meta = getReservationMeta(reservation);
        return (
          <div>
            <Badge tone={meta.tone}>{meta.label}</Badge>
            {reservation.status === 'active' && reservation.readyForPickup ? (
              <div className={styles.muted}>Экземпляр свободен</div>
            ) : null}
          </div>
        );
      },
    },
    {
      key: 'actions',
      header: 'Действия',
      render: (reservation) =>
        reservation.status === 'active' ? (
          <div className={styles.cellActions}>
            <Button
              variant="secondary"
              aria-label={`Отменить бронь ${reservation.book.title} (${reservation.reader.fullName})`}
              onClick={() => setCancelTarget(reservation)}
            >
              Отменить
            </Button>
          </div>
        ) : (
          <span className={styles.muted}>—</span>
        ),
    },
  ];

  const reservations = reservationsQuery.data?.data ?? [];
  const meta = reservationsQuery.data?.meta;

  return (
    <section className={styles.page} aria-labelledby="admin-reservations-title">
      <header className={styles.header}>
        <div className={styles.headerText}>
          <p className={styles.eyebrow}>Администрирование</p>
          <h1 id="admin-reservations-title" className={styles.title}>
            Бронирования
          </h1>
          <p className={styles.lead}>
            Очередь броней по книгам: при освобождении экземпляра читатель получает отметку
            «Доступна к выдаче».
          </p>
        </div>
      </header>

      <div className={styles.toolbar}>
        <Select
          label="Статус"
          value={statusFilter}
          onChange={(event) => {
            setStatusFilter(event.target.value as ReservationStatusFilter | '');
            setPage(1);
          }}
        >
          <option value="">Все статусы</option>
          <option value="active">Активные</option>
          <option value="fulfilled">Выполненные</option>
          <option value="cancelled">Отменённые</option>
          <option value="expired">Истёкшие</option>
        </Select>
      </div>

      {reservationsQuery.isPending ? (
        <div className={styles.loader}>
          <Spinner label="Загрузка бронирований" />
        </div>
      ) : reservationsQuery.isError ? (
        <ErrorState
          message={getErrorMessage(reservationsQuery.error)}
          onRetry={() => {
            void reservationsQuery.refetch();
          }}
        />
      ) : (
        <>
          <DataTable
            columns={columns}
            rows={reservations}
            getRowKey={(reservation) => reservation.id}
            emptyMessage="Броней не найдено"
          />
          {meta ? (
            <Pagination page={meta.page} totalPages={meta.totalPages} onChange={setPage} />
          ) : null}
        </>
      )}

      <ConfirmDialog
        open={cancelTarget !== null}
        title="Отменить бронь?"
        message={
          cancelTarget
            ? `Бронь книги «${cancelTarget.book.title}» читателя ${cancelTarget.reader.fullName} будет отменена.`
            : ''
        }
        confirmLabel="Отменить бронь"
        tone="danger"
        loading={cancelMutation.isPending}
        onCancel={() => {
          if (!cancelMutation.isPending) {
            setCancelTarget(null);
          }
        }}
        onConfirm={() => {
          if (cancelTarget) {
            cancelMutation.mutate(cancelTarget.id);
          }
        }}
      />
    </section>
  );
}
