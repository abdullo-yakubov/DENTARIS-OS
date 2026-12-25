import type { Messages } from '@/i18n'

export const messages = {
  ru: {
    patientCard: {
      sections: 'Разделы карточки',
      tabs: { overview: 'Обзор', teeth: 'Зубы и лечение', records: 'Записи и файлы', specialty: 'Спец. карты', documents: 'Документы', finance: 'Счета' },
      age_one: '{{count}} год', age_few: '{{count}} года', age_many: '{{count}} лет', age_other: '{{count}} года',
      alerts: { title: 'Аллергии и противопоказания', none: 'Аллергии и противопоказания не записаны', loading: 'Проверяем аллергии и противопоказания…', failed: 'Не удалось проверить аллергии и противопоказания' },
    },
  },
  tg: {
    patientCard: {
      sections: 'Қисмҳои корти бемор',
      tabs: { overview: 'Шарҳ', teeth: 'Дандон ва табобат', records: 'Сабт ва файлҳо', specialty: 'Кортҳои тахассусӣ', documents: 'Ҳуҷҷатҳо', finance: 'Ҳисобномаҳо' },
      age_one: '{{count}} сола', age_other: '{{count}} сола',
      alerts: { title: 'Аллергия ва зиддинишондодҳо', none: 'Аллергия ва зиддинишондод сабт нашудааст', loading: 'Аллергия ва зиддинишондодҳо санҷида мешаванд…', failed: 'Аллергия ва зиддинишондодҳоро санҷида натавонистем' },
    },
  },
  en: {
    patientCard: {
      sections: 'Patient card sections',
      tabs: { overview: 'Overview', teeth: 'Teeth and treatment', records: 'Records and files', specialty: 'Specialty charts', documents: 'Documents', finance: 'Invoices' },
      age_one: '{{count}} year old', age_other: '{{count}} years old',
      alerts: { title: 'Allergies and contraindications', none: 'No allergies or contraindications recorded', loading: 'Checking allergies and contraindications…', failed: 'Could not check allergies and contraindications' },
    },
  },
} satisfies Messages
