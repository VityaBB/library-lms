import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { isApiError } from '../../api/http';
import { queryKeys } from '../../api/queryKeys';
import * as usersApi from '../../api/users.api';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { DataTable, type DataTableColumn } from '../../components/ui/DataTable';
import { ErrorState } from '../../components/ui/ErrorState';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { Pagination } from '../../components/ui/Pagination';
import { PasswordInput } from '../../components/ui/PasswordInput';
import { Select } from '../../components/ui/Select';
import { Spinner } from '../../components/ui/Spinner';
import { useToast } from '../../components/ui/toastContext';
import { useAuth } from '../../hooks/useAuth';
import { useDebounce } from '../../hooks/useDebounce';
import { applyApiFieldErrors } from '../../lib/formErrors';
import { formatDate, getErrorMessage } from '../../lib/format';
import { createUserFormSchema, type CreateUserFormValues } from '../../lib/validators';
import type { User } from '../../types/api';
import styles from './AdminPages.module.css';

const PAGE_SIZE = 20;
const CREATE_USER_FIELDS = ['fullName', 'email', 'phone', 'password', 'role'] as const;

interface CreateUserModalProps {
  onClose: () => void;
  onSaved: () => void;
}

function CreateUserModal({ onClose, onSaved }: CreateUserModalProps) {
  const { showToast } = useToast();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<CreateUserFormValues>({
    resolver: zodResolver(createUserFormSchema),
    defaultValues: {
      fullName: '',
      email: '',
      phone: '',
      password: '',
      role: 'reader',
    },
  });

  const onSubmit = async (values: CreateUserFormValues) => {
    setFormError(null);
    try {
      const phone = values.phone.trim();
      await usersApi.createUser({
        fullName: values.fullName.trim(),
        email: values.email.trim(),
        phone: phone ? phone : null,
        password: values.password,
        role: values.role,
      });
      showToast('Пользователь создан', 'success');
      onSaved();
    } catch (error) {
      if (isApiError(error) && error.code === 'EMAIL_ALREADY_EXISTS') {
        setError('email', { message: 'Пользователь с таким email уже существует' });
        return;
      }
      if (applyApiFieldErrors(error, CREATE_USER_FIELDS, setError)) {
        return;
      }
      setFormError(getErrorMessage(error));
    }
  };

  return (
    <Modal open title="Новый пользователь" onClose={onClose} size="md">
      <form
        className={styles.modalForm}
        noValidate
        onSubmit={(event) => {
          void handleSubmit(onSubmit)(event);
        }}
      >
        <Input label="ФИО" error={errors.fullName?.message} {...register('fullName')} />
        <Input
          label="Email"
          type="email"
          autoComplete="off"
          error={errors.email?.message}
          {...register('email')}
        />
        <Input
          label="Телефон"
          type="tel"
          placeholder="Необязательно"
          error={errors.phone?.message}
          {...register('phone')}
        />
        <PasswordInput
          label="Пароль"
          autoComplete="new-password"
          hint="Минимум 8 символов, буквы и цифры"
          error={errors.password?.message}
          {...register('password')}
        />
        <Select label="Роль" error={errors.role?.message} {...register('role')}>
          <option value="reader">Читатель</option>
          <option value="admin">Администратор</option>
        </Select>
        {formError ? (
          <p className={styles.modalError} role="alert">
            {formError}
          </p>
        ) : null}
        <div className={styles.modalActions}>
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Отмена
          </Button>
          <Button type="submit" loading={isSubmitting}>
            Создать
          </Button>
        </div>
      </form>
    </Modal>
  );
}

interface ReaderDetailsModalProps {
  userId: string;
  onClose: () => void;
}

