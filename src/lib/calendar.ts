export interface CalendarMark {
  date: string
  title: string
  note: string
  createdAt: string
  updatedAt: string
}

export type CalendarMarkMap = Record<string, CalendarMark>

export const CALENDAR_WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'] as const

const SOLAR_FESTIVALS: Record<string, string> = {
  '1-1': '元旦',
  '2-14': '情人节',
  '3-8': '妇女节',
  '3-12': '植树节',
  '4-1': '愚人节',
  '5-1': '劳动节',
  '5-4': '青年节',
  '6-1': '儿童节',
  '7-1': '建党节',
  '8-1': '建军节',
  '9-10': '教师节',
  '10-1': '国庆节',
  '12-24': '平安夜',
  '12-25': '圣诞节',
}

const LUNAR_FESTIVALS: Record<string, string> = {
  '1-1': '春节',
  '1-15': '元宵节',
  '5-5': '端午节',
  '7-7': '七夕',
  '7-15': '中元节',
  '8-15': '中秋节',
  '9-9': '重阳节',
  '12-8': '腊八节',
}

const LUNAR_MONTHS = ['正', '二', '三', '四', '五', '六', '七', '八', '九', '十', '冬', '腊']
const CHINESE_NUMBERS = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十']
const lunarFormatter = new Intl.DateTimeFormat('zh-CN-u-ca-chinese', { month: 'numeric', day: 'numeric' })

export interface LunarDate {
  month: number
  day: number
  leap: boolean
}

export function getLunarDate(date: Date): LunarDate | null {
  try {
    const parts = lunarFormatter.formatToParts(date)
    const monthPart = parts.find((part) => part.type === 'month')?.value ?? ''
    const day = Number(parts.find((part) => part.type === 'day')?.value)
    const month = Number(monthPart.replace(/\D/g, ''))
    if (!month || !day) return null
    return { month, day, leap: monthPart.includes('闰') }
  } catch {
    return null
  }
}

function lunarDayLabel(day: number) {
  if (day <= 10) return `初${CHINESE_NUMBERS[day - 1]}`
  if (day < 20) return `十${CHINESE_NUMBERS[day - 11]}`
  if (day === 20) return '二十'
  if (day < 30) return `廿${CHINESE_NUMBERS[day - 21]}`
  return '三十'
}

export function getLunarLabel(date: Date) {
  const lunar = getLunarDate(date)
  if (!lunar) return ''
  return `${lunar.leap ? '闰' : ''}${LUNAR_MONTHS[lunar.month - 1]}月${lunarDayLabel(lunar.day)}`
}

function qingmingDay(year: number) {
  const centuryYear = year % 100
  return Math.floor(centuryYear * 0.2422 + 4.81) - Math.floor(centuryYear / 4)
}

export function getFestivals(date: Date) {
  const festivals: string[] = []
  const year = date.getFullYear()
  const month = date.getMonth() + 1
  const day = date.getDate()
  const solar = SOLAR_FESTIVALS[`${month}-${day}`]
  if (solar) festivals.push(solar)
  if (month === 4 && day === qingmingDay(year)) festivals.push('清明节')

  const lunar = getLunarDate(date)
  if (lunar && !lunar.leap) {
    const traditional = LUNAR_FESTIVALS[`${lunar.month}-${lunar.day}`]
    if (traditional) festivals.push(traditional)
  }
  const tomorrow = new Date(year, month - 1, day + 1)
  const nextLunar = getLunarDate(tomorrow)
  if (nextLunar && !nextLunar.leap && nextLunar.month === 1 && nextLunar.day === 1) festivals.push('除夕')
  return festivals
}

export function toDateKey(date: Date) {
  const month = `${date.getMonth() + 1}`.padStart(2, '0')
  const day = `${date.getDate()}`.padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

export function fromDateKey(key: string) {
  const [year, month, day] = key.split('-').map(Number)
  return new Date(year, month - 1, day)
}

export function formatFullDate(date: Date) {
  return `${date.getFullYear()} 年 ${date.getMonth() + 1} 月 ${date.getDate()} 日 · 星期${CALENDAR_WEEKDAYS[date.getDay()]}`
}

export function normalizeCalendarMarks(value: unknown): CalendarMarkMap {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const marks: CalendarMarkMap = {}
  Object.entries(value).forEach(([date, candidate]) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !candidate || typeof candidate !== 'object') return
    const mark = candidate as Partial<CalendarMark>
    if (typeof mark.title !== 'string' || !mark.title.trim()) return
    const now = new Date().toISOString()
    marks[date] = {
      date,
      title: mark.title.trim().slice(0, 20),
      note: typeof mark.note === 'string' ? mark.note.slice(0, 120) : '',
      createdAt: typeof mark.createdAt === 'string' ? mark.createdAt : now,
      updatedAt: typeof mark.updatedAt === 'string' ? mark.updatedAt : now,
    }
  })
  return marks
}
