import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import styles from './AppLayout.module.css';

function navLinkClass({ isActive }: { isActive: boolean }): string {
  return isActive
    ? [styles.navLink, styles.navLinkActive].filter(Boolean).join(' ')
    : (styles.navLink ?? '');
}

export function AppLayout() {
  const { user, status, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <NavLink to="/" className={styles.brand} aria-label="Library LMS — на главную">
            <span className={styles.brandMark} aria-hidden="true">
              Б
            </span>
            <span>Library LMS</span>
          </NavLink>

          <nav className={styles.nav} aria-label="Основная навигация">
            <NavLink to="/" end className={navLinkClass}>
              Каталог
            </NavLink>

            {status === 'authenticated' && user ? (
              <>
                {user.role === 'admin' ? (
                  <NavLink to="/admin" className={navLinkClass}>
                    Панель
                  </NavLink>
                ) : null}
                <NavLink to="/my/loans" className={navLinkClass}>
                  Мои выдачи
                </NavLink>
                <NavLink to="/my/reservations" className={navLinkClass}>
                  Мои брони
                </NavLink>
                <NavLink to="/profile" className={navLinkClass}>
                  Профиль
                </NavLink>
                <span className={styles.userName}>{user.fullName}</span>
                <button
                  type="button"
                  className={styles.logoutButton}
                  onClick={() => {
                    void handleLogout();
                  }}
                >
                  Выйти
                </button>
              </>
            ) : status === 'guest' ? (
              <>
                <NavLink to="/login" className={navLinkClass}>
                  Войти
                </NavLink>
                <NavLink to="/register" className={styles.registerLink}>
                  Регистрация
                </NavLink>
              </>
            ) : null}
          </nav>
        </div>
      </header>

      <main className={styles.main}>
        <Outlet />
      </main>

      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          Учебный проект · Веб-приложение для управления библиотекой
        </div>
      </footer>
    </div>
  );
}
