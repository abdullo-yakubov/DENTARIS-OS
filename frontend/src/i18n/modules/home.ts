import type { Messages } from '@/i18n'

export const messages = {
  ru: {
    home: {
      greeting: { morning: 'Доброе утро, {{name}}', day: 'Добрый день, {{name}}', evening: 'Добрый вечер, {{name}}', night: 'Доброй ночи, {{name}}' },
      workday: 'Рабочий день {{from}}–{{to}} (дуга на циферблате)', clinicZone: 'Часовой пояс клиники: {{zone}}', deviceZone: 'Время этого устройства',
      today: 'Сегодня', tomorrow: 'Завтра', minutes: '{{count}} мин', noAccess: 'Нет доступа', noAccessHint: 'Для этого блока нужны дополнительные права.',
      utilization: 'Загрузка дня', utilizationHint: 'Занято {{booked}} мин из {{capacity}} (рабочие часы × активные врачи). Отмены и неявки не считаются.',
      dayCounts: 'Визитов: {{total}}, завершено: {{completed}}', noCapacity: 'Загрузку посчитать не из чего', noCapacityHint: 'Проверьте рабочие часы и наличие активных врачей.',
      waiting: 'Ждут сейчас', nobodyWaiting: 'Никто не ждёт', waitingSummary: 'Ожидают: {{total}}. Дольше всех — {{minutes}} мин.',
      inProgress: 'На приёме', nobodyInProgress: 'Сейчас никого нет на приёме', next: 'Следующие визиты', myNext: 'Мои следующие визиты',
      dentistLoad: 'Загрузка врачей сегодня', dentistLoadHint: 'Занятые минуты врача ÷ его рабочие минуты за день.', loadMinutes: '{{booked}} из {{capacity}} мин', noDentists: 'Нет врачей',
      figures: 'Показатели', nothingNow: 'Сейчас никто не ждёт и никого нет на приёме', openSchedule: 'Открыть расписание', weekEmpty: 'На ближайшие 7 дней визитов нет', patientsHint: 'Без архивных карточек', completedHint: 'Сегодняшние визиты со статусом «Завершён»', debtHint: 'Неоплаченный остаток по счетам.', visitsHint: 'Без отмен и неявок',
      attention: {
        title: 'Требует внимания', caption: 'Ожидание от {{minutes}} мин, неподтверждённые визиты на {{hours}} ч, запасы к заказу, лист ожидания.',
        longWait: 'Долго ждёт', unconfirmed: 'Не подтверждён', waitlist: 'Лист ожидания', waitlistCount: 'Ждут свободное время: {{total}}',
        stock: { out: 'Закончилось', order_now: 'Заказать сейчас', order_soon: 'Заказать скоро' }, daysLeft: 'Хватит на {{days}} дн.', order: 'заказать {{quantity}} {{unit}}',
        call: 'Позвонить: {{name}}', clear: 'Срочных дел нет', clearHint: 'Новые пункты появятся здесь сами.', notChecked: 'Не удалось проверить: {{source}}',
        more: 'Показать ещё {{total}}', less: 'Свернуть',
      },
      source: { visits: 'ожидающие пациенты', reminders: 'подтверждения визитов', stock: 'склад', waitlist: 'лист ожидания' },
    },
  },
  tg: {
    home: {
      greeting: { morning: 'Субҳ ба хайр, {{name}}', day: 'Рӯз ба хайр, {{name}}', evening: 'Шом ба хайр, {{name}}', night: 'Шаб ба хайр, {{name}}' },
      workday: 'Рӯзи корӣ {{from}}–{{to}} (камон дар саҳифаи соат)', clinicZone: 'Минтақаи вақти клиника: {{zone}}', deviceZone: 'Вақти ҳамин дастгоҳ',
      today: 'Имрӯз', tomorrow: 'Пагоҳ', minutes: '{{count}} дақ', noAccess: 'Дастрасӣ нест', noAccessHint: 'Барои ин қисм ҳуқуқҳои иловагӣ лозиманд.',
      utilization: 'Бандии рӯз', utilizationHint: '{{booked}} дақиқа аз {{capacity}} банд аст (соатҳои корӣ × духтурони фаъол). Бекоршуда ва наомадаҳо ҳисоб намешаванд.',
      dayCounts: 'Ташрифҳо: {{total}}, анҷомёфта: {{completed}}', noCapacity: 'Барои ҳисоби бандӣ маълумот нест', noCapacityHint: 'Соатҳои корӣ ва духтурони фаъолро санҷед.',
      waiting: 'Ҳоло интизоранд', nobodyWaiting: 'Касе интизор нест', waitingSummary: 'Интизоранд: {{total}}. Аз ҳама дароз — {{minutes}} дақ.',
      inProgress: 'Дар қабул', nobodyInProgress: 'Ҳоло касе дар қабул нест', next: 'Ташрифҳои навбатӣ', myNext: 'Ташрифҳои навбатии ман',
      dentistLoad: 'Бандии духтурон имрӯз', dentistLoadHint: 'Дақиқаҳои банди духтур ÷ дақиқаҳои кории ӯ дар рӯз.', loadMinutes: '{{booked}} аз {{capacity}} дақ', noDentists: 'Духтур нест',
      figures: 'Нишондиҳандаҳо', nothingNow: 'Ҳоло касе интизор нест ва касе дар қабул нест', openSchedule: 'Кушодани ҷадвал', weekEmpty: 'Дар 7 рӯзи оянда ташриф нест', patientsHint: 'Бе кортҳои бойгонӣ', completedHint: 'Ташрифҳои имрӯза бо ҳолати «Анҷом ёфт»', debtHint: 'Бақияи пардохтнашуда аз рӯи ҳисобномаҳо.', visitsHint: 'Бе бекоршуда ва наомадаҳо',
      attention: {
        title: 'Диққат талаб мекунад', caption: 'Интизорӣ аз {{minutes}} дақ, ташрифҳои тасдиқнашудаи {{hours}} соати оянда, захира барои фармоиш, рӯйхати интизорӣ.',
        longWait: 'Дер интизор аст', unconfirmed: 'Тасдиқ нашудааст', waitlist: 'Рӯйхати интизорӣ', waitlistCount: 'Вақти холиро интизоранд: {{total}}',
        stock: { out: 'Тамом шуд', order_now: 'Ҳозир фармоиш диҳед', order_soon: 'Ба зудӣ фармоиш диҳед' }, daysLeft: 'Барои {{days}} рӯз мерасад', order: 'фармоиш: {{quantity}} {{unit}}',
        call: 'Занг задан: {{name}}', clear: 'Кори таъҷилӣ нест', clearHint: 'Бандҳои нав худашон дар ин ҷо пайдо мешаванд.', notChecked: 'Санҷида нашуд: {{source}}',
        more: 'Боз {{total}}-тоашро нишон додан', less: 'Пӯшидан',
      },
      source: { visits: 'беморони интизор', reminders: 'тасдиқи ташрифҳо', stock: 'анбор', waitlist: 'рӯйхати интизорӣ' },
    },
  },
  en: {
    home: {
      greeting: { morning: 'Good morning, {{name}}', day: 'Good afternoon, {{name}}', evening: 'Good evening, {{name}}', night: 'Good night, {{name}}' },
      workday: 'Working day {{from}}–{{to}} (arc on the dial)', clinicZone: 'Clinic time zone: {{zone}}', deviceZone: 'Time of this device',
      today: 'Today', tomorrow: 'Tomorrow', minutes: '{{count}} min', noAccess: 'No access', noAccessHint: 'This block needs additional permissions.',
      utilization: 'Day utilisation', utilizationHint: '{{booked}} of {{capacity}} minutes booked (working hours × active dentists). Cancelled and no-show visits are not counted.',
      dayCounts: 'Visits: {{total}}, completed: {{completed}}', noCapacity: 'Nothing to compute utilisation from', noCapacityHint: 'Check the working hours and that there are active dentists.',
      waiting: 'Waiting now', nobodyWaiting: 'Nobody is waiting', waitingSummary: 'Waiting: {{total}}. Longest: {{minutes}} min.',
      inProgress: 'In progress', nobodyInProgress: 'Nobody is being treated right now', next: 'Next visits', myNext: 'My next visits',
      dentistLoad: 'Load per dentist today', dentistLoadHint: "A dentist's booked minutes ÷ their working minutes of the day.", loadMinutes: '{{booked}} of {{capacity}} min', noDentists: 'No dentists',
      figures: 'Figures', nothingNow: 'Nobody is waiting or being treated right now', openSchedule: 'Open schedule', weekEmpty: 'No visits in the next 7 days', patientsHint: 'Archived cards excluded', completedHint: "Today's visits with the status Completed", debtHint: 'Unpaid balance of invoices.', visitsHint: 'Cancelled and no-show visits excluded',
      attention: {
        title: 'Needs attention', caption: 'Waits from {{minutes}} min, unconfirmed visits in the next {{hours}} h, stock to order, waitlist.',
        longWait: 'Long wait', unconfirmed: 'Not confirmed', waitlist: 'Waitlist', waitlistCount: 'Waiting for a free time: {{total}}',
        stock: { out: 'Out of stock', order_now: 'Order now', order_soon: 'Order soon' }, daysLeft: '{{days}} days left', order: 'order {{quantity}} {{unit}}',
        call: 'Call {{name}}', clear: 'Nothing urgent', clearHint: 'New items appear here by themselves.', notChecked: 'Could not check: {{source}}',
        more: 'Show {{total}} more', less: 'Show less',
      },
      source: { visits: 'waiting patients', reminders: 'visit confirmations', stock: 'inventory', waitlist: 'waitlist' },
    },
  },
} satisfies Messages
