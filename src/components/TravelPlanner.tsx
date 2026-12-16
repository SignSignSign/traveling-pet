import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { zodResolver } from '@hookform/resolvers/zod'
import { eachDayOfInterval, differenceInCalendarDays, format, isValid, parseISO } from 'date-fns'
import { zhCN } from 'date-fns/locale'
import { useFieldArray, useForm, useWatch } from 'react-hook-form'
import {
  ArrowDown, ArrowLeft, ArrowUp, CalendarDays, Check, CheckCircle2, ChevronRight, Clock3, Cloud,
  LoaderCircle, MapPin, Navigation, NotebookPen, Plus, Save, Trash2, WandSparkles,
} from 'lucide-react'
import { CITY_LANDMARKS, MAPS } from '@/game/config'
import type { MapId } from '@/game/types'
import { isSupabaseConfigured } from '@/lib/supabase'
import {
  createEmptyPlan, createPlanItem, getPlanProgress, getTravelPlanStatus, travelPlanSchema,
} from '@/lib/travelPlans'
import type { TravelPlan, TravelPlanDisplayStatus } from '@/lib/travelPlans'
import { useAppStore } from '@/store/useAppStore'
import { localDataSyncLabel, useLocalDataSync } from '@/hooks/useLocalDataSync'
import { getPlanNavigation, useJourneyStore } from '@/store/useJourneyStore'
import { TravelWeatherCard } from '@/components/WeatherBits'
import { AI_WORK_EVENT, takePendingAIWorkAction } from '@/lib/aiWork'
import type { AIWorkAction } from '@/lib/aiWork'

const mapIds = Object.keys(MAPS) as MapId[]
const displayCity = (city: string) => MAPS[city as MapId]?.name ?? city
const sampleCityId = (city: string) => mapIds.find((id) => id === city || MAPS[id].name === city)
const errorText = (reason: unknown) => {
  if (reason && typeof reason === 'object' && 'code' in reason && reason.code === '42501') return '云端权限校验未通过，请重新登录后再试。'
  return reason instanceof Error ? reason.message : '操作暂时失败，请稍后重试'
}
const shortDate = (date: string) => format(parseISO(date), 'M月d日', { locale: zhCN })
const longDate = (date: string) => format(parseISO(date), 'M月d日 EEE', { locale: zhCN })
const statusLabels: Record<TravelPlanDisplayStatus, string> = { draft: '草稿', upcoming: '未开始', ongoing: '进行中', completed: '已完成' }
const filters: { id: 'all' | TravelPlanDisplayStatus; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'draft', label: '草稿' },
  { id: 'upcoming', label: '未开始' },
  { id: 'ongoing', label: '进行中' },
  { id: 'completed', label: '已完成' },
]
type PlanFilter = typeof filters[number]['id']

type AIPlanAction = Extract<AIWorkAction, { type: 'create_travel_plan' }>
function planFromAIWork(action: AIPlanAction): TravelPlan {
  const base = createEmptyPlan(action.city)
  const map = sampleCityId(action.city)
  const landmarks = map ? CITY_LANDMARKS[map] ?? [] : []
  return travelPlanSchema.parse({
    ...base,
    plan_name: action.planName,
    destination_city: action.city,
    start_date: action.startDate,
    end_date: action.endDate,
    remark: action.remark,
    plan_status: 'draft',
    items: action.items.map((item, index) => {
      const landmark = landmarks.find((entry) => entry.name === item.landmarkName || entry.shortName === item.landmarkName)
      return {
        ...createPlanItem(item.visitDate, index),
        landmark_key: landmark?.id ?? null,
        landmark_name: item.landmarkName,
        visit_time: item.visitTime,
        stay_duration: item.stayDuration,
        note: item.note,
      }
    }),
  })
}

