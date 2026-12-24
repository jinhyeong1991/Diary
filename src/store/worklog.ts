import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { localDateStr } from '../utils/dateUtils'
import { getHolidayName } from '../utils/koreanHolidays'
import { useMemoStore, useScheduleStore, useUserStore } from './useStore'

/* ───────── 업무기록 (이 브라우저에만 저장, 서버·GitHub 로 보내지 않음) ───────── */

export const WORK_KINDS = ['요청', '결정', '문제', '조치', '일정', '참고'] as const
export const WORK_STATUSES = ['진행 중', '완료', '확인 필요'] as const
export const WORK_SOURCES = ['카카오톡', '네이트온', '메일', '직접 입력'] as const
export type WorkKind = typeof WORK_KINDS[number]
export type WorkStatus = typeof WORK_STATUSES[number]
export type WorkSource = typeof WORK_SOURCES[number]

export interface WorkEntry {
  id: string
  date: string // YYYY-MM-DD
  time: string // HH:MM, 모르면 ''
  source: WorkSource
  room: string
  kind: WorkKind
  title: string
  detail: string
  owner: string
  status: WorkStatus
  due: string // YYYY-MM-DD, 없으면 ''
}

// 하루치 대화방 요점 (방마다 한 묶음)
export interface Digest { date: string; room: string; points: string[]; updatedAt: string }

interface WorkLogState {
  entries: WorkEntry[]
  digests: Digest[]
  setDigest: (date: string, room: string, points: string[]) => number
  removeDigest: (date: string, room: string) => void
  addEntries: (items: Array<Partial<WorkEntry>>) => { added: number; skipped: number }
  setStatus: (id: string, status: WorkStatus) => void
  removeEntry: (id: string) => void
}

const text = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max)
const pick = <T extends string>(list: readonly T[], v: unknown, fallback: T): T =>
  list.includes(v as T) ? (v as T) : fallback
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v)

export const useWorkLogStore = create<WorkLogState>()(
  persist(
    (set, get) => ({
      entries: [],
      digests: [],
      // 같은 날·같은 방이면 새 요점으로 바꿈
      setDigest: (date, room, points) => {
        const clean = points.map(x => text(x, 200)).filter(Boolean).slice(0, 12)
        const name = text(room, 60)
        if (!isDate(date) || !name || clean.length === 0) return 0
        const updatedAt = new Date().toTimeString().slice(0, 5)
        set((s) => ({ digests: [...s.digests.filter(d => d.date !== date || d.room !== name), { date, room: name, points: clean, updatedAt }] }))
        return clean.length
      },
      removeDigest: (date, room) => set((s) => ({ digests: s.digests.filter(d => d.date !== date || d.room !== room) })),
      addEntries: (items) => {
        const key = (e: WorkEntry) => [e.date, e.time, e.source, e.room, e.title.replace(/\s/g, '')].join('|')
        const seen = new Set(get().entries.map(key))
        const fresh: WorkEntry[] = []
        for (const raw of items) {
          const date = text(raw.date, 10)
          const due = text(raw.due, 10)
          const entry: WorkEntry = {
            id: Math.random().toString(36).slice(2, 11),
            date: isDate(date) ? date : localDateStr(),
            time: /^\d{2}:\d{2}$/.test(text(raw.time, 5)) ? text(raw.time, 5) : '',
            source: pick(WORK_SOURCES, raw.source, '직접 입력'),
            room: text(raw.room, 60),
            kind: pick(WORK_KINDS, raw.kind, '참고'),
            title: text(raw.title, 120),
            detail: text(raw.detail, 1000),
            owner: text(raw.owner, 40),
            status: pick(WORK_STATUSES, raw.status, '확인 필요'),
            due: isDate(due) ? due : '',
          }
          if (!entry.title || seen.has(key(entry))) continue
          seen.add(key(entry))
          fresh.push(entry)
        }
        set((s) => ({ entries: [...s.entries, ...fresh] }))
        // 마감일이 있으면 그날 오전 9시 일정으로도 표시
        fresh.filter(e => e.due).forEach(e =>
          useScheduleStore.getState().addSchedule(e.due, { time: 9, task: `[업무 마감] ${e.title}`, completed: false }))
        return { added: fresh.length, skipped: items.length - fresh.length }
      },
      setStatus: (id, status) => set((s) => ({ entries: s.entries.map(e => e.id === id ? { ...e, status } : e) })),
      removeEntry: (id) => set((s) => ({ entries: s.entries.filter(e => e.id !== id) })),
    }),
    { name: 'worklog-storage' }
  )
)

/* ───────── 오후 5시 기록 승낙 팝업 ───────── */

