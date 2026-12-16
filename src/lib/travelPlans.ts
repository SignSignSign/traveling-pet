import { addDays, differenceInCalendarDays, format, isValid, parseISO } from 'date-fns'
import { z } from 'zod'
import { MAPS } from '@/game/config'
import { supabase } from '@/lib/supabase'
import { deleteLocalRecord, importLegacyRecords, putLocalRecord, readLocalRecords } from '@/lib/localDatabase'
import { syncLocalData } from '@/lib/localSync'

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const localPlanPrefix = 'nemo-travel-plans-v2'

export const travelPlanSchema = z.object({
  id: z.string().uuid(),
  plan_name: z.string().trim().min(1, '请给行程起一个名字').max(80, '行程名称最多 80 个字符'),
  destination_city: z.string().trim().min(1, '请填写目的地城市').max(80, '目的地城市最多 80 个字符'),
  start_date: z.string().regex(DATE_PATTERN, '请选择出发日期'),
  end_date: z.string().regex(DATE_PATTERN, '请选择返程日期'),
  plan_status: z.enum(['draft', 'planned', 'completed']),
  remark: z.string().max(1000, '行程备注最多 1000 个字符'),
  created_at: z.string(),
  updated_at: z.string(),
  items: z.array(z.object({
    id: z.string().uuid(),
    landmark_key: z.string().max(120).nullable(),
    visit_date: z.string().regex(DATE_PATTERN, '请选择安排日期'),
    visit_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, '请选择有效时间'),
    stay_duration: z.number().int().min(15, '停留时间至少 15 分钟').max(1440, '停留时间不能超过 24 小时'),
    landmark_name: z.string().trim().min(1, '请填写景点或安排').max(100, '景点或安排最多 100 个字符'),
    note: z.string().max(500, '安排备注最多 500 个字符'),
    sort_order: z.number().int().nonnegative(),
    is_checked_in: z.boolean(),
    checked_in_at: z.string().nullable(),
  })),
}).superRefine((plan, context) => {
  const start = parseISO(plan.start_date)
  const end = parseISO(plan.end_date)
  if (!isValid(start)) context.addIssue({ code: 'custom', path: ['start_date'], message: '出发日期无效' })
  if (!isValid(end)) context.addIssue({ code: 'custom', path: ['end_date'], message: '返程日期无效' })
  if (!isValid(start) || !isValid(end)) return
  if (end < start) {
    context.addIssue({ code: 'custom', path: ['end_date'], message: '返程日期不能早于出发日期' })
    return
  }
  if (differenceInCalendarDays(end, start) > 30) {
    context.addIssue({ code: 'custom', path: ['end_date'], message: '单次行程最多规划 31 天' })
  }
  plan.items.forEach((item, index) => {
    const date = parseISO(item.visit_date)
    if (!isValid(date) || date < start || date > end) {
      context.addIssue({ code: 'custom', path: ['items', index, 'visit_date'], message: '安排日期不在行程范围内' })
    }
  })
})

export type TravelPlan = z.infer<typeof travelPlanSchema>
export type TravelPlanItem = TravelPlan['items'][number]
export type TravelPlanDisplayStatus = 'draft' | 'upcoming' | 'ongoing' | 'completed'

interface PlanItemRow {
  id: string
  landmark_key?: string | null
  visit_date: string
  visit_time: string | null
  stay_duration: number
  landmark_name: string | null
  note: string | null
  sort_order: number
  is_checked_in?: boolean | null
  checked_in_at?: string | null
}

interface TravelPlanRow {
  id: string
  plan_name: string
  destination_city: string
  start_date: string
  end_date: string
  plan_status: 'draft' | 'planned' | 'completed'
  remark: string | null
  created_at: string
  updated_at: string
  plan_items?: PlanItemRow[] | null
}

const newId = () => crypto.randomUUID()
const now = () => new Date().toISOString()
const localKey = (userId: string) => `${localPlanPrefix}:${userId}`

