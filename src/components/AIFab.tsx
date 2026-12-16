import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft, Bot, CalendarDays, Check, ChevronRight, CloudSun, Heart, History, MapPin,
  MessageCircleQuestion, PawPrint, Send, Sparkles, WandSparkles, X,
} from 'lucide-react'
import { streamChat, type ChatMessage } from '@/services/ai'
import { dispatchAIWorkAction, requestWorkAction } from '@/lib/aiWork'
import type { AIWorkAction } from '@/lib/aiWork'
import {
  conversationTitle, createAIConversation, formatConversationDay, formatConversationTime,
  loadAIConversations, localDay, saveAIConversations,
} from '@/lib/aiHistory'
import type { AIConversation, AssistantMode } from '@/lib/aiHistory'
import { useAppStore } from '@/store/useAppStore'
import AnimatedOverlay from '@/components/AnimatedOverlay'

const POS_KEY = 'ai-fab-pos'
type HistoryView = 'closed' | 'list' | 'detail'
interface FloatingPos { x: number; y: number; side: 'left' | 'right' }

function loadPos(): FloatingPos | null {
  try {
    const raw = localStorage.getItem(POS_KEY)
    return raw ? JSON.parse(raw) : null
  } catch { return null }
}
function savePos(p: FloatingPos) {
  try { localStorage.setItem(POS_KEY, JSON.stringify(p)) } catch { /* empty */ }
}

