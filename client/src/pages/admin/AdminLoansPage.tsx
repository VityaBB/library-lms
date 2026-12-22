import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { isApiError } from '../../api/http';
import * as loansApi from '../../api/loans.api';
import { queryKeys } from '../../api/queryKeys';
import { IssueLoanForm } from '../../components/admin/IssueLoanForm';
import { Badge, type BadgeTone } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { DataTable, type DataTableColumn } from '../../components/ui/DataTable';
import { ErrorState } from '../../components/ui/ErrorState';
import { Input } from '../../components/ui/Input';
import { Pagination } from '../../components/ui/Pagination';
import { Spinner } from '../../components/ui/Spinner';
import { useToast } from '../../components/ui/toastContext';
import { useDebounce } from '../../hooks/useDebounce';
import { formatDate, getErrorMessage } from '../../lib/format';
import type { Loan, LoanStatusFilter } from '../../types/api';
import styles from './AdminPages.module.css';

const PAGE_SIZE = 20;

type LoansView = Extract<LoanStatusFilter, 'active' | 'overdue' | 'returned'>;

function getStatusMeta(loan: Loan): { label: string; tone: BadgeTone } {
  if (loan.status === 'returned') {
    return { label: 'Возвращена', tone: 'success' };
  }
  if (loan.isOverdue) {
    return { label: 'Просрочено', tone: 'danger' };
  }
  return { label: 'Активна', tone: 'info' };
}

