import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import {
  ArrowLeft, ArrowRight, Building2, CalendarDays, Check, ChevronRight, CloudFog, CloudSun, Compass, Eye, Footprints,
  Globe2, Heart, HelpCircle, House, Keyboard, Landmark, LogOut, Map, MapPin, Mouse, Navigation, NotebookPen,
  Pause, PawPrint, Play, RotateCcw, Scan, Settings, Sun, Trees, UserRound, Waves,
  Maximize2, Minimize2, Volume2, VolumeX, X, ZoomIn, ZoomOut,
} from 'lucide-react'
import '../App.css'
import { RoamWorld } from '@/game/world'
import { WorldAudio } from '@/game/audio'
import { AVATARS, CITY_LANDMARKS, MAPS, WORLD } from '@/game/config'
import { DEFAULT_SETTINGS } from '@/game/types'
import type { AvatarId, MapId, QualityId, WorldMode, WorldSettings, WorldSnapshot } from '@/game/types'
import LandmarkViewer from '@/components/LandmarkViewer'
import type { LandmarkViewerTarget } from '@/components/LandmarkViewer'
import RoomFeaturePanel from '@/components/RoomFeaturePanel'
import type { RoomPanelId } from '@/components/RoomFeaturePanel'
import AnimatedOverlay from '@/components/AnimatedOverlay'
import WelcomeGuide from '@/components/WelcomeGuide'
import WorldLoading from '@/components/WorldLoading'
import { PwaInstallControl } from '@/components/PwaControls'
import { JourneyNavigationCard, LandmarkActionBar } from '@/components/ExploreSync'
import AIFab from '@/components/AIFab'
import { SETTINGS_STORAGE_KEY } from '@/lib/settings'
import { isSupabaseConfigured } from '@/lib/supabase'
import { AI_WORK_EVENT, panelForAIWorkAction } from '@/lib/aiWork'
import type { AIWorkAction } from '@/lib/aiWork'
import { useAppStore } from '@/store/useAppStore'
import { getPlanNavigation, useJourneyStore } from '@/store/useJourneyStore'

type PanelId = 'mirror' | 'globe' | 'map' | 'settings' | 'help' | 'pause' | RoomPanelId | null
type BaseDestination = 'home' | 'plaza' | 'lake' | 'ruins' | 'landmark'
type MapDestination = BaseDestination | string

const initialSnapshot: WorldSnapshot = {
  ready: false,
  position: { x: 0, z: 0 },
  interaction: [],
  fps: 60,
  drawCalls: 0,
  triangles: 0,
  view: 'third',
  zoom: 50,
  overviewZoom: 45,
}

function landmarkViewingDistance(map: MapId) {
  return Math.min(56, Math.max(24, MAPS[map].landmarkHeight * 1.75))
}

