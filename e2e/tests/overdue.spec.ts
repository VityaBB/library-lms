import { expect, test } from '@playwright/test';
import {
  READER_PASSWORD,
  addCopy,
  createAdmin,
  createAuthor,
  createBook,
  createGenre,
  createReader,
  createReservationViaApi,
  getAdminToken,
  issueLoan,
  loginAsAdminUi,
  loginUi,
  loginViaApi,
  logoutUi,
  makeLoanOverdue,
  uniqueSuffix,
} from '../fixtures/api';

test.describe('Просроченные выдачи и брони', () => {
  test('просрочка видна читателю и администратору, не продлевается, возврат открывает бронь', async ({
    page,
  }) => {
    const suffix = uniqueSuffix();
    const adminToken = await getAdminToken();
    const admin = await createAdmin(adminToken, {
      fullName: `Администратор Просрочки ${suffix}`,
      email: `admin-overdue-${suffix}@library.local`,
    });

    const genre = await createGenre(adminToken, `Жанр просрочки ${suffix}`);
    const author = await createAuthor(adminToken, {
      firstName: 'Срок',
      lastName: `Автор${suffix}`,
    });
    const title = `Книга просрочки ${suffix}`;
    const book = await createBook(adminToken, {
      title,
      genreId: genre.id,
      authorIds: [author.id],
    });
    const copy = await addCopy(adminToken, book.id, {
      inventoryNumber: `INV-O-${suffix}`,
      condition: 'good',
    });
    const reader = await createReader(adminToken, {
      fullName: `Просрочивший Читатель ${suffix}`,
      email: `overdue-${suffix}@library.local`,
    });
    const waitingReader = await createReader(adminToken, {
      fullName: `Ожидающий Читатель ${suffix}`,
      email: `waiting-${suffix}@library.local`,
    });

    const loan = await issueLoan(adminToken, {
      copyId: copy.id,
      readerId: reader.id,
    });
    await makeLoanOverdue(loan.id, 30);

    const waitingSession = await loginViaApi(waitingReader.email, READER_PASSWORD);
    await createReservationViaApi(waitingSession.token, book.id);

    // 1. Читатель видит просрочку, продление недоступно
    await loginUi(page, reader.email, READER_PASSWORD);
    await expect(page.getByRole('heading', { name: 'Каталог книг' })).toBeVisible();
    const readerNav = page.getByRole('navigation', { name: 'Основная навигация' });
    await readerNav.getByRole('link', { name: 'Мои выдачи' }).click();
    await expect(page.getByRole('heading', { name: 'Мои выдачи' })).toBeVisible();
    const overdueCard = page.getByTestId('my-loan-card').filter({ hasText: title });
    await expect(overdueCard).toBeVisible();
    await expect(overdueCard.getByText('Просрочено', { exact: true })).toBeVisible();
    await expect(overdueCard.getByRole('button', { name: 'Продлить на 14 дней' })).toBeDisabled();
    await expect(
      overdueCard.getByText('Продление недоступно: выдача просрочена', { exact: true }),
    ).toBeVisible();

    // 2. Администратор видит просрочку на дашборде и в разделе выдач
    await logoutUi(page);
    await loginAsAdminUi(page, admin.email, READER_PASSWORD);
    const overdueStat = page.getByRole('article', { name: 'Просроченные выдачи' });
    await expect(overdueStat).toBeVisible();
    const overdueValue = Number((await overdueStat.locator('p').nth(1).innerText()).trim());
    expect(overdueValue).toBeGreaterThanOrEqual(1);
    await expect(page.locator('tr').filter({ hasText: title })).toBeVisible();

    await page.getByRole('link', { name: /Все выдачи/ }).click();
    await expect(page).toHaveURL(/\/admin\/loans\?status=overdue$/);
    await expect(page.getByRole('heading', { name: 'Выдачи' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Просроченные' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    const overdueRow = page.locator('tr').filter({ hasText: title });
    await expect(overdueRow).toBeVisible();
    await expect(overdueRow.getByText('Просрочено', { exact: true })).toBeVisible();

    await page
      .getByRole('button', { name: `Вернуть книгу ${title} (${copy.inventoryNumber})` })
      .click();
    const returnDialog = page.getByRole('dialog');
    await expect(returnDialog.getByRole('heading', { name: 'Вернуть книгу?' })).toBeVisible();
    await returnDialog.getByRole('button', { name: 'Вернуть', exact: true }).click();
    await expect(page.getByText('Книга возвращена', { exact: true })).toBeVisible();
    await expect(page.locator('tr').filter({ hasText: title })).toHaveCount(0);

    // 3. Освободившийся экземпляр делает бронь доступной к выдаче
    await logoutUi(page);
    await loginUi(page, waitingReader.email, READER_PASSWORD);
    await expect(page.getByRole('heading', { name: 'Каталог книг' })).toBeVisible();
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
  });
});
