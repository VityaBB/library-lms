// Демонстрационный набор данных для seed (T6.6).
// Набор детерминированный: 10 жанров, 20 авторов, 100 книг (60 реальных произведений
// и 40 томов «Избранное»), 15 читателей, библиотекарь, 300 экземпляров.

export const DEMO_GENRES = [
  'Классическая литература',
  'Фантастика',
  'Детектив',
  'Поэзия',
  'История',
  'Философия',
  'Приключения',
  'Научная литература',
  'Детская литература',
  'Современная проза',
] as const;

export interface DemoAuthor {
  firstName: string;
  lastName: string;
  birthYear: number;
  bio: string;
}

export const DEMO_AUTHORS: DemoAuthor[] = [
  {
    firstName: 'Лев',
    lastName: 'Толстой',
    birthYear: 1828,
    bio: 'Русский писатель, классик мировой литературы.',
  },
  {
    firstName: 'Фёдор',
    lastName: 'Достоевский',
    birthYear: 1821,
    bio: 'Русский писатель, мыслитель и публицист.',
  },
  {
    firstName: 'Александр',
    lastName: 'Пушкин',
    birthYear: 1799,
    bio: 'Русский поэт, драматург и прозаик.',
  },
  {
    firstName: 'Антон',
    lastName: 'Чехов',
    birthYear: 1860,
    bio: 'Русский писатель, драматург и врач.',
  },
  { firstName: 'Иван', lastName: 'Тургенев', birthYear: 1818, bio: 'Русский писатель-реалист.' },
  {
    firstName: 'Николай',
    lastName: 'Гоголь',
    birthYear: 1809,
    bio: 'Русский прозаик, драматург и поэт.',
  },
  {
    firstName: 'Михаил',
    lastName: 'Булгаков',
    birthYear: 1891,
    bio: 'Русский писатель и драматург.',
  },
  {
    firstName: 'Владимир',
    lastName: 'Набоков',
    birthYear: 1899,
    bio: 'Русский и американский писатель, переводчик.',
  },
  {
    firstName: 'Борис',
    lastName: 'Пастернак',
    birthYear: 1890,
    bio: 'Русский поэт, писатель и переводчик.',
  },
  {
    firstName: 'Михаил',
    lastName: 'Шолохов',
    birthYear: 1905,
    bio: 'Русский советский писатель, лауреат Нобелевской премии.',
  },
  {
    firstName: 'Иван',
    lastName: 'Гончаров',
    birthYear: 1812,
    bio: 'Русский писатель, автор романов о русской жизни.',
  },
  {
    firstName: 'Михаил',
    lastName: 'Лермонтов',
    birthYear: 1814,
    bio: 'Русский поэт, прозаик и драматург.',
  },
  { firstName: 'Николай', lastName: 'Некрасов', birthYear: 1821, bio: 'Русский поэт и публицист.' },
  {
    firstName: 'Михаил',
    lastName: 'Салтыков-Щедрин',
    birthYear: 1826,
    bio: 'Русский писатель-сатирик.',
  },
  {
    firstName: 'Александр',
    lastName: 'Куприн',
    birthYear: 1870,
    bio: 'Русский писатель, автор повестей и рассказов.',
  },
  {
    firstName: 'Иван',
    lastName: 'Бунин',
    birthYear: 1870,
    bio: 'Русский писатель и поэт, лауреат Нобелевской премии.',
  },
  {
    firstName: 'Александр',
    lastName: 'Грин',
    birthYear: 1880,
    bio: 'Русский писатель, мастер романтической прозы.',
  },
  { firstName: 'Александр', lastName: 'Беляев', birthYear: 1884, bio: 'Русский писатель-фантаст.' },
  {
    firstName: 'Артур',
    lastName: 'Конан Дойл',
    birthYear: 1859,
    bio: 'Британский писатель, создатель Шерлока Холмса.',
  },
  {
    firstName: 'Жюль',
    lastName: 'Верн',
    birthYear: 1828,
    bio: 'Французский писатель, классик приключенческой литературы.',
  },
];

