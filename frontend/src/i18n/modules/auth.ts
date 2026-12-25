import type { Messages } from '@/i18n'

export const messages = {
  ru: { auth: { signInHint: 'Введите почту и пароль вашей учётной записи.', showPassword: 'Показать символы', hidePassword: 'Скрыть символы', capsLock: 'Включён Caps Lock', steps: 'Шаги настройки' } },
  tg: { auth: { signInHint: 'Почта ва рамзи ҳисоби худро ворид кунед.', showPassword: 'Нишон додани аломатҳо', hidePassword: 'Пинҳон кардани аломатҳо', capsLock: 'Caps Lock фаъол аст', steps: 'Марҳилаҳои танзим' } },
  en: { auth: { signInHint: 'Enter the email and password of your account.', showPassword: 'Show characters', hidePassword: 'Hide characters', capsLock: 'Caps Lock is on', steps: 'Setup steps' } },
} satisfies Messages
