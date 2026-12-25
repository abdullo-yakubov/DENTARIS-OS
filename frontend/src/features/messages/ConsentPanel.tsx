import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, Select, Skeleton } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { get, post } from '@/lib/api'
import { useAuth, P } from '@/lib/auth'
import { errorMessage } from '@/lib/errors'
import { intlLocale } from '@/lib/format'
import { fullName } from '@/lib/utils'
import { PatientPicker } from '../schedule/PatientPicker'
import { useClinic } from '../schedule/queries'
import { formatDateTime } from '../schedule/time'
import { CHANNELS, SOURCES, type ConsentRecord, type PatientConsent } from './types'

export function ConsentPanel() {
  const { t } = useTranslation()
  const { can } = useAuth()
  const [patient, setPatient] = useState<{ id: string; name: string } | null>(null)
  if (!can(P.patientsRead)) return <EmptyState title={t('messages.consent.noAccess')} />
  return (
    <Card className="p-4 sm:p-6">
      <p className="mb-3 text-sm text-muted">{t('messages.consent.hint')}</p>
      <PatientPicker selectedId={patient?.id ?? ''} selectedName={patient?.name ?? ''} onPick={(p) => setPatient({ id: p.id, name: fullName(p) })} />
      {patient && <Consents key={patient.id} patientId={patient.id} canWrite={can(P.patientsWrite)} />}
    </Card>
  )
}

function Consents({ patientId, canWrite }: { patientId: string; canWrite: boolean }) {
  const { t, i18n } = useTranslation()
  const { timeZone } = useClinic()
  const key = ['messages', 'consent', patientId]
  const q = useQuery({ queryKey: key, queryFn: () => get<PatientConsent>(`/api/messages/consents/${patientId}`) })
  if (q.isError) return <ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} />
  if (!q.data) return <Skeleton className="mt-4 h-32" />

  const meta = (c: ConsentRecord) =>
    [formatDateTime(c.recordedAt, timeZone, intlLocale(i18n.language)), t(`messages.source.${c.source}`), c.recordedByName, c.note].filter(Boolean).join(' · ')

  return (
    <div className="mt-4 grid gap-6">
      <ul className="divide-y divide-line">
        {CHANNELS.map((channel) => {
          const current = q.data.current.find((c) => c.channel === channel)
          return (
            <li key={channel} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <span className="font-medium">{t(`messages.channel.${channel}`)}</span>
              <span className="flex flex-wrap items-center gap-2">
                {current && <span className="text-muted">{meta(current)}</span>}
                <Badge tone={current?.granted ? 'success' : 'neutral'}>
                  {t(current ? (current.granted ? 'messages.consent.granted' : 'messages.consent.withdrawn') : 'messages.consent.none')}
                </Badge>
              </span>
            </li>
          )
        })}
      </ul>
      {canWrite && <ConsentForm patientId={patientId} queryKey={key} />}
      {q.data.history.length > 0 && (
        <div>
          <h3 className="mb-2 font-semibold">{t('messages.consent.history')}</h3>
          <ul className="grid gap-1 text-sm">
            {q.data.history.map((c) => (
              <li key={`${c.channel}|${c.recordedAt}`}>
                {t(`messages.channel.${c.channel}`)}: {t(c.granted ? 'messages.consent.granted' : 'messages.consent.withdrawn')} <span className="text-muted">· {meta(c)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function ConsentForm({ patientId, queryKey }: { patientId: string; queryKey: string[] }) {
  const { t } = useTranslation()
  const toast = useToast()
  const qc = useQueryClient()
  const [channel, setChannel] = useState<string>(CHANNELS[0])
  const [source, setSource] = useState<string>(SOURCES[0])
  const [note, setNote] = useState('')
  const save = useMutation({
    mutationFn: (granted: boolean) =>
      post<PatientConsent>(`/api/messages/consents/${patientId}`, { channel, granted, source, note: note.trim() || null }),
    onSuccess: (data) => { qc.setQueryData(queryKey, data); setNote(''); toast.success(t('messages.consent.saved')) },
    onError: (e) => toast.error(errorMessage(e, t)),
  })
  const submit = (e: FormEvent) => { e.preventDefault(); save.mutate(true) }
  return (
    <form className="grid gap-3 sm:grid-cols-3" onSubmit={submit}>
      <Field label={t('messages.channelLabel')}>
        {(a) => <Select {...a} className="h-11" value={channel} onChange={(e) => setChannel(e.target.value)}>{CHANNELS.map((c) => <option key={c} value={c}>{t(`messages.channel.${c}`)}</option>)}</Select>}
      </Field>
      <Field label={t('messages.consent.source')}>
        {(a) => <Select {...a} className="h-11" value={source} onChange={(e) => setSource(e.target.value)}>{SOURCES.map((s) => <option key={s} value={s}>{t(`messages.source.${s}`)}</option>)}</Select>}
      </Field>
      <Field label={t('messages.consent.note')}>
        {(a) => <Input {...a} className="h-11" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />}
      </Field>
      <div className="flex flex-wrap gap-2 sm:col-span-3">
        <Button type="submit" className="min-h-11" loading={save.isPending}>{t('messages.consent.grant')}</Button>
        <Button type="button" variant="secondary" className="min-h-11" disabled={save.isPending} onClick={() => save.mutate(false)}>{t('messages.consent.withdraw')}</Button>
      </div>
    </form>
  )
}