export default function Home({ experience }: { experience: 'room' | 'explore' }) {
  const navigate = useNavigate()
  const params = useParams()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const worldRef = useRef<RoamWorld | null>(null)
  const audioRef = useRef<WorldAudio | null>(null)
  const settings = useAppStore((state) => state.worldSettings)
  const updateWorldSettings = useAppStore((state) => state.setWorldSettings)
  const userId = useAppStore((state) => state.user?.id)
  const userName = useAppStore((state) => state.user?.name)
  const signOut = useAppStore((state) => state.signOut)
  const homeName = `${userName?.trim() || '旅行家'}的小家`
  const journeyPlans = useJourneyStore((state) => state.plans)
  const activePlanId = useJourneyStore((state) => state.activePlanId)
  const loadJourney = useJourneyStore((state) => state.load)
  const setActivePlan = useJourneyStore((state) => state.setActivePlan)
  const setSettings = useCallback<React.Dispatch<React.SetStateAction<WorldSettings>>>((next) => updateWorldSettings(next), [updateWorldSettings])
  const requestedMap = params.cityName as MapId | undefined
  const initialMapRef = useRef<MapId>(experience === 'explore' && requestedMap && requestedMap in MAPS ? requestedMap : settings.map)
  const [mode, setMode] = useState<WorldMode>('roam')
  const [ready, setReady] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [loadProgress, setLoadProgress] = useState({ value: 4, label: '正在唤醒小屋…' })
  const [panel, setPanel] = useState<PanelId>(null)
  const [viewingLandmark, setViewingLandmark] = useState<LandmarkViewerTarget | null>(null)
  const [welcomeOpen, setWelcomeOpen] = useState(false)
  const [snapshot, setSnapshot] = useState<WorldSnapshot>(initialSnapshot)
  const [muted, setMuted] = useState(false)
  const [toast, setToast] = useState('')
  const [traveling, setTraveling] = useState(false)
  const [progress, setProgress] = useState({ avatar: false, travel: false })
  const [toolsCollapsed, setToolsCollapsed] = useState(false)
  const [accountBusy, setAccountBusy] = useState(false)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const showToast = useCallback((message: string) => {
    setToast(message)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(''), 2800)
  }, [])

  const closeWelcome = useCallback(() => {
    setWelcomeOpen(false)
    if (userId) {
      try { localStorage.setItem(`travel-welcome-v1:${userId}`, 'seen') } catch { /* Storage can be unavailable in private mode. */ }
    }
    if (!panel && !viewingLandmark) worldRef.current?.setInputEnabled(true)
  }, [panel, userId, viewingLandmark])

  const replayWelcome = useCallback(() => {
    setPanel(null)
    setWelcomeOpen(true)
    worldRef.current?.setInputEnabled(false)
  }, [])

  useEffect(() => {
    if (userId) void loadJourney(userId).catch(() => undefined)
  }, [userId, loadJourney])

  useEffect(() => {
    if (!ready || experience !== 'room' || !userId) return
    let seen = false
    try { seen = localStorage.getItem(`travel-welcome-v1:${userId}`) === 'seen' } catch { /* Show the guide when storage is unavailable. */ }
    if (seen) return
    const timer = window.setTimeout(() => {
      setWelcomeOpen(true)
      worldRef.current?.setInputEnabled(false)
    }, 0)
    return () => window.clearTimeout(timer)
  }, [experience, ready, userId])

  const activePlan = useMemo(() => journeyPlans.find((plan) => plan.id === activePlanId) ?? null, [journeyPlans, activePlanId])
  const navigationStops = useMemo(() => experience === 'explore' ? getPlanNavigation(activePlan, settings.map) : [], [activePlan, experience, settings.map])

  useEffect(() => {
    if (!ready || !worldRef.current) return
    worldRef.current.setNavigationRoute(navigationStops.map((stop) => ({
      x: stop.landmark.view.x,
      z: stop.landmark.view.z,
      completed: stop.item.is_checked_in,
    })))
  }, [ready, navigationStops])

  useEffect(() => {
    if (!canvasRef.current) return
    const audio = new WorldAudio()
    audioRef.current = audio
    let world: RoamWorld
    try {
      world = new RoamWorld(canvasRef.current, { ...settings, map: initialMapRef.current, view: 'third' }, {
        onReady: () => {
          setLoadProgress({ value: 100, label: '小屋已经准备好' })
          setReady(true)
        },
        onProgress: (value, label) => setLoadProgress({ value, label }),
        onSnapshot: setSnapshot,
        onViewChange: (view) => setSettings((current) => ({ ...current, view })),
        onInteract: (id) => {
          if (id === 'mirror' || id === 'globe' || id === 'travel' || id === 'calendar' || id === 'weather' || id === 'favorites') {
            setPanel(id)
            world.setInputEnabled(false)
            audio.chime('open')
          } else if (id === 'plaza') {
            setPanel('map')
            world.setInputEnabled(false)
            audio.chime('open')
          } else if (id === 'door' && experience === 'room') {
            world.teleport(WORLD.doorPosition.x, WORLD.doorPosition.z - 1.525, 0)
            setPanel('globe')
            world.setInputEnabled(false)
            audio.chime('open')
          } else if (id === 'door') {
            showToast('已穿过家门，按 E 可再次进出')
          } else if (id === 'stairs') {
            showToast('已切换楼层，按 E 可再次上下')
          }
        },
      }, audio)
    } catch (error) {
      console.error(error)
      setLoadError('当前浏览器无法启用 WebGL 3D 渲染。请开启浏览器硬件加速，或换用最新版 Chrome、Edge、Safari 后重试。')
      audio.dispose()
      return
    }
    worldRef.current = world
    world.initialize().catch((error: unknown) => {
      console.error(error)
      setLoadError(error instanceof Error ? error.message : '3D 世界初始化失败')
    })
    return () => {
      world.dispose()
      audio.dispose()
      if (toastTimer.current) clearTimeout(toastTimer.current)
    }
    // The world is intentionally created once; settings are applied through its public methods.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!ready || !worldRef.current) return
    const world = worldRef.current
    world.setMode('roam')
    world.setView('third')
    if (experience === 'explore') world.setMap(initialMapRef.current)
    setSettings((current) => ({ ...current, map: initialMapRef.current, view: 'third' }))
    showToast(experience === 'room' ? '欢迎回家！走近家具并按 E，或使用左侧功能入口' : `已抵达${MAPS[initialMapRef.current].name}，开始城市漫游吧`)
  }, [ready, experience, setSettings, showToast])

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings))
    } catch {
      // The world remains usable when private browsing blocks local storage.
    }
  }, [settings])

  useEffect(() => {
    audioRef.current?.setVolume(settings.volume)
    worldRef.current?.setSensitivity(settings.sensitivity)
    worldRef.current?.setReducedMotion(settings.reducedMotion)
    worldRef.current?.setSpeedMultiplier(settings.speedMultiplier)
  }, [settings.volume, settings.sensitivity, settings.reducedMotion, settings.speedMultiplier])

  const closePanel = useCallback(() => {
    setPanel(null)
    if (mode === 'roam') worldRef.current?.setInputEnabled(true)
  }, [mode])

  const openPanel = useCallback((id: Exclude<PanelId, null>) => {
    setPanel(id)
    worldRef.current?.setInputEnabled(false)
    audioRef.current?.chime('open')
  }, [])

  useEffect(() => {
    const onAIWorkAction = (event: Event) => {
      const action = (event as CustomEvent<AIWorkAction>).detail
      if (!action || action.type === 'none') return
      setViewingLandmark(null)
      worldRef.current?.setSuspended(false)
      openPanel(panelForAIWorkAction(action))
    }
    window.addEventListener(AI_WORK_EVENT, onAIWorkAction)
    return () => window.removeEventListener(AI_WORK_EVENT, onAIWorkAction)
  }, [openPanel])

  const openLandmarkViewer = useCallback((landmark: LandmarkViewerTarget) => {
    setViewingLandmark(landmark)
    worldRef.current?.setInputEnabled(false)
    worldRef.current?.setSuspended(true)
    audioRef.current?.chime('open')
  }, [])

  const closeLandmarkViewer = useCallback(() => {
    setViewingLandmark(null)
    worldRef.current?.setSuspended(false)
    if (mode === 'roam') worldRef.current?.setInputEnabled(true)
  }, [mode])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (mode !== 'roam') return
      if (event.key.toLowerCase() === 'v' && !panel && !viewingLandmark && !welcomeOpen) {
        worldRef.current?.toggleFirstPerson()
        return
      }
      if (event.key !== 'Escape') return
      if (welcomeOpen) closeWelcome()
      else if (viewingLandmark) closeLandmarkViewer()
      else if (panel) closePanel()
      else openPanel('pause')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mode, panel, viewingLandmark, welcomeOpen, closeWelcome, closeLandmarkViewer, closePanel, openPanel])

  const enterWorld = async () => {
    if (!ready) return
    await audioRef.current?.start()
    audioRef.current?.setVolume(settings.volume)
    audioRef.current?.setMuted(muted)
    worldRef.current?.setMode('roam')
    setMode('roam')
    setPanel(null)
    audioRef.current?.chime('travel')
    showToast(`欢迎回家，${AVATARS[settings.avatar].name}！先去镜子前看看吧`)
  }

  const toggleMute = async () => {
    await audioRef.current?.start()
    setMuted((value) => {
      audioRef.current?.setMuted(!value)
      return !value
    })
  }

  const selectAvatar = (avatar: AvatarId) => {
    setSettings((current) => ({ ...current, avatar }))
    worldRef.current?.setAvatar(avatar)
    setProgress((current) => ({ ...current, avatar: true }))
    audioRef.current?.chime('select')
    showToast(`已换上「${AVATARS[avatar].title}」，拖动画面即可绕到动物正面`)
  }

  const selectMap = (map: MapId) => {
    if (experience === 'room') {
      setSettings((current) => ({ ...current, map }))
      audioRef.current?.chime('travel')
      navigate(`/explore/${map}`)
      return
    }
    if (map === settings.map) {
      closePanel()
      showToast(`你已经在${MAPS[map].name}了`)
      return
    }
    setTraveling(true)
    setSettings((current) => ({ ...current, map }))
    worldRef.current?.setMap(map)
    navigate(`/explore/${map}`, { replace: true })
    setProgress((current) => ({ ...current, travel: true }))
    audioRef.current?.chime('travel')
    window.setTimeout(() => {
      setTraveling(false)
      closePanel()
      showToast(`已抵达${MAPS[map].name} · 中央广场`)
    }, 480)
  }

  const setQuality = (quality: QualityId) => {
    setSettings((current) => ({ ...current, quality }))
    worldRef.current?.setQuality(quality)
    showToast(`画质已切换为${quality === 'high' ? '精细' : quality === 'balanced' ? '均衡' : '流畅'}`)
  }

  const teleport = (destination: MapDestination) => {
    if (destination === 'home') {
      if (experience === 'room') showToast('你已经在家了，选一件家具开始吧')
      else navigate('/room')
      closePanel()
      return
    }
    const world = worldRef.current
    if (!world) return
    const cityLandmark = (CITY_LANDMARKS[settings.map] ?? []).find((landmark) => landmark.id === destination)
    if (cityLandmark) {
      world.teleport(cityLandmark.view.x, cityLandmark.view.z, cityLandmark.view.yaw)
    } else {
      if (destination === 'home') world.teleport(WORLD.homeSpawn.x, WORLD.homeSpawn.z, WORLD.homeSpawn.yaw)
      if (destination === 'plaza') world.teleport(0, 19.5, Math.PI)
      if (destination === 'lake') world.teleport(WORLD.lakeSpawn.x, WORLD.lakeSpawn.z, WORLD.lakeSpawn.yaw)
      if (destination === 'ruins') world.teleport(-10, 4, -Math.PI / 2)
      if (destination === 'landmark') {
        world.teleport(0, WORLD.landmarkPosition.z - landmarkViewingDistance(settings.map), Math.PI)
      }
    }
    closePanel()
    const labels: Record<BaseDestination, string> = { home: '已回到我的小家', plaza: '已前往中央广场', lake: MAPS[settings.map].water ? '已前往湖畔步道' : '已前往林间步道', ruins: '已前往苔痕遗迹', landmark: `已前往${MAPS[settings.map].landmarkName}` }
    showToast(cityLandmark ? `已前往${cityLandmark.name}` : labels[destination as BaseDestination])
  }

  const returnToIntro = () => {
    closePanel()
    navigate('/profile')
  }

  const handleAccountAction = async (action: 'logout' | 'switch') => {
    if (accountBusy) return
    setAccountBusy(true)
    try {
      await signOut()
      navigate(action === 'switch' ? '/login?switch=1' : '/login', { replace: true })
    } catch (reason) {
      showToast(reason instanceof Error ? reason.message : '暂时无法退出，请稍后重试')
      setAccountBusy(false)
    }
  }

  const resetSettings = () => {
    const reset = { ...DEFAULT_SETTINGS, avatar: settings.avatar, map: settings.map }
    setSettings(reset)
    audioRef.current?.setVolume(reset.volume)
    worldRef.current?.setSensitivity(reset.sensitivity)
    worldRef.current?.setReducedMotion(reset.reducedMotion)
    worldRef.current?.setView(reset.view)
    setQuality(reset.quality)
    showToast('操作与画面设置已恢复默认')
  }

  const currentMap = MAPS[settings.map]
  const currentAvatar = AVATARS[settings.avatar]
  const CurrentMapIcon = mapIcons[settings.map]
  const atHome = Math.abs(snapshot.position.x) < 7.3 && Math.abs(snapshot.position.z) < 6
  const atPlaza = Math.hypot(snapshot.position.x, snapshot.position.z - 28) < 12
  const landmarkRadius = landmarkViewingDistance(settings.map) + 4
  const atLandmark = Math.hypot(snapshot.position.x, snapshot.position.z - WORLD.landmarkPosition.z) < landmarkRadius
  const nearbyCityLandmark = (CITY_LANDMARKS[settings.map] ?? []).find((landmark) =>
    Math.hypot(snapshot.position.x - landmark.position.x, snapshot.position.z - landmark.position.z) < landmark.radius + 10
    || Math.hypot(snapshot.position.x - landmark.view.x, snapshot.position.z - landmark.view.z) < 6
  )
  const locationName = experience === 'room' || atHome ? homeName : nearbyCityLandmark?.name ?? (atLandmark ? currentMap.landmarkName : atPlaza ? '中央广场' : currentMap.name)
  const detailLandmark: LandmarkViewerTarget | null = nearbyCityLandmark
    ? {
      id: nearbyCityLandmark.id,
      name: nearbyCityLandmark.name,
      detail: nearbyCityLandmark.detail,
      modelUrl: `${import.meta.env.BASE_URL}models/landmarks/${settings.map}/${nearbyCityLandmark.file}`,
    }
    : !CITY_LANDMARKS[settings.map] && atLandmark
      ? {
        id: `${settings.map}-landmark`,
        name: currentMap.landmarkName,
        detail: `${currentMap.name}城市地标 · 360° 全景详观`,
        modelUrl: `${import.meta.env.BASE_URL}models/landmarks/${settings.map}.glb`,
      }
      : null

  return (
    <main className={`world-app mode-${mode} view-${snapshot.view} ${panel || viewingLandmark || welcomeOpen ? 'has-panel' : ''} ${detailLandmark ? 'has-detail-target' : ''} ${toolsCollapsed ? 'tools-collapsed' : ''}`}>
      <div className="world-poster" aria-hidden="true" />
      <canvas ref={canvasRef} className="world-canvas" aria-label="城市漫游三维画面" />
      {!ready && !loadError && <WorldLoading progress={loadProgress.value} label={loadProgress.label} />}
      {mode === 'roam' && snapshot.view === 'first' && !panel && !viewingLandmark && !welcomeOpen && <div className="first-person-crosshair" aria-hidden="true" />}

      {mode === 'intro' && (
        <section className="intro-screen" aria-label="预登陆界面">
          <header className="intro-header">
            <Brand homeName={homeName} />
            <div className="intro-header-actions">
              <span className="version-chip">CHINA CITIES · 10</span>
              <IconButton label={muted ? '开启声音' : '静音'} onClick={toggleMute}>{muted ? <VolumeX /> : <Volume2 />}</IconButton>
            </div>
          </header>
          <div className="intro-location"><Navigation size={14} /> {currentMap.name} · 第一视角环游</div>
          <div className="intro-copy">
            <div className="intro-kicker"><span /> TRAVEL COMPANION</div>
            <h1>城市漫游</h1>
            <p>穿过森林与奶油色街巷，<br />在世界的另一头，也有一盏灯为你亮着。</p>
            <button className="enter-button" onClick={enterWorld} disabled={!ready}>
              <span className="enter-button-icon">{ready ? <PawPrint /> : <span className="loading-paw"><PawPrint /></span>}</span>
              <span><strong>{ready ? '出发去漫游' : '正在唤醒城市'}</strong><small>{ready ? '从我的小家开始' : '角色与风景准备中…'}</small></span>
              <ArrowRight className="enter-arrow" />
            </button>
            <div className="intro-controls"><span><Keyboard size={15} /> WASD 移动</span><span><Mouse size={15} /> 拖动视角</span><span><Footprints size={15} /> E 互动</span></div>
          </div>
          <div className="intro-footer"><span>和尼莫一起，慢慢看世界</span><span>建议佩戴耳机 <Volume2 size={13} /></span></div>
        </section>
      )}

      {mode === 'roam' && (
        <section className="hud" aria-label="漫游操作界面">
          <header className="hud-top">
            <div className="profile-block">
              <button className="avatar-button" onClick={() => navigate('/profile')} aria-label="打开个人设置">
                <img src={`${import.meta.env.BASE_URL}models/${currentAvatar.preview}`} alt={currentAvatar.title} />
                <span className="online-dot" />
              </button>
              <div className="location-block">
                <span className={`location-eyebrow${experience === 'room' ? ' room-location-eyebrow' : ''}`}>
                  {experience === 'room'
                    ? <><span>TRAVEL HOME</span><span>旅行主大厅</span></>
                    : currentMap.region}
                </span>
                <strong>{locationName}</strong>
                {experience !== 'room' && (
                  <span className="weather-line">
                    <CurrentMapIcon size={13} /> {currentMap.weather} · {currentMap.temperature}
                  </span>
                )}
              </div>
            </div>
            <div className="compass-strip" aria-hidden="true"><span>W</span><i /><span>N</span><i /><span>E</span><Compass size={15} /></div>
            <div className="hud-actions">
              <button className="mini-map-button" onClick={() => openPanel('map')} aria-label="打开城市地图">
                <span className="mini-map-road road-a" /><span className="mini-map-road road-b" />
                <span className="mini-map-home"><House size={12} /></span>
                <span className="mini-map-player" style={{ left: `${Math.max(12, Math.min(88, 50 + snapshot.position.x * 0.45))}%`, top: `${Math.max(12, Math.min(88, 72 - snapshot.position.z * 0.55))}%` }} />
                <Map size={14} className="mini-map-expand" />
              </button>
              <IconButton label={muted ? '开启声音' : '静音'} onClick={toggleMute}>{muted ? <VolumeX /> : <Volume2 />}</IconButton>
              <IconButton label="设置" onClick={() => openPanel('settings')}><Settings /></IconButton>
              <IconButton label={toolsCollapsed ? '展开工具栏' : '收起工具栏'} onClick={() => setToolsCollapsed((value) => !value)}>{toolsCollapsed ? <Maximize2 /> : <Minimize2 />}</IconButton>
              <IconButton label="暂停" onClick={() => openPanel('pause')}><Pause /></IconButton>
            </div>
          </header>

          {experience === 'room' ? <aside className="room-function-rail" aria-label="小屋功能入口">
            <div className="quest-heading"><span>小屋功能</span><small>5 个交互点</small></div>
            <button onClick={() => openPanel('travel')}><NotebookPen /><span><strong>行程规划</strong><small>二楼书桌</small></span><ChevronRight /></button>
            <button onClick={() => openPanel('calendar')}><CalendarDays /><span><strong>日历日程</strong><small>墙面月历</small></span><ChevronRight /></button>
            <button onClick={() => openPanel('weather')}><CloudSun /><span><strong>目的地天气</strong><small>落地窗边</small></span><ChevronRight /></button>
            <button onClick={() => openPanel('favorites')}><Heart /><span><strong>我的收藏</strong><small>二楼展示柜</small></span><ChevronRight /></button>
            <button onClick={() => openPanel('globe')}><Navigation /><span><strong>出门漫游</strong><small>选择城市</small></span><ChevronRight /></button>
          </aside> : activePlan && navigationStops.length > 0 ? <JourneyNavigationCard
            plan={activePlan}
            map={settings.map}
            onTeleport={teleport}
            onClose={() => setActivePlan(null)}
            onHome={() => navigate('/room')}
          /> : <aside className="quest-card">
            <div className="quest-heading"><span>初来乍到</span><small>{Number(progress.avatar) + Number(progress.travel)}/2</small></div>
            <button onClick={() => openPanel('mirror')} className={progress.avatar ? 'quest-done' : ''}>
              <span className="quest-check">{progress.avatar ? <Check /> : <UserRound />}</span>
              <span><strong>认识新的自己</strong><small>在形象镜前选择动物形象</small></span>
              <ChevronRight />
            </button>
            <button onClick={() => openPanel('globe')} className={progress.travel ? 'quest-done' : ''}>
              <span className="quest-check">{progress.travel ? <Check /> : <Globe2 />}</span>
              <span><strong>世界比想象更大</strong><small>使用地球仪前往另一张地图</small></span>
              <ChevronRight />
            </button>
          </aside>}

          <div className="quick-dock">
            <button aria-label="形象" onClick={() => openPanel('mirror')}><UserRound /><span>形象</span></button>
            <button aria-label="世界" onClick={() => openPanel('globe')}><Globe2 /><span>世界</span></button>
            <button aria-label="回家" onClick={() => teleport('home')}><House /><span>回家</span></button>
            <button className={snapshot.view === 'first' ? 'active' : ''} aria-label={snapshot.view === 'first' ? '切换第三人称' : '切换第一人称'} onClick={() => worldRef.current?.toggleFirstPerson()}><Eye /><span>视角<small>V</small></span></button>
            <button className={snapshot.view === 'overview' ? 'active' : ''} aria-label={snapshot.view === 'overview' ? '退出全局视角' : '进入全局视角'} onClick={() => worldRef.current?.toggleOverview()}><Scan /><span>全局<small>G</small></span></button>
          </div>

          {snapshot.view === 'overview' && (
            <div className="overview-controls" role="group" aria-label="全局视角缩放">
              <div className="overview-copy"><Scan /><span>全局视角<small>拖动旋转 · 滚轮或双指缩放</small></span></div>
              <button aria-label="缩小全局视角" title="缩小" disabled={snapshot.overviewZoom <= 0} onClick={() => worldRef.current?.zoomOverview(-1)}><ZoomOut /></button>
              <output aria-label="全局视角缩放比例">{snapshot.overviewZoom}%</output>
              <button aria-label="放大全局视角" title="放大" disabled={snapshot.overviewZoom >= 100} onClick={() => worldRef.current?.zoomOverview(1)}><ZoomIn /></button>
            </div>
          )}

          <div className="control-hint"><span><b>WASD</b> 移动</span><span><b>SHIFT</b> 快跑</span><span><b>拖动</b> 视角</span><span><b>V</b> 人称</span><span><b>G</b> 全局</span><button onClick={() => openPanel('help')}><HelpCircle /> 操作指南</button></div>

          {snapshot.interaction.length > 0 && !panel && (
            <div className="interaction-prompt-group">
              {snapshot.interaction.map((item, index) => item.id && (
                <button key={item.id} className={`interaction-prompt ${index === 0 ? 'is-primary' : 'is-secondary'}`} onClick={() => worldRef.current?.interact(item.id!)}>
                  {index === 0 && <kbd>E</kbd>}
                  <span>{item.label}</span>
                  <ChevronRight />
                </button>
              ))}
            </div>
          )}

          {detailLandmark && !panel && !viewingLandmark && (
            <LandmarkActionBar
              target={detailLandmark}
              map={settings.map}
              activePlan={activePlan}
              onView={() => openLandmarkViewer(detailLandmark)}
              onToast={showToast}
            />
          )}

          <TouchControls worldRef={worldRef} disabled={Boolean(panel || viewingLandmark || welcomeOpen)} zoom={snapshot.zoom} onInteract={() => worldRef.current?.interact()} />
        </section>
      )}

      <AnimatedOverlay open={Boolean(panel)} className={`panel-backdrop panel-${panel ?? ''}`} onBackdropClick={closePanel}>
        {panel && <>
          {(panel === 'travel' || panel === 'calendar' || panel === 'weather' || panel === 'favorites') && <RoomFeaturePanel panel={panel} onClose={closePanel} />}
          {panel === 'mirror' && <MirrorPanel selected={settings.avatar} onSelect={selectAvatar} onClose={closePanel} />}
          {panel === 'globe' && <GlobePanel selected={settings.map} onSelect={selectMap} onClose={closePanel} traveling={traveling} />}
          {panel === 'map' && <MapPanel map={settings.map} position={snapshot.position} onTeleport={teleport} onClose={closePanel} />}
          {panel === 'settings' && <SettingsPanel settings={settings} muted={muted} userName={userName || '旅行家'} accountBusy={accountBusy} onAccountAction={handleAccountAction} onMute={toggleMute} onChange={setSettings} onQuality={setQuality} onReset={resetSettings} onClose={closePanel} />}
          {panel === 'help' && <HelpPanel onClose={closePanel} onReplayWelcome={replayWelcome} />}
          {panel === 'pause' && <PausePanel onResume={closePanel} onHelp={() => setPanel('help')} onIntro={returnToIntro} />}
        </>}
      </AnimatedOverlay>

      <AnimatedOverlay open={Boolean(viewingLandmark)} className="landmark-viewer" onBackdropClick={closeLandmarkViewer}>
        {viewingLandmark && <LandmarkViewer target={viewingLandmark} reducedMotion={settings.reducedMotion} onClose={closeLandmarkViewer} />}
      </AnimatedOverlay>

      <WelcomeGuide open={welcomeOpen} onClose={closeWelcome} />

      {toast && <div className="world-toast" role="status"><PawPrint />{toast}</div>}
      {loadError && <div className="load-error" role="alert"><strong>城市暂时没能醒来</strong><p>{loadError}</p><button onClick={() => window.location.reload()}>重新加载</button></div>}

      <AIFab />
    </main>
  )
}

