import type { Messages } from '@/i18n'

export const messages = {
  ru: {
    fileinfo: {
      add: 'Добавить с описанием', addTitle: 'Новые файлы', drop: 'Перетащите файлы сюда или', browse: 'укажите на компьютере', dropInput: 'Файлы для окна загрузки', remove: 'Убрать: {{name}}', send: 'Загрузить ({{count}})', progress: 'Отправка: {{name}}', failed: 'Не загрузилось: {{name}}. {{message}}',
      detailsFailed: 'Файл {{name}} загружен, но описание не сохранилось: {{message}} Не загружайте его повторно.',
      category: 'Категория', categories: { XRay: 'Рентген', Photo: 'Фото', Document: 'Документ', Lab: 'Лаборатория', Other: 'Другое' },
      visit: 'Визит', noVisit: 'Без визита', tooth: 'Зуб (FDI)', noTooth: 'Без зуба', toothInvalid: 'Номер зуба по FDI: 11–48 или 51–85', takenOn: 'Дата снимка', description: 'Описание',
      edit: 'Описание', editLabel: 'Изменить описание: {{name}}', editTitle: 'Описание файла', save: 'Сохранить', saved: 'Описание сохранено',
      filterCategory: 'Фильтр: категория', filterTooth: 'Фильтр: зуб', filterVisit: 'Фильтр: визит', group: 'Группировать', all: 'Все', groups: { none: 'Без группировки', category: 'По категории', tooth: 'По зубу', visit: 'По визиту' }, noMatch: 'Под фильтр ничего не подходит', reset: 'Сбросить фильтры',
      toothGroup: 'Зуб {{tooth}}', visitGroup: 'Визит {{date}}',
      scan: { NotScanned: 'Не проверялся антивирусом', Clean: 'Проверен антивирусом', Infected: 'Заражён' },
      codes: { archived: 'Файл в архиве, изменить его нельзя.', key_unavailable: 'Файл зашифрован, а ключ не настроен. Обратитесь к администратору системы.', integrity: 'Файл повреждён или изменён и не может быть выдан.' },
    },
  },
  tg: {
    fileinfo: {
      add: 'Илова бо тавсиф', addTitle: 'Файлҳои нав', drop: 'Файлҳоро ин ҷо кашед ё', browse: 'аз компютер интихоб кунед', dropInput: 'Файлҳо барои равзанаи боркунӣ', remove: 'Хориҷ кардан: {{name}}', send: 'Бор кардан ({{count}})', progress: 'Ирсол: {{name}}', failed: 'Бор нашуд: {{name}}. {{message}}',
      detailsFailed: 'Файли {{name}} бор шуд, аммо тавсиф нигоҳ дошта нашуд: {{message}} Онро такроран бор накунед.',
      category: 'Гурӯҳ', categories: { XRay: 'Рентген', Photo: 'Акс', Document: 'Ҳуҷҷат', Lab: 'Лаборатория', Other: 'Дигар' },
      visit: 'Ташриф', noVisit: 'Бе ташриф', tooth: 'Дандон (FDI)', noTooth: 'Бе дандон', toothInvalid: 'Рақами дандон бо FDI: 11–48 ё 51–85', takenOn: 'Санаи сурат', description: 'Тавсиф',
      edit: 'Тавсиф', editLabel: 'Тағйири тавсиф: {{name}}', editTitle: 'Тавсифи файл', save: 'Нигоҳ доштан', saved: 'Тавсиф нигоҳ дошта шуд',
      filterCategory: 'Полоиш: гурӯҳ', filterTooth: 'Полоиш: дандон', filterVisit: 'Полоиш: ташриф', group: 'Гурӯҳбандӣ', all: 'Ҳама', groups: { none: 'Бе гурӯҳбандӣ', category: 'Аз рӯи гурӯҳ', tooth: 'Аз рӯи дандон', visit: 'Аз рӯи ташриф' }, noMatch: 'Ба полоиш чизе мувофиқ нест', reset: 'Тоза кардани полоиш',
      toothGroup: 'Дандони {{tooth}}', visitGroup: 'Ташрифи {{date}}',
      scan: { NotScanned: 'Бо антивирус санҷида нашудааст', Clean: 'Бо антивирус санҷида шуд', Infected: 'Сироятнок' },
      codes: { archived: 'Файл дар бойгонӣ аст, тағйир додан мумкин нест.', key_unavailable: 'Файл рамзгузорӣ шудааст, аммо калид танзим нашудааст. Ба маъмури система муроҷиат кунед.', integrity: 'Файл вайрон ё тағйир дода шудааст ва дода намешавад.' },
    },
  },
  en: {
    fileinfo: {
      add: 'Add with details', addTitle: 'New files', drop: 'Drag files here or', browse: 'browse your computer', dropInput: 'Files for the upload window', remove: 'Remove: {{name}}', send: 'Upload ({{count}})', progress: 'Sending: {{name}}', failed: 'Not uploaded: {{name}}. {{message}}',
      detailsFailed: '{{name}} was uploaded, but its details were not saved: {{message}} Do not upload it again.',
      category: 'Category', categories: { XRay: 'X-ray', Photo: 'Photo', Document: 'Document', Lab: 'Lab', Other: 'Other' },
      visit: 'Visit', noVisit: 'No visit', tooth: 'Tooth (FDI)', noTooth: 'No tooth', toothInvalid: 'FDI tooth number: 11–48 or 51–85', takenOn: 'Date taken', description: 'Description',
      edit: 'Details', editLabel: 'Edit details: {{name}}', editTitle: 'File details', save: 'Save', saved: 'Details saved',
      filterCategory: 'Filter: category', filterTooth: 'Filter: tooth', filterVisit: 'Filter: visit', group: 'Group', all: 'All', groups: { none: 'No grouping', category: 'By category', tooth: 'By tooth', visit: 'By visit' }, noMatch: 'Nothing matches the filter', reset: 'Reset filters',
      toothGroup: 'Tooth {{tooth}}', visitGroup: 'Visit {{date}}',
      scan: { NotScanned: 'Not virus scanned', Clean: 'Virus scanned', Infected: 'Infected' },
      codes: { archived: 'The file is archived and cannot be changed.', key_unavailable: 'The file is encrypted and its key is not configured. Contact your system administrator.', integrity: 'The file is damaged or altered and cannot be served.' },
    },
  },
} satisfies Messages
