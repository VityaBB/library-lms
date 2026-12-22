import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { register as registerRequest } from '../api/auth.api';
import { isApiError } from '../api/http';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { PasswordInput } from '../components/ui/PasswordInput';
import { useToast } from '../components/ui/toastContext';
import { getErrorMessage } from '../lib/format';
import { registerSchema, type RegisterFormValues } from '../lib/validators';
import styles from './AuthPages.module.css';

type FieldName = 'fullName' | 'email' | 'phone' | 'password' | 'confirmPassword';
const FIELD_NAMES: FieldName[] = ['fullName', 'email', 'phone', 'password', 'confirmPassword'];

function isFieldName(value: string): value is FieldName {
  return FIELD_NAMES.includes(value as FieldName);
}

export function RegisterPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { showToast } = useToast();
  const [formError, setFormError] = useState<string | null>(null);
  const from = new URLSearchParams(location.search).get('from');

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      fullName: '',
      email: '',
      phone: '',
      password: '',
      confirmPassword: '',
    },
  });

  const onSubmit = async (values: RegisterFormValues) => {
    setFormError(null);
    try {
      const phone = values.phone.trim();
      await registerRequest({
        fullName: values.fullName,
        email: values.email,
        password: values.password,
        ...(phone ? { phone } : {}),
      });
      showToast('Регистрация прошла успешно. Войдите в систему.', 'success');
      navigate(from ? `/login?from=${encodeURIComponent(from)}` : '/login', { replace: true });
    } catch (error) {
      if (isApiError(error)) {
        if (error.code === 'EMAIL_ALREADY_EXISTS') {
          setError('email', { message: 'Пользователь с таким email уже существует' });
          return;
        }
        if (error.code === 'VALIDATION_ERROR' && error.details.length > 0) {
          let handled = false;
          for (const issue of error.details) {
            if (isFieldName(issue.path)) {
              setError(issue.path, { message: issue.message });
              handled = true;
            }
          }
          if (handled) {
            return;
          }
        }
        setFormError(getErrorMessage(error));
        return;
      }
      setFormError('Не удалось завершить регистрацию. Попробуйте позже.');
    }
  };

  return (
    <section className={styles.page} aria-labelledby="register-title">
      <div className={styles.card}>
        <p className={styles.eyebrow}>Library LMS</p>
        <h1 id="register-title" className={styles.title}>
          Регистрация читателя
        </h1>
        <p className={styles.lead}>
          Создайте аккаунт, чтобы бронировать книги и следить за сроками.
        </p>

        <form
          className={styles.form}
          noValidate
          onSubmit={(event) => {
            void handleSubmit(onSubmit)(event);
          }}
        >
          <Input
            label="ФИО"
            autoComplete="name"
            error={errors.fullName?.message}
            {...register('fullName')}
          />
          <Input
            label="Email"
            type="email"
            autoComplete="email"
            error={errors.email?.message}
            {...register('email')}
          />
          <Input
            label="Телефон"
            type="tel"
            autoComplete="tel"
            hint="Необязательно. Например: +375291234567"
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
          <PasswordInput
            label="Повторите пароль"
            autoComplete="new-password"
            error={errors.confirmPassword?.message}
            {...register('confirmPassword')}
          />
          {formError ? (
            <p className={styles.formError} role="alert">
              {formError}
            </p>
          ) : null}
          <Button type="submit" fullWidth loading={isSubmitting}>
            Зарегистрироваться
          </Button>
        </form>

        <p className={styles.footer}>
          Уже есть аккаунт?{' '}
          <Link
            to={from ? `/login?from=${encodeURIComponent(from)}` : '/login'}
            className={styles.link}
          >
            Войти
          </Link>
        </p>
      </div>
    </section>
  );
}
