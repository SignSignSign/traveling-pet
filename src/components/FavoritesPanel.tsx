import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Check, Heart, LoaderCircle, MapPin, Navigation, Pencil, Plus, Trash2, X } from 'lucide-react'
import { MAPS } from '@/game/config'
import { createManualFavorite } from '@/lib/favorites'
import type { FavoriteLandmark } from '@/lib/favorites'
import { useAppStore } from '@/store/useAppStore'
import { localDataSyncLabel, useLocalDataSync } from '@/hooks/useLocalDataSync'
import { useJourneyStore } from '@/store/useJourneyStore'
import { AI_WORK_EVENT, takePendingAIWorkAction } from '@/lib/aiWork'
import type { AIWorkAction } from '@/lib/aiWork'

const errorText = (reason: unknown) => reason instanceof Error ? reason.message : '操作失败，请稍后重试'

export default function FavoritesPanel() {
  const userId = useAppStore((state) => state.user?.id)
  const localSync = useLocalDataSync(userId)
  const favorites = useJourneyStore((state) => state.favorites)
  const load = useJourneyStore((state) => state.load)
  const loading = useJourneyStore((state) => state.loading)
  const saveFavorite = useJourneyStore((state) => state.saveFavorite)
  const removeFavorite = useJourneyStore((state) => state.removeFavorite)
  const addFavoriteToPlan = useJourneyStore((state) => state.addFavoriteToPlan)
  const [editing, setEditing] = useState<FavoriteLandmark | null>(null)
  const [saving, setSaving] = useState(false)
  const [addingId, setAddingId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (userId) void load(userId).catch(() => undefined)
  }, [userId, load])

  useEffect(() => {
    const applyAction = (action: AIWorkAction) => {
      if (action.type !== 'add_favorite') return
      setEditing({ ...createManualFavorite(), city: action.city, name: action.name, detail: action.detail })
      setMessage('小柯基已填好收藏信息，请检查后点击保存。')
      setError('')
    }
    const pending = takePendingAIWorkAction('add_favorite')
    if (pending) applyAction(pending)
    const onAction = (event: Event) => applyAction((event as CustomEvent<AIWorkAction>).detail)
    window.addEventListener(AI_WORK_EVENT, onAction)
    return () => window.removeEventListener(AI_WORK_EVENT, onAction)
  }, [])

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (!userId || !editing) return
    setSaving(true)
    setError('')
    setMessage('')
    try {
      const exists = favorites.some((item) => item.id === editing.id)
      const saved = await saveFavorite(userId, editing)
      setEditing(null)
      setMessage(exists ? `已更新「${saved.name}」` : `已把「${saved.name}」放进收藏柜`)
    } catch (reason) {
      setError(errorText(reason))
    } finally {
      setSaving(false)
    }
  }

  const addToPlan = async (favorite: FavoriteLandmark) => {
    if (!userId) return
    setAddingId(favorite.id)
    setError('')
    setMessage('')
    try {
      const result = await addFavoriteToPlan(userId, favorite.id)
      setMessage(result.alreadyAdded
        ? `「${favorite.name}」已经在「${result.plan.plan_name}」中`
        : `已加入「${result.plan.plan_name}」${result.createdPlan ? '，并自动创建行程' : '，进入漫游后会按顺序导航'}`)
    } catch (reason) {
      setError(errorText(reason))
    } finally {
      setAddingId(null)
    }
  }

  const remove = async (favorite: FavoriteLandmark) => {
    if (!userId) return
    setDeletingId(favorite.id)
    setError('')
    try {
      await removeFavorite(userId, favorite.id)
      setConfirmDeleteId(null)
      setMessage(`已移除「${favorite.name}」`)
      if (editing?.id === favorite.id) setEditing(null)
    } catch (reason) {
      setError(errorText(reason))
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div className="favorites-panel">
      <div className="favorites-toolbar">
        <div><span>MY LANDMARKS</span><h3>收藏的风景</h3><p>{favorites.length ? `${favorites.length} 处收藏，可加入任意同城市行程。` : '漫游收藏与手动添加的风景，都会集中在这里。'}</p></div>
        <button className="planner-primary" onClick={() => { setEditing(createManualFavorite()); setError(''); setMessage('') }}><Plus /> 添加收藏</button>
      </div>
      <div className="favorites-sync-note"><Heart /><span>{localDataSyncLabel(localSync)} · 云端通过 RLS 仅本人可读写。</span></div>
      {message && <div className="planner-feedback" role="status"><Check />{message}</div>}
      {error && <div className="planner-feedback is-error" role="alert">{error}</div>}

      {editing && <form className="favorite-editor" onSubmit={save}>
        <div className="favorite-editor-heading"><div><Pencil /><strong>{favorites.some((item) => item.id === editing.id) ? '编辑收藏' : '添加想收藏的地方'}</strong></div><button type="button" aria-label="关闭收藏编辑" onClick={() => setEditing(null)}><X /></button></div>
        <div className="favorite-editor-fields">
          <label><span>所在城市</span><input autoFocus required maxLength={80} list="favorite-city-suggestions" placeholder="例如：北京、桂林、东京" value={editing.city} onChange={(event) => setEditing({ ...editing, city: event.target.value })} /></label>
          <label><span>收藏名称</span><input required maxLength={100} placeholder="例如：故宫、湖边咖啡馆" value={editing.name} onChange={(event) => setEditing({ ...editing, name: event.target.value })} /></label>
          <label className="favorite-detail-field"><span>收藏备注</span><textarea rows={3} maxLength={500} placeholder="为什么喜欢，或下次想去时记得的事…" value={editing.detail} onChange={(event) => setEditing({ ...editing, detail: event.target.value })} /></label>
        </div>
        <datalist id="favorite-city-suggestions">{Object.values(MAPS).map((map) => <option key={map.name} value={map.name} />)}</datalist>
        <div className="favorite-editor-actions"><button type="button" onClick={() => setEditing(null)}>取消</button><button className="planner-primary" type="submit" disabled={saving}>{saving ? <LoaderCircle /> : <Heart />}{saving ? '正在保存…' : '保存收藏'}</button></div>
      </form>}

      {loading && favorites.length === 0 ? <div className="planner-loading"><LoaderCircle /> 正在打开收藏柜…</div> : favorites.length === 0 && !editing ? (
        <div className="favorites-empty"><span><Heart /></span><h3>喜欢的风景，会住在这里</h3><p>在城市漫游中点击地标旁的“收藏”，或手动添加任何想去的地方。</p><button onClick={() => setEditing(createManualFavorite())}><Plus /> 添加第一处收藏</button></div>
      ) : (
        <div className="favorite-list">
          {favorites.map((favorite) => (
            <article className="favorite-card" key={favorite.id}>
              <div className="favorite-card-icon"><MapPin /></div>
              <div className="favorite-card-copy">
                <span><strong>{favorite.name}</strong><i>{favorite.source === 'roam' ? '漫游收藏' : '手动收藏'}</i></span>
                <small>{favorite.city}</small>
                {favorite.detail && <p>{favorite.detail}</p>}
              </div>
              <div className="favorite-card-actions">
                <button className="favorite-add-plan" disabled={addingId === favorite.id} onClick={() => void addToPlan(favorite)}>{addingId === favorite.id ? <LoaderCircle /> : <Navigation />}{addingId === favorite.id ? '正在加入…' : '一键加入行程'}</button>
                <button aria-label={`编辑收藏${favorite.name}`} onClick={() => { setEditing({ ...favorite }); setError(''); setMessage('') }}><Pencil /></button>
                <button className="favorite-delete" aria-label={`删除收藏${favorite.name}`} onClick={() => setConfirmDeleteId(confirmDeleteId === favorite.id ? null : favorite.id)}><Trash2 /></button>
              </div>
              {confirmDeleteId === favorite.id && <div className="favorite-delete-confirm"><span>确定从收藏柜移除吗？不会影响已加入的行程。</span><button onClick={() => setConfirmDeleteId(null)}>取消</button><button disabled={deletingId === favorite.id} onClick={() => void remove(favorite)}>{deletingId === favorite.id ? '正在删除…' : '确认移除'}</button></div>}
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