export default function TravelPlanner() {
  const navigate = useNavigate()
  const userId = useAppStore((state) => state.user?.id)
  const localSync = useLocalDataSync(userId)
  const defaultCity = useAppStore((state) => state.worldSettings.map)
  const plans = useJourneyStore((state) => state.plans)
  const loading = useJourneyStore((state) => state.loading)
  const syncError = useJourneyStore((state) => state.error)
  const load = useJourneyStore((state) => state.load)
  const savePlan = useJourneyStore((state) => state.savePlan)
  const removePlan = useJourneyStore((state) => state.removePlan)
  const activePlanId = useJourneyStore((state) => state.activePlanId)
  const setActivePlan = useJourneyStore((state) => state.setActivePlan)
  const [editing, setEditing] = useState<TravelPlan | null>(null)
  const [aiAssisted, setAIAssisted] = useState(false)
  const [filter, setFilter] = useState<PlanFilter>('all')
  const [loadError, setLoadError] = useState('')
  const [message, setMessage] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  useEffect(() => {
    if (!userId) return
    void load(userId).catch((reason: unknown) => setLoadError(errorText(reason)))
  }, [userId, load])

  useEffect(() => {
    const applyAction = (action: AIWorkAction) => {
      if (action.type !== 'create_travel_plan') return
      try {
        setEditing(planFromAIWork(action))
        setAIAssisted(true)
        setMessage('')
        setLoadError('')
      } catch {
        setLoadError('AI 生成的行程日期或安排有误，请让它重新整理后再试。')
      }
    }
    const pending = takePendingAIWorkAction('create_travel_plan')
    if (pending) applyAction(pending)
    const onAction = (event: Event) => applyAction((event as CustomEvent<AIWorkAction>).detail)
    window.addEventListener(AI_WORK_EVENT, onAction)
    return () => window.removeEventListener(AI_WORK_EVENT, onAction)
  }, [])

  const visiblePlans = useMemo(() => plans.filter((plan) => filter === 'all' || getTravelPlanStatus(plan) === filter), [filter, plans])

  const createPlan = () => {
    setMessage('')
    setLoadError('')
    setAIAssisted(false)
    setEditing(createEmptyPlan(defaultCity))
  }

  const save = async (plan: TravelPlan) => {
    if (!userId) throw new Error('请先登录再保存行程')
    const saved = await savePlan(userId, plan)
    setEditing(null)
    setAIAssisted(false)
    setFilter('all')
    setLoadError('')
    setMessage(`${saved.plan_status === 'draft' ? '草稿' : '行程'}已保存到本机 SQLite${isSupabaseConfigured ? '，云端将自动同步' : ''}`)
  }

  const remove = async (planId: string) => {
    if (!userId) return
    setDeletingId(planId)
    setLoadError('')
    try {
      await removePlan(userId, planId)
      setConfirmDeleteId(null)
      setMessage('行程已删除')
    } catch (reason) {
      setLoadError(errorText(reason))
    } finally {
      setDeletingId(null)
    }
  }

  const startRoaming = (plan: TravelPlan) => {
    const map = sampleCityId(plan.destination_city)
    if (!map) {
      setLoadError('这个城市尚未开放 3D 漫游，行程、天气与收藏功能仍可使用。')
      return
    }
    if (getPlanNavigation(plan, map).length === 0) {
      setLoadError('请先在这份行程中添加当前城市可漫游的地标。')
      return
    }
    setActivePlan(plan.id)
    navigate(`/explore/${map}`)
  }

  if (editing) {
    return <TravelPlanEditor plan={editing} aiAssisted={aiAssisted} syncState={localSync} onBack={() => { setEditing(null); setAIAssisted(false) }} onSave={save} />
  }

  return (
    <div className="travel-planner">
      <div className="planner-toolbar">
        <div><span>MY JOURNEYS</span><h3>我的旅行计划</h3><p>{plans.length > 0 ? `${plans.length} 份行程，打卡进度会与城市漫游同步。` : '把想去的风景，排成可以慢慢走完的日子。'}</p></div>
        <button className="planner-primary" onClick={createPlan} disabled={!userId}><Plus /> 新建行程</button>
      </div>
      <StorageBadge state={localSync} />
      {isSupabaseConfigured && !userId && <div className="planner-feedback is-error" role="alert">请先登录旅行账号，再打开行程规划中心。</div>}
      {(loadError || syncError) && <div className="planner-feedback is-error" role="alert">{loadError || syncError}</div>}
      {message && <div className="planner-feedback" role="status"><Check />{message}</div>}
      {loading && plans.length === 0 ? <div className="planner-loading" role="status"><LoaderCircle /> 正在读取旅行笔记…</div> : plans.length === 0 ? (
        <div className="planner-empty">
          <span><NotebookPen /></span><h3>下一段旅程，从这里开始</h3>
          <p>选择目的地与日期，再为每一天安排景点、出发时间和停留时长。</p>
          <button onClick={createPlan} disabled={!userId}><Plus /> 创建第一份行程</button>
        </div>
      ) : (
        <>
          <div className="planner-filters" role="tablist" aria-label="按行程状态筛选">
            {filters.map((item) => {
              const count = item.id === 'all' ? plans.length : plans.filter((plan) => getTravelPlanStatus(plan) === item.id).length
              return <button type="button" role="tab" aria-selected={filter === item.id} className={filter === item.id ? 'is-active' : ''} key={item.id} onClick={() => setFilter(item.id)}>{item.label}<span>{count}</span></button>
            })}
          </div>
          {visiblePlans.length === 0 ? <div className="planner-filter-empty">这个分类里还没有行程。</div> : <div className="planner-list">
            {visiblePlans.map((plan) => {
              const days = differenceInCalendarDays(parseISO(plan.end_date), parseISO(plan.start_date)) + 1
              const status = getTravelPlanStatus(plan)
              const progress = getPlanProgress(plan)
              const map = sampleCityId(plan.destination_city)
              const canRoam = Boolean(map && getPlanNavigation(plan, map).length)
              return (
                <article className={`planner-card planner-status-${status}`} key={plan.id}>
                  <button className="planner-card-main" onClick={() => { setMessage(''); setEditing(structuredClone(plan)) }}>
                    <span className="planner-city-mark"><MapPin /></span>
                    <span className="planner-card-copy">
                      <span><strong>{plan.plan_name}</strong><i className={`is-${status}`}>{statusLabels[status]}</i></span>
                      <small>{displayCity(plan.destination_city)} · {days} 天 · {plan.items.length} 项安排</small>
                      <span className="planner-card-date"><CalendarDays />{shortDate(plan.start_date)} — {shortDate(plan.end_date)}</span>
                      <span className="planner-progress-copy"><span>已打卡 {progress.checked}/{progress.total}</span><b>{progress.percent}%</b></span>
                      <span className="planner-progress-track" aria-label={`行程完成 ${progress.percent}%`}><i style={{ width: `${progress.percent}%` }} /></span>
                    </span>
                    <ChevronRight />
                  </button>
                  <div className="planner-card-actions">
                    <button onClick={() => { setMessage(''); setEditing(structuredClone(plan)) }}>{plan.plan_status === 'draft' ? '继续规划' : '查看与编辑'}</button>
                    <button className="planner-roam-button" disabled={!canRoam} title={canRoam ? '按行程顺序生成城市导航路线' : '添加可漫游地标后即可导航'} onClick={() => startRoaming(plan)}><Navigation />{activePlanId === plan.id ? '继续导航' : '开始漫游'}</button>
                    <button className="planner-delete" aria-label={`删除行程${plan.plan_name}`} onClick={() => setConfirmDeleteId(confirmDeleteId === plan.id ? null : plan.id)}><Trash2 /></button>
                  </div>
                  {confirmDeleteId === plan.id && <div className="planner-delete-confirm" role="group" aria-label="确认删除行程"><span>删除后无法恢复，确定吗？</span><button onClick={() => setConfirmDeleteId(null)}>取消</button><button disabled={deletingId === plan.id} onClick={() => void remove(plan.id)}>{deletingId === plan.id ? '正在删除…' : '确认删除'}</button></div>}
                </article>
              )
            })}
          </div>}
        </>
      )}
    </div>
  )
}

