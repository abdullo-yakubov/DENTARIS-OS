import type { TFunction } from 'i18next'
import { formatDate, formatNumber } from '../inventory/forecast'

export type TaskPriority = 'Low' | 'Normal' | 'High'
export type TaskState = 'Open' | 'InProgress' | 'Done' | 'Cancelled'
export type TaskView = 'today' | 'overdue' | 'upcoming' | 'snoozed' | 'done'
export const TASK_VIEWS: TaskView[] = ['today', 'overdue', 'upcoming', 'snoozed', 'done']
export const PRIORITIES: TaskPriority[] = ['High', 'Normal', 'Low']

export interface Task {
  id: string; kind: string; state: TaskState; priority: TaskPriority; dueOn: string; snoozedUntil: string | null
  patientId: string | null; patientName: string | null; patientPhone: string | null; subjectId: string | null
  assigneeId: string | null; assigneeName: string | null; assigneeRole: string | null
  title: string | null; note: string | null; clinical: boolean; params: Record<string, string>
  resolvedBySystem: boolean; closedAt: string | null; createdAt: string; version: number
}
export interface TaskCounts { today: number; overdue: number; upcoming: number; snoozed: number }
export interface TaskList { items: Task[]; counts: TaskCounts; kinds: string[]; total: number }
export interface TaskEvent { id: string; type: string; actorId: string | null; actorName: string | null; at: string; text: string | null }
export interface TaskDetail { task: Task; history: TaskEvent[] }
export interface Assignee { id: string; name: string }
export interface Rule { kind: string; enabled: boolean; threshold: number; minThreshold: number; maxThreshold: number; priority: TaskPriority; dueInDays: number; assigneeRole: string | null }
export interface RunResult { rows: { kind: string; created: number | null; resolved: number | null }[] }

export const isOpen = (task: Task) => task.state === 'Open' || task.state === 'InProgress'

const DATE_PARAMS = ['lastVisit', 'date', 'since', 'due', 'expires']
const NUMBER_PARAMS = ['amount', 'onHand', 'min']

/** The server stores codes and parameters; the sentence is composed here in the reader's language. */
export function taskTitle(task: Task, t: TFunction, lang: string): string {
  if (task.kind === 'Manual') return task.title ?? ''
  const values: Record<string, string> = {}
  for (const [key, value] of Object.entries(task.params)) {
    values[key] = DATE_PARAMS.includes(key) ? formatDate(value, lang) : NUMBER_PARAMS.includes(key) ? formatNumber(Number(value), lang) : value
  }
  return t(`tasks.titles.${task.kind}`, values)
}
