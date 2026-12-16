import { LoaderCircle, PawPrint } from 'lucide-react'

export default function AppLoading({ label = '正在找到你的小屋…', progress }: { label?: string; progress?: number }) {
  const value = progress === undefined ? undefined : Math.max(0, Math.min(100, Math.round(progress)))
  return <main className="app-loading" role="status" aria-live="polite">
    <div className="app-loading-card">
      <span className="app-loading-mark"><PawPrint /></span>
      <span className="app-loading-brand">萌宠旅行大师</span>
      <strong>{label}</strong>
      <div className={`app-loading-track${value === undefined ? ' is-indeterminate' : ''}`} aria-hidden="true"><i style={value === undefined ? undefined : { width: `${value}%` }} /></div>
      <small>{value === undefined ? '整理账号与本地旅行笔记' : value < 100 ? `正在准备角色与风景 · ${value}%` : '小屋已经准备好'}</small>
      <LoaderCircle className="app-loading-spinner" />
    </div>
  </main>
}