function ReaderDetailsModal({ userId, onClose }: ReaderDetailsModalProps) {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const { user: currentUser } = useAuth();
  const [confirmBlock, setConfirmBlock] = useState(false);

  const detailsQuery = useQuery({
    queryKey: queryKeys.user(userId),
    queryFn: () => usersApi.getUserDetails(userId),
  });

  const blockMutation = useMutation({
    mutationFn: (isActive: boolean) => usersApi.updateUser(userId, { isActive }),
    onSuccess: (updated) => {
      setConfirmBlock(false);
      showToast(
        updated.isActive ? 'Пользователь разблокирован' : 'Пользователь заблокирован',
        'success',
      );
      void queryClient.invalidateQueries({ queryKey: ['users'] });
      void queryClient.invalidateQueries({ queryKey: ['user', userId] });
    },
    onError: (error) => {
      setConfirmBlock(false);
      showToast(getErrorMessage(error), 'error');
      if (isApiError(error) && error.status === 409) {
        void queryClient.invalidateQueries({ queryKey: ['users'] });
        void queryClient.invalidateQueries({ queryKey: ['user', userId] });
      }
    },
  });

  const details = detailsQuery.data;

  return (
    <Modal open title="Карточка пользователя" onClose={onClose} size="lg">
      {detailsQuery.isPending ? (
        <div className={styles.loader}>
          <Spinner label="Загрузка карточки" />
        </div>
      ) : detailsQuery.isError ? (
        <ErrorState
          message={getErrorMessage(detailsQuery.error)}
          onRetry={() => {
            void detailsQuery.refetch();
          }}
        />
      ) : details ? (
        <div className={styles.modalForm}>
          <div>
            <h3 className={styles.sectionTitle}>{details.fullName}</h3>
            <p className={styles.muted} style={{ margin: '0.25rem 0' }}>
              {details.email}
              {details.phone ? ` · ${details.phone}` : ''}
            </p>
            <div className={styles.cellActions}>
              <Badge tone={details.role === 'admin' ? 'warning' : 'info'}>
                {details.role === 'admin' ? 'Администратор' : 'Читатель'}
              </Badge>
              <Badge tone={details.isActive ? 'success' : 'danger'}>
                {details.isActive ? 'Активен' : 'Заблокирован'}
              </Badge>
            </div>
          </div>

          <div className={styles.statGrid}>
            <article className={styles.statCard} aria-label="Активные выдачи">
              <p className={styles.statLabel}>Активные выдачи</p>
              <p className={styles.statValue}>{details.activeLoansCount}</p>
            </article>
            <article className={styles.statCard} aria-label="Просрочки">
              <p className={styles.statLabel}>Просрочки</p>
              <p
                className={[
                  styles.statValue,
                  details.overdueLoansCount > 0 ? styles.statValueDanger : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                {details.overdueLoansCount}
              </p>
            </article>
            <article className={styles.statCard} aria-label="Активные брони">
              <p className={styles.statLabel}>Активные брони</p>
              <p className={styles.statValue}>{details.activeReservationsCount}</p>
            </article>
          </div>

          <section aria-labelledby="reader-loans-title">
            <h4 id="reader-loans-title" className={styles.sectionTitle}>
              Активные выдачи
            </h4>
            {details.activeLoans.length === 0 ? (
              <p className={styles.muted}>Нет активных выдач.</p>
            ) : (
              <ul className={styles.listPlain}>
                {details.activeLoans.map((loan) => (
                  <li key={loan.id} className={styles.copyRow}>
                    <div>
                      <strong>{loan.book.title}</strong>
                      <div className={styles.muted}>
                        {loan.copy.inventoryNumber} · вернуть до {formatDate(loan.dueAt)}
                      </div>
                    </div>
                    <Badge tone={loan.isOverdue ? 'danger' : 'info'}>
                      {loan.isOverdue ? 'Просрочено' : 'Активна'}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="reader-reservations-title">
            <h4 id="reader-reservations-title" className={styles.sectionTitle}>
              Активные брони
            </h4>
            {details.activeReservations.length === 0 ? (
              <p className={styles.muted}>Нет активных броней.</p>
            ) : (
              <ul className={styles.listPlain}>
                {details.activeReservations.map((reservation) => (
                  <li key={reservation.id} className={styles.copyRow}>
                    <div>
                      <strong>{reservation.book.title}</strong>
                      <div className={styles.muted}>
                        Действует до {formatDate(reservation.expiresAt)}
                      </div>
                    </div>
                    <Badge tone={reservation.readyForPickup ? 'success' : 'info'}>
                      {reservation.readyForPickup ? 'Доступна к выдаче' : 'В очереди'}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div className={styles.modalActions}>
            {details.isActive ? (
              <Button variant="secondary" onClick={onClose} disabled={blockMutation.isPending}>
                Закрыть
              </Button>
            ) : (
              <Button onClick={() => blockMutation.mutate(true)} loading={blockMutation.isPending}>
                Разблокировать
              </Button>
            )}
            {details.isActive ? (
              currentUser?.id === details.id ? (
                <Button variant="danger" disabled>
                  Заблокировать
                </Button>
              ) : !confirmBlock ? (
                <Button variant="danger" onClick={() => setConfirmBlock(true)}>
                  Заблокировать
                </Button>
              ) : null
            ) : null}
          </div>

          {currentUser?.id === details.id && details.isActive ? (
            <p className={styles.muted} style={{ margin: 0 }}>
              Нельзя заблокировать собственную учётную запись.
            </p>
          ) : null}

          {confirmBlock ? (
            <div className={styles.card} role="alert">
              <p style={{ marginTop: 0 }}>
                Заблокировать пользователя «{details.fullName}»? Его сессии будут отозваны, вход и
                выдача книг станут недоступны.
              </p>
              <div className={styles.modalActions}>
                <Button
                  variant="secondary"
                  onClick={() => setConfirmBlock(false)}
                  disabled={blockMutation.isPending}
                >
                  Отмена
                </Button>
                <Button
                  variant="danger"
                  loading={blockMutation.isPending}
                  onClick={() => blockMutation.mutate(false)}
                >
                  Заблокировать
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}

export function AdminReadersPage() {
  const queryClient = useQueryClient();
  const [searchInput, setSearchInput] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const [detailsUserId, setDetailsUserId] = useState<string | null>(null);
  const debouncedSearch = useDebounce(searchInput, 350);

  const filters = {
    q: debouncedSearch.trim() || undefined,
    isActive: statusFilter === '' ? undefined : statusFilter === 'true',
    page,
    limit: PAGE_SIZE,
    sort: 'createdAt' as const,
    order: 'desc' as const,
  };

  const usersQuery = useQuery({
    queryKey: queryKeys.users(filters),
    queryFn: () => usersApi.listUsers(filters),
    placeholderData: keepPreviousData,
  });

  const columns: Array<DataTableColumn<User>> = [
    {
      key: 'user',
      header: 'Пользователь',
      render: (user) => (
        <div>
          <strong>{user.fullName}</strong>
          <div className={styles.muted}>{user.email}</div>
          {user.phone ? <div className={styles.muted}>{user.phone}</div> : null}
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Роль',
      render: (user) => (
        <Badge tone={user.role === 'admin' ? 'warning' : 'info'}>
          {user.role === 'admin' ? 'Администратор' : 'Читатель'}
        </Badge>
      ),
    },
    {
      key: 'status',
      header: 'Статус',
      render: (user) => (
        <Badge tone={user.isActive ? 'success' : 'danger'}>
          {user.isActive ? 'Активен' : 'Заблокирован'}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Действия',
      render: (user) => (
        <Button
          variant="secondary"
          aria-label={`Открыть карточку ${user.fullName}`}
          onClick={() => setDetailsUserId(user.id)}
        >
          Карточка
        </Button>
      ),
    },
  ];

  const users = usersQuery.data?.data ?? [];
  const meta = usersQuery.data?.meta;

  return (
    <section className={styles.page} aria-labelledby="admin-readers-title">
      <header className={styles.header}>
        <div className={styles.headerText}>
          <p className={styles.eyebrow}>Администрирование</p>
          <h1 id="admin-readers-title" className={styles.title}>
            Читатели и пользователи
          </h1>
          <p className={styles.lead}>
            Поиск пользователей, просмотр активных выдач и броней, блокировка и создание учётных
            записей.
          </p>
        </div>
        <div className={styles.headerActions}>
          <Button onClick={() => setCreateOpen(true)}>Создать пользователя</Button>
        </div>
      </header>

      <div className={styles.toolbar}>
        <div className={styles.searchField}>
          <Input
            label="Поиск пользователей"
            type="search"
            placeholder="ФИО или email"
            value={searchInput}
            onChange={(event) => {
              setSearchInput(event.target.value);
              setPage(1);
            }}
          />
        </div>
        <Select
          label="Статус"
          value={statusFilter}
          onChange={(event) => {
            setStatusFilter(event.target.value);
            setPage(1);
          }}
        >
          <option value="">Все</option>
          <option value="true">Активные</option>
          <option value="false">Заблокированные</option>
        </Select>
      </div>

      {usersQuery.isPending ? (
        <div className={styles.loader}>
          <Spinner label="Загрузка пользователей" />
        </div>
      ) : usersQuery.isError ? (
        <ErrorState
          message={getErrorMessage(usersQuery.error)}
          onRetry={() => {
            void usersQuery.refetch();
          }}
        />
      ) : (
        <>
          <DataTable
            columns={columns}
            rows={users}
            getRowKey={(user) => user.id}
            emptyMessage="Пользователи не найдены"
          />
          {meta ? (
            <Pagination page={meta.page} totalPages={meta.totalPages} onChange={setPage} />
          ) : null}
        </>
      )}

      {createOpen ? (
        <CreateUserModal
          onClose={() => setCreateOpen(false)}
          onSaved={() => {
            setCreateOpen(false);
            void queryClient.invalidateQueries({ queryKey: ['users'] });
          }}
        />
      ) : null}

      {detailsUserId ? (
        <ReaderDetailsModal userId={detailsUserId} onClose={() => setDetailsUserId(null)} />
      ) : null}
    </section>
  );
}
