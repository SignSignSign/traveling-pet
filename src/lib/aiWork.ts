import { z } from 'zod'
import { CITY_LANDMARKS, MAPS } from '@/game/config'
import type { MapId } from '@/game/types'
import { streamChat, type ChatMessage } from '@/services/ai'

const dateField = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '日期格式应为 YYYY-MM-DD')
const timeField = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, '时间格式应为 HH:mm')

export const aiWorkActionSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('create_travel_plan'),
    planName: z.string().trim().min(1).max(80),
    city: z.string().trim().min(1).max(80),
    startDate: dateField,
    endDate: dateField,
    remark: z.string().max(1000).default(''),
    items: z.array(z.object({
      landmarkName: z.string().trim().min(1).max(100),
      visitDate: dateField,
      visitTime: timeField,
      stayDuration: z.number().int().min(15).max(1440),
      note: z.string().max(500).default(''),
    })).min(1).max(40),
  }),
  z.object({
    type: z.literal('add_calendar_memo'),
    date: dateField,
    title: z.string().trim().min(1).max(100),
    note: z.string().max(500).default(''),
  }),
  z.object({
    type: z.literal('add_favorite'),
    city: z.string().trim().min(1).max(80),
    name: z.string().trim().min(1).max(100),
    detail: z.string().max(500).default(''),
  }),
  z.object({ type: z.literal('show_weather'), city: z.string().trim().min(1).max(80) }),
  z.object({ type: z.literal('open_panel'), panel: z.enum(['travel', 'calendar', 'weather', 'favorites']) }),
  z.object({ type: z.literal('none') }),
])

export type AIWorkAction = z.infer<typeof aiWorkActionSchema>
export type AIWorkActionType = AIWorkAction['type']
export interface AIWorkResponse { reply: string; action: AIWorkAction }

const responseSchema = z.object({ reply: z.string().trim().min(1).max(1200), action: aiWorkActionSchema })
export const AI_WORK_EVENT = 'nemo:ai-work-action'
let pendingAction: AIWorkAction | null = null

function cityGuide() {
  return (Object.keys(MAPS) as MapId[]).map((id) => {
    const landmarks = CITY_LANDMARKS[id] ?? []
    return `${MAPS[id].name}：${landmarks.map((item) => item.name).join('、') || MAPS[id].landmarkName}`
  }).join('\n')
}

function workSystemPrompt() {
  const now = new Date()
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  return `你是“萌宠旅行大师”的小柯基工作助手。你的任务是把用户的自然语言转换为一个小屋工具操作方案。
你只能输出一个合法 JSON 对象，不能输出 Markdown、代码围栏或额外解释。结构固定为 {"reply":"给用户看的简短中文说明","action":{...}}。
你没有直接保存、删除或修改数据库的能力，reply 只能说“已整理好”“已填好，等待确认”，不能说“已保存”。

支持的 action：
1. 新建行程：{"type":"create_travel_plan","planName":"北京三日漫游记","city":"北京","startDate":"YYYY-MM-DD","endDate":"YYYY-MM-DD","remark":"","items":[{"landmarkName":"故宫","visitDate":"YYYY-MM-DD","visitTime":"09:00","stayDuration":120,"note":"建议提前预约"}]}
2. 新增加日历备忘：{"type":"add_calendar_memo","date":"YYYY-MM-DD","title":"备忘标题","note":"备注"}
3. 新增加收藏：{"type":"add_favorite","city":"城市","name":"地点名称","detail":"收藏备注"}
4. 查询天气：{"type":"show_weather","city":"城市"}
5. 打开工具：{"type":"open_panel","panel":"travel|calendar|weather|favorites"}
6. 信息不足或只是普通聊天：{"type":"none"}，并在 reply 中追问或回答。

规则：
- 今天是 ${today}。用户说“三日游”而未给日期时，默认明天出发，连续三天；其他相对日期也根据今天计算。
- 行程每天安排 2 至 4 项，时间合理且不冲突，所有 visitDate 必须在起止日期内，停留时长为 15 的倍数。
- 优先使用真实且知名的城市地标；以下是示例漫游城市可用地标，但行程、天气、收藏不限于这些城市：
${cityGuide()}
- 用户要求删除、修改已有数据或执行你不确定的操作时，使用 none，并说明可以在对应面板中手动确认；不要编造操作成功。
- 只输出 JSON。`
}

