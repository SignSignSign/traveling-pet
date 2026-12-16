import { format } from 'date-fns'
import { supabase } from '@/lib/supabase'
import { deleteLocalRecord, putLocalRecord, readLocalRecords } from '@/lib/localDatabase'
import { syncLocalData } from '@/lib/localSync'
import type { TravelPlan } from '@/lib/travelPlans'

export interface CalendarAgendaItem {
  id: string
  planId: string
  landmarkName: string
  visitDate: string
  visitTime: string
  stayDuration: number
  note: string
  sortOrder: number
  checkedIn: boolean
}

export interface CalendarTravelPlan {
  id: string
  name: string
  city: string
  startDate: string
  endDate: string
  status: 'draft' | 'planned' | 'completed'
  items: CalendarAgendaItem[]
}

export interface CalendarMemo {
  id: string
  eventDate: string
  title: string
  note: string
}

export interface CalendarAgenda {
  plans: CalendarTravelPlan[]
  memos: CalendarMemo[]
}

interface MemoRow {
  id: string
  event_date: string
  title: string
  description: string | null
}

function requireSupabase() {
  if (!supabase) throw new Error('尚未连接 Supabase，暂时无法同步行程或保存备忘。')
  return supabase
}

function normalizeMemo(row: MemoRow): CalendarMemo {
  return { id: row.id, eventDate: row.event_date, title: row.title, note: row.description ?? '' }
}

function toCalendarPlan(plan: TravelPlan): CalendarTravelPlan {
  return {
    id: plan.id,
    name: plan.plan_name,
    city: plan.destination_city,
    startDate: plan.start_date,
    endDate: plan.end_date,
    status: plan.plan_status,
    items: plan.items.map((item) => ({
      id: item.id,
      planId: plan.id,
      landmarkName: item.landmark_name || '未命名景点',
      visitDate: item.visit_date,
      visitTime: item.visit_time || '09:00',
      stayDuration: Number(item.stay_duration) || 60,
      note: item.note,
      sortOrder: Number(item.sort_order) || 0,
      checkedIn: Boolean(item.is_checked_in),
    })).sort((a, b) => a.visitDate.localeCompare(b.visitDate) || a.sortOrder - b.sortOrder || a.visitTime.localeCompare(b.visitTime)),
  }
}

export async function fetchCloudCalendarMemos(userId: string): Promise<CalendarMemo[]> {
  const client = requireSupabase()
  const { data, error } = await client
    .from('calendar_events')
    .select('id,event_date,title,description')
    .eq('user_id', userId)
    .eq('event_type', 'memo')
    .order('event_date', { ascending: true })
  if (error) throw error
  return ((data ?? []) as unknown as MemoRow[]).map(normalizeMemo)
}

export async function fetchCalendarAgenda(userId: string, month: Date): Promise<CalendarAgenda> {
  await syncLocalData(userId)
  const monthStart = format(new Date(month.getFullYear(), month.getMonth(), 1), 'yyyy-MM-dd')
  const monthEnd = format(new Date(month.getFullYear(), month.getMonth() + 1, 0), 'yyyy-MM-dd')
  const [planRecords, memoRecords] = await Promise.all([
    readLocalRecords<TravelPlan>(userId, 'plan'),
    readLocalRecords<CalendarMemo>(userId, 'memo'),
  ])
  const plans = planRecords
    .filter((plan) => plan.start_date <= monthEnd && plan.end_date >= monthStart)
    .map(toCalendarPlan)
  const memos = memoRecords
    .filter((memo) => memo.eventDate >= monthStart && memo.eventDate <= monthEnd)
    .sort((a, b) => a.eventDate.localeCompare(b.eventDate) || a.title.localeCompare(b.title))
  return { plans, memos }
}

function validateMemo(input: CalendarMemo): CalendarMemo {
  const title = input.title.trim()
  const note = input.note.trim()
  if (!title) throw new Error('请填写备忘标题')
  if (title.length > 100) throw new Error('备忘标题最多 100 个字符')
  if (note.length > 500) throw new Error('备忘内容最多 500 个字符')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.eventDate)) throw new Error('备忘日期无效')
  return { ...input, title, note }
}

export async function saveCalendarMemo(userId: string, input: CalendarMemo): Promise<CalendarMemo> {
  const memo = validateMemo(input)
  await putLocalRecord(userId, 'memo', memo.id, memo)
  void syncLocalData(userId)
  return memo
}

export async function pushCloudCalendarMemo(userId: string, input: CalendarMemo): Promise<void> {
  const client = requireSupabase()
  const memo = validateMemo(input)
  const { error } = await client.from('calendar_events').upsert({
    id: memo.id,
    user_id: userId,
    event_date: memo.eventDate,
    event_type: 'memo',
    related_plan_id: null,
    title: memo.title,
    description: memo.note,
  })
  if (error) throw error
}

export async function deleteCalendarMemo(userId: string, memoId: string): Promise<void> {
  const removed = await deleteLocalRecord(userId, 'memo', memoId)
  if (!removed) throw new Error('备忘不存在，或已经删除。')
  void syncLocalData(userId)
}

export async function deleteCloudCalendarMemo(userId: string, memoId: string): Promise<void> {
  const client = requireSupabase()
  const { error } = await client.from('calendar_events').delete()
    .eq('id', memoId)
    .eq('user_id', userId)
    .eq('event_type', 'memo')
  if (error) throw error
}

export function createCalendarMemo(date: string): CalendarMemo {
  return { id: crypto.randomUUID(), eventDate: date, title: '', note: '' }
}

export function plansOnDate(plans: CalendarTravelPlan[], date: string) {
  return plans.filter((plan) => plan.startDate <= date && plan.endDate >= date)
}

export function itemsOnDate(plans: CalendarTravelPlan[], date: string) {
  return plansOnDate(plans, date).flatMap((plan) => plan.items.filter((item) => item.visitDate === date))
}