export const DEMO_READERS: Array<{ fullName: string; phone: string }> = [
  { fullName: 'Иванов Иван Иванович', phone: '+375291000001' },
  { fullName: 'Петрова Мария Сергеевна', phone: '+375291000002' },
  { fullName: 'Сидоров Алексей Петрович', phone: '+375291000003' },
  { fullName: 'Кузнецова Елена Андреевна', phone: '+375291000004' },
  { fullName: 'Смирнов Дмитрий Олегович', phone: '+375291000005' },
  { fullName: 'Попова Ольга Викторовна', phone: '+375291000006' },
  { fullName: 'Волков Сергей Николаевич', phone: '+375291000007' },
  { fullName: 'Соколова Анна Павловна', phone: '+375291000008' },
  { fullName: 'Морозов Андрей Игоревич', phone: '+375291000009' },
  { fullName: 'Новикова Татьяна Юрьевна', phone: '+375291000010' },
  { fullName: 'Фёдоров Максим Романович', phone: '+375291000011' },
  { fullName: 'Михайлова Ирина Валерьевна', phone: '+375291000012' },
  { fullName: 'Белов Артём Кириллович', phone: '+375291000013' },
  { fullName: 'Тарасова Светлана Дмитриевна', phone: '+375291000014' },
  { fullName: 'Орлов Никита Александрович', phone: '+375291000015' },
];

export const DEMO_LIBRARIAN = {
  email: 'librarian@library.local',
  fullName: 'Смирнова Анна Петровна',
};

export interface DemoBook {
  title: string;
  authorIndex: number;
  genreIndex: number;
  publicationYear: number;
  publisher: string;
}

