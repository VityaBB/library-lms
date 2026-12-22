import { expect, test } from '@playwright/test';
import {
  READER_PASSWORD,
  addCopy,
  createAuthor,
  createBook,
  createGenre,
  createReader,
  getAdminToken,
  issueLoan,
  loginUi,
  logoutUi,
  uniqueSuffix,
} from '../fixtures/api';

test.describe('Аутентификация и RBAC', () => {
  test('регистрация читателя → вход → каталог → поиск → бронь', async ({ page }) => {
    const suffix = uniqueSuffix();
    const adminToken = await getAdminToken();
    const genre = await createGenre(adminToken, `Жанр брони ${suffix}`);
    const author = await createAuthor(adminToken, {
      firstName: 'Тест',
      lastName: `Автор${suffix}`,
      birthYear: 1970,
    });
    const title = `Книга для брони ${suffix}`;
    const book = await createBook(adminToken, {
      title,
      genreId: genre.id,
      authorIds: [author.id],
      publicationYear: 2020,
      publisher: 'E2E',
    });
    const copy = await addCopy(adminToken, book.id, {
      inventoryNumber: `INV-A-${suffix}`,
    });
    const busyReader = await createReader(adminToken, {
      fullName: `Занявший Читатель ${suffix}`,
      email: `busy-${suffix}@library.local`,
    });
    await issueLoan(adminToken, { copyId: copy.id, readerId: busyReader.id });

    const readerName = `Новый Читатель ${suffix}`;
    const readerEmail = `reader-${suffix}@library.local`;

    await page.goto('/register');
    await expect(page.getByRole('heading', { name: 'Регистрация читателя' })).toBeVisible();
    await page.getByLabel('ФИО').fill(readerName);
    await page.getByLabel('Email').fill(readerEmail);
    await page.getByLabel('Телефон').fill('+375291234567');
    await page.getByLabel('Пароль', { exact: true }).fill(READER_PASSWORD);
    await page.getByLabel('Повторите пароль').fill(READER_PASSWORD);
    await page.getByRole('button', { name: 'Зарегистрироваться' }).click();

    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByText('Регистрация прошла успешно. Войдите в систему.')).toBeVisible();

    await page.getByLabel('Email').fill(readerEmail);
    await page.getByLabel('Пароль', { exact: true }).fill(READER_PASSWORD);
    await page.getByRole('button', { name: 'Войти', exact: true }).click();

    await expect(page).toHaveURL(`${new URL(page.url()).origin}/`);
    await expect(page.getByRole('heading', { name: 'Каталог книг' })).toBeVisible();
    const nav = page.getByRole('navigation', { name: 'Основная навигация' });
    await expect(nav.getByText(readerName)).toBeVisible();

    await page.getByLabel('Поиск', { exact: true }).fill(title);
    await expect(page).toHaveURL(/[?&]q=/);
    const card = page.getByTestId('book-card').filter({ hasText: title });
    await expect(card).toBeVisible();
    await card.getByRole('link', { name: `Открыть книгу «${title}»` }).click();

    await expect(page).toHaveURL(new RegExp(`/books/${book.id}$`));
    await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
    await expect(page.getByText('Нет в наличии')).toBeVisible();

    await page.getByRole('button', { name: 'Забронировать' }).click();
    await expect(page.getByText('Вы в очереди на книгу')).toBeVisible();

    await nav.getByRole('link', { name: 'Мои брони' }).click();
    await expect(page).toHaveURL(/\/my\/reservations$/);
    await expect(page.getByRole('heading', { name: 'Мои брони' })).toBeVisible();
    const reservationCard = page.getByTestId('my-reservation-card').filter({ hasText: title });
    await expect(reservationCard).toBeVisible();
    await expect(reservationCard.getByText('В очереди', { exact: true })).toBeVisible();

    await logoutUi(page);
    await expect(nav.getByRole('link', { name: 'Мои брони' })).toHaveCount(0);
  });

  test('читатель не попадает в админ-панель', async ({ page }) => {
    const suffix = uniqueSuffix();
    const adminToken = await getAdminToken();
    const reader = await createReader(adminToken, {
      fullName: `Обычный Читатель ${suffix}`,
      email: `rbac-${suffix}@library.local`,
    });

    await loginUi(page, reader.email, READER_PASSWORD);
    await expect(page.getByRole('heading', { name: 'Каталог книг' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Панель' })).toHaveCount(0);

    await page.goto('/admin');
    await expect(page).toHaveURL(/\/403$/);
    await expect(page.getByRole('heading', { name: 'Доступ запрещён' })).toBeVisible();

    await page.goto('/admin/books');
    await expect(page).toHaveURL(/\/403$/);
    await expect(page.getByRole('heading', { name: 'Доступ запрещён' })).toBeVisible();
  });
});