function requireSupabase() {
  if (!supabase) throw new Error('尚未连接 Supabase，云端行程暂时不可用。')
  return supabase
}

export function createEmptyPlan(city: string): TravelPlan {
  const timestamp = now()
  const cityName = MAPS[city as keyof typeof MAPS]?.name ?? (city.trim() || '北京')
  return {
    id: newId(),
    plan_name: `${cityName}三日漫游记`,
    destination_city: cityName,
    start_date: format(new Date(), 'yyyy-MM-dd'),
    end_date: format(addDays(new Date(), 2), 'yyyy-MM-dd'),
    plan_status: 'draft',
    remark: '',
    created_at: timestamp,
    updated_at: timestamp,
    items: [],
  }
}

export function createPlanItem(date: string, sortOrder: number): TravelPlanItem {
  return {
    id: newId(),
    landmark_key: null,
    visit_date: date,
    visit_time: '09:00',
    stay_duration: 60,
    landmark_name: '',
    note: '',
    sort_order: sortOrder,
    is_checked_in: false,
    checked_in_at: null,
  }
}

function compareItems(a: TravelPlanItem, b: TravelPlanItem) {
  return a.visit_date.localeCompare(b.visit_date) || a.sort_order - b.sort_order || a.visit_time.localeCompare(b.visit_time)
}

function normalizePlan(row: TravelPlanRow): TravelPlan {
  const city = MAPS[row.destination_city as keyof typeof MAPS]?.name ?? row.destination_city.trim()
  const items = (row.plan_items ?? []).map((item, index) => ({
    id: item.id,
    landmark_key: item.landmark_key ?? null,
    visit_date: item.visit_date,
    visit_time: item.visit_time?.slice(0, 5) || '09:00',
    stay_duration: Number(item.stay_duration) || 60,
    landmark_name: item.landmark_name || item.note || '未命名安排',
    note: item.landmark_name ? item.note || '' : '',
    sort_order: Number.isFinite(item.sort_order) ? item.sort_order : index,
    is_checked_in: Boolean(item.is_checked_in),
    checked_in_at: item.checked_in_at ?? null,
  }))
  return {
    id: row.id,
    plan_name: row.plan_name,
    destination_city: city,
    start_date: row.start_date,
    end_date: row.end_date,
    plan_status: row.plan_status,
    remark: row.remark ?? '',
    created_at: row.created_at,
    updated_at: row.updated_at,
    items: items.sort(compareItems),
  }
}

function readLocalPlans(userId: string): TravelPlan[] {
  try {
    const raw = localStorage.getItem(localKey(userId))
    if (!raw) return []
    const rows = JSON.parse(raw) as Array<TravelPlan & { plan_items?: PlanItemRow[] }>
    if (!Array.isArray(rows)) return []
    return sortTravelPlans(rows.flatMap((row) => {
      const normalized = normalizePlan({ ...row, plan_items: row.plan_items ?? row.items })
      const result = travelPlanSchema.safeParse(normalized)
      return result.success ? [result.data] : []
    }))
  } catch {
    return []
  }
}

function preparePlan(input: TravelPlan): TravelPlan {
  const validated = travelPlanSchema.parse({
    ...input,
    plan_name: input.plan_name.trim(),
    remark: input.remark.trim(),
    updated_at: now(),
    items: input.items.map((item) => ({ ...item, landmark_name: item.landmark_name.trim(), note: item.note.trim() })),
  })
  return {
    ...validated,
    items: validated.items
      .map((item, index) => ({ item, index }))
      .sort((a, b) => a.item.visit_date.localeCompare(b.item.visit_date) || a.index - b.index)
      .map(({ item }, index) => ({ ...item, sort_order: index })),
  }
}

