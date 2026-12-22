import { Suspense, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import styles from './AdminLayout.module.css';
import { PageLoader } from '../ui/Spinner';

const NAV_ITEMS: Array<{ to: string; label: string; end?: boolean }> = [
  { to: '/admin', label: 'Дашборд', end: true },
  { to: '/admin/books', label: 'Книги' },
  { to: '/admin/authors', label: 'Авторы' },
  { to: '/admin/genres', label: 'Жанры' },
  { to: '/admin/readers', label: 'Читатели' },
  { to: '/admin/loans', label: 'Выдачи' },
  { to: '/admin/reservations', label: 'Брони' },
];

function navLinkClass({ isActive }: { isActive: boolean }): string {
  return isActive
    ? [styles.navLink, styles.navLinkActive].filter(Boolean).join(' ')
    : (styles.navLink ?? '');
}

export function AdminLayout() {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className={styles.layout}>
      <div className={styles.mobileBar}>
        <button
          type="button"
          className={styles.menuButton}
          aria-expanded={menuOpen}
          aria-controls="admin-sidebar"
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? 'Скрыть меню' : 'Меню разделов'}
        </button>
      </div>

      <aside
        id="admin-sidebar"
        className={[styles.sidebar, menuOpen ? styles.sidebarOpen : ''].filter(Boolean).join(' ')}
        aria-label="Разделы администрирования"
      >
        <span className={styles.sidebarTitle}>Библиотека</span>
        <nav aria-label="Навигация администратора" className={styles.navGroup}>
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={navLinkClass}
              onClick={() => setMenuOpen(false)}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
      </aside>

      <div className={styles.content}>
        <Suspense fallback={<PageLoader label="Загрузка раздела…" />}>
          <Outlet />
        </Suspense>
      </div>
    </div>
  );
}
