import { useState } from 'react'
import { Check, CheckCircle2, ChevronRight, Heart, House, LoaderCircle, MapPin, Navigation, Route, Scan, X } from 'lucide-react'
import { MAPS } from '@/game/config'
import type { MapId } from '@/game/types'
import type { LandmarkViewerTarget } from '@/components/LandmarkViewer'
import { getPlanProgress } from '@/lib/travelPlans'
import type { TravelPlan } from '@/lib/travelPlans'
import { useAppStore } from '@/store/useAppStore'
import { getPlanNavigation, useJourneyStore } from '@/store/useJourneyStore'

export function LandmarkActionBar({ target, map, activePlan, onView, onToast }: {
  target: LandmarkViewerTarget
  map: MapId
  activePlan: TravelPlan | null
  onView: () => void
  onToast: (message: string) => void
}) {
  const userId = useAppStore((state) => state.user?.id)
  const favorites = useJourneyStore((state) => state.favorites)
  const saveFavorite = useJourneyStore((state) => state.saveFavorite)
  const removeFavorite = useJourneyStore((state) => state.removeFavorite)
  const checkIn = useJourneyStore((state) => state.checkIn)
  const [busy, setBusy] = useState<'favorite' | 'check' | null>(null)
  const city = MAPS[map].name
  const favorite = favorites.find((item) => item.city === city && item.landmarkKey === target.id)
  const routeStop = getPlanNavigation(activePlan, map).find((stop) => stop.landmark.id === target.id)
  const checked = Boolean(routeStop?.item.is_checked_in)

  const toggleFavorite = async () => {
    if (!userId || busy) return
    setBusy('favorite')
    try {
      if (favorite) {
        await removeFavorite(userId, favorite.id)
        onToast(`已从收藏柜移除${target.name}`)
      } else {
        const now = new Date().toISOString()
        await saveFavorite(userId, {
          id: crypto.randomUUID(), city, landmarkKey: target.id, name: target.name,
          detail: target.detail, modelUrl: target.modelUrl, source: 'roam', createdAt: now, updatedAt: now,
        })
        onToast(`已把${target.name}同步到小屋收藏柜`)
      }
    } catch (reason) {
      onToast(reason instanceof Error ? reason.message : '收藏同步失败，请稍后重试')
    } finally {
      setBusy(null)
    }
  }

  const markChecked = async () => {
    if (!userId || busy || checked) return
    setBusy('check')
    try {
      const result = await checkIn(userId, map, target)
      if (!result) {
        onToast('这个地标还不在行程中，可先在收藏柜一键加入行程')
        return
      }
      const progress = getPlanProgress(result.plan)
      onToast(result.alreadyChecked
        ? `${target.name}已经打过卡了`
        : `打卡成功！行程进度已更新为 ${progress.percent}%`)
    } catch (reason) {
      onToast(reason instanceof Error ? reason.message : '打卡同步失败，请稍后重试')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="landmark-action-dock" aria-label={`${target.name}漫游操作`}>
      <button className="landmark-action-main" onClick={onView} aria-label={`详观${target.name}`}><Scan /><span><strong>详观 {target.name}</strong><small>360° 旋转 · 多种光线</small></span><ChevronRight /></button>
      <button className={checked ? 'is-done' : ''} disabled={checked || busy === 'check'} onClick={() => void markChecked()} aria-label={checked ? `${target.name}已打卡` : `打卡${target.name}`}>{busy === 'check' ? <LoaderCircle /> : checked ? <CheckCircle2 /> : <Check />}<span>{checked ? '已打卡' : '打卡'}</span></button>
      <button className={favorite ? 'is-favorite' : ''} disabled={busy === 'favorite'} onClick={() => void toggleFavorite()} aria-label={favorite ? `取消收藏${target.name}` : `收藏${target.name}`}>{busy === 'favorite' ? <LoaderCircle /> : <Heart fill={favorite ? 'currentColor' : 'none'} />}<span>{favorite ? '已收藏' : '收藏'}</span></button>
    </div>
  )
}

export function JourneyNavigationCard({ plan, map, onTeleport, onClose, onHome }: {
  plan: TravelPlan
  map: MapId
  onTeleport: (landmarkId: string) => void
  onClose: () => void
  onHome: () => void
}) {
  const stops = getPlanNavigation(plan, map)
  const next = stops.find((stop) => !stop.item.is_checked_in)
  const progress = getPlanProgress(plan)
  return (
    <aside className="journey-navigation-card" aria-label="行程导航">
      <div className="journey-navigation-heading"><span><Route /> 行程导航</span><button aria-label="结束行程导航" title="结束导航，不会删除行程" onClick={onClose}><X /></button></div>
      <div className="journey-navigation-plan"><strong>{plan.plan_name}</strong><small>{MAPS[map].name} · {stops.length} 站 · 已打卡 {progress.checked}/{progress.total}</small></div>
      <div className="journey-navigation-progress" aria-label={`导航进度 ${progress.percent}%`}><i style={{ width: `${progress.percent}%` }} /></div>
      <ol className="journey-route-list">
        {stops.map((stop, index) => <li key={stop.item.id} className={`${stop.item.is_checked_in ? 'is-checked' : ''} ${next?.item.id === stop.item.id ? 'is-next' : ''}`}>
          <button onClick={() => onTeleport(stop.landmark.id)} aria-label={`前往${stop.landmark.name}`}>
            <span>{stop.item.is_checked_in ? <Check /> : index + 1}</span>
            <div><strong>{stop.landmark.name}</strong><small>{stop.item.visit_date.slice(5)} · {stop.item.visit_time}{stop.item.is_checked_in ? ' · 已打卡' : next?.item.id === stop.item.id ? ' · 下一站' : ''}</small></div>
            <Navigation />
          </button>
        </li>)}
      </ol>
      {next ? <button className="journey-next-button" onClick={() => onTeleport(next.landmark.id)}><MapPin /> 前往下一站：{next.landmark.shortName}<ChevronRight /></button> : <button className="journey-next-button is-complete" onClick={onHome}><House /> 行程已完成，带着进度回小屋<ChevronRight /></button>}
    </aside>
  )
}
