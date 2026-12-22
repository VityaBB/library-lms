import { expect, test } from '@playwright/test';
import {
  READER_PASSWORD,
  createAdmin,
  createReader,
  getAdminToken,
  loginAsAdminUi,
  loginUi,
  logoutUi,
  uniqueSuffix,
} from '../fixtures/api';

test.describe('Выдачи и возвраты', () => {
  test('admin создаёт автора, книгу, экземпляр → выдаёт читателю → продление → возврат → история', async ({
    page,
  }) => {
    const suffix = uniqueSuffix();
    const adminToken = await getAdminToken();
    const admin = await createAdmin(adminToken, {
      fullName: `Администратор Выдачи ${suffix}`,
      email: `admin-loans-${suffix}@library.local`,
    });
    const readerName = `Читатель Выдачи ${suffix}`;
    const readerEmail = `loans-${suffix}@library.local`;
    const reader = await createReader(adminToken, {
      fullName: readerName,
      email: readerEmail,
    });

    const authorFirstName = 'Лев';
    const authorLastName = `Автор${suffix}`;
    const bookTitle = `Книга выдачи ${suffix}`;
    const inventoryNumber = `INV-L-${suffix.toUpperCase()}`;

    await loginAsAdminUi(page, admin.email, READER_PASSWORD);

    // 1. Создание автора через админку
    const adminNav = page.getByRole('navigation', { name: 'Навигация администратора' });
    await adminNav.getByRole('link', { name: 'Авторы' }).click();
    await expect(page.getByRole('heading', { name: 'Авторы' })).toBeVisible();
    await page.getByRole('button', { name: 'Добавить автора' }).click();
    const authorDialog = page.getByRole('dialog');
    await expect(authorDialog.getByRole('heading', { name: 'Новый автор' })).toBeVisible();
    await authorDialog.getByLabel('Имя').fill(authorFirstName);
    await authorDialog.getByLabel('Фамилия').fill(authorLastName);
    await authorDialog.getByRole('button', { name: 'Сохранить' }).click();
    await expect(page.getByText('Автор добавлен', { exact: true })).toBeVisible();
    await expect(authorDialog).toHaveCount(0);

    // 2. Создание книги с выбранным автором
    await adminNav.getByRole('link', { name: 'Книги' }).click();
    await expect(page.getByRole('heading', { name: 'Книги' })).toBeVisible();
    await page.getByRole('button', { name: 'Добавить книгу' }).click();
    await expect(page.getByRole('heading', { name: 'Новая книга' })).toBeVisible();

    await page.getByLabel(/^Название/).fill(bookTitle);
    await page.getByLabel('Год публикации').fill('2020');
    const authorCheckbox = page.getByRole('checkbox', {
      name: `${authorLastName} ${authorFirstName}`,
    });
    await expect(authorCheckbox).toBeVisible();
    await authorCheckbox.check();
    await page.getByRole('button', { name: 'Создать книгу' }).click();

    await expect(page).toHaveURL(/\/admin\/books\/[0-9a-f-]+\/edit$/);
    await expect(page.getByRole('heading', { name: 'Редактирование книги' })).toBeVisible();

    // 3. Добавление экземпляра
    await page.getByLabel('Инвентарный номер').fill(inventoryNumber);
    await page.getByRole('button', { name: 'Добавить экземпляр' }).click();
    await expect(page.getByText('Экземпляр добавлен', { exact: true })).toBeVisible();
    await expect(page.getByText(inventoryNumber, { exact: true })).toBeVisible();
    await expect(page.getByText('Доступен', { exact: true })).toBeVisible();

    // 4. Выдача через модальное окно
    await adminNav.getByRole('link', { name: 'Выдачи' }).click();
    await expect(page.getByRole('heading', { name: 'Выдачи' })).toBeVisible();
    await page.getByRole('button', { name: 'Оформить выдачу' }).click();
    const issueDialog = page.getByRole('dialog');
    await expect(issueDialog.getByRole('heading', { name: 'Оформить выдачу' })).toBeVisible();

    await issueDialog.getByLabel('Читатель').fill(readerEmail);
    await issueDialog.getByRole('button', { name: new RegExp(readerEmail) }).click();
    await expect(issueDialog.getByText(readerName, { exact: true })).toBeVisible();

    await issueDialog.getByLabel('Книга').fill(bookTitle);
    await issueDialog.getByRole('button', { name: new RegExp(bookTitle) }).click();
    const copySelect = issueDialog.getByLabel('Экземпляр');
    await expect(copySelect).toBeVisible();
    await copySelect.selectOption({ label: `${inventoryNumber} · Хорошее` });
    await issueDialog.getByRole('button', { name: 'Выдать' }).click();

    await expect(
      page.getByText(`Книга «${bookTitle}» выдана читателю ${readerName}`),
    ).toBeVisible();
    await expect(issueDialog).toHaveCount(0);
    await page.getByLabel('Поиск выдач').fill(bookTitle);
    const activeRow = page.locator('tr').filter({ hasText: bookTitle });
    await expect(activeRow).toBeVisible();
    await expect(activeRow.getByText(readerName)).toBeVisible();
    await expect(activeRow.getByText('Активна', { exact: true })).toBeVisible();

    // 5. Читатель видит выдачу и продлевает её
    await logoutUi(page);
    await loginUi(page, reader.email, READER_PASSWORD);
    await expect(page.getByRole('heading', { name: 'Каталог книг' })).toBeVisible();
    await page
      .getByRole('navigation', { name: 'Основная навигация' })
      .getByRole('link', {
        name: 'Мои выдачи',
      })
      .click();
    await expect(page.getByRole('heading', { name: 'Мои выдачи' })).toBeVisible();
    const loanCard = page.getByTestId('my-loan-card').filter({ hasText: bookTitle });
    await expect(loanCard).toBeVisible();
    await expect(loanCard.getByText('Активна', { exact: true })).toBeVisible();
    await expect(loanCard.getByText(inventoryNumber)).toBeVisible();

    const renewButton = loanCard.getByRole('button', { name: 'Продлить на 14 дней' });
    await expect(renewButton).toBeEnabled();
    await renewButton.click();
    await expect(page.getByText('Срок возврата продлён на 14 дней', { exact: true })).toBeVisible();
    await expect(renewButton).toBeDisabled();

    // 6. Возврат администратором и история
    await logoutUi(page);
    await loginAsAdminUi(page, admin.email, READER_PASSWORD);
    await adminNav.getByRole('link', { name: 'Выдачи' }).click();
    await expect(page.getByRole('heading', { name: 'Выдачи' })).toBeVisible();
    await page.getByLabel('Поиск выдач').fill(bookTitle);
    const returnButton = page.getByRole('button', {
      name: `Вернуть книгу ${bookTitle} (${inventoryNumber})`,
    });
    await expect(returnButton).toBeVisible();
    await returnButton.click();
    const returnDialog = page.getByRole('dialog');
    await expect(returnDialog.getByRole('heading', { name: 'Вернуть книгу?' })).toBeVisible();
    await returnDialog.getByRole('button', { name: 'Вернуть', exact: true }).click();
    await expect(page.getByText('Книга возвращена', { exact: true })).toBeVisible();
    await expect(page.locator('tr').filter({ hasText: bookTitle })).toHaveCount(0);

    await page.getByRole('tab', { name: 'Возвращённые' }).click();
    const returnedRow = page.locator('tr').filter({ hasText: bookTitle });
    await expect(returnedRow).toBeVisible();
    await expect(returnedRow.getByText('Возвращена', { exact: true })).toBeVisible();

    await logoutUi(page);
    await loginUi(page, reader.email, READER_PASSWORD);
    await expect(page.getByRole('heading', { name: 'Каталог книг' })).toBeVisible();
    await page
      .getByRole('navigation', { name: 'Основная навигация' })
      .getByRole('link', {
        name: 'Мои выдачи',
      })
      .click();
    await page.getByRole('tab', { name: 'История' }).click();
    const historyCard = page.getByTestId('my-loan-card').filter({ hasText: bookTitle });
    await expect(historyCard).toBeVisible();
    await expect(historyCard.getByText('Возвращена', { exact: true }).first()).toBeVisible();
  });
});
