import { RouterProvider } from 'react-router-dom';
import { ErrorBoundary } from '../components/ui/ErrorBoundary';
import { AppProviders } from './AppProviders';
import { router } from './router';

export function App() {
  return (
    <ErrorBoundary>
      <AppProviders>
        <RouterProvider router={router} />
      </AppProviders>
    </ErrorBoundary>
  );
}
