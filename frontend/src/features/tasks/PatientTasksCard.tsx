import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Card, ErrorState, Skeleton } from '@/components/ui/primitives'
import { get } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { formatDate } from '../inventory/forecast'
import { taskTitle, type TaskList } from './api'
import { PriorityMark } from './PriorityMark'
import { TaskDrawer } from './TaskDrawer'

/** Open tasks of one patient. The server returns only the kinds the reader may see. */
export function PatientTasksCard({ patientId }: { patientId: string }) {
  const { t, i18n } = useTranslation()
  const [openId, setOpenId] = useState<string | null>(null)
  const q = useQuery({
    queryKey: ['tasks', 'list', 'patient', patientId],
    queryFn: () => get<TaskList>(`/api/tasks?view=open&patientId=${patientId}`),
  })
  return (
    <Card className="mt-4 p-5">
      <h2 className="mb-2 font-semibold">{t('tasks.card.title')}</h2>
      {q.isError ? <ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} /> : !q.data ? <Skeleton className="h-16" /> :
        q.data.items.length === 0 ? <p className="text-sm text-muted">{t('tasks.card.empty')}</p> : (
          <ul className="divide-y divide-line">
            {q.data.items.map((task) => (
              <li key={task.id}>
                <button type="button" className="min-h-11 w-full py-2 text-left hover:bg-surface-2" onClick={() => setOpenId(task.id)}>
                  <span className="block break-words text-sm font-medium">{taskTitle(task, t, i18n.language)}</span>
                  <span className="flex flex-wrap items-center gap-2 text-xs text-muted">
                    <PriorityMark priority={task.priority} />{t('tasks.due')}: {formatDate(task.dueOn, i18n.language)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      <TaskDrawer taskId={openId} onClose={() => setOpenId(null)} />
    </Card>
  )
}