function Brand({ homeName }: { homeName: string }) {
  return <div className="brand"><span className="brand-mark"><PawPrint /></span><span><strong>萌宠旅行大师</strong><small>{homeName}</small></span></div>
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return <button className="icon-button" aria-label={label} title={label} onClick={onClick}>{children}</button>
}

function PanelShell({ title, eyebrow, onClose, children, className = '' }: { title: string; eyebrow: string; onClose: () => void; children: React.ReactNode; className?: string }) {
  const closeRef = useRef<HTMLButtonElement>(null)
  useEffect(() => { closeRef.current?.focus() }, [])
  return (
    <section className={`world-panel ${className}`} role="dialog" aria-modal="true" aria-label={title} onKeyDown={(event) => { if (event.key === 'Escape') onClose() }}>
      <header className="panel-header"><div><span>{eyebrow}</span><h2>{title}</h2></div><button ref={closeRef} className="panel-close" onClick={onClose} aria-label="关闭面板"><X /></button></header>
      {children}
    </section>
  )
}

function MirrorPanel({ selected, onSelect, onClose }: { selected: AvatarId; onSelect: (id: AvatarId) => void; onClose: () => void }) {
  const current = AVATARS[selected]
  return (
    <PanelShell title="今天，想成为谁？" eyebrow="MIRROR · 形象镜" onClose={onClose} className="mirror-panel">
      <div className="mirror-layout">
        <div className="mirror-preview" style={{ '--avatar-color': current.color } as React.CSSProperties}>
          <div className="mirror-arch"><div className="mirror-glint" /><img key={selected} src={`${import.meta.env.BASE_URL}models/${current.preview}`} alt={`${current.title}全身预览`} /></div>
          <div className="mirror-name"><span>当前形象</span><strong>{current.name}</strong><small>{current.title}</small></div>
          <p><Eye size={14} /> 拖动画面可绕到动物正面，镜头始终跟随动物</p>
        </div>
        <div className="avatar-options">
          {(Object.keys(AVATARS) as AvatarId[]).map((id, index) => {
            const avatar = AVATARS[id]
            return <button key={id} className={`avatar-option ${selected === id ? 'selected' : ''}`} onClick={() => onSelect(id)}>
              <span className="avatar-index">0{index + 1}</span>
              <img src={`${import.meta.env.BASE_URL}models/${avatar.preview}`} alt="" />
              <span className="avatar-option-copy"><strong>{avatar.name}</strong><small>{avatar.title}</small></span>
              <span className="avatar-radio">{selected === id && <Check />}</span>
            </button>
          })}
          <div className="panel-note"><PawPrint /> {isSupabaseConfigured ? '形象选择会保存到账号并跨设备同步。' : '挑选喜欢的形象，陪尼莫一起旅行。'}</div>
        </div>
      </div>
    </PanelShell>
  )
}