export function AdminLoansPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [searchInput, setSearchInput] = useState('');
  const [page, setPage] = useState(1);
  const [issueOpen, setIssueOpen] = useState(false);
  const [returnTarget, setReturnTarget] = useState<Loan | null>(null);
  const debouncedSearch = useDebounce(searchInput, 350);

  const statusParam = searchParams.get('status');
  const view: LoansView =
    statusParam === 'overdue' || statusParam === 'returned' ? statusParam : 'active';

  const changeView = (nextView: LoansView) => {
    if (nextView === 'active') {
      setSearchParams({}, { replace: true });
    } else {
      setSearchParams({ status: nextView }, { replace: true });
    }
    setPage(1);
  };

  const filters = {
    status: view,
    q: debouncedSearch.trim() || undefined,
    page,
    limit: PAGE_SIZE,
    sort: 'dueAt' as const,
    order: 'asc' as const,
  };

  const loansQuery = useQuery({
    queryKey: queryKeys.loans(filters),
    queryFn: () => loansApi.listLoans(filters),
    placeholderData: keepPreviousData,
  });

  const invalidateCirculation = () => {
    void queryClient.invalidateQueries({ queryKey: ['loans'] });
    void queryClient.invalidateQueries({ queryKey: ['reportSummary'] });
    void queryClient.invalidateQueries({ queryKey: ['books'] });
    void queryClient.invalidateQueries({ queryKey: ['copies'] });
    void queryClient.invalidateQueries({ queryKey: ['reservations'] });
  };

  const returnMutation = useMutation({
    mutationFn: (loanId: string) => loansApi.returnLoan(loanId),
    onSuccess: () => {
      showToast('Книга возвращена', 'success');
      setReturnTarget(null);
      invalidateCirculation();
    },
    onError: (error) => {
      showToast(getErrorMessage(error), 'error');
      setReturnTarget(null);
      if (isApiError(error) && error.status === 409) {
        invalidateCirculation();
      }
    },
  });

  const renewMutation = useMutation({
    mutationFn: (loanId: string) => loansApi.renewLoan(loanId),
    onSuccess: () => {
      showToast('Срок возврата продлён на 14 дней', 'success');
      invalidateCirculation();
    },
    onError: (error) => {
      showToast(getErrorMessage(error), 'error');
      if (isApiError(error) && error.status === 409) {
        invalidateCirculation();
      }
    },
  });

  const handleReturnConfirm = () => {
    if (returnTarget) {
      returnMutation.mutate(returnTarget.id);
    }
  };

  const columns: Array<DataTableColumn<Loan>> = [
    {
      key: 'book',
      header: 'Книга / экземпляр',
      render: (loan) => (
        <div>
          <strong>{loan.book.title}</strong>
          <div className={styles.muted}>{loan.copy.inventoryNumber}</div>
        </div>
      ),
    },
    {
      key: 'reader',
      header: 'Читатель',
      render: (loan) => (
        <div>
          <strong>{loan.reader.fullName}</strong>
          <div className={styles.muted}>{loan.reader.email}</div>
        </div>
      ),
    },
    {
      key: 'issuedAt',
      header: 'Выдана',
      render: (loan) => formatDate(loan.issuedAt),
    },
    {
      key: 'dueAt',
      header: 'Вернуть до',
      render: (loan) => formatDate(loan.dueAt),
    },
    {
      key: 'status',
      header: 'Статус',
      render: (loan) => {
        const statusMeta = getStatusMeta(loan);
        return (
          <div>
            <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
            {loan.status === 'returned' && loan.returnedAt ? (
              <div className={styles.muted}>Возвращена {formatDate(loan.returnedAt)}</div>
            ) : null}
            {loan.status === 'active' ? (
              <div className={styles.muted}>Продлений: {loan.renewedCount} из 1</div>
            ) : null}
          </div>
        );
      },
    },
    {
      key: 'actions',
      header: 'Действия',
      render: (loan) => {
        if (loan.status !== 'active') {
          return <span className={styles.muted}>—</span>;
        }
        const canRenew = !loan.isOverdue && loan.renewedCount === 0;
        const copyLabel = `${loan.book.title} (${loan.copy.inventoryNumber})`;
        return (
          <div className={styles.cellActions}>
            <Button
              variant="secondary"
              loading={returnMutation.isPending && returnMutation.variables === loan.id}
              aria-label={`Вернуть книгу ${copyLabel}`}
              onClick={() => setReturnTarget(loan)}
            >
              Вернуть
            </Button>
            <Button
              variant="secondary"
              disabled={!canRenew}
              loading={renewMutation.isPending && renewMutation.variables === loan.id}
              aria-label={`Продлить выдачу ${copyLabel}`}
              onClick={() => renewMutation.mutate(loan.id)}
            >
              Продлить
            </Button>
          </div>
        );
      },
    },
  ];

  const loans = loansQuery.data?.data ?? [];
  const meta = loansQuery.data?.meta;

  return (
    <section className={styles.page} aria-labelledby="admin-loans-title">
      <header className={styles.header}>
        <div className={styles.headerText}>
          <p className={styles.eyebrow}>Администрирование</p>
          <h1 id="admin-loans-title" className={styles.title}>
            Выдачи
          </h1>
          <p className={styles.lead}>
            Оформляйте выдачи, принимайте возвраты и продлевайте сроки возврата книг.
          </p>
        </div>
        <div className={styles.headerActions}>
          <Button onClick={() => setIssueOpen(true)}>Оформить выдачу</Button>
        </div>
      </header>

      <div className={styles.tabs} role="tablist" aria-label="Фильтр выдач">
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
          aria-selected={view === 'overdue'}
          className={[styles.tab, view === 'overdue' ? styles.tabActive : ''].join(' ')}
          onClick={() => changeView('overdue')}
        >
          Просроченные
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === 'returned'}
          className={[styles.tab, view === 'returned' ? styles.tabActive : ''].join(' ')}
          onClick={() => changeView('returned')}
        >
          Возвращённые
        </button>
      </div>

      <div className={styles.toolbar}>
        <div className={styles.searchField}>
          <Input
            label="Поиск выдач"
            type="search"
            placeholder="Книга, инвентарный номер, читатель или email"
            value={searchInput}
            onChange={(event) => {
              setSearchInput(event.target.value);
              setPage(1);
            }}
          />
        </div>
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
      ) : (
        <>
          <DataTable
            columns={columns}
            rows={loans}
            getRowKey={(loan) => loan.id}
            emptyMessage="Выдач не найдено"
          />
          {meta ? (
            <Pagination page={meta.page} totalPages={meta.totalPages} onChange={setPage} />
          ) : null}
        </>
      )}

      {issueOpen ? (
        <IssueLoanForm
          onClose={() => setIssueOpen(false)}
          onIssued={() => {
            setIssueOpen(false);
            invalidateCirculation();
          }}
        />
      ) : null}

      <ConfirmDialog
        open={returnTarget !== null}
        title="Вернуть книгу?"
        message={
          returnTarget
            ? `Закрыть выдачу книги «${returnTarget.book.title}» (экземпляр ${returnTarget.copy.inventoryNumber}) читателя ${returnTarget.reader.fullName}?`
            : ''
        }
        confirmLabel="Вернуть"
        loading={returnMutation.isPending}
        onCancel={() => {
          if (!returnMutation.isPending) {
            setReturnTarget(null);
          }
        }}
        onConfirm={handleReturnConfirm}
      />
    </section>
  );
}
