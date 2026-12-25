import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useToast } from '@/components/ui/toast'
import { ApiError, api, get, post } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import type { AppointmentStatus, ClinicSettings, Dentist } from '@/lib/types'
import { isKnownZone } from './time'
import type { ScheduleDay } from './types'

export const dayKey = (date: string) => ['schedule', 'day', date] as const

/** Resolves after the refetch, so a mutation that returns it stays pending until the screen is current. */
export function invalidateSchedule(qc: QueryClient) {
  return Promise.all([['schedule'], ['appointments'], ['waitlist'], ['reminders'], ['dashboard']].map((queryKey) => qc.invalidateQueries({ queryKey })))
}

export function useClinic() {
  const q = useQuery({ queryKey: ['clinic-settings'], queryFn: () => get<ClinicSettings>('/api/clinic') })
  const known = q.data ? isKnownZone(q.data.timeZoneId) : true
  const timeZone = q.data && known ? q.data.timeZoneId : Intl.DateTimeFormat().resolvedOptions().timeZone
  return { ...q, timeZone, unknownZone: !known }
}

export const useDentists = () => useQuery({ queryKey: ['dentists'], queryFn: () => get<Dentist[]>('/api/appointments/dentists') })

export const useScheduleDay = (date: string) =>
  useQuery({ queryKey: dayKey(date), queryFn: () => get<ScheduleDay>(`/api/schedule/day?date=${date}`), refetchInterval: 60_000 })

/** A clock that re-renders on an interval, for the current-time line and waiting timers. */
export function useNow(everyMs = 15_000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), everyMs)
    return () => clearInterval(id)
  }, [everyMs])
  return now
}

export function useStatusMutation() {
  const { t } = useTranslation()
  const toast = useToast()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: AppointmentStatus }) => post(`/api/appointments/${id}/status`, { status }),
    onError: (e) => toast.error(errorMessage(e, t)),
    onSettled: () => invalidateSchedule(qc),
  })
}

export interface MoveInput {
  id: string
  /** Day the visit is currently shown on and the day it goes to. */
  fromDate: string; toDate: string
  startsAt: string; durationMinutes: number; dentistId: string; dentistName: string; chairId: string | null; chairName: string | null
}

/** Optimistic reschedule: the block moves at once and snaps back if the server refuses. */
export function useMoveMutation() {
  const { t } = useTranslation()
  const toast = useToast()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (m: MoveInput) => api('PUT', `/api/appointments/${m.id}/schedule`, {
      startsAt: m.startsAt, durationMinutes: m.durationMinutes, dentistId: m.dentistId, chairId: m.chairId,
    }),
    onMutate: async (m) => {
      const key = dayKey(m.fromDate)
      await qc.cancelQueries({ queryKey: key })
      const previous = qc.getQueryData<ScheduleDay>(key)
      if (previous) {
        const endsAt = new Date(Date.parse(m.startsAt) + m.durationMinutes * 60_000).toISOString()
        const visits = m.toDate !== m.fromDate
          ? previous.visits.filter((v) => v.id !== m.id)
          : previous.visits.map((v) => v.id === m.id
            ? { ...v, startsAt: m.startsAt, endsAt, dentistId: m.dentistId, dentistName: m.dentistName, chairId: m.chairId, chairName: m.chairName }
            : v)
        qc.setQueryData<ScheduleDay>(key, { ...previous, visits })
      }
      return { previous }
    },
    onSuccess: () => toast.success(t('planner.moved')),
    onError: (e, m, context) => {
      if (context?.previous) qc.setQueryData(dayKey(m.fromDate), context.previous)
      toast.error(e instanceof ApiError && e.status === 409 ? t('planner.moveConflict') : errorMessage(e, t))
    },
    onSettled: () => invalidateSchedule(qc),
  })
}
