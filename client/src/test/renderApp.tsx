import type { QueryClient } from '@tanstack/react-query';
import { render, type RenderResult } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { setAccessToken, setAuthExpiredHandler } from '../api/http';
import { AppProviders } from '../app/AppProviders';
import { createQueryClient } from '../app/queryClient';
import { routes } from '../app/router';
import { ErrorBoundary } from '../components/ui/ErrorBoundary';

export interface RenderAppResult extends RenderResult {
  queryClient: QueryClient;
  router: ReturnType<typeof createMemoryRouter>;
  user: ReturnType<typeof userEvent.setup>;
}

export function renderApp(initialRoute = '/'): RenderAppResult {
  setAccessToken(null);
  setAuthExpiredHandler(null);
  const queryClient = createQueryClient();
  const router = createMemoryRouter(routes, { initialEntries: [initialRoute] });
  const user = userEvent.setup();
  const utils = render(
    <ErrorBoundary>
      <AppProviders queryClient={queryClient}>
        <RouterProvider router={router} />
      </AppProviders>
    </ErrorBoundary>,
  );

  return { ...utils, queryClient, router, user };
}