const mapIcons = {
  beijing: Landmark,
  shanghai: Building2,
  guangzhou: Sun,
  shenzhen: Building2,
  hangzhou: Trees,
  chengdu: CloudFog,
  xian: Landmark,
  wuhan: Waves,
  nanjing: Landmark,
  changsha: Sun,
}

function getMapStyle(id: MapId) {
  const map = MAPS[id]
  const hex = (value: number) => `#${value.toString(16).padStart(6, '0')}`
  return {
    '--map-sky': hex(map.sky),
    '--map-ground': hex(map.grass),
    '--map-accent': map.accent,
  } as React.CSSProperties
}

function GlobePanel({ selected, onSelect, onClose, traveling }: { selected: MapId; onSelect: (id: MapId) => void; onClose: () => void; traveling: boolean }) {
  return (
    <PanelShell title="下一站，去哪座城市？" eyebrow="GLOBE · 中国十城漫游" onClose={onClose} className="globe-panel">
      <div className="globe-layout">
        <div className="globe-visual" aria-hidden="true">
          <div className="globe-orbit orbit-one" /><div className="globe-orbit orbit-two" />
          <div className="css-globe"><span className="continent continent-a" /><span className="continent continent-b" /><span className="continent continent-c" /><span className="globe-shine" /></div>
          <div className="globe-stand" />
          <span className="globe-caption">轻轻转动，世界就在脚下</span>
        </div>
        <div className="map-options">
          {(Object.keys(MAPS) as MapId[]).map((id) => {
            const map = MAPS[id]
            const MapIcon = mapIcons[id]
            return <button key={id} disabled={traveling} style={getMapStyle(id)} className={`map-option map-${id} ${map.water ? 'has-water' : ''} ${selected === id ? 'selected' : ''}`} onClick={() => onSelect(id)} aria-label={selected === id ? `当前地图${map.name}` : `前往${map.name}`}>
              <span className="map-thumbnail"><MapIcon /><span className="thumbnail-hill hill-a" /><span className="thumbnail-hill hill-b" /></span>
              <span className="map-option-copy"><small>{map.region}</small><strong>{map.name}</strong><p>{map.subtitle}</p><span>{map.weather} · {map.temperature}</span></span>
              <span className="map-option-action">{selected === id ? <><Check /> 当前地图</> : <>前往 <ArrowRight /></>}</span>
            </button>
          })}
        </div>
      </div>
      {traveling && <div className="travel-indicator"><Globe2 /> 正在穿越云海…</div>}
    </PanelShell>
  )
}

