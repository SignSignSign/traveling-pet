import type { ChatMessage } from '@/services/ai'

export type AssistantMode = 'chat' | 'work'

export interface AIConversation {
  id: string
  mode: AssistantMode
  day: string
  title: string
  messages: ChatMessage[]
  createdAt: number
  updatedAt: number
}

interface StoredQAPair { q: string; a: string; t: number }

const STORAGE_PREFIX = 'ai-conversations-v2:'
const LEGACY_KEY = 'ai-chat-history'
const MIGRATION_KEY = 'ai-chat-history-v2-migrated'
const MAX_CONVERSATIONS = 80

export function localDay(value: number | Date = Date.now()): string {
  const date = typeof value === 'number' ? new Date(value) : value
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

export function conversationTitle(messages: ChatMessage[]): string {
  const first = messages.find((message) => message.role === 'user')?.content.trim() || '未命名对话'
  return first.length > 28 ? `${first.slice(0, 28)}…` : first
}

function normalizeMessages(value: unknown): ChatMessage[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item): ChatMessage[] => {
    if (!item || typeof item !== 'object') return []
    const candidate = item as Partial<ChatMessage>
    if ((candidate.role !== 'user' && candidate.role !== 'assistant') || typeof candidate.content !== 'string') return []
    return [{ role: candidate.role, content: candidate.content.slice(0, 12000) }]
  }).slice(-100)
}

function normalizeConversation(value: unknown): AIConversation | null {
  if (!value || typeof value !== 'object') return null
  const item = value as Partial<AIConversation>
  if (typeof item.id !== 'string' || (item.mode !== 'chat' && item.mode !== 'work')) return null
  if (typeof item.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(item.day)) return null
  const messages = normalizeMessages(item.messages)
  const createdAt = typeof item.createdAt === 'number' ? item.createdAt : Date.now()
  const updatedAt = typeof item.updatedAt === 'number' ? item.updatedAt : createdAt
  return {
    id: item.id,
    mode: item.mode,
    day: item.day,
    title: typeof item.title === 'string' && item.title.trim() ? item.title : conversationTitle(messages),
    messages,
    createdAt,
    updatedAt,
  }
}

function migrateLegacy(_userId: string): AIConversation[] {
  try {
    if (localStorage.getItem(MIGRATION_KEY)) return []
    const raw = localStorage.getItem(LEGACY_KEY)
    localStorage.setItem(MIGRATION_KEY, new Date().toISOString())
    if (!raw) return []
    const pairs = JSON.parse(raw) as StoredQAPair[]
    if (!Array.isArray(pairs)) return []
    const grouped = new Map<string, ChatMessage[]>()
    for (const pair of pairs.slice(-100)) {
      if (!pair || typeof pair.q !== 'string' || typeof pair.a !== 'string' || typeof pair.t !== 'number') continue
      const day = localDay(pair.t)
      const messages = grouped.get(day) ?? []
      messages.push({ role: 'user', content: pair.q }, { role: 'assistant', content: pair.a })
      grouped.set(day, messages)
    }
    return [...grouped.entries()].map(([day, messages]) => ({
      id: `legacy-chat-${day}`,
      mode: 'chat',
      day,
      title: conversationTitle(messages),
      messages,
      createdAt: messages.length ? pairs.find((pair) => localDay(pair.t) === day)?.t ?? Date.now() : Date.now(),
      updatedAt: Math.max(...pairs.filter((pair) => localDay(pair.t) === day).map((pair) => pair.t)),
    }))
  } catch { return [] }
}

export function loadAIConversations(userId: string): AIConversation[] {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${userId}`)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (!Array.isArray(parsed)) return []
      return parsed.map(normalizeConversation).filter((item): item is AIConversation => Boolean(item))
        .sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_CONVERSATIONS)
    }
    const migrated = migrateLegacy(userId)
    if (migrated.length) saveAIConversations(userId, migrated)
    return migrated
  } catch { return [] }
}

export function saveAIConversations(userId: string, conversations: AIConversation[]): void {
  try {
    const sorted = [...conversations].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_CONVERSATIONS)
    localStorage.setItem(`${STORAGE_PREFIX}${userId}`, JSON.stringify(sorted))
  } catch { /* Storage may be unavailable in private browsing; the open session still works. */ }
}

export function createAIConversation(mode: AssistantMode, messages: ChatMessage[], day = localDay()): AIConversation {
  const now = Date.now()
  const id = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${mode}-${now}-${Math.random().toString(36).slice(2)}`
  return { id, mode, day, title: conversationTitle(messages), messages, createdAt: now, updatedAt: now }
}

export function formatConversationDay(day: string, today = localDay()): string {
  if (day === today) return '今天'
  const yesterday = new Date()
  yesterday.setDate(yesterday.getDate() - 1)
  if (day === localDay(yesterday)) return '昨天'
  const [year, month, date] = day.split('-')
  return `${year}年${Number(month)}月${Number(date)}日`
}

export function formatConversationTime(timestamp: number): string {
  return new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false }).format(timestamp)
}