export default function AIFab() {
  const fabRef = useRef<HTMLDivElement>(null)
  const userId = useAppStore((state) => state.user?.id ?? 'guest')
  const accountRef = useRef(userId)
  const [pos, setPos] = useState<FloatingPos>(() => {
    const saved = loadPos()
    if (saved) return saved
    const w = typeof window !== 'undefined' ? window.innerWidth : 1200
    return { x: w - 80, y: window.innerHeight - 160, side: 'right' }
  })
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<AssistantMode>('chat')
  const [today, setToday] = useState(localDay)
  const [conversations, setConversations] = useState<AIConversation[]>(() => loadAIConversations(userId))
  const [historyView, setHistoryView] = useState<HistoryView>('closed')
  const [selectedHistoryId, setSelectedHistoryId] = useState<string | null>(null)
  const [proposal, setProposal] = useState<AIWorkAction | null>(null)
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [typingText, setTypingText] = useState('')
  const [errMsg, setErrMsg] = useState('')
  const [draggingNow, setDraggingNow] = useState(false)
  const draggingRef = useRef(false)
  const dragStart = useRef<{ mx: number; my: number; px: number; py: number }>({ mx: 0, my: 0, px: 0, py: 0 })
  const chatEndRef = useRef<HTMLDivElement>(null)

  const currentConversation = conversations
    .filter((item) => item.mode === mode && item.day === today)
    .sort((a, b) => b.updatedAt - a.updatedAt)[0]
  const currentHistory = currentConversation?.messages ?? []
  const selectedConversation = conversations.find((item) => item.id === selectedHistoryId) ?? null
  const history = historyView === 'detail' && selectedConversation ? selectedConversation.messages : currentHistory

  useEffect(() => {
    accountRef.current = userId
    setConversations(loadAIConversations(userId))
    setHistoryView('closed')
    setSelectedHistoryId(null)
    setProposal(null)
    setErrMsg('')
  }, [userId])

  useEffect(() => {
    const anchor = () => setPos((prev) => snapToEdge(prev))
    window.addEventListener('resize', anchor)
    return () => window.removeEventListener('resize', anchor)
  }, [])

  useEffect(() => {
    const refreshDay = () => setToday(localDay())
    const timer = window.setInterval(refreshDay, 60000)
    if (open) refreshDay()
    return () => window.clearInterval(timer)
  }, [open])

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [typingText, history, open, proposal, historyView, selectedHistoryId])

  const commitMessages = (owner: string, targetMode: AssistantMode, day: string, messages: ChatMessage[]) => {
    if (accountRef.current !== owner) return
    setConversations((previous) => {
      const existing = previous
        .filter((item) => item.mode === targetMode && item.day === day)
        .sort((a, b) => b.updatedAt - a.updatedAt)[0]
      const now = Date.now()
      const nextConversation: AIConversation = existing
        ? { ...existing, messages, title: conversationTitle(messages), updatedAt: now }
        : createAIConversation(targetMode, messages, day)
      const next = [nextConversation, ...previous.filter((item) => item.id !== existing?.id)]
      saveAIConversations(owner, next)
      return next
    })
  }

  const closeHistory = () => {
    setHistoryView('closed')
    setSelectedHistoryId(null)
    setErrMsg('')
  }

  const onPointerDown = (e: React.PointerEvent) => {
    if (open) return
    e.preventDefault()
    draggingRef.current = false
    setDraggingNow(true)
    fabRef.current?.setPointerCapture(e.pointerId)
    dragStart.current = { mx: e.clientX, my: e.clientY, px: pos.x, py: pos.y }
  }
  const onPointerMove = (e: React.PointerEvent) => {
    const dx = e.clientX - dragStart.current.mx
    const dy = e.clientY - dragStart.current.my
    if (Math.hypot(dx, dy) > 4) draggingRef.current = true
    if (!draggingRef.current) return
    const w = window.innerWidth, h = window.innerHeight
    const r = 32
    const nx = Math.max(r, Math.min(w - r, dragStart.current.px + dx))
    const ny = Math.max(r, Math.min(h - r, dragStart.current.py + dy))
    setPos({ x: nx, y: ny, side: nx > w / 2 ? 'right' : 'left' })
  }
  const onPointerUp = (e: React.PointerEvent) => {
    try { fabRef.current?.releasePointerCapture(e.pointerId) } catch { /* ignore */ }
    const wasDragging = draggingRef.current
    draggingRef.current = false
    setDraggingNow(false)
    if (!wasDragging) {
      setOpen(true)
      return
    }
    setPos((prev) => {
      const anchored = snapToEdge(prev)
      savePos(anchored)
      return anchored
    })
  }

  function snapToEdge(p: FloatingPos): FloatingPos {
    const w = window.innerWidth, h = window.innerHeight
    const r = 32
    const margin = 14
    const clampedY = Math.max(r + 24, Math.min(h - r - 24, p.y))
    const leftX = r + margin
    const rightX = w - r - margin
    const side = Math.abs(p.x - leftX) <= Math.abs(p.x - rightX) ? 'left' : 'right'
    return { x: side === 'left' ? leftX : rightX, y: clampedY, side }
  }

  const sendChat = async (owner: string, day: string, _text: string, nextHistory: ChatMessage[]) => {
    let answer = ''
    await streamChat(nextHistory, {
      onDelta: (delta) => { answer += delta; setTypingText(answer) },
      onDone: () => {
        const final = answer.trim() || '（无内容）'
        commitMessages(owner, 'chat', day, [...nextHistory, { role: 'assistant', content: final }])
        setTypingText('')
        setSending(false)
      },
      onError: (reason) => {
        setErrMsg(`答疑失败：${reason instanceof Error ? reason.message : String(reason)}`)
        setSending(false)
      },
    })
  }

  const sendWork = async (owner: string, day: string, nextHistory: ChatMessage[]) => {
    try {
      const result = await requestWorkAction(nextHistory)
      commitMessages(owner, 'work', day, [...nextHistory, { role: 'assistant', content: result.reply }])
      setProposal(result.action.type === 'none' ? null : result.action)
    } catch (reason) {
      setErrMsg(`工作方案生成失败：${reason instanceof Error ? reason.message : String(reason)}`)
    } finally {
      setSending(false)
    }
  }

  const send = async () => {
    const text = input.trim()
    if (!text || sending || historyView !== 'closed') return
    setErrMsg('')
    setProposal(null)
    const nextHistory: ChatMessage[] = [...currentHistory, { role: 'user', content: text }]
    commitMessages(userId, mode, today, nextHistory)
    setInput('')
    setSending(true)
    setTypingText('')
    if (mode === 'chat') await sendChat(userId, today, text, nextHistory)
    else await sendWork(userId, today, nextHistory)
  }

  const clearHistory = () => {
    if (currentConversation) {
      setConversations((previous) => {
        const next = previous.filter((item) => item.id !== currentConversation.id)
        saveAIConversations(userId, next)
        return next
      })
    }
    setProposal(null)
    setErrMsg('')
  }

  const executeProposal = () => {
    if (!proposal) return
    dispatchAIWorkAction(proposal)
    setProposal(null)
    setOpen(false)
  }

  const fabStyle: React.CSSProperties = { left: pos.x, top: pos.y, transform: 'translate(-50%, -50%)' }
  const suggestions = mode === 'chat'
    ? ['你能回答什么？', '北京有什么好玩的？', '三天旅行怎样安排比较轻松？']
    : ['帮我规划一次去北京的三日游行程', '明天下午提醒我整理旅行证件', '收藏北京的景山公园', '看看杭州未来几天的天气']

  return (
    <>
      <div
        ref={fabRef}
        className={`ai-fab${draggingNow ? ' is-dragging' : ''}`}
        style={fabStyle}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        role="button"
        tabIndex={0}
        aria-label="打开小柯基助手"
        onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') setOpen(true) }}
      >
        <div className="ai-fab-ring" />
        <div className="ai-fab-inner"><PawPrint size={28} strokeWidth={2.4} /></div>
      </div>

      <AnimatedOverlay open={open} className="ai-chat-overlay" onBackdropClick={() => setOpen(false)} onEscape={() => setOpen(false)}>
        <section className={`ai-chat ai-mode-${mode}${historyView !== 'closed' ? ' ai-is-history' : ''}`} role="dialog" aria-modal="true" aria-label="小柯基助手">
          <div className="ai-chat-header">
            <div className="ai-chat-title">
              {historyView === 'closed' ? <Bot size={20} /> : <History size={20} />}
              <span>{historyView === 'closed' ? '小柯基助手' : historyView === 'list' ? '历史对话' : '对话详情'}</span>
            </div>
            <div className="ai-chat-header-actions">
              {historyView === 'closed' ? (
                <>
                  <button className="ai-chat-history" onClick={() => { setHistoryView('list'); setErrMsg('') }} aria-label="查看历史对话" title="查看历史对话"><History size={17} /><span>历史</span></button>
                  <button className="ai-chat-clear" onClick={clearHistory} title="只清空今天的当前模式对话，更早记录不受影响">清空</button>
                </>
              ) : <button className="ai-chat-clear ai-history-back" onClick={historyView === 'detail' ? () => { setHistoryView('list'); setSelectedHistoryId(null) } : closeHistory}><ArrowLeft size={16} />返回</button>}
              <button className="ai-chat-close" onClick={() => setOpen(false)} aria-label="关闭助手"><X size={18} /></button>
            </div>
          </div>

          {historyView === 'closed' && (
            <div className="ai-mode-tabs" role="tablist" aria-label="助手功能模式">
              <button type="button" role="tab" aria-selected={mode === 'chat'} className={mode === 'chat' ? 'is-active' : ''} disabled={sending} onClick={() => { setMode('chat'); setErrMsg('') }}><MessageCircleQuestion />答疑</button>
              <button type="button" role="tab" aria-selected={mode === 'work'} className={mode === 'work' ? 'is-active' : ''} disabled={sending} onClick={() => { setMode('work'); setErrMsg('') }}><WandSparkles />工作</button>
            </div>
          )}

          {historyView === 'list' ? (
            <div className="ai-history-list" aria-label="历史对话列表">
              <p className="ai-history-intro">每天开启新对话，之前的内容会留在这里。</p>
              {conversations.length === 0 ? (
                <div className="ai-history-empty"><History size={34} /><strong>还没有历史对话</strong><span>完成一次答疑或工作任务后，就能在这里找到。</span></div>
              ) : conversations.map((item) => (
                <button key={item.id} className="ai-history-item" onClick={() => { setSelectedHistoryId(item.id); setHistoryView('detail') }}>
                  <span className="ai-history-item-meta"><span>{formatConversationDay(item.day, today)}</span><span className={`ai-history-mode ai-history-mode-${item.mode}`}>{item.mode === 'chat' ? '答疑' : '工作'}</span></span>
                  <strong>{item.title}</strong>
                  <small>{item.messages.length} 条消息 · {formatConversationTime(item.updatedAt)}</small>
                  <ChevronRight size={18} />
                </button>
              ))}
            </div>
          ) : (
            <div className="ai-chat-messages">
              {historyView === 'detail' && selectedConversation && (
                <div className="ai-history-detail-meta">
                  <span>{formatConversationDay(selectedConversation.day, today)} · {selectedConversation.day} · {selectedConversation.mode === 'chat' ? '答疑' : '工作'}</span>
                  <small>历史对话仅供查看，不会带入今天的新对话。</small>
                </div>
              )}

              {historyView === 'closed' && history.length === 0 && (
                <div className="ai-chat-welcome">
                  {mode === 'chat' ? <PawPrint size={36} className="ai-welcome-icon" /> : <Sparkles size={36} className="ai-welcome-icon" />}
                  <p>{mode === 'chat' ? '嗨，我是小柯基' : '告诉我你想做什么'}</p>
                  <small>{mode === 'chat' ? '可以问我出行攻略、城市玩法和目的地推荐。' : '我可以整理行程、备忘、收藏和天气查询，保存前由你确认。'}</small>
                  <div className="ai-suggestions">{suggestions.map((suggestion) => <button key={suggestion} className="ai-suggestion" onClick={() => setInput(suggestion)}>{suggestion}</button>)}</div>
                </div>
              )}

              {history.map((message, index) => <div key={`${historyView}-${mode}-${index}`} className={`ai-msg ai-msg-${message.role === 'user' ? 'user' : 'bot'}`}>{message.content}</div>)}

              {historyView === 'closed' && mode === 'work' && proposal && <ProposalCard action={proposal} onExecute={executeProposal} onCancel={() => setProposal(null)} />}
              {historyView === 'closed' && sending && <div className="ai-msg ai-msg-bot ai-msg-typing">{mode === 'chat' && typingText ? typingText : <span className="ai-working-indicator"><span className="ai-typing-dots"><i /><i /><i /></span>{mode === 'work' ? '正在整理操作方案' : ''}</span>}</div>}
              {errMsg && <div className="ai-chat-error" role="alert">{errMsg}</div>}
              <div ref={chatEndRef} />
            </div>
          )}

          {historyView === 'closed' ? (
            <div className="ai-chat-input">
              <textarea
                rows={1}
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void send() } }}
                placeholder={mode === 'chat' ? '问我任何旅行问题…' : '例如：帮我规划北京三日游…'}
                aria-label={mode === 'chat' ? '答疑消息' : '工作任务'}
                disabled={sending}
              />
              <button className="ai-send" onClick={() => void send()} disabled={sending || !input.trim()} aria-label="发送消息"><Send size={18} /></button>
            </div>
          ) : historyView === 'detail' ? (
            <div className="ai-history-footer"><button type="button" onClick={() => { setHistoryView('list'); setSelectedHistoryId(null) }}>返回列表</button><button type="button" className="ai-history-today" onClick={closeHistory}>回到今天</button></div>
          ) : null}
        </section>
      </AnimatedOverlay>
    </>
  )
}

