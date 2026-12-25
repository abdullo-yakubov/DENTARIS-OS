import type { Messages } from '@/i18n'

export const messages = {
  ru: {
    queue: {
      title: 'Живая очередь', subtitle: 'Талоны пришедших пациентов и вызов в кабинет', callTo: 'Вызывать в', chairFromVisit: 'Кресло из записи',
      stale: 'Нет связи с сервером: показаны последние полученные данные.', empty: 'Сегодня в очереди никого', emptyHint: 'Талон появится, когда пациента отметят пришедшим.', columnEmpty: 'Пусто',
      columns: { Waiting: 'Ожидают', Called: 'Вызваны', InService: 'На приёме', Done: 'Приняты сегодня' },
      skipped: 'Пропущен', promised: 'Записан на', waited: 'Ждёт', expected: 'Ожидаемое начало', startedAt: 'Начало', finishedAt: 'Окончание', place: 'Кабинет',
      minutes: '{{n}} мин', calls: 'вызовов: {{n}}',
      warning: { delayed: 'Задержка {{n}} мин', late: 'Сильная задержка {{n}} мин' },
      actions: { call: 'Вызвать', recall: 'Повторить вызов', skip: 'Пропустить', return: 'Вернуть в очередь', start: 'Начать приём', finish: 'Завершить' },
      codes: { notToday: 'Отметить приход можно только для записи на сегодня.', closed: 'Эта запись уже закрыта.', changed: 'Талон изменился. Обновите очередь.', noChair: 'Кресло не найдено.' },
      sound: { enable: 'Включить звук', disable: 'Выключить звук', volume: 'Громкость', test: 'Проверить звук' },
      attention: { on: 'Звук уведомлений включён', off: 'Звук уведомлений выключен' },
      board: { heading: 'Очередь', unavailable: 'Табло недоступно. Возможно, ссылка отозвана.', offline: 'Нет связи с сервером.', offlineSince: 'Нет связи. Данные на {{time}}.', noneCalled: 'Ожидайте вызова', noneWaiting: 'Никто не ожидает', about: 'примерно {{n}} мин', theme: 'Светлая или тёмная тема', fullscreen: 'На весь экран', exitFullscreen: 'Выйти из полноэкранного режима' },
      settings: {
        title: 'Табло очереди', hint: 'Экран для зала ожидания. Показывает только номера талонов и кабинеты, без имён.', screenTitle: 'Заголовок экрана', languages: 'Языки объявления (по порядку отметки)', showWait: 'Показывать примерное время ожидания', soundDefault: 'Звук на табло включён по умолчанию', save: 'Сохранить', saved: 'Настройки табло сохранены',
        link: 'Ссылка на табло', linkIssued: 'Действующая ссылка создана {{date}}.', noLink: 'Ссылка ещё не создана.', once: 'Ссылка показывается только один раз. Сохраните или откройте её сейчас.', copy: 'Копировать', copied: 'Ссылка скопирована', copyFailed: 'Не удалось скопировать', open: 'Открыть табло', create: 'Создать ссылку', replace: 'Заменить ссылку', revoke: 'Отозвать ссылку', revoked: 'Ссылка отозвана', confirm: 'Экраны, открытые по старой ссылке, перестанут показывать очередь.',
      },
    },
  },
  tg: {
    queue: {
      title: 'Навбати зинда', subtitle: 'Талонҳои беморони омада ва даъват ба утоқ', callTo: 'Даъват ба', chairFromVisit: 'Курсӣ аз рӯи сабт',
      stale: 'Бо сервер алоқа нест: маълумоти охирин нишон дода мешавад.', empty: 'Имрӯз дар навбат касе нест', emptyHint: 'Талон ҳангоми қайди омадани бемор пайдо мешавад.', columnEmpty: 'Холӣ',
      columns: { Waiting: 'Интизоранд', Called: 'Даъват шуданд', InService: 'Дар қабул', Done: 'Имрӯз қабул шуданд' },
      skipped: 'Гузаронида шуд', promised: 'Сабт барои', waited: 'Интизор аст', expected: 'Оғози эҳтимолӣ', startedAt: 'Оғоз', finishedAt: 'Анҷом', place: 'Утоқ',
      minutes: '{{n}} дақ', calls: 'даъватҳо: {{n}}',
      warning: { delayed: 'Таъхир {{n}} дақ', late: 'Таъхири калон {{n}} дақ' },
      actions: { call: 'Даъват кардан', recall: 'Такрори даъват', skip: 'Гузаронидан', return: 'Ба навбат баргардондан', start: 'Оғози қабул', finish: 'Анҷом додан' },
      codes: { notToday: 'Омаданро танҳо барои сабти имрӯза қайд кардан мумкин аст.', closed: 'Ин сабт аллакай пӯшида аст.', changed: 'Талон тағйир ёфт. Навбатро нав кунед.', noChair: 'Курсӣ ёфт нашуд.' },
      sound: { enable: 'Фаъол кардани садо', disable: 'Хомӯш кардани садо', volume: 'Баландии садо', test: 'Санҷиши садо' },
      attention: { on: 'Садои огоҳиҳо фаъол аст', off: 'Садои огоҳиҳо хомӯш аст' },
      board: { heading: 'Навбат', unavailable: 'Лавҳа дастрас нест. Шояд пайванд бекор шудааст.', offline: 'Бо сервер алоқа нест.', offlineSince: 'Алоқа нест. Маълумот барои соати {{time}}.', noneCalled: 'Мунтазири даъват бошед', noneWaiting: 'Касе интизор нест', about: 'тақрибан {{n}} дақ', theme: 'Намуди равшан ё торик', fullscreen: 'Дар тамоми экран', exitFullscreen: 'Баромадан аз тамоми экран' },
      settings: {
        title: 'Лавҳаи навбат', hint: 'Экран барои толори интизорӣ. Танҳо рақами талон ва утоқро нишон медиҳад, бе ном.', screenTitle: 'Сарлавҳаи экран', languages: 'Забонҳои эълон (аз рӯи тартиби интихоб)', showWait: 'Нишон додани вақти тахминии интизорӣ', soundDefault: 'Садои лавҳа пешфарз фаъол аст', save: 'Нигоҳ доштан', saved: 'Танзимоти лавҳа нигоҳ дошта шуд',
        link: 'Пайванди лавҳа', linkIssued: 'Пайванди амалкунанда {{date}} сохта шудааст.', noLink: 'Пайванд ҳанӯз сохта нашудааст.', once: 'Пайванд танҳо як маротиба нишон дода мешавад. Ҳозир нигоҳ доред ё кушоед.', copy: 'Нусха гирифтан', copied: 'Пайванд нусха шуд', copyFailed: 'Нусха гирифтан нашуд', open: 'Кушодани лавҳа', create: 'Сохтани пайванд', replace: 'Иваз кардани пайванд', revoke: 'Бекор кардани пайванд', revoked: 'Пайванд бекор шуд', confirm: 'Экранҳое, ки бо пайванди кӯҳна кушода шудаанд, навбатро дигар нишон намедиҳанд.',
      },
    },
  },
  en: {
    queue: {
      title: 'Live queue', subtitle: 'Tickets of arrived patients and calls to the room', callTo: 'Call to', chairFromVisit: 'Chair of the visit',
      stale: 'The server cannot be reached: showing the last data received.', empty: 'Nobody in the queue today', emptyHint: 'A ticket appears when a patient is marked as arrived.', columnEmpty: 'Empty',
      columns: { Waiting: 'Waiting', Called: 'Called', InService: 'In service', Done: 'Done today' },
      skipped: 'Skipped', promised: 'Booked for', waited: 'Waiting', expected: 'Expected start', startedAt: 'Started', finishedAt: 'Finished', place: 'Room',
      minutes: '{{n}} min', calls: 'calls: {{n}}',
      warning: { delayed: 'Delayed {{n}} min', late: 'Very late {{n}} min' },
      actions: { call: 'Call', recall: 'Call again', skip: 'Skip', return: 'Return to queue', start: 'Start visit', finish: 'Finish' },
      codes: { notToday: "Only today's visits can be checked in.", closed: 'This visit is already closed.', changed: 'The ticket has changed. Refresh the queue.', noChair: 'Chair not found.' },
      sound: { enable: 'Turn sound on', disable: 'Turn sound off', volume: 'Volume', test: 'Test sound' },
      attention: { on: 'Notification sound is on', off: 'Notification sound is off' },
      board: { heading: 'Queue', unavailable: 'This screen is not available. The link may have been revoked.', offline: 'The server cannot be reached.', offlineSince: 'Offline. Data as of {{time}}.', noneCalled: 'Please wait to be called', noneWaiting: 'Nobody is waiting', about: 'about {{n}} min', theme: 'Light or dark theme', fullscreen: 'Full screen', exitFullscreen: 'Exit full screen' },
      settings: {
        title: 'Queue screen', hint: 'A screen for the waiting room. It shows ticket numbers and rooms only, never names.', screenTitle: 'Screen title', languages: 'Announcement languages (in the order ticked)', showWait: 'Show the estimated wait', soundDefault: 'Screen sound is on by default', save: 'Save', saved: 'Screen settings saved',
        link: 'Screen link', linkIssued: 'The current link was created on {{date}}.', noLink: 'No link yet.', once: 'The link is shown only once. Save or open it now.', copy: 'Copy', copied: 'Link copied', copyFailed: 'Could not copy', open: 'Open the screen', create: 'Create link', replace: 'Replace link', revoke: 'Revoke link', revoked: 'Link revoked', confirm: 'Screens opened with the old link will stop showing the queue.',
      },
    },
  },
} satisfies Messages
