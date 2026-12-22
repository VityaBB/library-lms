import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { isApiError } from '../api/http';
import * as loansApi from '../api/loans.api';
import { queryKeys } from '../api/queryKeys';
import { Badge, type BadgeTone } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorState } from '../components/ui/ErrorState';
import { Pagination } from '../components/ui/Pagination';
import { Spinner } from '../components/ui/Spinner';
import { useToast } from '../components/ui/toastContext';
import { formatDate, getErrorMessage } from '../lib/format';
import type { Loan } from '../types/api';
import styles from './Cabinet.module.css';

const PAGE_SIZE = 20;

type LoansView = 'active' | 'history';

function getLoanStatusMeta(loan: Loan): { tone: BadgeTone; label: string } {
  if (loan.status === 'returned') {
    return { tone: 'success', label: 'Возвращена' };
  }
  if (loan.isOverdue) {
    return { tone: 'danger', label: 'Просрочено' };
  }
  return { tone: 'info', label: 'Активна' };
}

function getRenewHint(loan: Loan): string | null {
  if (loan.status !== 'active') {
    return null;
  }
  if (loan.isOverdue) {
    return 'Продление недоступно: выдача просрочена';
  }
  if (loan.renewedCount >= 1) {
    return 'Продление недоступно: срок уже продлевался';
  }
  return null;
}

export function MyLoansPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [view, setView] = useState<LoansView>('active');
  const [page, setPage] = useState(1);

  const filters =
    view === 'active'
      ? { status: 'active' as const, page, limit: PAGE_SIZE }
      : { status: 'returned' as const, page, limit: PAGE_SIZE };

  const loansQuery = useQuery({
    queryKey: queryKeys.myLoans(filters),
    queryFn: () => loansApi.listMyLoans(filters),
    placeholderData: keepPreviousData,
  });

  const renewMutation = useMutation({
    mutationFn: (loanId: string) => loansApi.renewLoan(loanId),
    onSuccess: () => {
      showToast('Срок возврата продлён на 14 дней', 'success');
      void queryClient.invalidateQueries({ queryKey: ['myLoans'] });
    },
    onError: (error) => {
      showToast(getErrorMessage(error), 'error');
      if (isApiError(error) && error.status === 409) {
        void queryClient.invalidateQueries({ queryKey: ['myLoans'] });
      }
    },
  });

  const changeView = (nextView: LoansView) => {
    setView(nextView);
    setPage(1);
  };

  const loans = loansQuery.data?.data ?? [];
  const meta = loansQuery.data?.meta;

  return (
    <section className={styles.page} aria-labelledby="my-loans-title">
      <header className={styles.header}>
        <p className={styles.eyebrow}>Личный кабинет</p>
        <h1 id="my-loans-title" className={styles.title}>
          Мои выдачи
        </h1>
        <p className={styles.lead}>
          Следите за сроками возврата и продлевайте активные выдачи, если книга не забронирована
          другим читателем.
        </p>
      </header>

      <div className={styles.tabs} role="tablist" aria-label="Разделы выдач">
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

      {loansQuery.isPending ? (
        <div className={styles.loader}>
          <Spinner label="Загрузка выдач" />
        </div>
      ) : loansQuery.isError ? (
        <ErrorState
          message={getErrorMessage(loansQuery.error)}
          onRetry={() => {
            void loansQuery.refetch();
          }}
        />
      ) : loans.length === 0 ? (
        <EmptyState
          title={view === 'active' ? 'У вас пока нет активных выдач' : 'Возвращённых книг пока нет'}
          description={
            view === 'active'
              ? 'Найдите книгу в каталоге и оформите бронь, если свободных экземпляров нет.'
              : 'Здесь появится история книг, которые вы возвращали в библиотеку.'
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
            {loans.map((loan) => {
              const statusMeta = getLoanStatusMeta(loan);
              const canRenew =
                loan.status === 'active' && !loan.isOverdue && loan.renewedCount === 0;
              const renewHint = getRenewHint(loan);

              return (
                <li key={loan.id} className={styles.card} data-testid="my-loan-card">
                  <div className={styles.cardHeader}>
                    <h2 className={styles.bookTitle}>{loan.book.title}</h2>
                    <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
                  </div>

                  <dl className={styles.meta}>
                    <div className={styles.metaItem}>
                      <dt className={styles.metaLabel}>Инвентарный номер</dt>
                      <dd className={styles.metaValue}>{loan.copy.inventoryNumber}</dd>
                    </div>
                    <div className={styles.metaItem}>
                      <dt className={styles.metaLabel}>Выдана</dt>
                      <dd className={styles.metaValue}>{formatDate(loan.issuedAt)}</dd>
                    </div>
                    <div className={styles.metaItem}>
                      <dt className={styles.metaLabel}>
                        {loan.status === 'returned' ? 'Срок возврата' : 'Вернуть до'}
                      </dt>
                      <dd className={styles.metaValue}>{formatDate(loan.dueAt)}</dd>
                    </div>
                    {loan.status === 'returned' ? (
                      <div className={styles.metaItem}>
                        <dt className={styles.metaLabel}>Возвращена</dt>
                        <dd className={styles.metaValue}>{formatDate(loan.returnedAt)}</dd>
                      </div>
                    ) : (
                      <div className={styles.metaItem}>
                        <dt className={styles.metaLabel}>Продлений</dt>
                        <dd className={styles.metaValue}>{loan.renewedCount} из 1</dd>
                      </div>
                    )}
                  </dl>

                  {loan.status === 'active' ? (
                    <div className={styles.actions}>
                      <Button
                        variant="secondary"
                        disabled={!canRenew}
                        loading={renewMutation.isPending && renewMutation.variables === loan.id}
                        onClick={() => renewMutation.mutate(loan.id)}
                      >
                        Продлить на 14 дней
                      </Button>
                      {renewHint ? <p className={styles.hint}>{renewHint}</p> : null}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>

          {meta ? (
            <Pagination page={meta.page} totalPages={meta.totalPages} onChange={setPage} />
          ) : null}
        </>
      )}
    </section>
  );
}
