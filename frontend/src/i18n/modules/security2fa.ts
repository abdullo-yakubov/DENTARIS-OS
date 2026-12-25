import type { Messages } from '@/i18n'

export const messages = {
  ru: {
    security2fa: {
      qr: { label: 'QR-код для приложения-аутентификатора', hint: 'Отсканируйте код приложением-аутентификатором или введите ключ вручную. Код строится в вашем браузере и никуда не отправляется.' },
      gate: { enforced: 'Ваша роль требует двухфакторной защиты. Настройте её, чтобы продолжить работу.', grace: 'Настройте двухфакторную защиту до {{date}}, иначе доступ к разделам будет закрыт.', setUp: 'Настроить защиту' },
      policy: {
        title: 'Обязательная двухфакторная защита', hint: 'Выберите роли, которым нужен второй фактор. Пока ничего не выбрано, требование выключено.',
        roles: 'Роли', grace: 'Льготный период, дней', graceHint: 'От 0 до 90. Отсчитывается от включения требования или от создания учётной записи.',
        selfWarning: 'У вас самих не настроена двухфакторная защита. Если ваша роль в списке, после льготного периода вы тоже потеряете доступ к разделам.',
        without_one: '{{count}} сотрудник из выбранных ролей ещё без защиты.', without_few: '{{count}} сотрудника из выбранных ролей ещё без защиты.', without_many: '{{count}} сотрудников из выбранных ролей ещё без защиты.',
        saved: 'Требование сохранено',
      },
      users: {
        column: '2FA', reset: 'Сбросить 2FA', title: 'Сброс двухфакторной защиты', description: 'Защита сотрудника «{{name}}» будет отключена, а открытые сеансы завершены.',
        reason: 'Причина сброса', password: 'Ваш пароль', done: 'Двухфакторная защита сброшена',
      },
    },
  },
  tg: {
    security2fa: {
      qr: { label: 'QR-рамз барои барномаи тасдиқкунанда', hint: 'Рамзро бо барномаи тасдиқкунанда скан кунед ё калидро дастӣ ворид намоед. Рамз дар браузери шумо сохта мешавад ва ба ҷое фиристода намешавад.' },
      gate: { enforced: 'Нақши шумо ҳифзи дуқабатаро талаб мекунад. Барои идомаи кор онро танзим кунед.', grace: 'Ҳифзи дуқабатаро то {{date}} танзим кунед, вагарна дастрасӣ ба бахшҳо баста мешавад.', setUp: 'Танзими ҳифз' },
      policy: {
        title: 'Ҳифзи дуқабатаи ҳатмӣ', hint: 'Нақшҳоеро интихоб кунед, ки омили дуюм лозим доранд. То чизе интихоб нашавад, талабот хомӯш аст.',
        roles: 'Нақшҳо', grace: 'Мӯҳлати имтиёзнок, рӯз', graceHint: 'Аз 0 то 90. Аз фаъол кардани талабот ё сохтани ҳисоб шумор мешавад.',
        selfWarning: 'Ҳифзи дуқабатаи худи шумо танзим нашудааст. Агар нақши шумо дар рӯйхат бошад, пас аз мӯҳлат шумо низ дастрасиро аз даст медиҳед.',
        without_one: '{{count}} корманд аз нақшҳои интихобшуда ҳанӯз бе ҳифз аст.', without_other: '{{count}} корманд аз нақшҳои интихобшуда ҳанӯз бе ҳифз ҳастанд.',
        saved: 'Талабот нигоҳ дошта шуд',
      },
      users: {
        column: '2FA', reset: 'Бекор кардани 2FA', title: 'Бекор кардани ҳифзи дуқабата', description: 'Ҳифзи корманд «{{name}}» хомӯш ва ҷаласаҳои кушодааш қатъ мешаванд.',
        reason: 'Сабаб', password: 'Пароли шумо', done: 'Ҳифзи дуқабата бекор карда шуд',
      },
    },
  },
  en: {
    security2fa: {
      qr: { label: 'QR code for the authenticator app', hint: 'Scan the code with an authenticator app or enter the key by hand. The code is drawn in your browser and sent nowhere.' },
      gate: { enforced: 'Your role requires two-factor protection. Set it up to continue working.', grace: 'Set up two-factor protection before {{date}}, or access to the sections will be closed.', setUp: 'Set up protection' },
      policy: {
        title: 'Required two-factor protection', hint: 'Choose the roles that must use a second factor. While nothing is selected, the requirement is off.',
        roles: 'Roles', grace: 'Grace period, days', graceHint: 'From 0 to 90. Counted from when the requirement starts or the account is created.',
        selfWarning: 'Your own account has no two-factor protection. If your role is selected, you will also lose access to the sections after the grace period.',
        without_one: '{{count}} person in the selected roles has no protection yet.', without_other: '{{count}} people in the selected roles have no protection yet.',
        saved: 'Requirement saved',
      },
      users: {
        column: '2FA', reset: 'Reset 2FA', title: 'Reset two-factor protection', description: 'Protection of {{name}} will be turned off and their open sessions ended.',
        reason: 'Reason for the reset', password: 'Your password', done: 'Two-factor protection has been reset',
      },
    },
  },
} satisfies Messages
