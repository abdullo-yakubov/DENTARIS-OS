import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, useParams } from 'react-router-dom'
import { ArrowLeft, CalendarDays, LayoutDashboard, Pencil, Settings, ShieldAlert, ShieldCheck, Stethoscope, Users, type LucideIcon } from '@/components/icons'
import { Badge, Button, Card, ErrorState, Skeleton } from '@/components/ui/primitives'
import { LANGS } from '@/i18n'
import { get } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { errorMessage } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import { cn, initials } from '@/lib/utils'
import { primaryRole, statSpans, type ProfileRole } from './layout'
import { Capabilities, Shortcuts } from './OwnSections'
import { ProfileForm } from './ProfileForm'
import { AVATAR_CLASS, COVER_CLASS, toColor, type Profile } from './types'

const ROLE_ICON: Record<ProfileRole, LucideIcon> = {
  Owner: LayoutDashboard, Administrator: Settings, Dentist: Stethoscope, Manager: Users, Receptionist: CalendarDays,
}
const SPAN_CLASS: Record<number, string> = { 2: 'sm:col-span-2', 3: 'sm:col-span-3', 6: 'sm:col-span-6' }

/** Own profile at /profile, a colleague's at /users/:id. */
export function ProfilePage() {
  const { id } = useParams()
  const { user } = useAuth()
  const { t } = useTranslation()
  const own = !id
  const q = useQuery({ queryKey: ['profile', id ?? 'me'], queryFn: () => get<Profile>(id ? `/api/profile/${id}` : '/api/profile') })

  if (id && id === user?.id) return <Navigate to="/profile" replace />
  return (
    <div>
      {!own && <Button asChild variant="ghost" className="mb-3 h-11"><Link to="/users"><ArrowLeft size={16} /> {t('profile.backToStaff')}</Link></Button>}
      {q.isError ? <Card><ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} /></Card>
        : !q.data ? <div className="space-y-4"><Skeleton className="h-48" /><Skeleton className="h-32" /></div>
          : <ProfileView p={q.data} own={own} />}
    </div>
  )
}

function ProfileView({ p, own }: { p: Profile; own: boolean }) {
  const { t } = useTranslation()
  const { longDate } = useFormat()
  const [editing, setEditing] = useState(false)
  const color = toColor(p.color)
  const role = primaryRole(p.roles)
  const RoleIcon = role ? ROLE_ICON[role] : null
  const notSet = <span className="text-muted">{t('profile.notSet')}</span>
  const language = LANGS.find((l) => l.code === p.language)?.label

  return (
    <div className="space-y-4">
      <Card className="overflow-hidden">
        <div className={cn('relative min-h-28 overflow-hidden bg-gradient-to-br to-surface-2 px-5 pb-12 pt-4', COVER_CLASS[color])}>
          {role && RoleIcon && (
            <>
              <p className="relative max-w-md text-sm font-medium">{t(`profile.focus.${role}`)}</p>
              <span aria-hidden className="pointer-events-none absolute -bottom-4 right-4 opacity-15"><RoleIcon size={112} /></span>
            </>
          )}
        </div>
        <div className="flex flex-wrap items-end gap-4 px-5 pb-5">
          <span aria-hidden className={cn('-mt-10 grid h-20 w-20 shrink-0 place-items-center rounded-full border-4 border-surface text-2xl font-semibold text-white', AVATAR_CLASS[color])}>{initials(p.fullName)}</span>
          <div className="min-w-0 flex-1 basis-48 pt-3">
            <h1 className="break-words text-2xl font-semibold tracking-tight">{p.fullName}</h1>
            {p.jobTitle && <p className="break-words text-sm text-muted">{p.jobTitle}</p>}
            {p.specialization && <p className="mt-1 flex items-center gap-1.5 text-sm font-medium text-brand"><Stethoscope size={16} /> <span className="break-words">{p.specialization}</span></p>}
            <ul aria-label={t('users.role')} className="mt-2 flex flex-wrap gap-1.5">
              {p.roles.map((r) => <li key={r}><Badge tone="brand">{t(`users.roles.${r}`, r)}</Badge></li>)}
            </ul>
          </div>
          {own && <Button className="h-11" onClick={() => setEditing(true)}><Pencil size={16} /> {t('profile.edit')}</Button>}
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Stats p={p} own={own} />
          <Card className="p-5">
            <h2 className="mb-2 font-semibold">{t('profile.about')}</h2>
            {p.bio ? <p className="whitespace-pre-line break-words text-sm">{p.bio}</p>
              : <p className="text-sm text-muted">{t(own ? 'profile.aboutEmptyOwn' : 'profile.aboutEmpty')}</p>}
          </Card>
          {own && <Shortcuts role={role} />}
          {own && p.permissions && <Capabilities permissions={p.permissions} />}
        </div>
        <div className="space-y-4">
          <Card className="p-5">
            <h2 className="mb-3 font-semibold">{t('profile.contact')}</h2>
            <dl className="space-y-3 text-sm">
              <Row label={t('users.email')}><a className="break-all text-brand hover:underline" href={`mailto:${p.email}`}>{p.email}</a></Row>
              <Row label={t('profile.phone')}>{p.phone ? <a className="text-brand hover:underline" href={`tel:${p.phone.replace(/[^+\d]/g, '')}`}>{p.phone}</a> : notSet}</Row>
              <Row label={t('profile.language')}>{language ?? notSet}</Row>
              <Row label={t('profile.workingSince')}>{p.workingSince ? longDate(`${p.workingSince}T00:00:00`) : notSet}</Row>
              <Row label={t('profile.memberSince')}>{longDate(p.createdAt)}</Row>
            </dl>
          </Card>
          <Card className="p-5">
            <h2 className="mb-3 font-semibold">{t('profile.security')}</h2>
            <p className={cn('flex items-center gap-2 text-sm', p.mfaEnabled ? 'text-success' : 'text-warning')}>
              {p.mfaEnabled ? <ShieldCheck size={18} /> : <ShieldAlert size={18} />} {t(p.mfaEnabled ? 'profile.mfaOn' : 'profile.mfaOff')}
            </p>
            {own && <Button asChild variant="secondary" className="mt-3 h-11"><Link to="/security">{t('profile.openSecurity')}</Link></Button>}
          </Card>
        </div>
      </div>
      {editing && <ProfileForm profile={p} onClose={() => setEditing(false)} />}
    </div>
  )
}

function Stats({ p, own }: { p: Profile; own: boolean }) {
  const { t } = useTranslation()
  const treats = p.stats.some((s) => s.key === 'visitsToday')
  const spans = statSpans(p.stats.length)
  return (
    <Card className="p-5">
      <h2 className="mb-3 font-semibold">{t(treats ? (own ? 'profile.myDay' : 'profile.workload') : 'profile.clinicNow')}</h2>
      {p.stats.length === 0 ? <p className="text-sm text-muted">{t('profile.noStats')}</p> : (
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-6">
          {p.stats.map((s, i) => (
            <div key={s.key} className={cn('rounded-lg bg-surface-2 p-3', SPAN_CLASS[spans[i] ?? 2], p.stats.length % 2 === 1 && i === p.stats.length - 1 && 'col-span-2')}>
              <dt className="text-xs text-muted">{t(`profile.stats.${s.key}`)}</dt>
              <dd className="text-2xl font-semibold tabular-nums">{s.value}</dd>
              <dd className="mt-1 text-xs text-muted">{t(`profile.statHint.${s.key}`)}</dd>
            </div>
          ))}
        </dl>
      )}
    </Card>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><dt className="text-xs text-muted">{label}</dt><dd>{children}</dd></div>
}