function StorageBadge({ state }: { state: ReturnType<typeof useLocalDataSync> }) {
  return <div className={`planner-storage ${isSupabaseConfigured ? 'is-cloud' : ''}`}>{isSupabaseConfigured ? <Cloud /> : <NotebookPen />}<span>{localDataSyncLabel(state)}</span></div>
}

function TravelPlanEditor({ plan, aiAssisted, syncState, onBack, onSave }: { plan: TravelPlan; aiAssisted: boolean; syncState: ReturnType<typeof useLocalDataSync>; onBack: () => void; onSave: (plan: TravelPlan) => Promise<void> }) {
  const [submitError, setSubmitError] = useState('')
  const { register, control, handleSubmit, formState: { errors, isSubmitting } } = useForm<TravelPlan>({
    resolver: zodResolver(travelPlanSchema),
    defaultValues: plan,
    mode: 'onBlur',
  })
  const { fields, append, remove, move } = useFieldArray({ control, name: 'items', keyName: 'fieldKey' })
  const startDate = useWatch({ control, name: 'start_date' })
  const endDate = useWatch({ control, name: 'end_date' })
  const city = useWatch({ control, name: 'destination_city' })
  const items = useWatch({ control, name: 'items' })
  const checkedCount = items.filter((item) => item.is_checked_in).length

  const dates = useMemo(() => {
    const start = parseISO(startDate)
    const end = parseISO(endDate)
    if (!isValid(start) || !isValid(end) || end < start || differenceInCalendarDays(end, start) > 30) return []
    return eachDayOfInterval({ start, end }).map((date) => format(date, 'yyyy-MM-dd'))
  }, [startDate, endDate])
  const extraDates = items.map((item) => item.visit_date).filter((date) => !dates.includes(date))
  const dayDates = [...new Set([...dates, ...extraDates])].sort()
  const mapCity = sampleCityId(city)
  const landmarks = mapCity && CITY_LANDMARKS[mapCity]?.length ? CITY_LANDMARKS[mapCity] : []

  const persist = async (values: TravelPlan, status: TravelPlan['plan_status']) => {
    setSubmitError('')
    const normalizedItems = values.items.map((item) => {
      const original = plan.items.find((entry) => entry.id === item.id)
      const renamed = Boolean(original && original.landmark_name !== item.landmark_name)
      const landmark = landmarks.find((entry) => entry.id === item.landmark_key || entry.name === item.landmark_name || entry.shortName === item.landmark_name)
      return {
        ...item,
        landmark_key: landmark?.id ?? (renamed ? null : item.landmark_key),
        is_checked_in: renamed ? false : item.is_checked_in,
        checked_in_at: renamed ? null : item.checked_in_at,
      }
    })
    const allChecked = normalizedItems.length > 0 && normalizedItems.every((item) => item.is_checked_in)
    const nextStatus = status !== 'draft' && allChecked ? 'completed' : status === 'completed' ? 'planned' : status
    try {
      await onSave({ ...values, items: normalizedItems, plan_status: nextStatus })
    } catch (reason) {
      setSubmitError(errorText(reason))
    }
  }
  const invalid = () => setSubmitError('请检查行程名称、日期与每日安排，标红处需要修改。')
  const submit = handleSubmit((values) => persist(values, plan.plan_status === 'draft' ? 'planned' : plan.plan_status), invalid)
  const saveDraft = handleSubmit((values) => persist(values, 'draft'), invalid)

  return (
    <div className="travel-planner planner-editor">
      <div className="planner-editor-nav"><button onClick={onBack}><ArrowLeft /> 所有行程</button><StorageBadge state={syncState} /></div>
      <form onSubmit={submit} noValidate>
        <div className="planner-form-heading"><span>PLAN YOUR DAYS</span><h3>{plan.plan_status === 'draft' ? '安排一段新旅程' : '继续完善旅程'}</h3><p>先定下目的地和日期，再慢慢填满每一天。漫游打卡会自动勾选对应景点。</p></div>
        {aiAssisted && <div className="planner-ai-review" role="status"><WandSparkles /><div><strong>小柯基已填好这份行程</strong><span>请检查日期、景点与停留时长，修改后再保存；未点击保存前不会写入账号。</span></div></div>}
        {items.length > 0 && <div className="planner-editor-progress"><CheckCircle2 /><span>已完成 {checkedCount} / {items.length} 项</span><div><i style={{ width: `${Math.round(checkedCount / items.length * 100)}%` }} /></div></div>}
        <div className="planner-basics">
          <label className="planner-field planner-name-field"><span>行程名称</span><input autoFocus maxLength={80} placeholder="例如：上海周末漫游记" {...register('plan_name')} />{errors.plan_name && <small>{errors.plan_name.message}</small>}</label>
          <label className="planner-field"><span>目的地</span><input maxLength={80} list="planner-city-suggestions" placeholder="填写任意城市，例如桂林、东京" {...register('destination_city')} /><datalist id="planner-city-suggestions">{mapIds.map((id) => <option key={id} value={MAPS[id].name} />)}</datalist>{errors.destination_city && <small>{errors.destination_city.message}</small>}</label>
          <label className="planner-field"><span>出发日期</span><input type="date" {...register('start_date')} />{errors.start_date && <small>{errors.start_date.message}</small>}</label>
          <label className="planner-field"><span>返程日期</span><input type="date" {...register('end_date')} />{errors.end_date && <small>{errors.end_date.message}</small>}</label>
          <label className="planner-field planner-remark-field"><span>旅程备注</span><textarea rows={2} maxLength={1000} placeholder="交通、住宿或想提醒自己记住的事…" {...register('remark')} />{errors.remark && <small>{errors.remark.message}</small>}</label>
        </div>
        <TravelWeatherCard city={city} startDate={startDate} endDate={endDate} />

        <div className="planner-schedule-heading"><div><span>DAILY ITINERARY</span><h3>每日安排</h3></div><small>{dates.length > 0 ? `${dates.length} 天 · 用箭头调整当天顺序` : '请先选择有效日期'}</small></div>
        <datalist id={`planner-landmarks-${city}`}>{landmarks.map((landmark) => <option key={landmark.id} value={landmark.name} />)}</datalist>
        <div className="planner-days">
          {dayDates.map((date) => {
            const dayItems = fields.map((field, index) => ({ field, index })).filter(({ index }) => items[index]?.visit_date === date)
            const outside = !dates.includes(date)
            return (
              <section className={`planner-day ${outside ? 'is-outside' : ''}`} key={date}>
                <header><div><CalendarDays /><strong>{longDate(date)}</strong>{outside && <span>日期范围外，请调整行程日期或删除此项</span>}</div><button type="button" disabled={outside} onClick={() => append(createPlanItem(date, fields.length))}><Plus /> 添加景点</button></header>
                {dayItems.length === 0 ? <p className="planner-day-empty">这一天还没有安排，可以留一点时间随意走走。</p> : dayItems.map(({ field, index }, position) => (
                  <div className={`planner-item ${errors.items?.[index] ? 'has-error' : ''} ${items[index]?.is_checked_in ? 'is-checked' : ''}`} key={field.fieldKey}>
                    <input type="hidden" {...register(`items.${index}.id`)} />
                    <input type="hidden" {...register(`items.${index}.landmark_key`, { setValueAs: (value) => value || null })} />
                    <input type="hidden" {...register(`items.${index}.checked_in_at`, { setValueAs: (value) => value || null })} />
                    <input type="hidden" {...register(`items.${index}.visit_date`)} />
                    <input type="hidden" {...register(`items.${index}.sort_order`, { valueAsNumber: true })} />
                    <span className="planner-item-index">{String(position + 1).padStart(2, '0')}</span>
                    <div className="planner-item-fields">
                      <label className="planner-item-place"><span>目的地景点</span><input maxLength={100} list={`planner-landmarks-${city}`} placeholder="选择景点，或填写想去的安排" {...register(`items.${index}.landmark_name`)} />{errors.items?.[index]?.landmark_name && <small>{errors.items[index]?.landmark_name?.message}</small>}</label>
                      <label><span>到达时间</span><input type="time" {...register(`items.${index}.visit_time`)} />{errors.items?.[index]?.visit_time && <small>{errors.items[index]?.visit_time?.message}</small>}</label>
                      <label><span>停留 / 分钟</span><input type="number" min={15} max={1440} step={15} {...register(`items.${index}.stay_duration`, { valueAsNumber: true })} />{errors.items?.[index]?.stay_duration && <small>{errors.items[index]?.stay_duration?.message}</small>}</label>
                      <label className="planner-item-note"><span>备注</span><input maxLength={500} placeholder="门票、路线或其他提醒" {...register(`items.${index}.note`)} />{errors.items?.[index]?.note && <small>{errors.items[index]?.note?.message}</small>}</label>
                    </div>
                    <div className="planner-item-actions">
                      <label className="planner-item-check" title="漫游打卡会自动更新，也可手动调整"><input type="checkbox" {...register(`items.${index}.is_checked_in`)} /><CheckCircle2 /><span>已打卡</span></label>
                      <button type="button" disabled={position === 0} aria-label={`上移${longDate(date)}第${position + 1}项安排`} onClick={() => move(index, dayItems[position - 1].index)}><ArrowUp /></button>
                      <button type="button" disabled={position === dayItems.length - 1} aria-label={`下移${longDate(date)}第${position + 1}项安排`} onClick={() => move(index, dayItems[position + 1].index)}><ArrowDown /></button>
                      <button type="button" className="planner-item-remove" aria-label={`删除${longDate(date)}第${position + 1}项安排`} onClick={() => remove(index)}><Trash2 /></button>
                    </div>
                  </div>
                ))}
              </section>
            )
          })}
          {dayDates.length === 0 && <div className="planner-no-days"><Clock3 /> 选择出发与返程日期后，就可以安排每天要去的地方。</div>}
        </div>
        <div className="planner-save-bar">
          <div>{submitError ? <span className="planner-submit-error" role="alert">{submitError}</span> : <span><Save /> 草稿也可随时保存，正式行程会按日期显示状态。</span>}</div>
          <div className="planner-save-actions"><button type="button" className="planner-draft-save" disabled={isSubmitting} onClick={() => void saveDraft()}>{isSubmitting ? <LoaderCircle /> : <NotebookPen />}保存草稿</button><button className="planner-primary" type="submit" disabled={isSubmitting}>{isSubmitting ? <LoaderCircle /> : <Save />}{isSubmitting ? '正在保存…' : '保存行程'}</button></div>
        </div>
      </form>
    </div>
  )
}
