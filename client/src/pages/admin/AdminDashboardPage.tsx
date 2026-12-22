import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import * as loansApi from '../../api/loans.api';
import { queryKeys } from '../../api/queryKeys';
import * as reportsApi from '../../api/reports.api';
import { DataTable, type DataTableColumn } from '../../components/ui/DataTable';
import { ErrorState } from '../../components/ui/ErrorState';
import { Spinner } from '../../components/ui/Spinner';
import { formatDate, getErrorMessage } from '../../lib/format';
import type { Loan } from '../../types/api';
import styles from './AdminPages.module.css';

const DAY_MS = 24 * 60 * 60 * 1000;

interface StatCardProps {
  label: string;
  value: number;
  danger?: boolean;
}

function StatCard({ label, value, danger = false }: StatCardProps) {
  return (
    <article className={styles.statCard} aria-label={label}>
      <p className={styles.statLabel}>{label}</p>
      <p
        className={[styles.statValue, danger ? styles.statValueDanger : '']
          .filter(Boolean)
          .join(' ')}
      >
        {value}
      </p>
    </article>
  );
}

function overdueLabel(dueAt: string): string {
  const overdueMs = Date.now() - new Date(dueAt).getTime();
  const days = Math.max(1, Math.ceil(overdueMs / DAY_MS));
  return `Просрочено на ${days} дн.`;
}

export function AdminDashboardPage() {
  const summaryQuery = useQuery({
    queryKey: queryKeys.reportSummary,
    queryFn: reportsApi.getSummary,
  });

  const overdueFilters = {
    status: 'overdue' as const,
    page: 1,
    limit: 5,
    sort: 'dueAt' as const,
    order: 'asc' as const,
  };

  const overdueQuery = useQuery({
    queryKey: queryKeys.loans(overdueFilters),
    queryFn: () => loansApi.listLoans(overdueFilters),
  });

  const overdueColumns: Array<DataTableColumn<Loan>> = [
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
      key: 'dueAt',
      header: 'Вернуть до',
      render: (loan) => formatDate(loan.dueAt),
    },
    {
      key: 'overdue',
      header: 'Просрочка',
      render: (loan) => <span className={styles.errorText}>{overdueLabel(loan.dueAt)}</span>,
    },
  ];

  const summary = summaryQuery.data;

  return (
    <section className={styles.page} aria-labelledby="admin-dashboard-title">
      <header className={styles.header}>
        <div className={styles.headerText}>
          <p className={styles.eyebrow}>Администрирование</p>
          <h1 id="admin-dashboard-title" className={styles.title}>
            Дашборд
          </h1>
          <p className={styles.lead}>
            Ключевые показатели библиотеки и выдачи, срок возврата которых уже истёк.
          </p>
        </div>
      </header>

      {summaryQuery.isPending ? (
        <div className={styles.loader}>
          <Spinner label="Загрузка сводки" />
        </div>
      ) : summaryQuery.isError ? (
        <ErrorState
          message={getErrorMessage(summaryQuery.error)}
          onRetry={() => {
            void summaryQuery.refetch();
          }}
        />
      ) : summary ? (
        <div className={styles.statGrid}>
          <StatCard label="Книги" value={summary.books} />
          <StatCard label="Экземпляры" value={summary.copies} />
          <StatCard label="Доступные экземпляры" value={summary.availableCopies} />
          <StatCard label="Читатели" value={summary.readers} />
          <StatCard label="Активные выдачи" value={summary.activeLoans} />
          <StatCard
            label="Просроченные выдачи"
            value={summary.overdueLoans}
            danger={summary.overdueLoans > 0}
          />
          <StatCard label="Активные брони" value={summary.activeReservations} />
          <StatCard label="Возвраты за месяц" value={summary.returnedThisMonth} />
        </div>
      ) : null}

      <section aria-labelledby="overdue-section-title">
        <div className={styles.sectionHeader}>
          <h2 id="overdue-section-title" className={styles.sectionTitle}>
            Просроченные выдачи
          </h2>
          <Link to="/admin/loans?status=overdue" className={styles.linkButton}>
            Все выдачи →
          </Link>
        </div>

        <div style={{ marginTop: 'var(--space-3)' }}>
          {overdueQuery.isPending ? (
            <div className={styles.loader}>
              <Spinner label="Загрузка просроченных выдач" />
            </div>
          ) : overdueQuery.isError ? (
            <ErrorState
              message={getErrorMessage(overdueQuery.error)}
              onRetry={() => {
                void overdueQuery.refetch();
              }}
            />
          ) : (overdueQuery.data?.data.length ?? 0) === 0 ? (
            <p className={styles.muted}>Просроченных выдач нет.</p>
          ) : (
            <DataTable
              columns={overdueColumns}
              rows={overdueQuery.data?.data ?? []}
              getRowKey={(loan) => loan.id}
              caption="Последние просроченные выдачи"
            />
          )}
        </div>
      </section>
    </section>
  );
}
