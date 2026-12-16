import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import {
  ArrowLeft, ArrowRight, CalendarDays, Check, CheckCircle2, Clock3, Cloud,
  LoaderCircle, MapPin, NotebookPen, Pencil, Plus, RotateCcw, RotateCw, Trash2,
} from 'lucide-react'
import {
  CALENDAR_WEEKDAYS, formatFullDate, getFestivals, getLunarLabel, toDateKey,
} from '@/lib/calendar'
import {
  createCalendarMemo, deleteCalendarMemo, fetchCalendarAgenda, itemsOnDate, plansOnDate,
  saveCalendarMemo,
} from '@/lib/calendarAgenda'
import type { CalendarAgenda, CalendarMemo, CalendarTravelPlan } from '@/lib/calendarAgenda'
import { MAPS } from '@/game/config'
import type { MapId } from '@/game/types'
import { isSupabaseConfigured } from '@/lib/supabase'
import { useAppStore } from '@/store/useAppStore'
import { localDataSyncLabel, useLocalDataSync } from '@/hooks/useLocalDataSync'
import { syncLocalData } from '@/lib/localSync'
import { useJourneyStore } from '@/store/useJourneyStore'
import { WeatherDateBadge } from '@/components/WeatherBits'
import { AI_WORK_EVENT, takePendingAIWorkAction } from '@/lib/aiWork'
import type { AIWorkAction } from '@/lib/aiWork'

const emptyAgenda: CalendarAgenda = { plans: [], memos: [] }
const errorText = (reason: unknown) => reason instanceof Error ? reason.message : '操作暂时失败，请稍后重试'
const shortDate = (date: string) => `${Number(date.slice(5, 7))}月${Number(date.slice(8, 10))}日`