function MapPanel({ map, position, onTeleport, onClose }: { map: MapId; position: { x: number; z: number }; onTeleport: (id: MapDestination) => void; onClose: () => void }) {
  const cityLandmarks = CITY_LANDMARKS[map]
  const landmarkDestinations = cityLandmarks
    ? cityLandmarks.map((landmark) => ({ id: landmark.id, name: landmark.name, detail: landmark.detail, icon: Landmark, left: landmark.mapLeft, top: landmark.mapTop }))
    : [{ id: 'landmark' as const, name: MAPS[map].landmarkName, detail: '城市地标 · 主景观区', icon: Landmark, left: '50%', top: '14%' }]
  const destinations = [
    ...landmarkDestinations,
    { id: 'home' as const, name: '我的小家', detail: '形象镜 · 世界地球仪', icon: House, left: '48%', top: '78%' },
    { id: 'plaza' as const, name: '中央广场', detail: '喷泉 · 城市聚集地', icon: Navigation, left: '49%', top: '46%' },
    { id: 'lake' as const, name: MAPS[map].water ? '湖畔步道' : '林间步道', detail: '慢行道 · 观景点', icon: Trees, left: cityLandmarks ? '86%' : '76%', top: cityLandmarks ? '55%' : '35%' },
    { id: 'ruins' as const, name: '苔痕遗迹', detail: '古老石门 · 花树', icon: MapPin, left: '21%', top: '65%' },
  ]
  return (
    <PanelShell title={`${MAPS[map].name} · 漫游图`} eyebrow="CITY MAP · 快速前往" onClose={onClose} className="city-map-panel">
      <div className="city-map-layout">
        <div className={`city-map-illustration map-${map}`} style={getMapStyle(map)}>
          {MAPS[map].water && <span className="map-water" />}<span className="map-route route-main" /><span className="map-route route-cross" />
          <span className="map-park park-a" /><span className="map-park park-b" />
          {destinations.map((destination) => <button key={destination.id} className="map-pin" style={{ left: destination.left, top: destination.top }} onClick={() => onTeleport(destination.id)} aria-label={`前往${destination.name}`}><destination.icon /><span>{destination.name}</span></button>)}
          <span className="large-map-player" style={{ left: `${Math.max(6, Math.min(94, 50 + position.x * 0.48))}%`, top: `${Math.max(6, Math.min(94, 82 - position.z * 0.65))}%` }}><Navigation /></span>
          <span className="map-north">N<Compass /></span>
        </div>
        <div className={`destination-list ${destinations.length > 5 ? 'has-many' : ''}`}>
          <p>选择地点即可前往。也可以关闭地图，沿主路慢慢走过去。</p>
          {destinations.map((destination) => <button key={destination.id} onClick={() => onTeleport(destination.id)}><span><destination.icon /></span><div><strong>{destination.name}</strong><small>{destination.detail}</small></div><ChevronRight /></button>)}
        </div>
      </div>
    </PanelShell>
  )
}

