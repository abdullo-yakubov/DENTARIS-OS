import { forwardRef, useState, type InputHTMLAttributes, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, Eye, EyeOff } from '@/components/icons'
import { Input } from '@/components/ui/primitives'

/** Password field with a show/hide switch and a Caps Lock warning. */
export const PasswordInput = forwardRef<HTMLInputElement, Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>>(({ id, onKeyDown, onKeyUp, onBlur, ...props }, ref) => {
  const { t } = useTranslation()
  const [visible, setVisible] = useState(false)
  const [caps, setCaps] = useState(false)
  // Autofill can raise key events without modifier state, hence the optional call.
  const readCaps = (e: KeyboardEvent<HTMLInputElement>) => setCaps(e.getModifierState?.('CapsLock') ?? false)
  return (
    <div>
      <div className="relative">
        <Input {...props} ref={ref} id={id} type={visible ? 'text' : 'password'} autoCapitalize="none" spellCheck={false} className="h-12 pr-12 text-base sm:text-sm"
          onKeyDown={(e) => { readCaps(e); onKeyDown?.(e) }}
          onKeyUp={(e) => { readCaps(e); onKeyUp?.(e) }}
          onBlur={(e) => { setCaps(false); onBlur?.(e) }} />
        <button type="button" aria-label={t(visible ? 'auth.hidePassword' : 'auth.showPassword')} title={t(visible ? 'auth.hidePassword' : 'auth.showPassword')} aria-controls={id}
          className="absolute right-0.5 top-0.5 grid h-11 w-11 place-items-center rounded-lg text-muted hover:text-fg" onClick={() => setVisible((v) => !v)}>
          {visible ? <EyeOff size={20} /> : <Eye size={20} />}
        </button>
      </div>
      <p role="status" className="flex items-center gap-1.5 text-xs font-medium text-warning [&:not(:empty)]:mt-1.5">
        {caps ? <><AlertTriangle size={14} />{t('auth.capsLock')}</> : null}
      </p>
    </div>
  )
})
PasswordInput.displayName = 'PasswordInput'
