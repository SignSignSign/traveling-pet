import { useEffect, useState } from 'react'
import { ArrowLeft, Check, Cloud, LogOut, PawPrint, Save } from 'lucide-react'
import { useNavigate } from 'react-router'
import { AVATARS, MAPS } from '@/game/config'
import type { AvatarId, MapId } from '@/game/types'
import { isSupabaseConfigured } from '@/lib/supabase'
import { useAppStore } from '@/store/useAppStore'
import '../Auth.css'

export default function ProfilePage() {
  const navigate = useNavigate()
  const { user, profile, cloudStatus, updateProfile, signOut } = useAppStore()
  const [nickname, setNickname] = useState(profile?.nickname ?? '旅行家')
  const [avatar, setAvatar] = useState<AvatarId>(profile?.selected_avatar ?? 'corgi')
  const [city, setCity] = useState<MapId>(profile?.default_city ?? 'beijing')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    if (!profile) return
    setNickname(profile.nickname)
    setAvatar(profile.selected_avatar)
    setCity(profile.default_city)
  }, [profile])

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!nickname.trim()) return setMessage('昵称不能为空')
    setBusy(true)
    setMessage('')
    try {
      await updateProfile({ nickname: nickname.trim(), selected_avatar: avatar, default_city: city })
      setMessage(isSupabaseConfigured ? '个人档案与偏好已保存并同步' : '个人档案与偏好已保存')
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : '保存失败，请稍后重试')
    } finally {
      setBusy(false)
    }
  }

  const logout = async () => {
    await signOut()
    navigate('/login', { replace: true })
  }

  return (
    <main className="profile-page">
      <header className="profile-topbar"><button onClick={() => navigate('/room')}><ArrowLeft /> 返回小屋</button><div><PawPrint /> 萌宠旅行大师</div></header>
      <form className="profile-card" onSubmit={save}>
        <div className="profile-heading"><div><span>MY TRAVEL PROFILE</span><h1>个人设置</h1><p>{user?.name || '旅行家'}</p></div><div className={`auth-cloud-badge ${isSupabaseConfigured ? 'is-cloud' : ''}`}>{isSupabaseConfigured ? <Cloud /> : <PawPrint />}{isSupabaseConfigured ? (cloudStatus === 'syncing' ? '正在同步' : cloudStatus === 'error' ? '同步异常' : '云端已连接') : '旅行档案'}</div></div>
        <section className="profile-section"><h2>旅行昵称</h2><input className="profile-name-input" value={nickname} onChange={(event) => setNickname(event.target.value)} maxLength={30} /></section>
        <section className="profile-section"><h2>默认动物形象</h2><div className="profile-avatars">{(Object.keys(AVATARS) as AvatarId[]).map((id) => <button type="button" key={id} className={avatar === id ? 'selected' : ''} onClick={() => setAvatar(id)}><img src={`${import.meta.env.BASE_URL}models/${AVATARS[id].preview}`} alt={AVATARS[id].title} /><span>{AVATARS[id].name}<small>{AVATARS[id].title}</small></span>{avatar === id && <Check />}</button>)}</div></section>
        <section className="profile-section"><h2>默认出发城市</h2><select className="profile-city-select" value={city} onChange={(event) => setCity(event.target.value as MapId)}>{(Object.keys(MAPS) as MapId[]).map((id) => <option key={id} value={id}>{MAPS[id].name} · {MAPS[id].subtitle}</option>)}</select></section>
        {message && <div className="profile-message" role="status">{message}</div>}
        <button className="auth-submit" type="submit" disabled={busy}><Save />{busy ? '正在保存…' : '保存个人设置'}</button>
        <button className="profile-logout" type="button" onClick={logout}><LogOut /> 退出当前账号</button>
      </form>
    </main>
  )
}