function SettingsPanel({ settings, muted, userName, accountBusy, onAccountAction, onMute, onChange, onQuality, onReset, onClose }: {
  settings: WorldSettings
  muted: boolean
  userName: string
  accountBusy: boolean
  onAccountAction: (action: 'logout' | 'switch') => void
  onMute: () => void
  onChange: React.Dispatch<React.SetStateAction<WorldSettings>>
  onQuality: (quality: QualityId) => void
  onReset: () => void
  onClose: () => void
}) {
  return (
    <PanelShell title="让世界更合心意" eyebrow="SETTINGS · 漫游设置" onClose={onClose} className="settings-panel">
      <div className="settings-list">
        <div className="setting-row"><div><strong>环境声音</strong><small>风声、和弦与交互音效</small></div><button className={`setting-toggle ${!muted ? 'active' : ''}`} onClick={onMute} aria-label={muted ? '开启声音' : '关闭声音'}>{muted ? <VolumeX /> : <Volume2 />}<span>{muted ? '已静音' : '已开启'}</span></button></div>
        <label className="setting-row"><div><strong>音量</strong><small>{Math.round(settings.volume * 100)}%</small></div><input type="range" min="0" max="1" step="0.01" value={settings.volume} onChange={(event) => onChange((current) => ({ ...current, volume: Number(event.target.value) }))} /></label>
        <label className="setting-row"><div><strong>视角灵敏度</strong><small>{settings.sensitivity < 0.55 ? '沉稳' : settings.sensitivity > 1 ? '敏捷' : '舒适'}</small></div><input type="range" min="0.2" max="1.5" step="0.05" value={settings.sensitivity} onChange={(event) => onChange((current) => ({ ...current, sensitivity: Number(event.target.value) }))} /></label>
        <label className="setting-row"><div><strong>行走速度</strong><small>{settings.speedMultiplier < 0.75 ? '慢悠悠' : settings.speedMultiplier > 1.4 ? '风驰电掣' : '正常'}</small></div><input type="range" min="0.4" max="2" step="0.1" value={settings.speedMultiplier} onChange={(event) => onChange((current) => ({ ...current, speedMultiplier: Number(event.target.value) }))} /></label>
        <div className="setting-row quality-row"><div><strong>画面质量</strong><small>切换后会重新生成植被密度</small></div><div className="quality-options">{(['high', 'balanced', 'low'] as QualityId[]).map((id) => <button key={id} className={settings.quality === id ? 'selected' : ''} onClick={() => onQuality(id)}>{id === 'high' ? '精细' : id === 'balanced' ? '均衡' : '流畅'}</button>)}</div></div>
        <div className="setting-row"><div><strong>减少动态效果</strong><small>放缓环游、云层与待机动画</small></div><button className={`switch ${settings.reducedMotion ? 'on' : ''}`} role="switch" aria-checked={settings.reducedMotion} onClick={() => onChange((current) => ({ ...current, reducedMotion: !current.reducedMotion }))}><span /></button></div>
        <div className="setting-row install-app-row"><div><strong>安装应用</strong><small>离线也能打开小屋与本地旅行笔记</small></div><PwaInstallControl /></div>
        <button className="reset-button" onClick={onReset}><RotateCcw /> 恢复操作与画面默认值</button>
      </div>
      <section className="account-settings" aria-label="账号管理">
        <div className="account-settings-profile"><span><UserRound /></span><div><small>当前旅行账号</small><strong>{userName}</strong></div></div>
        <div className="account-settings-actions">
          <button type="button" className="account-switch" onClick={() => onAccountAction('switch')} disabled={accountBusy}><UserRound />{accountBusy ? '正在退出…' : '切换账号'}</button>
          <button type="button" className="account-logout" onClick={() => onAccountAction('logout')} disabled={accountBusy}><LogOut />{accountBusy ? '正在退出…' : '退出登录'}</button>
        </div>
        <p>退出或切换后，各账号已保存的行程、收藏和日历备忘仍会保留。</p>
      </section>
      <p className="settings-footnote">{isSupabaseConfigured ? '设置与形象会保存到账号并跨设备同步。' : '调整世界与声音，打造舒适的小家。'}</p>
    </PanelShell>
  )
}

