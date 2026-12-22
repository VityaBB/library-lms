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
  returnLoan,
  uniqueSuffix,
} from '../fixtures/api';

test.describe('Каталог и бронирование', () => {
  test('гость находит книгу и после входа возвращается к её карточке', async ({ page }) => {
    const suffix = uniqueSuffix();
    const adminToken = await getAdminToken();
    const author = await createAuthor(adminToken, {
      firstName: 'Гость',
      lastName: `Автор${suffix}`,
    });
    const title = `Книга для гостя ${suffix}`;
    const book = await createBook(adminToken, {
      title,
      authorIds: [author.id],
    });
    const reader = await createReader(adminToken, {
      fullName: `Читатель Гость ${suffix}`,
      email: `guest-${suffix}@library.local`,
    });

    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Каталог книг' })).toBeVisible();
    await page.getByLabel('Поиск', { exact: true }).fill(title);
    await expect(page).toHaveURL(/[?&]q=/);
    const card = page.getByTestId('book-card').filter({ hasText: title });
    await expect(card).toBeVisible();
    await card.getByRole('link', { name: `Открыть книгу «${title}»` }).click();

    await expect(page).toHaveURL(new RegExp(`/books/${book.id}$`));
    await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
    await page.getByRole('button', { name: 'Забронировать' }).click();
    await expect(page).toHaveURL(/\/login\?from=/);
    await expect(page.getByRole('heading', { name: 'Вход' })).toBeVisible();

    await page.getByLabel('Email').fill(reader.email);
    await page.getByLabel('Пароль', { exact: true }).fill(READER_PASSWORD);
    await page.getByRole('button', { name: 'Войти', exact: true }).click();

    await expect(page).toHaveURL(new RegExp(`/books/${book.id}$`));
    await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
    await page.getByRole('button', { name: 'Забронировать' }).click();
    await expect(page.getByText('Вы в очереди на книгу')).toBeVisible();

    await page
      .getByRole('navigation', { name: 'Основная навигация' })
      .getByRole('link', {
        name: 'Мои брони',
      })
      .click();
    await expect(page.getByRole('heading', { name: 'Мои брони' })).toBeVisible();
    const reservationCard = page.getByTestId('my-reservation-card').filter({ hasText: title });
    await expect(reservationCard).toBeVisible();
    await expect(reservationCard.getByText('В очереди', { exact: true })).toBeVisible();
  });

  test('бронь становится доступной к выдаче после возврата и отменяется', async ({ page }) => {
    const suffix = uniqueSuffix();
    const adminToken = await getAdminToken();
    const genre = await createGenre(adminToken, `Жанр очереди ${suffix}`);
    const author = await createAuthor(adminToken, {
      firstName: 'Очередь',
      lastName: `Автор${suffix}`,
    });
    const title = `Книга очереди ${suffix}`;
    const book = await createBook(adminToken, {
      title,
      genreId: genre.id,
      authorIds: [author.id],
    });
    const copy = await addCopy(adminToken, book.id, {
      inventoryNumber: `INV-Q-${suffix}`,
    });
    const borrower = await createReader(adminToken, {
      fullName: `Занявший Читатель ${suffix}`,
      email: `borrower-${suffix}@library.local`,
    });
    const reader = await createReader(adminToken, {
      fullName: `Очередной Читатель ${suffix}`,
      email: `queue-${suffix}@library.local`,
    });
    const loan = await issueLoan(adminToken, {
      copyId: copy.id,
      readerId: borrower.id,
    });

    await loginUi(page, reader.email, READER_PASSWORD);
    await expect(page.getByRole('heading', { name: 'Каталог книг' })).toBeVisible();
    await page.getByLabel('Поиск', { exact: true }).fill(title);
    const card = page.getByTestId('book-card').filter({ hasText: title });
    await expect(card).toBeVisible();
    await card.getByRole('link', { name: `Открыть книгу «${title}»` }).click();
    await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
    await page.getByRole('button', { name: 'Забронировать' }).click();
    await expect(page.getByText('Вы в очереди на книгу')).toBeVisible();

    await returnLoan(adminToken, loan.id);

    await page
      .getByRole('navigation', { name: 'Основная навигация' })
      .getByRole('link', {
        name: 'Мои брони',
      })
      .click();
    await expect(page.getByRole('heading', { name: 'Мои брони' })).toBeVisible();
    const reservationCard = page.getByTestId('my-reservation-card').filter({ hasText: title });
    await expect(reservationCard).toBeVisible();
    await expect(reservationCard.getByText('Доступна к выдаче', { exact: true })).toBeVisible();
    await expect(
      reservationCard.getByText(
        'Экземпляр свободен — обратитесь к библиотекарю, чтобы получить книгу.',
      ),
    ).toBeVisible();

    await reservationCard.getByRole('button', { name: 'Отменить бронь' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Отменить бронь?' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Отменить бронь' }).click();
    await expect(page.getByText('Бронь отменена', { exact: true })).toBeVisible();
    await expect(page.getByText('У вас нет активных броней')).toBeVisible();

    await logoutUi(page);
  });
});
