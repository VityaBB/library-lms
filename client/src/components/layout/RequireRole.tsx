import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import type { UserRole } from '../../types/api';
import { PageLoader } from '../ui/Spinner';

export interface RequireRoleProps {
  requiredRole: UserRole;
}

export function RequireRole({ requiredRole }: RequireRoleProps) {
  const { status, user } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return <PageLoader label="Проверка сессии…" />;
  }

  if (status !== 'authenticated' || !user) {
    const from = `${location.pathname}${location.search}`;
    return <Navigate to={`/login?from=${encodeURIComponent(from)}`} replace />;
  }

  if (user.role !== requiredRole) {
    return <Navigate to="/403" replace />;
  }

  return <Outlet />;
}
