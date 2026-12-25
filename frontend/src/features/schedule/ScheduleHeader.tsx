import { useTranslation } from 'react-i18next'
import { ChevronLeft, ChevronRight, Plus, Printer } from '@/components/icons'
import { Button, Input, PageHeader, Select } from '@/components/ui/primitives'
import type { Dentist } from '@/lib/types'
import type { ColumnKind } from './DayGrid'
import { addDays, formatDateKey } from './time'

export type View = 'day' | 'list' | 'flow'

function Toggle<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: Array<{ value: T; text: string }>; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="inline-flex max-w-full flex-wrap rounded-lg border border-line bg-surface p-1">
      {options.map((o) => (
        <Button key={o.value} size="sm" variant={o.value === value ? 'primary' : 'ghost'} aria-pressed={o.value === value} className="min-h-11" onClick={() => onChange(o.value)}>{o.text}</Button>
      ))}
    </div>
  )
}

export function ScheduleHeader({ date, today, onDate, dentists, dentistId, onDentist, view, onView, columns, onColumns, onNew }: {
  date: string; today: string; onDate: (d: string) => void; dentists: Dentist[]; dentistId: string; onDentist: (id: string) => void
  view: View; onView: (v: View) => void; columns: ColumnKind; onColumns: (c: ColumnKind) => void; onNew: (() => void) | null
}) {
  const { t, i18n } = useTranslation()
  return (
    <>
      <PageHeader title={t('schedule.title')} subtitle={formatDateKey(date, i18n.language)}
        actions={onNew && <Button className="min-h-11 print:hidden" onClick={onNew}><Plus size={16} aria-hidden /> {t('planner.newVisit')}</Button>} />
      <div className="mb-4 flex flex-wrap items-center gap-3 print:hidden">
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" className="h-11 w-11" aria-label={t('common.prev')} onClick={() => onDate(addDays(date, -1))}><ChevronLeft size={18} aria-hidden /></Button>
          <Button variant="secondary" className="min-h-11" aria-pressed={date === today} onClick={() => onDate(today)}>{t('schedule.today')}</Button>
          <Button variant="ghost" size="icon" className="h-11 w-11" aria-label={t('common.next')} onClick={() => onDate(addDays(date, 1))}><ChevronRight size={18} aria-hidden /></Button>
          <Input type="date" aria-label={t('schedule.day')} value={date} onChange={(e) => e.target.value && onDate(e.target.value)} className="h-11 w-40" />
        </div>
        <Select aria-label={t('schedule.dentist')} value={dentistId} onChange={(e) => onDentist(e.target.value)} className="h-11 w-full sm:w-56">
          <option value="">{t('schedule.allDentists')}</option>
          {dentists.map((d) => <option key={d.id} value={d.id}>{d.fullName}</option>)}
        </Select>
        <Toggle label={t('planner.view.label')} value={view} onChange={onView}
          options={[{ value: 'day', text: t('planner.view.day') }, { value: 'list', text: t('planner.view.list') }, { value: 'flow', text: t('planner.view.flow') }]} />
        {view === 'day' && (
          <Toggle label={t('planner.columns.label')} value={columns} onChange={onColumns}
            options={[{ value: 'dentist', text: t('planner.columns.dentist') }, { value: 'chair', text: t('planner.columns.chair') }]} />
        )}
        {view === 'list' && <Button variant="ghost" className="min-h-11" onClick={() => window.print()}><Printer size={16} aria-hidden />{t('planner.print')}</Button>}
      </div>
    </>
  )
}
