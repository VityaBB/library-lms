import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { PageLoader } from '../ui/Spinner';

function resolveTarget(from: string | null, role: 'reader' | 'admin'): string {
  if (from && from.startsWith('/') && !from.startsWith('//')) {
    return from;
  }
  return role === 'admin' ? '/admin' : '/';
}

export function GuestOnly() {
  const { status, user } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return <PageLoader label="Проверка сессии…" />;
  }

  if (status === 'authenticated' && user) {
    const from = new URLSearchParams(location.search).get('from');
    return <Navigate to={resolveTarget(from, user.role)} replace />;
  }

  return <Outlet />;
}
