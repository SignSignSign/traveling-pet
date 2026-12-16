import { lazy, Suspense, useEffect } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router'
import AppLoading from './components/AppLoading'
import { PwaStatus } from './components/PwaControls'
import { useAppStore } from './store/useAppStore'

const Home = lazy(() => import('./pages/Home'))
const AuthPage = lazy(() => import('./pages/AuthPage'))
const ProfilePage = lazy(() => import('./pages/ProfilePage'))

function AuthBootstrap() {
  const initialize = useAppStore((state) => state.initialize)
  useEffect(() => { void initialize() }, [initialize])
  return null
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const authStatus = useAppStore((state) => state.authStatus)
  const location = useLocation()
  if (authStatus === 'loading') return <AppLoading />
  if (authStatus !== 'authenticated') return <Navigate to="/login" replace state={{ from: location.pathname }} />
  return children
}

function RootRedirect() {
  const authStatus = useAppStore((state) => state.authStatus)
  if (authStatus === 'loading') return <AppLoading />
  return <Navigate to={authStatus === 'authenticated' ? '/room' : '/login'} replace />
}

function AppRoutes() {
  const location = useLocation()
  return <div className="route-stage" key={location.pathname}>
    <Suspense fallback={<AppLoading label="正在展开旅行地图…" />}>
      <Routes location={location}>
        <Route path="/" element={<RootRedirect />} />
        <Route path="/login" element={<AuthPage mode="login" />} />
        <Route path="/register" element={<AuthPage mode="register" />} />
        <Route path="/room" element={<RequireAuth><Home key="room" experience="room" /></RequireAuth>} />
        <Route path="/explore/:cityName" element={<RequireAuth><Home key="explore" experience="explore" /></RequireAuth>} />
        <Route path="/profile" element={<RequireAuth><ProfilePage /></RequireAuth>} />
        <Route path="*" element={<RootRedirect />} />
      </Routes>
    </Suspense>
  </div>
}

export default function App() {
  return <><AuthBootstrap /><AppRoutes /><PwaStatus /></>
}
