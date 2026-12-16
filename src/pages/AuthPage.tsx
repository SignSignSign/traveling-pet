import { useEffect, useState } from 'react'
import { ArrowRight, Cloud, LockKeyhole, PawPrint, UserRound } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { normalizeAccountName } from '@/lib/accountName'
import { isSupabaseConfigured } from '@/lib/supabase'
import { useAppStore } from '@/store/useAppStore'
import '../Auth.css'

export default function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const switching = mode === 'login' && searchParams.get('switch') === '1'
  const authStatus = useAppStore((state) => state.authStatus)
  const signIn = useAppStore((state) => state.signIn)
  const signUp = useAppStore((state) => state.signUp)
  const [name, setName] = useState('')
  const homeName = `${name.trim() || '你'}的小家`
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (authStatus === 'authenticated') navigate('/room', { replace: true })
  }, [authStatus, navigate])

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setError('')
    const accountName = normalizeAccountName(name)
    if (!accountName) return setError('请输入旅行账号名')
    if (accountName.length > 30) return setError('旅行账号名最多 30 个字符')
    if (password.length < 6) return setError('密码至少需要 6 个字符')
    setBusy(true)
    try {
      if (mode === 'login') {
        await signIn(accountName, password)
      } else {
        await signUp(accountName, password)
      }
      navigate('/room', { replace: true })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '暂时无法完成操作，请稍后重试')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-scene" aria-label={homeName}>
        <div className="auth-brand"><span><PawPrint /></span><div><strong>萌宠旅行大师</strong><small>{homeName}</small></div></div>
        <img src={`${import.meta.env.BASE_URL}models/furniture/nemo-home.preview.png`} alt="柔和阳光下的 3D 小家" />
        <div className="auth-scene-copy"><span>YOUR JOURNEY STARTS AT HOME</span><h1>每一次出发，<br />都从小家开始。</h1><p>规划行程、收藏风景，再推开门走进城市。</p></div>
      </section>
      <section className="auth-form-wrap">
        <div className="auth-form-card">
          <div className={`auth-cloud-badge ${isSupabaseConfigured ? 'is-cloud' : ''}`}>
            {isSupabaseConfigured ? <Cloud /> : <PawPrint />}
            <span>{isSupabaseConfigured ? '云端账号与旅行数据同步' : '旅行账号 · 行程与收藏'}</span>
          </div>
          <span className="auth-eyebrow">{mode === 'login' ? switching ? 'SWITCH TRAVELER' : 'WELCOME HOME' : 'CREATE YOUR HOME'}</span>
          <h2>{mode === 'login' ? switching ? '切换旅行账号' : '欢迎回家' : '领取你的小屋钥匙'}</h2>
          <p>{mode === 'login' ? switching ? '已退出上一个账号，输入另一个旅行账号名和密码即可切换。' : '用旅行账号名和密码，继续上一次的旅行计划。' : '设置唯一账号名和密码，就能保存属于你的旅行足迹。'}</p>
          <form onSubmit={submit} noValidate onInput={() => setError('')}>
            <label><span>{mode === 'login' ? '账号名' : '旅行账号名'}</span><div><UserRound /><input value={name} onChange={(event) => setName(event.target.value)} maxLength={30} autoComplete="username" aria-describedby={mode === 'register' ? 'account-name-hint' : undefined} spellCheck={false} placeholder={mode === 'login' ? '你的旅行账号名' : '设置一个独一无二的账号名'} /></div></label>
            {mode === 'register' && <small className="auth-field-hint" id="account-name-hint">账号名全服唯一，不区分英文大小写和全角／半角；注册后用于登录，个人显示昵称可在设置中修改。</small>}
            <label><span>密码</span><div><LockKeyhole /><input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} placeholder="至少 6 个字符" /></div></label>
            {error && <div className="auth-feedback is-error" role="alert">{error}</div>}
            <button className="auth-submit" type="submit" disabled={busy || authStatus === 'loading'}>
              <span>{busy ? '正在打开家门…' : mode === 'login' ? '登录并进入小屋' : '注册并进入小屋'}</span><ArrowRight />
            </button>
          </form>
          <div className="auth-switch">
            {mode === 'login' ? <>还没有账号？<Link to="/register">注册一个新家</Link></> : <>已经有账号？<Link to="/login">直接登录</Link></>}
          </div>
        </div>
      </section>
    </main>
  )
}
