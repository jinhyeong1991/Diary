import { useScheduleStore, useUserStore } from '../store/useStore'
import { localDateStr } from './dateUtils'
import { leaveCycle, recordedLeave } from './myLeave'

// 내 일정과 남은 연차만 주소의 # 뒤에 담아 QR로 휴대폰에 넘김. # 뒤는 서버로 전송되지 않음
// 네이트온 대화 요점, 업무기록, 팀원 연차, API 키는 넣지 않음
interface Packet { v: 1; n: string; t: number; l: [number, string, number]; d: Record<string, [number, string, 0 | 1][]> }

const DAYS = 21
const MAX = 1700 // QR이 너무 촘촘하면 휴대폰이 못 읽음
export const PHONE_KEY = 'pulse-phone'

const pipe = async (bytes: Uint8Array, stream: CompressionStream | DecompressionStream) =>
  new Uint8Array(await new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream as unknown as ReadableWritablePair<Uint8Array, Uint8Array>)).arrayBuffer())
const toText = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const toBytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))

export async function makePhoneLink() {
  const { name, totalVacation, leaveRenew, leaveExtra } = useUserStore.getState()
  const { schedules } = useScheduleStore.getState()
  const extra = leaveExtra?.from === leaveCycle(leaveRenew).from ? leaveExtra.used : 0
  const packet: Packet = { v: 1, n: name, t: Date.now(), l: [totalVacation, leaveRenew, extra + recordedLeave(leaveRenew)], d: {} }
  const pack = async () => `${location.origin}${location.pathname}?v=20#m=${toText(await pipe(new TextEncoder().encode(JSON.stringify(packet)), new CompressionStream('deflate-raw')))}`
  let url = await pack()
  let tasks = 0
  let until = localDateStr()
  let full = false
  for (let i = 0; i < DAYS; i++) {
    const day = new Date(); day.setDate(day.getDate() + i)
    const key = localDateStr(day)
    const items = schedules[key] ?? []
    if (!items.length) continue
    packet.d[key] = items.map(s => [s.time, s.task.slice(0, 80), s.completed ? 1 : 0])
    const next = await pack()
    if (next.length > MAX) { delete packet.d[key]; full = true; break }
    url = next; tasks += items.length; until = key
  }
  return { url, tasks, until, full }
}

// 휴대폰에서 받기: 전에 PC에서 받은 것만 새것으로 바꾸고, 휴대폰에서 직접 적은 일정은 그대로 둠
export async function receivePhoneLink(): Promise<{ tasks: number; at: number } | string | null> {
  const code = location.hash.match(/^#m=([\w-]+)$/)?.[1]
  if (!code) return null
  history.replaceState(null, '', location.pathname + location.search)
  let p: Packet
  try { p = JSON.parse(new TextDecoder().decode(await pipe(toBytes(code), new DecompressionStream('deflate-raw')))) } catch { return '일정을 읽지 못했어요. PC에서 QR을 새로 열어 다시 찍어 주세요.' }
  if (p?.v !== 1 || typeof p.d !== 'object' || !p.d) return '일정을 읽지 못했어요. PC에서 QR을 새로 열어 다시 찍어 주세요.'

  const { schedules } = useScheduleStore.getState()
  const today = localDateStr()
  const next: typeof schedules = {}
  for (const [day, items] of Object.entries(schedules)) next[day] = day >= today ? items.filter(s => !s.id.startsWith('pc-')) : items
  let tasks = 0
  for (const [day, items] of Object.entries(p.d)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Array.isArray(items)) continue
    const mine = next[day] ?? []
    items.slice(0, 50).forEach(([time, task, done], i) => {
      const text = String(task).slice(0, 80)
      if (!text || mine.some(s => s.task === text)) return
      mine.push({ id: `pc-${day}-${i}`, time: Math.min(23, Math.max(0, Number(time) || 0)), task: text, completed: done === 1 })
      tasks++
    })
    next[day] = mine
  }
  useScheduleStore.setState({ schedules: next })

  const user = useUserStore.getState()
  const received = (() => { try { return !!localStorage.getItem(PHONE_KEY) } catch { return false } })()
  if ((received || user.name === '사용자') && Array.isArray(p.l)) {
    const [total, renew, used] = p.l
    if (/^\d{2}-\d{2}$/.test(renew)) {
      useUserStore.setState({ name: String(p.n).slice(0, 20) || user.name, totalVacation: Number(total) || 0, leaveRenew: renew, leaveExtra: { from: leaveCycle(renew).from, used: Number(used) || 0 } })
      try { localStorage.setItem(PHONE_KEY, String(p.t)) } catch { /* ignore */ }
    }
  }
  return { tasks, at: Number(p.t) || Date.now() }
}
