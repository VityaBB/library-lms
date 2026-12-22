import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { PasswordInput } from '../components/ui/PasswordInput';
import { useAuth } from '../hooks/useAuth';
import { isApiError } from '../api/http';
import { getErrorMessage } from '../lib/format';
import { loginSchema, type LoginFormValues } from '../lib/validators';
import type { UserRole } from '../types/api';
import styles from './AuthPages.module.css';

function resolveRedirect(from: string | null, role: UserRole): string {
  if (from && from.startsWith('/') && !from.startsWith('//')) {
    return from;
  }
  return role === 'admin' ? '/admin' : '/';
}

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [formError, setFormError] = useState<string | null>(null);
  const from = new URLSearchParams(location.search).get('from');

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = async (values: LoginFormValues) => {
    setFormError(null);
    try {
      const user = await login(values);
      navigate(resolveRedirect(from, user.role), { replace: true });
    } catch (error) {
      if (isApiError(error)) {
        if (error.code === 'VALIDATION_ERROR' && error.details.length > 0) {
          let handled = false;
          for (const issue of error.details) {
            if (issue.path === 'email' || issue.path === 'password') {
              setError(issue.path, { message: issue.message });
              handled = true;
            }
          }
          if (handled) {
            return;
          }
        }
        if (error.status === 401) {
          setFormError('Неверный email или пароль');
          return;
        }
        if (error.code === 'USER_BLOCKED') {
          setFormError('Учётная запись заблокирована. Обратитесь к библиотекарю.');
          return;
        }
        setFormError(getErrorMessage(error));
        return;
      }
      setFormError('Не удалось выполнить вход. Попробуйте позже.');
    }
  };

  return (
    <section className={styles.page} aria-labelledby="login-title">
      <div className={styles.card}>
        <p className={styles.eyebrow}>Library LMS</p>
        <h1 id="login-title" className={styles.title}>
          Вход
        </h1>
        <p className={styles.lead}>Войдите, чтобы бронировать книги и видеть свои выдачи.</p>

        <form
          className={styles.form}
          noValidate
          onSubmit={(event) => {
            void handleSubmit(onSubmit)(event);
          }}
        >
          <Input
            label="Email"
            type="email"
            autoComplete="email"
            error={errors.email?.message}
            {...register('email')}
          />
          <PasswordInput
            label="Пароль"
            autoComplete="current-password"
            error={errors.password?.message}
            {...register('password')}
          />
          {formError ? (
            <p className={styles.formError} role="alert">
              {formError}
            </p>
          ) : null}
          <Button type="submit" fullWidth loading={isSubmitting}>
            Войти
          </Button>
        </form>

        <p className={styles.footer}>
          Нет аккаунта?{' '}
          <Link
            to={from ? `/register?from=${encodeURIComponent(from)}` : '/register'}
            className={styles.link}
          >
            Зарегистрироваться
          </Link>
        </p>
      </div>
    </section>
  );
}
