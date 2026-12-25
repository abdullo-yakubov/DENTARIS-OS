import type { Messages } from '@/i18n'

export const messages = {
  ru: {
    assistant: {
      title: 'ИИ-помощник', privacy: 'Текст обрабатывается локальной моделью {{model}}. Результат — только черновик: сам по себе он не сохраняется.',
      task: 'Что сделать с текстом', tasks: { structure: 'Разложить заметки по разделам', rephrase: 'Переформулировать', summarize: 'Кратко пересказать' },
      run: 'Подготовить черновик', cancel: 'Остановить', working: 'Модель готовит черновик…', inserted: 'Черновик вставлен в поле. Проверьте текст и сохраните его сами.',
      draftLabel: 'Черновик ИИ — проверьте перед использованием', original: 'Ваш текст', draft: 'Предложение модели',
      stale: 'Текст в поле изменился после запроса. Вставка заменит его целиком.', insert: 'Вставить вместо текста', discard: 'Отклонить',
      errors: {
        timeout: 'Модель не ответила вовремя. Попробуйте более короткий текст.', cancelled: 'Запрос остановлен.', unavailable: 'Локальная модель недоступна. Проверьте, что она запущена.',
        disabled: 'ИИ-помощник выключен.', input: 'Текст пустой или слишком длинный.', busy: 'Слишком много запросов. Подождите минуту.', forbidden: 'Нет прав на ИИ-помощника.', failed: 'Не удалось получить черновик.',
      },
    },
    dictation: {
      start: 'Диктовать', stop: 'Остановить запись', recording: 'Идёт запись', language: 'Язык диктовки', install: 'Загрузить языковой пакет',
      why: {
        unsupported: 'Диктовка недоступна: этот браузер не умеет распознавать речь на устройстве, а отправлять звук в облако нельзя.',
        unavailable: 'Распознавание этого языка на устройстве недоступно. В облако звук не отправляется.',
        downloadable: 'Для диктовки на устройстве нужен языковой пакет браузера.', downloading: 'Языковой пакет загружается. Попробуйте позже.',
      },
      errors: { microphone: 'Нет доступа к микрофону.', silence: 'Речь не услышана.', language: 'Не удалось подготовить распознавание на устройстве.', failed: 'Диктовка прервана из-за ошибки.' },
    },
  },
  tg: {
    assistant: {
      title: 'Ёрдамчии зеҳни сунъӣ', privacy: 'Матнро модели маҳаллии {{model}} коркард мекунад. Натиҷа танҳо сиёҳнавис аст: худ ба худ нигоҳ дошта намешавад.',
      task: 'Бо матн чӣ кор кунем', tasks: { structure: 'Қайдҳоро ба бахшҳо ҷудо кардан', rephrase: 'Аз нав ифода кардан', summarize: 'Мухтасар баён кардан' },
      run: 'Тайёр кардани сиёҳнавис', cancel: 'Қатъ кардан', working: 'Модел сиёҳнавис тайёр мекунад…', inserted: 'Сиёҳнавис ба майдон гузошта шуд. Матнро санҷед ва худатон нигоҳ доред.',
      draftLabel: 'Сиёҳнависи зеҳни сунъӣ — пеш аз истифода санҷед', original: 'Матни шумо', draft: 'Пешниҳоди модел',
      stale: 'Матни майдон пас аз дархост тағйир ёфт. Гузоштан онро пурра иваз мекунад.', insert: 'Ба ҷои матн гузоштан', discard: 'Рад кардан',
      errors: {
        timeout: 'Модел сари вақт ҷавоб надод. Матни кӯтоҳтарро санҷед.', cancelled: 'Дархост қатъ шуд.', unavailable: 'Модели маҳаллӣ дастрас нест. Санҷед, ки он кор мекунад.',
        disabled: 'Ёрдамчӣ хомӯш аст.', input: 'Матн холӣ ё аз ҳад дароз аст.', busy: 'Дархостҳо аз ҳад зиёданд. Як дақиқа интизор шавед.', forbidden: 'Ҳуқуқи истифодаи ёрдамчӣ надоред.', failed: 'Сиёҳнавис гирифта нашуд.',
      },
    },
    dictation: {
      start: 'Диктовка', stop: 'Қатъи сабт', recording: 'Сабт шуда истодааст', language: 'Забони диктовка', install: 'Боргирии бастаи забон',
      why: {
        unsupported: 'Диктовка дастрас нест: ин браузер нутқро дар дастгоҳ шинохта наметавонад, фиристодани садо ба абр бошад мумкин нест.',
        unavailable: 'Шинохти ин забон дар дастгоҳ дастрас нест. Садо ба абр фиристода намешавад.',
        downloadable: 'Барои диктовка дар дастгоҳ бастаи забонии браузер лозим аст.', downloading: 'Бастаи забон боргирӣ шуда истодааст. Дертар санҷед.',
      },
      errors: { microphone: 'Дастрасӣ ба микрофон нест.', silence: 'Нутқ шунида нашуд.', language: 'Шинохтро дар дастгоҳ омода кардан муяссар нашуд.', failed: 'Диктовка бо сабаби хато қатъ шуд.' },
    },
  },
  en: {
    assistant: {
      title: 'AI assistant', privacy: 'The text is processed by the local model {{model}}. The result is only a draft: it is never saved by itself.',
      task: 'What to do with the text', tasks: { structure: 'Arrange notes into sections', rephrase: 'Rephrase', summarize: 'Summarise' },
      run: 'Prepare a draft', cancel: 'Stop', working: 'The model is preparing a draft…', inserted: 'The draft was put into the field. Check the text and save it yourself.',
      draftLabel: 'AI draft — check before use', original: 'Your text', draft: 'Model suggestion',
      stale: 'The field changed after the request. Inserting will replace all of it.', insert: 'Replace text with draft', discard: 'Discard',
      errors: {
        timeout: 'The model did not answer in time. Try a shorter text.', cancelled: 'The request was stopped.', unavailable: 'The local model is unavailable. Check that it is running.',
        disabled: 'The assistant is turned off.', input: 'The text is empty or too long.', busy: 'Too many requests. Wait a minute.', forbidden: 'You may not use the assistant.', failed: 'Could not get a draft.',
      },
    },
    dictation: {
      start: 'Dictate', stop: 'Stop recording', recording: 'Recording', language: 'Dictation language', install: 'Download language pack',
      why: {
        unsupported: 'Dictation is unavailable: this browser cannot recognise speech on the device, and audio must not be sent to a cloud.',
        unavailable: 'On-device recognition of this language is unavailable. Audio is not sent to a cloud.',
        downloadable: 'Dictation on the device needs a browser language pack.', downloading: 'The language pack is downloading. Try again later.',
      },
      errors: { microphone: 'No access to the microphone.', silence: 'No speech was heard.', language: 'Could not prepare on-device recognition.', failed: 'Dictation stopped because of an error.' },
    },
  },
} satisfies Messages
