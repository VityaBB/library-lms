import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from './App';

describe('App', () => {
  it('renders the layout, catalog and guest navigation on the root route', async () => {
    render(<App />);

    expect(await screen.findByRole('heading', { name: 'Каталог книг' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Основная навигация' })).toBeInTheDocument();
    expect(await screen.findByText('Книги не найдены')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Войти' })).toBeInTheDocument();
  });
});