function HelpPanel({ onClose, onReplayWelcome }: { onClose: () => void; onReplayWelcome: () => void }) {
  const items = [
    { icon: Keyboard, title: '走动与快跑', text: '使用 W / A / S / D、方向键或左下方向盘移动，按住 Shift 快跑。前后左右始终以你的观察方向为准，与动物身体朝向无关。' },
    { icon: Mouse, title: '360° 观察与缩放', text: '右侧方向盘左右拖动可持续环绕动物，上推放大、下拉缩小；直接拖动画面还能调整俯仰，不会带着动物转身。' },
    { icon: Footprints, title: '家具与世界互动', text: '靠近书桌、月历、窗边、展示柜或家门，按 E 或点击提示；触屏也可以直接使用左侧功能入口。' },
    { icon: Eye, title: '人称与全局视角', text: '按 V 或底部“视角”按钮切换第一／第三人称。按 G 进出全局；镜头会柔和跟随移动方向，遇障碍平滑避让。' },
  ]
  return (
    <PanelShell title="第一次来，也不用着急" eyebrow="FIELD GUIDE · 漫游指南" onClose={onClose} className="help-panel">
      <div className="help-grid">{items.map((item) => <div key={item.title}><span><item.icon /></span><strong>{item.title}</strong><p>{item.text}</p></div>)}</div>
      <div className="help-tip"><PawPrint /><p><strong>推荐路线</strong>从小家出发，先去形象镜挑选动物，再走到地球仪选择地图。想少走弯路时，右上角地图可以直接传送。</p></div>
      <button className="reset-button" onClick={onReplayWelcome}><PawPrint />重新查看欢迎引导</button>
      <button className="primary-panel-button" onClick={onClose}>知道了，继续逛逛 <ArrowRight /></button>
    </PanelShell>
  )
}

