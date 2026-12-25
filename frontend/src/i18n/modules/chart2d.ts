import type { Messages } from '@/i18n'

export const messages = {
  ru: {
    chart2d: {
      quadrant: 'Квадрант {{number}}', patientRight: 'справа у пациента', patientLeft: 'слева у пациента', midline: 'Средняя линия разделяет правую и левую стороны пациента.',
      showAll: 'Показать все', resolved: 'закрыто', diagramOf: 'Поверхности зуба {{tooth}}', hint: 'Выберите зуб, чтобы увидеть записи и поверхности. Стрелки переключают зубы.',
      incisal: 'Режущий край', planned: 'запланировано',
      byCode: 'Рисунок на зубе появляется только при точном коде (не утверждено стоматологом, UNVALIDATED): {{list}}. Пунктир — запланировано. Остальные коды отмечаются только типом записи.',
      conditions: { caries: 'Кариес', filling: 'Пломба', crown: 'Коронка', implant: 'Имплантат', rootCanal: 'Пломбирование каналов', missing: 'Зуб отсутствует', extraction: 'Удаление' },
      codes: { caries: 'кариес — caries, K02', filling: 'пломба — filling', crown: 'коронка — crown', implant: 'имплантат — implant', rootCanal: 'каналы — rct, endo', missing: 'отсутствует — missing', extraction: 'удаление — extraction' },
    },
  },
  tg: {
    chart2d: {
      quadrant: 'Квадранти {{number}}', patientRight: 'тарафи рости бемор', patientLeft: 'тарафи чапи бемор', midline: 'Хати миёна тарафи рост ва чапи беморро ҷудо мекунад.',
      showAll: 'Ҳамаро нишон диҳед', resolved: 'пӯшида', diagramOf: 'Сатҳҳои дандони {{tooth}}', hint: 'Барои дидани сабтҳо ва сатҳҳо дандонро интихоб кунед. Бо тирчаҳо аз дандон ба дандон гузаред.',
      incisal: 'Канори буранда', planned: 'ба нақша гирифташуда',
      byCode: 'Расм дар дандон танҳо ҳангоми коди дақиқ пайдо мешавад (стоматолог тасдиқ накардааст, UNVALIDATED): {{list}}. Хати канда — ба нақша гирифташуда. Кодҳои дигар танҳо бо навъи сабт қайд мешаванд.',
      conditions: { caries: 'Кариес', filling: 'Пломба', crown: 'Тоҷи дандон', implant: 'Имплант', rootCanal: 'Пур кардани каналҳо', missing: 'Дандон нест', extraction: 'Кашидани дандон' },
      codes: { caries: 'кариес — caries, K02', filling: 'пломба — filling', crown: 'тоҷ — crown', implant: 'имплант — implant', rootCanal: 'каналҳо — rct, endo', missing: 'дандон нест — missing', extraction: 'кашидан — extraction' },
    },
  },
  en: {
    chart2d: {
      quadrant: 'Quadrant {{number}}', patientRight: "patient's right", patientLeft: "patient's left", midline: "The midline separates the patient's right and left sides.",
      showAll: 'Show all', resolved: 'resolved', diagramOf: 'Surfaces of tooth {{tooth}}', hint: 'Select a tooth to see its entries and surfaces. Arrow keys move between teeth.',
      incisal: 'Incisal edge', planned: 'planned',
      byCode: 'A drawing appears on a tooth only for an exact code (not signed off by a dentist, UNVALIDATED): {{list}}. Dashed means planned. Other codes are marked by entry type only.',
      conditions: { caries: 'Caries', filling: 'Filling', crown: 'Crown', implant: 'Implant', rootCanal: 'Root canal filling', missing: 'Missing tooth', extraction: 'Extraction' },
      codes: { caries: 'caries — caries, K02', filling: 'filling — filling', crown: 'crown — crown', implant: 'implant — implant', rootCanal: 'root canal — rct, endo', missing: 'missing — missing', extraction: 'extraction — extraction' },
    },
  },
} satisfies Messages