export const ASK_KEY = 'pulse-worklog-ask'
const START = 17 * 60
const END = 18 * 60

// approved = 승낙(at 시각에 시작), later = 5시 20분/40분으로 미룸, skip = 오늘은 안 함
export interface Ask { date: string; choice: 'approved' | 'later' | 'skip'; at: string }

export function readAsk(): Ask | null {
  try {
    const a = JSON.parse(localStorage.getItem(ASK_KEY) || 'null') as Ask | null
    return a && a.date === localDateStr() ? a : null
  } catch { return null }
}

// 쉬는 날이면 이유, 근무일이면 null
export function offReason(date = new Date()): string | null {
  const d = localDateStr(date)
  if (date.getDay() === 0 || date.getDay() === 6) return '주말'
  const holiday = getHolidayName(d)
  if (holiday) return `공휴일(${holiday})`
  const sched = useScheduleStore.getState()
  if (sched.holidays[d]) return '추가 공휴일'
  if (sched.personalLeave[d]) return '내 연차'
  const user = useUserStore.getState()
  const me = user.teamMembers.find(m => m.name === user.name)
  if (me && (user.teamVacations[d] || []).includes(me.id)) return '내 연차'
  return null
}

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3))

export type AskView = 'hidden' | 'ask'

// 지금 팝업을 띄워야 하는지: 근무일 17~18시, 아직 답하지 않았거나 미룬 시각이 됐을 때
export function askView(now = new Date()): AskView {
  if (offReason(now)) return 'hidden'
  const m = now.getHours() * 60 + now.getMinutes()
  if (m < START || m >= END) return 'hidden'
  const ask = readAsk()
  if (!ask) return 'ask'
  if (ask.choice === 'later' && m >= minutes(ask.at)) return 'ask'
  return 'hidden'
}

export function answerAsk(choice: Ask['choice'], at: string) {
  const ask: Ask = { date: localDateStr(), choice, at }
  try { localStorage.setItem(ASK_KEY, JSON.stringify(ask)) } catch { /* ignore */ }
  window.dispatchEvent(new Event('pulse-ask'))
}

/* ───────── 오늘의 일정에 업무 자동 추가 ───────── */

export const TASK_TYPES = ['사이트', 'CMS', '기타'] as const
export interface AutoTask { task: string; type: typeof TASK_TYPES[number]; hour?: number }

// 말머리·띄어쓰기·기호를 빼고 비교해서 같은 일이 두 번 들어가지 않게 함
const taskKey = (t: string) => t.replace(/^\s*\[[^\]]*\]/, '').toLowerCase().replace(/[^0-9a-z가-힣]/g, '')
const sameTask = (a: string, b: string) => {
  const [x, y] = [taskKey(a), taskKey(b)]
  if (!x || !y) return false
  return x === y || (Math.min(x.length, y.length) >= 6 && (x.includes(y) || y.includes(x)))
}

export function addAutoTasks(date: string, items: AutoTask[]): { added: string[]; skipped: string[] } {
  const added: string[] = []
  const skipped: string[] = []
  if (!isDate(date)) return { added, skipped: items.map(i => text(i.task, 120)) }
  for (const item of items) {
    const task = text(item.task, 120)
    if (!task) continue
    const current = useScheduleStore.getState().schedules[date] || []
    if (current.some(c => sameTask(c.task, task))) { skipped.push(task); continue }
    const hour = Number.isInteger(item.hour) && item.hour! >= 0 && item.hour! <= 23 ? item.hour! : new Date().getHours()
    useScheduleStore.getState().addSchedule(date, { time: hour, task: `[${pick(TASK_TYPES, item.type, '기타')}] ${task}`, completed: false })
    added.push(task)
  }
  return { added, skipped }
}

/* ───────── 네이트온 연차 공지 → 연차 달력 ───────── */

export interface LeaveItem { date: string; name: string; type: '연차' | '반차' }
export interface LeaveResult { added: string[]; same: string[]; conflict: string[]; unknown: string[] }

// '효정' → '신효정'처럼 성을 빼고 적은 이름도 찾음. 두 명 이상 걸리면 넣지 않음
function findMember(name: string) {
  const members = useUserStore.getState().teamMembers
  const n = name.replace(/\s|님$/g, '')
  if (n.length < 2) return undefined
  const exact = members.filter(m => m.name.replace(/\s/g, '') === n)
  const near = exact.length ? exact : members.filter(m => m.name.length >= 2 && (m.name.endsWith(n) || n.endsWith(m.name)))
  return near.length === 1 ? near[0] : undefined
}