export default function CalendarShell() {
  const userId = useAppStore((state) => state.user?.id)
  const localSync = useLocalDataSync(userId)
  const journeyPlans = useJourneyStore((state) => state.plans)
  const journeyLoading = useJourneyStore((state) => state.loading)
  const loadJourney = useJourneyStore((state) => state.load)
  const [today] = useState(() => new Date())
  const minYear = today.getFullYear() - 3
  const maxYear = today.getFullYear() + 3
  const [month, setMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1))
  const [selectedDate, setSelectedDate] = useState(() => new Date(today.getFullYear(), today.getMonth(), today.getDate()))
  const [agenda, setAgenda] = useState<CalendarAgenda>(emptyAgenda)
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [reloadIndex, setReloadIndex] = useState(0)
  const [aiMemoDraft, setAIMemoDraft] = useState<CalendarMemo | null>(null)
  const [aiMemoVersion, setAIMemoVersion] = useState(0)
  const year = month.getFullYear()
  const monthIndex = month.getMonth()
  const monthValue = year * 12 + monthIndex
  const firstWeekday = new Date(year, monthIndex, 1).getDay()
  const days = new Date(year, monthIndex + 1, 0).getDate()
  const cells = [...Array<number | null>(firstWeekday).fill(null), ...Array.from({ length: days }, (_, index) => index + 1)]
  const selectedKey = toDateKey(selectedDate)
  const calendarPlans = useMemo<CalendarTravelPlan[]>(() => journeyPlans.map((plan) => ({
    id: plan.id,
    name: plan.plan_name,
    city: plan.destination_city,
    startDate: plan.start_date,
    endDate: plan.end_date,
    status: plan.plan_status,
    items: plan.items.map((item) => ({
      id: item.id,
      planId: plan.id,
      landmarkName: item.landmark_name,
      visitDate: item.visit_date,
      visitTime: item.visit_time,
      stayDuration: item.stay_duration,
      note: item.note,
      sortOrder: item.sort_order,
      checkedIn: item.is_checked_in,
    })),
  })), [journeyPlans])
  const selectedPlans = plansOnDate(calendarPlans, selectedKey)
  const selectedMemos = agenda.memos.filter((memo) => memo.eventDate === selectedKey)
  const syncing = loading || journeyLoading || localSync.status === 'syncing'

  useEffect(() => {
    const applyAction = (action: AIWorkAction) => {
      if (action.type !== 'add_calendar_memo') return
      const date = new Date(`${action.date}T12:00:00`)
      if (Number.isNaN(date.getTime()) || date.getFullYear() < minYear || date.getFullYear() > maxYear) {
        setLoadError(`备忘日期需要在 ${minYear}—${maxYear} 年之间。`)
        return
      }
      setMonth(new Date(date.getFullYear(), date.getMonth(), 1))
      setSelectedDate(date)
      setAIMemoDraft({ ...createCalendarMemo(action.date), title: action.title, note: action.note })
      setAIMemoVersion((value) => value + 1)
      setLoadError('')
    }
    const pending = takePendingAIWorkAction('add_calendar_memo')
    if (pending) applyAction(pending)
    const onAction = (event: Event) => applyAction((event as CustomEvent<AIWorkAction>).detail)
    window.addEventListener(AI_WORK_EVENT, onAction)
    return () => window.removeEventListener(AI_WORK_EVENT, onAction)
  }, [minYear, maxYear])

  useEffect(() => {
    let cancelled = false
    if (userId) void loadJourney(userId).catch(() => undefined)
    void Promise.resolve().then(() => {
      if (cancelled) return
      if (!userId) {
        setAgenda(emptyAgenda)
        setLoading(false)
        return
      }
      setLoading(true)
      setLoadError('')
      void fetchCalendarAgenda(userId, month).then((result) => {
        if (!cancelled) setAgenda({ plans: [], memos: result.memos })
      }).catch((reason: unknown) => {
        if (!cancelled) setLoadError(errorText(reason))
      }).finally(() => {
        if (!cancelled) setLoading(false)
      })
    })
    return () => { cancelled = true }
  }, [userId, month, reloadIndex, loadJourney])

  const selectMonth = (next: Date) => {
    const selectedDay = Math.min(selectedDate.getDate(), new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate())
    setMonth(new Date(next.getFullYear(), next.getMonth(), 1))
    setSelectedDate(new Date(next.getFullYear(), next.getMonth(), selectedDay))
  }

  const goToToday = () => {
    setMonth(new Date(today.getFullYear(), today.getMonth(), 1))
    setSelectedDate(new Date(today.getFullYear(), today.getMonth(), today.getDate()))
  }

  const saveMemo = async (memo: CalendarMemo) => {
    if (!userId) throw new Error('请先登录再保存备忘')
    const saved = await saveCalendarMemo(userId, memo)
    setAIMemoDraft(null)
    setAgenda((current) => {
      const exists = current.memos.some((item) => item.id === saved.id)
      const memos = exists ? current.memos.map((item) => item.id === saved.id ? saved : item) : [...current.memos, saved]
      return { ...current, memos: memos.sort((a, b) => a.eventDate.localeCompare(b.eventDate) || a.title.localeCompare(b.title)) }
    })
  }

  const removeMemo = async (memoId: string) => {
    if (!userId) throw new Error('请先登录再删除备忘')
    await deleteCalendarMemo(userId, memoId)
    setAgenda((current) => ({ ...current, memos: current.memos.filter((memo) => memo.id !== memoId) }))
  }

  return (
    <div className="calendar-shell">
      <div className="calendar-cloud-row">
        <div className={`calendar-cloud-badge ${isSupabaseConfigured ? 'is-cloud' : ''}`}>
          {isSupabaseConfigured ? <Cloud /> : <CalendarDays />}
          <span>{localDataSyncLabel(localSync)}</span>
        </div>
        <button type="button" className="calendar-refresh-button" disabled={syncing || !userId} onClick={() => {
          if (!userId) return
          void syncLocalData(userId).catch(() => undefined).then(() => setReloadIndex((value) => value + 1))
        }}><RotateCw className={syncing ? 'is-spinning' : ''} />{syncing ? '同步中' : '重新同步'}</button>
      </div>
      {loadError && <div className="calendar-feedback is-error" role="alert">{loadError}</div>}
      <div className="calendar-layout">
        <div className="calendar-month-view">
          <div className="calendar-toolbar">
            <button aria-label="上一个月" disabled={monthValue <= minYear * 12} onClick={() => selectMonth(new Date(year, monthIndex - 1, 1))}><ArrowLeft /></button>
            <div className="calendar-month-title">
              <select aria-label="选择年份" value={year} onChange={(event) => selectMonth(new Date(Number(event.target.value), monthIndex, 1))}>
                {Array.from({ length: 7 }, (_, index) => minYear + index).map((item) => <option key={item} value={item}>{item} 年</option>)}
              </select>
              <strong>{monthIndex + 1} 月</strong>
            </div>
            <button aria-label="下一个月" disabled={monthValue >= maxYear * 12 + 11} onClick={() => selectMonth(new Date(year, monthIndex + 1, 1))}><ArrowRight /></button>
          </div>
          <button className="calendar-today-button" onClick={goToToday}><RotateCcw /> 回到今天</button>
          <div className="calendar-weekdays">{CALENDAR_WEEKDAYS.map((day) => <span key={day}>星期{day}</span>)}</div>
          <div className={`calendar-days ${syncing ? 'is-syncing' : ''}`}>
            {cells.map((day, index) => {
              if (!day) return <span className="calendar-day-empty" key={`empty-${index}`} aria-hidden="true" />
              const date = new Date(year, monthIndex, day)
              const key = toDateKey(date)
              const festivals = getFestivals(date)
              const plans = plansOnDate(calendarPlans, key)
              const memos = agenda.memos.filter((memo) => memo.eventDate === key)
              const checkedItems = itemsOnDate(calendarPlans, key).filter((item) => item.checkedIn)
              const isToday = key === toDateKey(today)
              const classes = [isToday ? 'is-today' : '', key === selectedKey ? 'is-selected' : '', plans.length ? 'has-travel' : '', memos.length ? 'has-mark' : '', checkedItems.length ? 'has-check-in' : '', festivals.length ? 'has-festival' : ''].filter(Boolean).join(' ')
              const caption = festivals[0] ?? plans[0]?.name ?? memos[0]?.title ?? ''
              const ariaParts = [formatFullDate(date), ...festivals, ...plans.map((plan) => `行程：${plan.name}`), ...memos.map((memo) => `备忘：${memo.title}`), checkedItems.length ? `${checkedItems.length} 个景点已打卡` : '']
              return (
                <button key={key} className={classes} aria-pressed={key === selectedKey} aria-label={ariaParts.filter(Boolean).join('，')} onClick={() => setSelectedDate(date)}>
                  <strong>{day}</strong>
                  <small>{caption}</small>
                  {plans.length > 0 && <span className="calendar-travel-pill">{plans.length > 1 ? `${plans.length} 段行程` : '出行'}</span>}
                  {memos.length > 0 && <span className="calendar-mark-dot" aria-hidden="true" />}
                  {checkedItems.length > 0 && <CheckCircle2 className="calendar-check-icon" aria-hidden="true" />}
                </button>
              )
            })}
          </div>
          <div className="calendar-legend"><span><i className="travel-dot" /> 出行计划</span><span><i className="mark-dot" /> 备忘</span><span><CheckCircle2 /> 已打卡</span><span><i className="festival-dot" /> 节日</span><span>红圈为今天</span></div>
        </div>
        <CalendarDateDetail
          key={`${selectedKey}-${aiMemoVersion}`}
          date={selectedDate}
          plans={selectedPlans}
          memos={selectedMemos}
          loading={syncing}
          initialMemo={aiMemoDraft?.eventDate === selectedKey ? aiMemoDraft : undefined}
          aiAssisted={aiMemoDraft?.eventDate === selectedKey}
          onSaveMemo={saveMemo}
          onDeleteMemo={removeMemo}
        />
      </div>
      <div className="calendar-shell-note"><CalendarDays /><span>可查看 {minYear}—{maxYear} 年。行程按起止日期自动高亮，打卡景点会显示完成标记。</span></div>
    </div>
  )
}

