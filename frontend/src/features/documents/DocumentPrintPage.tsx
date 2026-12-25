import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Printer } from '@/components/icons'
import { Button, ErrorState, Skeleton } from '@/components/ui/primitives'
import { get } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import type { PatientDocumentDetail } from './types'
import './print.css'

/** A4 paper copy. The text is rendered as plain text, never as HTML; paper labels follow the document language. */
export function DocumentPrintPage() {
  const { id } = useParams()
  const { t } = useTranslation()
  const q = useQuery({ queryKey: ['document', id], queryFn: () => get<PatientDocumentDetail>(`/api/documents/${id}`) })

  if (q.isLoading) return <Skeleton className="mx-auto h-96 w-full max-w-2xl" />
  if (q.isError || !q.data) return <ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} />
  const d = q.data
  const paper = (key: string, values?: Record<string, string>) => t(`documents.${key}`, { lng: d.language, ...values })
  // An approved text is printed clean: this is the copy the patient signs.
  const mark = d.status === 'Voided' ? paper('mark.void') : !d.textApproved ? paper('mark.draft') : null
  const date = (value: string) => new Date(value).toLocaleDateString(d.language === 'en' ? 'en-GB' : 'ru-RU')

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Button variant="ghost" className="min-h-11" asChild><Link to={`/patients/${d.patientId}?tab=documents`}><ArrowLeft size={16} /> {t('common.back')}</Link></Button>
        <Button className="min-h-11" onClick={() => window.print()}><Printer size={16} /> {t('documents.print')}</Button>
      </div>
      <article lang={d.language} className="doc-sheet mx-auto overflow-hidden rounded-xl border border-line bg-surface p-5 text-sm leading-relaxed sm:p-10 print:overflow-visible">
        {mark && <div aria-hidden className="doc-watermark">{mark}</div>}
        <header className="border-b border-line pb-3">
          <p className="font-semibold">{d.clinicName}</p>
          <h1 className="mt-2 break-words text-xl font-bold">{d.title}</h1>
          <p className="text-xs text-muted">{d.patientName} · {date(d.createdAt)}</p>
          {mark && <p className="mt-2 inline-block border-2 border-current px-2 py-0.5 font-bold uppercase">{mark}</p>}
          {!d.textApproved && <p className="mt-1 text-xs font-semibold">{paper('mark.notApproved')}</p>}
          {d.status === 'Voided' && d.voidReason && <p className="mt-1 break-words text-xs">{paper('mark.reason', { reason: d.voidReason })}</p>}
        </header>
        {d.body.split(/\n{2,}/).map((paragraph, n) => <p key={n} className="doc-paragraph">{paragraph}</p>)}
        <footer className="doc-signatures mt-10 grid gap-8">
          {(['signPatient', 'signClinic'] as const).map((who) => (
            <div key={who}>
              <p>{paper(`paper.${who}`)}</p>
              <div className="mt-6 grid grid-cols-[1fr_2fr_1fr] gap-3 text-center text-xs">
                {(['signature', 'name', 'date'] as const).map((field) => <span key={field} className="border-t border-current pt-1">{paper(`paper.${field}`)}</span>)}
              </div>
            </div>
          ))}
          {d.signedBy && d.signedAt && <p className="text-xs">{paper('paper.recorded', { name: d.signedBy, date: date(d.signedAt) })}</p>}
        </footer>
      </article>
    </div>
  )
}