function PausePanel({ onResume, onHelp, onIntro }: { onResume: () => void; onHelp: () => void; onIntro: () => void }) {
  return (
    <section className="pause-panel" role="dialog" aria-modal="true" aria-label="暂停菜单">
      <span className="pause-mark"><PawPrint /></span><small>TAKE A LITTLE BREAK</small><h2>歇一会儿</h2><p>城市会在这里等你。</p>
      <button className="primary-panel-button" onClick={onResume}><Play /> 继续漫游</button>
      <button onClick={onHelp}><HelpCircle /> 操作指南</button>
      <button onClick={onIntro}><ArrowLeft /> 个人设置</button>
    </section>
  )
}

function TouchControls({ worldRef, disabled, zoom, onInteract }: { worldRef: React.MutableRefObject<RoamWorld | null>; disabled: boolean; zoom: number; onInteract: () => void }) {
  const stickRef = useRef<HTMLDivElement>(null)
  const zoomRef = useRef<HTMLDivElement>(null)
  const [knob, setKnob] = useState({ x: 0, y: 0 })
  const [zoomKnob, setZoomKnob] = useState({ x: 0, y: 0 })
  const stickPointer = useRef(-1)
  const zoomPointer = useRef(-1)
  const lookPointer = useRef(-1)
  const lookLast = useRef({ x: 0, y: 0 })
  const visibleKnob = disabled ? { x: 0, y: 0 } : knob
  const visibleZoomKnob = disabled ? { x: 0, y: 0 } : zoomKnob

  useEffect(() => () => {
    worldRef.current?.setJoystick(0, 0)
    worldRef.current?.setCameraJoystick(0, 0)
  }, [worldRef])

  useEffect(() => {
    if (!disabled) return
    stickPointer.current = -1
    zoomPointer.current = -1
    worldRef.current?.setJoystick(0, 0)
    worldRef.current?.setCameraJoystick(0, 0)
    const frame = requestAnimationFrame(() => {
      setKnob({ x: 0, y: 0 })
      setZoomKnob({ x: 0, y: 0 })
    })
    return () => cancelAnimationFrame(frame)
  }, [disabled, worldRef])

  const updateStick = (event: React.PointerEvent) => {
    if (disabled || !stickRef.current) return
    event.preventDefault()
    event.stopPropagation()
    const rect = stickRef.current.getBoundingClientRect()
    let x = (event.clientX - (rect.left + rect.width / 2)) / (rect.width * 0.34)
    let y = (event.clientY - (rect.top + rect.height / 2)) / (rect.height * 0.34)
    const length = Math.max(1, Math.hypot(x, y))
    x /= length
    y /= length
    setKnob({ x, y })
    worldRef.current?.setJoystick(x, y)
  }
  const stopStick = (event?: React.PointerEvent) => {
    event?.stopPropagation()
    stickPointer.current = -1
    setKnob({ x: 0, y: 0 })
    worldRef.current?.setJoystick(0, 0)
  }
  const updateZoom = (event: React.PointerEvent) => {
    if (disabled || !zoomRef.current) return
    event.preventDefault()
    event.stopPropagation()
    const rect = zoomRef.current.getBoundingClientRect()
    let x = (event.clientX - (rect.left + rect.width / 2)) / (rect.width * 0.34)
    let y = (event.clientY - (rect.top + rect.height / 2)) / (rect.height * 0.34)
    const length = Math.max(1, Math.hypot(x, y))
    x /= length
    y /= length
    setZoomKnob({ x, y })
    worldRef.current?.setCameraJoystick(x, y)
  }
  const stopZoom = (event?: React.PointerEvent) => {
    event?.stopPropagation()
    zoomPointer.current = -1
    setZoomKnob({ x: 0, y: 0 })
    worldRef.current?.setCameraJoystick(0, 0)
  }
  return (
    <div className={`roam-controls ${disabled ? 'is-disabled' : ''}`}>
      <div ref={stickRef} className="touch-stick" role="group" aria-label="方向盘，按操作者屏幕的前后左右移动动物" onPointerDown={(event) => { if (disabled) return; event.stopPropagation(); stickPointer.current = event.pointerId; event.currentTarget.setPointerCapture(event.pointerId); updateStick(event) }} onPointerMove={(event) => { if (event.pointerId === stickPointer.current) updateStick(event) }} onPointerUp={stopStick} onPointerCancel={stopStick} onLostPointerCapture={stopStick}>
        <span className="stick-knob" style={{ transform: `translate(${visibleKnob.x * 28}px, ${visibleKnob.y * 28}px)` }}><PawPrint /></span>
        <small>屏幕方向移动</small>
      </div>
      <div className="touch-look" onPointerDown={(event) => { if (disabled) return; event.stopPropagation(); lookPointer.current = event.pointerId; lookLast.current = { x: event.clientX, y: event.clientY }; event.currentTarget.setPointerCapture(event.pointerId) }} onPointerMove={(event) => { if (event.pointerId !== lookPointer.current) return; event.stopPropagation(); worldRef.current?.lookBy(event.clientX - lookLast.current.x, event.clientY - lookLast.current.y); lookLast.current = { x: event.clientX, y: event.clientY } }} onPointerUp={() => { lookPointer.current = -1 }} onPointerCancel={() => { lookPointer.current = -1 }}><Mouse /><span>拖动视角</span></div>
      <div ref={zoomRef} className="touch-zoom" role="group" aria-label="视野方向盘，左右拖动360度旋转，向上放大，向下缩小" onPointerDown={(event) => { if (disabled) return; event.stopPropagation(); zoomPointer.current = event.pointerId; event.currentTarget.setPointerCapture(event.pointerId); updateZoom(event) }} onPointerMove={(event) => { if (event.pointerId === zoomPointer.current) updateZoom(event) }} onPointerUp={stopZoom} onPointerCancel={stopZoom} onLostPointerCapture={stopZoom}>
        <ZoomIn className="zoom-in-mark" />
        <span className="zoom-knob" style={{ transform: `translate(${visibleZoomKnob.x * 28}px, ${visibleZoomKnob.y * 28}px)` }}><Compass /></span>
        <ZoomOut className="zoom-out-mark" />
        <small>360° · 视野 {zoom}%</small>
      </div>
      <button className="touch-interact" onClick={onInteract}>E<small>互动</small></button>
    </div>
  )
}
