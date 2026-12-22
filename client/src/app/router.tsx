import { lazy } from 'react';
import { createBrowserRouter, type RouteObject } from 'react-router-dom';
import { AdminLayout } from '../components/layout/AdminLayout';
import { AppLayout } from '../components/layout/AppLayout';
import { GuestOnly } from '../components/layout/GuestOnly';
import { RequireAuth } from '../components/layout/RequireAuth';
import { RequireRole } from '../components/layout/RequireRole';
import { BookDetailsPage } from '../pages/BookDetailsPage';
import { CatalogPage } from '../pages/CatalogPage';
import { ForbiddenPage } from '../pages/ForbiddenPage';
import { LoginPage } from '../pages/LoginPage';
import { MyLoansPage } from '../pages/MyLoansPage';
import { MyReservationsPage } from '../pages/MyReservationsPage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { ProfilePage } from '../pages/ProfilePage';
import { RegisterPage } from '../pages/RegisterPage';

const AdminDashboardPage = lazy(() =>
  import('../pages/admin/AdminDashboardPage').then((module) => ({
    default: module.AdminDashboardPage,
  })),
);
const AdminBooksPage = lazy(() =>
  import('../pages/admin/AdminBooksPage').then((module) => ({
    default: module.AdminBooksPage,
  })),
);
const BookFormPage = lazy(() =>
  import('../pages/admin/BookFormPage').then((module) => ({ default: module.BookFormPage })),
);
const AdminAuthorsPage = lazy(() =>
  import('../pages/admin/AdminAuthorsPage').then((module) => ({
    default: module.AdminAuthorsPage,
  })),
);
const AdminGenresPage = lazy(() =>
  import('../pages/admin/AdminGenresPage').then((module) => ({
    default: module.AdminGenresPage,
  })),
);
const AdminReadersPage = lazy(() =>
  import('../pages/admin/AdminReadersPage').then((module) => ({
    default: module.AdminReadersPage,
  })),
);
const AdminLoansPage = lazy(() =>
  import('../pages/admin/AdminLoansPage').then((module) => ({
    default: module.AdminLoansPage,
  })),
);
const AdminReservationsPage = lazy(() =>
  import('../pages/admin/AdminReservationsPage').then((module) => ({
    default: module.AdminReservationsPage,
  })),
);

export const routes: RouteObject[] = [
  {
    path: '/',
    element: <AppLayout />,
    children: [
      { index: true, element: <CatalogPage /> },
      { path: 'books/:id', element: <BookDetailsPage /> },
      {
        element: <GuestOnly />,
        children: [
          { path: 'login', element: <LoginPage /> },
          { path: 'register', element: <RegisterPage /> },
        ],
      },
      {
        element: <RequireAuth />,
        children: [
          { path: 'profile', element: <ProfilePage /> },
          { path: 'my/loans', element: <MyLoansPage /> },
          { path: 'my/reservations', element: <MyReservationsPage /> },
        ],
      },
      {
        element: <RequireRole requiredRole="admin" />,
        children: [
          {
            path: 'admin',
            element: <AdminLayout />,
            children: [
              { index: true, element: <AdminDashboardPage /> },
              { path: 'books', element: <AdminBooksPage /> },
              { path: 'books/new', element: <BookFormPage /> },
              { path: 'books/:id/edit', element: <BookFormPage /> },
              { path: 'authors', element: <AdminAuthorsPage /> },
              { path: 'genres', element: <AdminGenresPage /> },
              { path: 'readers', element: <AdminReadersPage /> },
              { path: 'loans', element: <AdminLoansPage /> },
              { path: 'reservations', element: <AdminReservationsPage /> },
            ],
          },
        ],
      },
      { path: '403', element: <ForbiddenPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];

export const router = createBrowserRouter(routes);