function ProposalCard({ action, onExecute, onCancel }: { action: AIWorkAction; onExecute: () => void; onCancel: () => void }) {
  const copy = proposalCopy(action)
  const needsReview = action.type !== 'show_weather' && action.type !== 'open_panel'
  return (
    <article className="ai-work-card">
      <header>{copy.icon}<div><span>{needsReview ? '待确认方案' : '工具操作'}</span><strong>{copy.title}</strong></div></header>
      <div className="ai-work-card-body">{copy.summary}{copy.details}</div>
      {needsReview && <p className="ai-work-card-note"><Check />尚未保存，打开工具检查后由你确认。</p>}
      <footer><button type="button" onClick={onCancel}>取消</button><button type="button" className="ai-work-execute" onClick={onExecute}>{copy.button}<ChevronRight /></button></footer>
    </article>
  )
}

function proposalCopy(action: AIWorkAction) {
  if (action.type === 'create_travel_plan') return {
    icon: <MapPin />, title: action.planName, button: '检查行程',
    summary: <p>{action.city} · {action.startDate} 至 {action.endDate} · {action.items.length} 项安排</p>,
    details: <ul className="ai-work-plan-list">{action.items.slice(0, 6).map((item, index) => <li key={`${item.visitDate}-${index}`}><span>{item.visitDate.slice(5)} {item.visitTime}</span><strong>{item.landmarkName}</strong><small>{item.stayDuration} 分钟</small></li>)}{action.items.length > 6 && <li>另有 {action.items.length - 6} 项，将在行程编辑器中完整显示。</li>}</ul>,
  }
  if (action.type === 'add_calendar_memo') return {
    icon: <CalendarDays />, title: action.title, button: '检查备忘',
    summary: <p>{action.date}</p>, details: action.note ? <p className="ai-work-detail">{action.note}</p> : null,
  }
  if (action.type === 'add_favorite') return {
    icon: <Heart />, title: action.name, button: '检查收藏',
    summary: <p>{action.city}</p>, details: action.detail ? <p className="ai-work-detail">{action.detail}</p> : null,
  }
  if (action.type === 'show_weather') return {
    icon: <CloudSun />, title: `${action.city}天气`, button: '查看天气',
    summary: <p>将搜索{action.city}的实时天气与未来 7 天预报。</p>, details: null,
  }
  if (action.type === 'open_panel') return {
    icon: <WandSparkles />, title: '打开小屋工具', button: '打开工具',
    summary: <p>将打开{{ travel: '行程规划中心', calendar: '日历日程', weather: '目的地天气', favorites: '我的收藏' }[action.panel]}。</p>, details: null,
  }
  return { icon: <Sparkles />, title: '操作方案', button: '继续', summary: null, details: null }
}
