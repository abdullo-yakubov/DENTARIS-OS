import type { Messages } from '@/i18n'

export const messages = {
  ru: { shell: { day: 'Рабочий день', resources: 'Деньги и ресурсы', control: 'Управление', profile: 'Мой профиль', waiting: 'ждут внимания', bookingCard: { title: 'Онлайн-запись', text: 'Страница записи для пациентов и её настройки.', open: 'Открыть настройки записи' } } },
  tg: { shell: { day: 'Рӯзи корӣ', resources: 'Маблағ ва захираҳо', control: 'Идоракунӣ', profile: 'Профили ман', waiting: 'мунтазири баррасӣ', bookingCard: { title: 'Сабти онлайн', text: 'Саҳифаи сабт барои беморон ва танзимоти он.', open: 'Кушодани танзимоти сабт' } } },
  en: { shell: { day: 'Working day', resources: 'Money and resources', control: 'Management', profile: 'My profile', waiting: 'waiting for attention', bookingCard: { title: 'Online booking', text: 'The booking page for patients and its settings.', open: 'Open booking settings' } } },
} satisfies Messages