const CURATED_BOOKS: DemoBook[] = [
  // Лев Толстой
  { title: 'Война и мир', authorIndex: 0, genreIndex: 0, publicationYear: 1869, publisher: 'АСТ' },
  {
    title: 'Анна Каренина',
    authorIndex: 0,
    genreIndex: 0,
    publicationYear: 1878,
    publisher: 'АСТ',
  },
  {
    title: 'Воскресение',
    authorIndex: 0,
    genreIndex: 0,
    publicationYear: 1899,
    publisher: 'Эксмо',
  },
  // Фёдор Достоевский
  {
    title: 'Преступление и наказание',
    authorIndex: 1,
    genreIndex: 0,
    publicationYear: 1866,
    publisher: 'Азбука',
  },
  { title: 'Идиот', authorIndex: 1, genreIndex: 0, publicationYear: 1869, publisher: 'Азбука' },
  {
    title: 'Братья Карамазовы',
    authorIndex: 1,
    genreIndex: 0,
    publicationYear: 1880,
    publisher: 'Эксмо',
  },
  // Александр Пушкин
  {
    title: 'Евгений Онегин',
    authorIndex: 2,
    genreIndex: 3,
    publicationYear: 1833,
    publisher: 'АСТ',
  },
  {
    title: 'Капитанская дочка',
    authorIndex: 2,
    genreIndex: 0,
    publicationYear: 1836,
    publisher: 'АСТ',
  },
  { title: 'Дубровский', authorIndex: 2, genreIndex: 0, publicationYear: 1841, publisher: 'Эксмо' },
  // Антон Чехов
  {
    title: 'Вишнёвый сад',
    authorIndex: 3,
    genreIndex: 0,
    publicationYear: 1904,
    publisher: 'Азбука',
  },
  {
    title: 'Три сестры',
    authorIndex: 3,
    genreIndex: 0,
    publicationYear: 1901,
    publisher: 'Азбука',
  },
  { title: 'Палата № 6', authorIndex: 3, genreIndex: 0, publicationYear: 1892, publisher: 'Эксмо' },
  // Иван Тургенев
  { title: 'Отцы и дети', authorIndex: 4, genreIndex: 0, publicationYear: 1862, publisher: 'АСТ' },
  { title: 'Рудин', authorIndex: 4, genreIndex: 0, publicationYear: 1856, publisher: 'Эксмо' },
  {
    title: 'Дворянское гнездо',
    authorIndex: 4,
    genreIndex: 0,
    publicationYear: 1859,
    publisher: 'Азбука',
  },
  // Николай Гоголь
  { title: 'Мёртвые души', authorIndex: 5, genreIndex: 0, publicationYear: 1842, publisher: 'АСТ' },
  { title: 'Ревизор', authorIndex: 5, genreIndex: 0, publicationYear: 1836, publisher: 'Эксмо' },
  {
    title: 'Тарас Бульба',
    authorIndex: 5,
    genreIndex: 6,
    publicationYear: 1835,
    publisher: 'Азбука',
  },
  // Михаил Булгаков
  {
    title: 'Мастер и Маргарита',
    authorIndex: 6,
    genreIndex: 9,
    publicationYear: 1967,
    publisher: 'АСТ',
  },
  {
    title: 'Белая гвардия',
    authorIndex: 6,
    genreIndex: 0,
    publicationYear: 1925,
    publisher: 'Азбука',
  },
  {
    title: 'Собачье сердце',
    authorIndex: 6,
    genreIndex: 9,
    publicationYear: 1925,
    publisher: 'Эксмо',
  },
  // Владимир Набоков
  { title: 'Лолита', authorIndex: 7, genreIndex: 9, publicationYear: 1955, publisher: 'АСТ' },
  {
    title: 'Защита Лужина',
    authorIndex: 7,
    genreIndex: 9,
    publicationYear: 1930,
    publisher: 'Азбука',
  },
  { title: 'Дар', authorIndex: 7, genreIndex: 9, publicationYear: 1938, publisher: 'Эксмо' },
  // Борис Пастернак
  {
    title: 'Доктор Живаго',
    authorIndex: 8,
    genreIndex: 0,
    publicationYear: 1957,
    publisher: 'АСТ',
  },
  {
    title: 'Сестра моя — жизнь',
    authorIndex: 8,
    genreIndex: 3,
    publicationYear: 1922,
    publisher: 'Азбука',
  },
  {
    title: 'Спекторский',
    authorIndex: 8,
    genreIndex: 3,
    publicationYear: 1931,
    publisher: 'Эксмо',
  },
  // Михаил Шолохов
  { title: 'Тихий Дон', authorIndex: 9, genreIndex: 0, publicationYear: 1940, publisher: 'АСТ' },
  {
    title: 'Поднятая целина',
    authorIndex: 9,
    genreIndex: 0,
    publicationYear: 1932,
    publisher: 'Азбука',
  },
  {
    title: 'Судьба человека',
    authorIndex: 9,
    genreIndex: 0,
    publicationYear: 1956,
    publisher: 'Эксмо',
  },
  // Иван Гончаров
  { title: 'Обломов', authorIndex: 10, genreIndex: 0, publicationYear: 1859, publisher: 'АСТ' },
  {
    title: 'Обыкновенная история',
    authorIndex: 10,
    genreIndex: 0,
    publicationYear: 1847,
    publisher: 'Эксмо',
  },
  { title: 'Обрыв', authorIndex: 10, genreIndex: 0, publicationYear: 1869, publisher: 'Азбука' },
  // Михаил Лермонтов
  {
    title: 'Герой нашего времени',
    authorIndex: 11,
    genreIndex: 0,
    publicationYear: 1840,
    publisher: 'АСТ',
  },
  { title: 'Мцыри', authorIndex: 11, genreIndex: 3, publicationYear: 1840, publisher: 'Азбука' },
  { title: 'Демон', authorIndex: 11, genreIndex: 3, publicationYear: 1841, publisher: 'Эксмо' },
  // Николай Некрасов
  {
    title: 'Кому на Руси жить хорошо',
    authorIndex: 12,
    genreIndex: 3,
    publicationYear: 1877,
    publisher: 'АСТ',
  },
  {
    title: 'Мороз, Красный нос',
    authorIndex: 12,
    genreIndex: 3,
    publicationYear: 1863,
    publisher: 'Азбука',
  },
  {
    title: 'Русские женщины',
    authorIndex: 12,
    genreIndex: 3,
    publicationYear: 1872,
    publisher: 'Эксмо',
  },
  // Михаил Салтыков-Щедрин
  {
    title: 'История одного города',
    authorIndex: 13,
    genreIndex: 4,
    publicationYear: 1870,
    publisher: 'АСТ',
  },
  {
    title: 'Господа Головлёвы',
    authorIndex: 13,
    genreIndex: 0,
    publicationYear: 1880,
    publisher: 'Азбука',
  },
  { title: 'Сказки', authorIndex: 13, genreIndex: 0, publicationYear: 1886, publisher: 'Эксмо' },
  // Александр Куприн
  {
    title: 'Гранатовый браслет',
    authorIndex: 14,
    genreIndex: 0,
    publicationYear: 1911,
    publisher: 'АСТ',
  },
  { title: 'Олеся', authorIndex: 14, genreIndex: 6, publicationYear: 1898, publisher: 'Азбука' },
  { title: 'Поединок', authorIndex: 14, genreIndex: 0, publicationYear: 1905, publisher: 'Эксмо' },
  // Иван Бунин
  {
    title: 'Тёмные аллеи',
    authorIndex: 15,
    genreIndex: 0,
    publicationYear: 1943,
    publisher: 'АСТ',
  },
  {
    title: 'Жизнь Арсеньева',
    authorIndex: 15,
    genreIndex: 9,
    publicationYear: 1930,
    publisher: 'Азбука',
  },
  { title: 'Деревня', authorIndex: 15, genreIndex: 0, publicationYear: 1910, publisher: 'Эксмо' },
  // Александр Грин
  { title: 'Алые паруса', authorIndex: 16, genreIndex: 6, publicationYear: 1923, publisher: 'АСТ' },
  {
    title: 'Бегущая по волнам',
    authorIndex: 16,
    genreIndex: 6,
    publicationYear: 1928,
    publisher: 'Азбука',
  },
  {
    title: 'Блистающий мир',
    authorIndex: 16,
    genreIndex: 6,
    publicationYear: 1924,
    publisher: 'Эксмо',
  },
  // Александр Беляев
  {
    title: 'Человек-амфибия',
    authorIndex: 17,
    genreIndex: 1,
    publicationYear: 1928,
    publisher: 'АСТ',
  },
  {
    title: 'Голова профессора Доуэля',
    authorIndex: 17,
    genreIndex: 1,
    publicationYear: 1925,
    publisher: 'Азбука',
  },
  {
    title: 'Звезда КЭЦ',
    authorIndex: 17,
    genreIndex: 7,
    publicationYear: 1936,
    publisher: 'Эксмо',
  },
  // Артур Конан Дойл
  {
    title: 'Приключения Шерлока Холмса',
    authorIndex: 18,
    genreIndex: 2,
    publicationYear: 1892,
    publisher: 'АСТ',
  },
  {
    title: 'Собака Баскервилей',
    authorIndex: 18,
    genreIndex: 2,
    publicationYear: 1902,
    publisher: 'Азбука',
  },
  {
    title: 'Этюд в багровых тонах',
    authorIndex: 18,
    genreIndex: 2,
    publicationYear: 1887,
    publisher: 'Эксмо',
  },
  // Жюль Верн
  {
    title: 'Двадцать тысяч лье под водой',
    authorIndex: 19,
    genreIndex: 6,
    publicationYear: 1870,
    publisher: 'АСТ',
  },
  {
    title: 'Вокруг света за восемьдесят дней',
    authorIndex: 19,
    genreIndex: 6,
    publicationYear: 1872,
    publisher: 'Азбука',
  },
  {
    title: 'Таинственный остров',
    authorIndex: 19,
    genreIndex: 6,
    publicationYear: 1874,
    publisher: 'Эксмо',
  },
];

const PRIMARY_GENRE_BY_AUTHOR: Record<number, number> = {
  17: 1,
  18: 2,
  19: 6,
};

function buildDemoBooks(): DemoBook[] {
  const books = [...CURATED_BOOKS];

  for (const author of DEMO_AUTHORS) {
    const authorIndex = DEMO_AUTHORS.indexOf(author);
    const genreIndex = PRIMARY_GENRE_BY_AUTHOR[authorIndex] ?? 0;

    for (let volume = 1; volume <= 2; volume += 1) {
      books.push({
        title: `${author.lastName} ${author.firstName}: Избранное. Том ${volume}`,
        authorIndex,
        genreIndex,
        publicationYear: 1980 + authorIndex + volume,
        publisher: 'Библиотека классики',
      });
    }
  }

  return books;
}

export const DEMO_BOOKS: DemoBook[] = buildDemoBooks();

export function demoReaderEmail(index: number): string {
  return `reader${index + 1}@library.local`;
}

export function demoBookIsbn(index: number): string {
  return String(9780000000000 + index);
}
