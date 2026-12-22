import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { changePassword, updateMe } from '../api/users.api';
import { isApiError } from '../api/http';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { PasswordInput } from '../components/ui/PasswordInput';
import { useToast } from '../components/ui/toastContext';
import { useAuth } from '../hooks/useAuth';
import { getErrorMessage } from '../lib/format';
import {
  passwordChangeSchema,
  profileSchema,
  type PasswordChangeFormValues,
  type ProfileFormValues,
} from '../lib/validators';
import styles from './ProfilePage.module.css';

type ProfileField = 'fullName' | 'phone';
type PasswordField = 'currentPassword' | 'newPassword' | 'confirmPassword';

export function ProfilePage() {
  const { user, updateUser } = useAuth();
  const { showToast } = useToast();
  const [profileError, setProfileError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const {
    register: registerProfile,
    handleSubmit: handleProfileSubmit,
    setError: setProfileFieldError,
    formState: { errors: profileErrors, isSubmitting: isProfileSubmitting },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      fullName: user?.fullName ?? '',
      phone: user?.phone ?? '',
    },
  });

  const {
    register: registerPassword,
    handleSubmit: handlePasswordSubmit,
    setError: setPasswordFieldError,
    reset: resetPasswordForm,
    formState: { errors: passwordErrors, isSubmitting: isPasswordSubmitting },
  } = useForm<PasswordChangeFormValues>({
    resolver: zodResolver(passwordChangeSchema),
    defaultValues: {
      currentPassword: '',
      newPassword: '',
      confirmPassword: '',
    },
  });

  const onProfileSubmit = async (values: ProfileFormValues) => {
    setProfileError(null);
    try {
      const phone = values.phone.trim();
      const updated = await updateMe({
        fullName: values.fullName.trim(),
        phone: phone ? phone : null,
      });
      updateUser(updated);
      showToast('Профиль сохранён', 'success');
    } catch (error) {
      if (isApiError(error)) {
        if (error.code === 'VALIDATION_ERROR' && error.details.length > 0) {
          let handled = false;
          for (const issue of error.details) {
            if (issue.path === 'fullName' || issue.path === 'phone') {
              setProfileFieldError(issue.path as ProfileField, { message: issue.message });
              handled = true;
            }
          }
          if (handled) {
            return;
          }
        }
        setProfileError(getErrorMessage(error));
        return;
      }
      setProfileError('Не удалось сохранить профиль. Попробуйте позже.');
    }
  };

  const onPasswordSubmit = async (values: PasswordChangeFormValues) => {
    setPasswordError(null);
    try {
      await changePassword({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      });
      resetPasswordForm();
      showToast('Пароль изменён', 'success');
    } catch (error) {
      if (isApiError(error)) {
        if (error.code === 'INVALID_CURRENT_PASSWORD') {
          setPasswordFieldError('currentPassword', { message: 'Неверный текущий пароль' });
          return;
        }
        if (error.code === 'VALIDATION_ERROR' && error.details.length > 0) {
          let handled = false;
          for (const issue of error.details) {
            if (
              issue.path === 'currentPassword' ||
              issue.path === 'newPassword' ||
              issue.path === 'confirmPassword'
            ) {
              setPasswordFieldError(issue.path as PasswordField, { message: issue.message });
              handled = true;
            }
          }
          if (handled) {
            return;
          }
        }
        setPasswordError(getErrorMessage(error));
        return;
      }
      setPasswordError('Не удалось изменить пароль. Попробуйте позже.');
    }
  };

  return (
    <section className={styles.page} aria-labelledby="profile-title">
      <header className={styles.header}>
        <p className={styles.eyebrow}>Личный кабинет</p>
        <h1 id="profile-title" className={styles.title}>
          Профиль
        </h1>
        <p className={styles.lead}>Обновите контактные данные или смените пароль.</p>
      </header>

      <div className={styles.grid}>
        <section className={styles.card} aria-labelledby="profile-data-title">
          <h2 id="profile-data-title" className={styles.cardTitle}>
            Личные данные
          </h2>
          <p className={styles.email}>
            Email: <strong>{user?.email}</strong>
          </p>

          <form
            className={styles.form}
            noValidate
            onSubmit={(event) => {
              void handleProfileSubmit(onProfileSubmit)(event);
            }}
          >
            <Input
              label="ФИО"
              autoComplete="name"
              error={profileErrors.fullName?.message}
              {...registerProfile('fullName')}
            />
            <Input
              label="Телефон"
              type="tel"
              autoComplete="tel"
              hint="Можно оставить пустым"
              error={profileErrors.phone?.message}
              {...registerProfile('phone')}
            />
            {profileError ? (
              <p className={styles.formError} role="alert">
                {profileError}
              </p>
            ) : null}
            <Button type="submit" loading={isProfileSubmitting}>
              Сохранить
            </Button>
          </form>
        </section>

        <section className={styles.card} aria-labelledby="profile-password-title">
          <h2 id="profile-password-title" className={styles.cardTitle}>
            Смена пароля
          </h2>

          <form
            className={styles.form}
            noValidate
            onSubmit={(event) => {
              void handlePasswordSubmit(onPasswordSubmit)(event);
            }}
          >
            <PasswordInput
              label="Текущий пароль"
              autoComplete="current-password"
              error={passwordErrors.currentPassword?.message}
              {...registerPassword('currentPassword')}
            />
            <PasswordInput
              label="Новый пароль"
              autoComplete="new-password"
              hint="Минимум 8 символов, буквы и цифры"
              error={passwordErrors.newPassword?.message}
              {...registerPassword('newPassword')}
            />
            <PasswordInput
              label="Повторите новый пароль"
              autoComplete="new-password"
              error={passwordErrors.confirmPassword?.message}
              {...registerPassword('confirmPassword')}
            />
            {passwordError ? (
              <p className={styles.formError} role="alert">
                {passwordError}
              </p>
            ) : null}
            <Button type="submit" loading={isPasswordSubmitting}>
              Изменить пароль
            </Button>
          </form>
        </section>
      </div>
    </section>
  );
}