function parseWorkResponse(raw: string): AIWorkResponse {
  try {
    const trimmed = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
    const start = trimmed.indexOf('{')
    const end = trimmed.lastIndexOf('}')
    if (start < 0 || end < start) throw new Error('missing json')
    return responseSchema.parse(JSON.parse(trimmed.slice(start, end + 1)))
  } catch {
    throw new Error('这次没有生成有效的操作方案，请补充城市、日期或具体事项后再试。')
  }
}

function quickWorkAction(text: string): AIWorkResponse | null {
  const normalized = text.trim()
  const favoriteMatch = normalized.match(/^(?:请|帮我|麻烦|请帮我)?\s*(?:收藏|添加收藏|加入收藏)(?:一下)?\s*(.+?)$/)
  if (favoriteMatch) {
    const segments = favoriteMatch[1].split(/[，,；;]\s*(?:备注|说明|原因)?[:：]?/)
    const place = segments.shift()?.trim() ?? ''
    const detail = segments.join('，').trim()
    const cityAndName = place.match(/^(.{1,30}?)的(.{1,100})$/)
    if (cityAndName) {
      return {
        reply: `已整理好${cityAndName[2]}的收藏信息，等待确认。`,
        action: { type: 'add_favorite', city: cityAndName[1], name: cityAndName[2], detail },
      }
    }
  }

  const weatherMatch = normalized.match(/^(?:请|帮我|麻烦)?\s*(?:看看|查看|查询|查一下)?\s*(.+?)(?:未来(?:几天|7天|七天)|最近|今日|今天|明天)?的?天气[。！!？?]?$/)
  if (weatherMatch?.[1] && weatherMatch[1].length <= 30) {
    return {
      reply: `已准备好查询${weatherMatch[1]}的实时天气和未来 7 天预报。`,
      action: { type: 'show_weather', city: weatherMatch[1] },
    }
  }

  if (/^(?:请|帮我)?\s*打开/.test(normalized)) {
    const panel = normalized.includes('行程') ? 'travel'
      : normalized.includes('日历') ? 'calendar'
        : normalized.includes('收藏') ? 'favorites'
          : normalized.includes('天气') ? 'weather' : null
    if (panel) return { reply: '已准备好打开对应的小屋工具。', action: { type: 'open_panel', panel } }
  }
  return null
}

export async function requestWorkAction(history: ChatMessage[]): Promise<AIWorkResponse> {
  const lastUser = [...history].reverse().find((message) => message.role === 'user')
  const quickResult = lastUser ? quickWorkAction(lastUser.content) : null
  if (quickResult) return quickResult
  return new Promise((resolve, reject) => {
    let raw = ''
    void streamChat(history, {
      onDelta: (chunk) => { raw += chunk },
      onDone: () => {
        try { resolve(parseWorkResponse(raw)) } catch (reason) { reject(reason) }
      },
      onError: reject,
    }, { systemPrompt: workSystemPrompt(), injectWeather: false })
  })
}

export function dispatchAIWorkAction(action: AIWorkAction) {
  pendingAction = action
  window.dispatchEvent(new CustomEvent<AIWorkAction>(AI_WORK_EVENT, { detail: action }))
}

export function takePendingAIWorkAction(type: AIWorkActionType): AIWorkAction | null {
  if (pendingAction?.type !== type) return null
  const action = pendingAction
  pendingAction = null
  return action
}

export function panelForAIWorkAction(action: AIWorkAction): 'travel' | 'calendar' | 'weather' | 'favorites' {
  if (action.type === 'create_travel_plan') return 'travel'
  if (action.type === 'add_calendar_memo') return 'calendar'
  if (action.type === 'add_favorite') return 'favorites'
  if (action.type === 'show_weather') return 'weather'
  if (action.type === 'open_panel') return action.panel
  return 'travel'
}
