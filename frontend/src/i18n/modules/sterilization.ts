import type { Messages } from '@/i18n'

export const messages = {
  ru: {
    sterilization: {
      visitTitle: 'Стерильные наборы визита', add: 'Привязать цикл', cycle: 'Цикл стерилизации', choose: 'Выберите цикл', noCycles: 'Нет годных циклов для этого визита', empty: 'Циклы к визиту не привязаны',
      recordedBy: 'Привязал: {{name}}, {{at}}', cancelledBy: 'Отменил: {{name}}, {{at}}. Причина: {{reason}}', cancelLink: 'Отменить привязку', reason: 'Причина', confirm: 'Подтвердить',
      failedWarning: 'Цикл признан неудачным — проверьте пациента', label: 'Метка упаковки', expires: 'Стерильно до {{date}}', visits: 'Визитов: {{n}}', recalled: 'Отозван', recall: 'Признать неудачным',
      recallHint: 'Запись о цикле не меняется: добавляется отдельная отметка об отзыве. Отменить её нельзя.', recallTitle: 'Отзыв цикла {{batch}}', who: 'Кто подвергся', exposureTitle: 'Использование цикла {{batch}}',
      noExposure: 'Этот цикл не привязан ни к одному визиту', namesHidden: 'Имена пациентов скрыты: нет права на просмотр пациентов', alert: 'Неудачные циклы использовались у пациентов', alertRow: '{{label}}: визитов {{n}} — {{reason}}', actions: 'Действия', openCard: 'Открыть карту', patientNumber: 'Карта № {{n}}',
      codes: { visit_inactive: 'Визит отменён или пациент не пришёл — привязать цикл нельзя.', cycle_failed: 'Цикл неудачный, использовать его нельзя.', cycle_after_visit: 'Цикл выполнен позже визита.', cycle_expired: 'Срок стерильности истёк.', already_linked: 'Этот цикл уже привязан к визиту.', already_cancelled: 'Привязка уже отменена.', already_failed: 'Цикл уже признан неудачным.' },
    },
  },
  tg: {
    sterilization: {
      visitTitle: 'Маҷмӯаҳои стерилии боздид', add: 'Пайваст кардани давра', cycle: 'Давраи стерилизатсия', choose: 'Давраро интихоб кунед', noCycles: 'Барои ин боздид давраи корбурдшаванда нест', empty: 'Ба боздид ягон давра пайваст нашудааст',
      recordedBy: 'Пайваст кард: {{name}}, {{at}}', cancelledBy: 'Бекор кард: {{name}}, {{at}}. Сабаб: {{reason}}', cancelLink: 'Бекор кардани пайваст', reason: 'Сабаб', confirm: 'Тасдиқ',
      failedWarning: 'Давра номуваффақ эътироф шуд — беморро санҷед', label: 'Тамғаи баста', expires: 'То {{date}} стерил аст', visits: 'Боздидҳо: {{n}}', recalled: 'Бозхонда шуд', recall: 'Номуваффақ эътироф кардан',
      recallHint: 'Сабти давра тағйир намеёбад: қайди алоҳидаи бозхонӣ илова мешавад. Онро бекор кардан мумкин нест.', recallTitle: 'Бозхонии давраи {{batch}}', who: 'Дар кӣ истифода шуд', exposureTitle: 'Истифодаи давраи {{batch}}',
      noExposure: 'Ин давра ба ягон боздид пайваст нашудааст', namesHidden: 'Номи беморон пинҳон аст: ҳуқуқи дидани беморон нест', alert: 'Давраҳои номуваффақ дар беморон истифода шудаанд', alertRow: '{{label}}: боздидҳо {{n}} — {{reason}}', actions: 'Амалҳо', openCard: 'Кушодани корт', patientNumber: 'Корт № {{n}}',
      codes: { visit_inactive: 'Боздид бекор шуд ё бемор наомад — давраро пайваст кардан мумкин нест.', cycle_failed: 'Давра номуваффақ аст, онро истифода бурдан мумкин нест.', cycle_after_visit: 'Давра баъд аз боздид иҷро шудааст.', cycle_expired: 'Мӯҳлати стерилӣ гузаштааст.', already_linked: 'Ин давра аллакай ба боздид пайваст аст.', already_cancelled: 'Пайваст аллакай бекор шудааст.', already_failed: 'Давра аллакай номуваффақ эътироф шудааст.' },
    },
  },
  en: {
    sterilization: {
      visitTitle: 'Sterile packs used at this visit', add: 'Link a cycle', cycle: 'Sterilisation cycle', choose: 'Choose a cycle', noCycles: 'No usable cycle for this visit', empty: 'No cycles linked to this visit',
      recordedBy: 'Linked by {{name}}, {{at}}', cancelledBy: 'Cancelled by {{name}}, {{at}}. Reason: {{reason}}', cancelLink: 'Cancel link', reason: 'Reason', confirm: 'Confirm',
      failedWarning: 'This cycle failed — check the patient', label: 'Pack label', expires: 'Sterile until {{date}}', visits: 'Visits: {{n}}', recalled: 'Recalled', recall: 'Mark as failed',
      recallHint: 'The cycle record stays as it is: a separate recall entry is added. It cannot be undone.', recallTitle: 'Recall cycle {{batch}}', who: 'Who was exposed', exposureTitle: 'Where cycle {{batch}} was used',
      noExposure: 'This cycle is not linked to any visit', namesHidden: 'Patient names are hidden: you may not view patients', alert: 'Failed cycles were used on patients', alertRow: '{{label}}: visits {{n}} — {{reason}}', actions: 'Actions', openCard: 'Open card', patientNumber: 'Record No. {{n}}',
      codes: { visit_inactive: 'The visit is cancelled or missed, so a cycle cannot be linked.', cycle_failed: 'The cycle failed and must not be used.', cycle_after_visit: 'The cycle ran after the visit.', cycle_expired: 'The sterile shelf life has passed.', already_linked: 'This cycle is already linked to the visit.', already_cancelled: 'The link is already cancelled.', already_failed: 'The cycle is already marked as failed.' },
    },
  },
} satisfies Messages