function CalendarDateDetail({ date, plans, memos, loading, initialMemo, aiAssisted, onSaveMemo, onDeleteMemo }: {
  date: Date
  plans: CalendarTravelPlan[]
  memos: CalendarMemo[]
  loading: boolean
  initialMemo?: CalendarMemo
  aiAssisted?: boolean
  onSaveMemo: (memo: CalendarMemo) => Promise<void>
  onDeleteMemo: (memoId: string) => Promise<void>
}) {
  const [editingMemo, setEditingMemo] = useState<CalendarMemo>(() => initialMemo ?? createCalendarMemo(toDateKey(date)))
  const [feedback, setFeedback] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const festivals = getFestivals(date)
  const lunar = getLunarLabel(date)
  const isEditing = memos.some((memo) => memo.id === editingMemo.id)

  const startNew = () => {
    setEditingMemo(createCalendarMemo(toDateKey(date)))
    setError('')
    setFeedback('')
  }

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (!editingMemo.title.trim()) {
      setError('请填写备忘标题')
      setFeedback('')
      return
    }
    setSaving(true)
    setError('')
    try {
      await onSaveMemo({ ...editingMemo, title: editingMemo.title.trim(), note: editingMemo.note.trim() })
      setFeedback(isEditing ? '备忘已更新到本机 SQLite，云端将自动同步' : '备忘已保存到本机 SQLite，云端将自动同步')
      setEditingMemo(createCalendarMemo(toDateKey(date)))
    } catch (reason) {
      setError(errorText(reason))
      setFeedback('')
    } finally {
      setSaving(false)
    }
  }

  const remove = async (memo: CalendarMemo) => {
    setDeletingId(memo.id)
    setError('')
    try {
      await onDeleteMemo(memo.id)
      if (editingMemo.id === memo.id) startNew()
      setFeedback('备忘已从本机 SQLite 删除，云端将自动同步')
    } catch (reason) {
      setError(errorText(reason))
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <aside className="calendar-date-detail" aria-label="日期行程与备忘详情">
      <div className="calendar-date-heading">
        <span>SELECTED DAY · 选中日期</span>
        <h3>{date.getMonth() + 1} 月 {date.getDate()} 日</h3>
        <p>{formatFullDate(date)}</p>
        {lunar && <small>农历 {lunar}</small>}
      </div>
      <div className="calendar-festival-list">
        <strong>节日</strong>
        {festivals.length ? <div>{festivals.map((festival) => <span key={festival}>{festival}</span>)}</div> : <p>这一天没有收录的节日</p>}
      </div>

      <section className="calendar-agenda-section" aria-label="当天行程">
        <div className="calendar-section-heading"><div><MapPin /><strong>当天行程</strong></div><span>{plans.length} 段</span></div>
        {loading ? <p className="calendar-agenda-empty"><LoaderCircle className="is-spinning" /> 正在同步行程…</p> : plans.length === 0 ? <p className="calendar-agenda-empty">这一天没有出行计划，可以留给自己慢慢安排。</p> : (
          <div className="calendar-plan-list">
            {plans.map((plan) => {
              const items = plan.items.filter((item) => item.visitDate === toDateKey(date))
              const city = MAPS[plan.city as MapId]?.name ?? plan.city
              return (
                <article className="calendar-plan-card" key={plan.id}>
                  <div className="calendar-plan-title"><div><strong>{plan.name}</strong><small>{city} · {shortDate(plan.startDate)}—{shortDate(plan.endDate)}</small></div><span>{plan.status === 'draft' ? '草稿' : plan.status === 'completed' ? '已完成' : '行程'}</span></div>
                  <WeatherDateBadge city={plan.city} date={toDateKey(date)} />
                  {items.length === 0 ? <p className="calendar-free-day">当天在行程日期内，尚未安排具体景点。</p> : <div className="calendar-agenda-items">{items.map((item) => (
                    <div className={`calendar-agenda-item ${item.checkedIn ? 'is-checked' : ''}`} key={item.id}>
                      <span className="calendar-item-check">{item.checkedIn ? <CheckCircle2 /> : <Clock3 />}</span>
                      <div><strong>{item.landmarkName}</strong><small>{item.visitTime} · 停留 {item.stayDuration} 分钟</small>{item.note && <p>{item.note}</p>}</div>
                      {item.checkedIn && <span className="calendar-checked-badge">已打卡</span>}
                    </div>
                  ))}</div>}
                </article>
              )
            })}
          </div>
        )}
      </section>

      <section className="calendar-memo-section" aria-label="当天备忘">
        <div className="calendar-section-heading"><div><NotebookPen /><strong>备忘日程</strong></div><button type="button" onClick={startNew}><Plus /> 新备忘</button></div>
        {memos.length > 0 && <div className="calendar-memo-list">{memos.map((memo) => (
          <article className="calendar-memo-card" key={memo.id}><div><strong>{memo.title}</strong>{memo.note && <p>{memo.note}</p>}</div><div><button type="button" aria-label={`编辑备忘${memo.title}`} onClick={() => { setEditingMemo({ ...memo }); setError(''); setFeedback('') }}><Pencil /></button><button type="button" disabled={deletingId === memo.id} aria-label={`删除备忘${memo.title}`} onClick={() => void remove(memo)}>{deletingId === memo.id ? <LoaderCircle className="is-spinning" /> : <Trash2 />}</button></div></article>
        ))}</div>}
        <form className="calendar-mark-form" onSubmit={save}>
          <h4>{aiAssisted ? '检查小柯基填写的备忘' : isEditing ? '编辑这条备忘' : '为这一天添加备忘'}</h4>
          <label htmlFor="calendar-memo-title">备忘标题 <span>{editingMemo.title.length}/100</span></label>
          <input id="calendar-memo-title" value={editingMemo.title} maxLength={100} placeholder="例如：尼莫的生日" onChange={(event) => setEditingMemo((current) => ({ ...current, title: event.target.value }))} aria-invalid={Boolean(error)} />
          <label htmlFor="calendar-memo-note">备注 <span>{editingMemo.note.length}/500</span></label>
          <textarea id="calendar-memo-note" value={editingMemo.note} maxLength={500} rows={3} placeholder="时间、地点或想提醒自己记住的事…" onChange={(event) => setEditingMemo((current) => ({ ...current, note: event.target.value }))} />
          {error && <p className="calendar-form-error" role="alert">{error}</p>}
          <div className="calendar-mark-actions"><button type="submit" className="calendar-save-button" disabled={saving}>{saving ? <LoaderCircle className="is-spinning" /> : <Check />}{saving ? '正在保存…' : isEditing ? '更新备忘' : '保存备忘'}</button>{isEditing && <button type="button" className="calendar-cancel-button" onClick={startNew}>取消编辑</button>}</div>
          <p className="calendar-form-feedback" role="status">{feedback}</p>
        </form>
      </section>
    </aside>
  )
}
