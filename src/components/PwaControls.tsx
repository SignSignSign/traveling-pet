import { useEffect, useRef, useState } from 'react'
import { Check, CloudOff, Download, MonitorDown, RefreshCw, Share, X } from 'lucide-react'
import { getInstallState, requestInstall, subscribeInstallPrompt } from '@/lib/pwa'

export function PwaInstallControl() {
  const [installState, setInstallState] = useState(getInstallState)
  const [showHelp, setShowHelp] = useState(false)
  useEffect(() => subscribeInstallPrompt(() => setInstallState(getInstallState())), [])
  const installed = window.matchMedia('(display-mode: standalone)').matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
  if (installed) return <div className="install-app-status"><Check /><span><strong>应用已安装</strong><small>可以从桌面或主屏幕直接打开</small></span></div>
  return <div className="install-app-control">
    <button className="install-app-button" onClick={() => { void requestInstall().then((prompted) => { if (!prompted) setShowHelp((value) => !value) }) }}>
      {installState === 'available' ? <Download /> : <MonitorDown />}<span><strong>安装到设备</strong><small>{installState === 'available' ? '像普通应用一样打开' : '查看桌面与手机安装方法'}</small></span>
    </button>
    {showHelp && <div className="install-app-help">
      <p><MonitorDown /><span><strong>电脑</strong>Chrome / Edge 地址栏右侧点击“安装”，或浏览器菜单选择“安装应用”。</span></p>
      <p><Share /><span><strong>iPhone / iPad</strong>Safari 点击“分享”，再选“添加到主屏幕”。</span></p>
      <p><Download /><span><strong>Android</strong>Chrome 菜单选择“安装应用”或“添加到主屏幕”。</span></p>
      <small>安装功能需要 HTTPS 或 localhost，并先在线打开一次应用。</small>
    </div>}
  </div>
}

export function PwaStatus() {
  const [online, setOnline] = useState(navigator.onLine)
  const [notice, setNotice] = useState('')
  const updateRef = useRef<(() => void) | null>(null)
  useEffect(() => {
    const onOnline = () => setOnline(true)
    const onOffline = () => setOnline(false)
    const onReady = () => setNotice('离线小屋已准备好')
    const onUpdate = (event: Event) => {
      updateRef.current = (event as CustomEvent<() => void>).detail
      setNotice('发现新版本')
    }
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    window.addEventListener('app:offline-ready', onReady)
    window.addEventListener('app:update-available', onUpdate)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
      window.removeEventListener('app:offline-ready', onReady)
      window.removeEventListener('app:update-available', onUpdate)
    }
  }, [])
  if (online && !notice) return null
  return <div className={`pwa-status${online ? '' : ' is-offline'}`} role="status">
    {online ? <RefreshCw /> : <CloudOff />}
    <span>{online ? notice : '当前离线 · 本地功能仍可使用'}</span>
    {online && notice === '发现新版本' && <button onClick={() => updateRef.current?.()}>更新</button>}
    {online && notice && <button className="pwa-status-close" onClick={() => setNotice('')} aria-label="关闭应用提示"><X /></button>}
  </div>
}