// 비어 있는 날에만 넣고, 이미 다르게 적힌 연차는 바꾸지 않고 알려줌
export function addLeaves(items: LeaveItem[]): LeaveResult {
  const out: LeaveResult = { added: [], same: [], conflict: [], unknown: [] }
  for (const { date, name, type } of items) {
    const label = `${date} ${name} ${type}`
    const member = findMember(String(name ?? ''))
    if (!member || !isDate(String(date)) || (type !== '연차' && type !== '반차')) { out.unknown.push(label); continue }
    const { teamVacations, teamHalfDayVacations, setTeamVacationType } = useUserStore.getState()
    const now = (teamVacations[date] || []).includes(member.id) ? '연차' : (teamHalfDayVacations[date] || []).includes(member.id) ? '반차' : null
    if (now === type) out.same.push(label)
    else if (now) out.conflict.push(`${label} (앱에는 ${now})`)
    else { setTeamVacationType(date, member.id, type === '연차' ? 'full' : 'half'); out.added.push(`${date} ${member.name} ${type}`) }
  }
  return out
}

// month: 'YYYY-MM'
export function listLeaves(month: string): LeaveItem[] {
  const { teamMembers, teamVacations, teamHalfDayVacations } = useUserStore.getState()
  const nameOf = (id: string) => teamMembers.find(m => m.id === id)?.name
  const rows = (rec: Record<string, string[]>, type: LeaveItem['type']) => Object.entries(rec)
    .filter(([d]) => d.startsWith(month))
    .flatMap(([date, ids]) => ids.map(nameOf).filter((n): n is string => !!n).map(name => ({ date, name, type })))
  return [...rows(teamVacations, '연차'), ...rows(teamHalfDayVacations, '반차')].sort((a, b) => a.date.localeCompare(b.date))
}

// 이미 살펴본 메일 번호. 사용자가 지운 할 일이 다음 확인 때 다시 들어오지 않게 함 (최근 1000개)
const SEEN_KEY = 'pulse-mail-seen'
function readSeen(): string[] {
  try { const v = JSON.parse(localStorage.getItem(SEEN_KEY) || '[]'); return Array.isArray(v) ? v.map(String) : [] } catch { return [] }
}
function markSeen(ids: string[]) {
  const all = [...new Set([...readSeen(), ...ids.map(String)])].slice(-1000)
  localStorage.setItem(SEEN_KEY, JSON.stringify(all))
  return all.length
}

/* ───────── 자동 기록 작업이 쓰는 창구 ───────── */
declare global {
  interface Window {
    pulseWorklog?: {
      status: () => { today: string; now: string; off: string | null; ask: Ask | null }
      add: (items: Array<Partial<WorkEntry>>) => { added: number; skipped: number }
      list: (date?: string) => WorkEntry[]
      addTasks: (date: string, items: AutoTask[]) => { added: string[]; skipped: string[] }
      addLeaves: (items: LeaveItem[]) => LeaveResult
      setDigest: (date: string, room: string, points: string[]) => number
      digests: (date: string) => Digest[]
      leaves: (month: string) => LeaveItem[]
      unseen: (ids: string[]) => string[]
      markSeen: (ids: string[]) => number
      tasks: (date: string) => Array<{ time: number; task: string; completed: boolean }>
    }
  }
}
window.pulseWorklog = {
  status: () => ({ today: localDateStr(), now: new Date().toTimeString().slice(0, 5), off: offReason(), ask: readAsk() }),
  add: (items) => useWorkLogStore.getState().addEntries(items),
  list: (date) => useWorkLogStore.getState().entries.filter(e => !date || e.date === date),
  addTasks: addAutoTasks,
  addLeaves,
  leaves: listLeaves,
  setDigest: (date, room, points) => useWorkLogStore.getState().setDigest(date, room, points),
  digests: (date) => useWorkLogStore.getState().digests.filter(d => d.date === date),
  unseen: (ids) => { const seen = new Set(readSeen()); return ids.filter(id => !seen.has(id)) },
  markSeen,
  tasks: (date) => (useScheduleStore.getState().schedules[date] || []).map(({ time, task, completed }) => ({ time, task, completed })),
}

/* ───────── 여러 창 맞추기 ─────────
 * 다른 창이나 자동 작업이 저장한 내용을 바로 불러와, 오래된 내용으로 덮어쓰지 않게 함 */
window.addEventListener('storage', (e) => {
  if (e.key === 'user-storage') useUserStore.persist.rehydrate()
  if (e.key === 'schedule-storage') useScheduleStore.persist.rehydrate()
  if (e.key === 'memo-storage') useMemoStore.persist.rehydrate()
  if (e.key === 'worklog-storage') useWorkLogStore.persist.rehydrate()
})
