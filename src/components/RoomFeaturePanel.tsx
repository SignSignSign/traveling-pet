import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import TravelPlanner from '@/components/TravelPlanner'
import CalendarShell from '@/components/CalendarShell'
import WeatherPanel from '@/components/WeatherPanel'
import FavoritesPanel from '@/components/FavoritesPanel'

export type RoomPanelId = 'travel' | 'calendar' | 'weather' | 'favorites'

const panelCopy = {
  travel: { title: '行程规划中心', eyebrow: 'DESK · 书桌与笔记本电脑' },
  calendar: { title: '日历日程', eyebrow: 'CALENDAR · 墙面月历' },
  weather: { title: '目的地天气', eyebrow: 'WINDOW · 窗边看天气' },
  favorites: { title: '我的收藏', eyebrow: 'CABINET · 景点与行程' },
}

export default function RoomFeaturePanel({ panel, onClose }: { panel: RoomPanelId; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null)
  useEffect(() => { closeRef.current?.focus() }, [])
  const copy = panelCopy[panel]
  return (
    <section className={`world-panel room-feature-panel room-${panel}-panel`} role="dialog" aria-modal="true" aria-label={copy.title} onKeyDown={(event) => { if (event.key === 'Escape') onClose() }}>
      <header className="panel-header"><div><span>{copy.eyebrow}</span><h2>{copy.title}</h2></div><button ref={closeRef} className="panel-close" onClick={onClose} aria-label="关闭面板"><X /></button></header>
      {panel === 'travel' && <TravelPlanner />}
      {panel === 'calendar' && <CalendarShell />}
      {panel === 'weather' && <WeatherPanel />}
      {panel === 'favorites' && <FavoritesPanel />}
    </section>
  )
}