export function getTravelPlanStatus(plan: TravelPlan, today = format(new Date(), 'yyyy-MM-dd')): TravelPlanDisplayStatus {
  if (plan.plan_status === 'draft') return 'draft'
  if (plan.plan_status === 'completed' || today > plan.end_date) return 'completed'
  if (today < plan.start_date) return 'upcoming'
  return 'ongoing'
}

export function getPlanProgress(plan: TravelPlan) {
  const total = plan.items.length
  const checked = plan.items.filter((item) => item.is_checked_in).length
  return { checked, total, percent: total ? Math.round(checked / total * 100) : 0 }
}

export function sortTravelPlans(plans: TravelPlan[]) {
  return [...plans].sort((a, b) => a.start_date.localeCompare(b.start_date) || a.end_date.localeCompare(b.end_date) || a.created_at.localeCompare(b.created_at))
}

async function migrateLegacyPlans(userId: string) {
  await importLegacyRecords(userId, 'plan', readLocalPlans(userId))
}

async function readSqlitePlans(userId: string) {
  const records = await readLocalRecords<TravelPlan>(userId, 'plan')
  return sortTravelPlans(records.flatMap((record) => {
    const result = travelPlanSchema.safeParse(record)
    return result.success ? [result.data] : []
  }))
}

export async function fetchCloudTravelPlans(userId: string): Promise<TravelPlan[]> {
  const client = requireSupabase()
  const { data, error } = await client
    .from('travel_plans')
    .select('*, plan_items(*)')
    .eq('user_id', userId)
    .order('start_date', { ascending: true })
    .order('end_date', { ascending: true })
    .order('sort_order', { referencedTable: 'plan_items', ascending: true })
  if (error) throw error
  return sortTravelPlans((data as unknown as TravelPlanRow[] | null)?.map(normalizePlan) ?? [])
}

export async function fetchTravelPlans(userId: string): Promise<TravelPlan[]> {
  await migrateLegacyPlans(userId)
  await syncLocalData(userId)
  return readSqlitePlans(userId)
}

export async function saveTravelPlan(userId: string, input: TravelPlan): Promise<TravelPlan> {
  await migrateLegacyPlans(userId)
  const plan = preparePlan(input)
  await putLocalRecord(userId, 'plan', plan.id, plan)
  void syncLocalData(userId)
  return plan
}

export async function pushCloudTravelPlan(userId: string, plan: TravelPlan): Promise<void> {
  const client = requireSupabase()
  const { items, ...details } = plan
  const { error: planError } = await client.from('travel_plans').upsert({ ...details, user_id: userId })
  if (planError) throw planError

  if (items.length > 0) {
    const { error: itemsError } = await client.from('plan_items').upsert(items.map((item) => ({
      id: item.id,
      plan_id: plan.id,
      landmark_id: null,
      landmark_key: item.landmark_key,
      landmark_name: item.landmark_name,
      visit_date: item.visit_date,
      visit_time: item.visit_time,
      stay_duration: item.stay_duration,
      note: item.note,
      sort_order: item.sort_order,
      is_checked_in: item.is_checked_in,
      checked_in_at: item.checked_in_at,
    })))
    if (itemsError) throw itemsError
  }

  let cleanup = client.from('plan_items').delete().eq('plan_id', plan.id)
  if (items.length > 0) cleanup = cleanup.not('id', 'in', `(${items.map((item) => item.id).join(',')})`)
  const { error: cleanupError } = await cleanup
  if (cleanupError) throw cleanupError
}

export async function deleteTravelPlan(userId: string, planId: string): Promise<void> {
  await migrateLegacyPlans(userId)
  const removed = await deleteLocalRecord(userId, 'plan', planId)
  if (!removed) throw new Error('行程不存在，或已经删除。')
  void syncLocalData(userId)
}

export async function deleteCloudTravelPlan(userId: string, planId: string): Promise<void> {
  const client = requireSupabase()
  const { error } = await client.from('travel_plans').delete().eq('id', planId).eq('user_id', userId)
  if (error) throw error
}
