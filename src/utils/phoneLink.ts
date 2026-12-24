import { useScheduleStore, useUserStore } from '../store/useStore'
import { localDateStr } from './dateUtils'
import { leaveCycle, recordedLeave } from './myLeave'
import { useWorkLogStore } from '../store/worklog'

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

// 숫자만 쓰면 QR이 훨씬 성글어짐: 12바이트씩 29자리 숫자로
const toDigits = (b: Uint8Array) => {
  let out = String(b.length).padStart(5, '0')
  for (let i = 0; i < b.length; i += 12) {
    let n = 0n
    for (let k = 0; k < 12; k++) n = n * 256n + BigInt(b[i + k] ?? 0)
    out += n.toString().padStart(29, '0')
  }
  return out
}
const fromDigits = (s: string) => {
  const size = Number(s.slice(0, 5))
  const out = new Uint8Array(Math.ceil(size / 12) * 12)
  for (let i = 0; i * 12 < out.length; i++) {
    let n = BigInt(s.slice(5 + i * 29, 5 + (i + 1) * 29))
    for (let k = 11; k >= 0; k--) { out[i * 12 + k] = Number(n & 255n); n >>= 8n }
  }
  return out.slice(0, size)
}

// 오늘의 주요 대화: 회사 대화라서 복사용 링크는 만들지 않고, 화면의 QR을 내 휴대폰으로 직접 찍을 때만 옮김
interface TalkPacket { v: 1; d: string; r: [string, string, string[]][] }
const MAX_DIGITS = 5200
export async function makeTalkCode() {
  const { digests } = useWorkLogStore.getState()
  const today = localDateStr()
  const day = digests.some(d => d.date === today) ? today : digests.map(d => d.date).filter(d => d <= today).sort().at(-1)
  const list = digests.filter(d => d.date === day)
  if (!day || !list.length) return null
  const packet: TalkPacket = { v: 1, d: day, r: list.map(d => [d.room, d.updatedAt, d.points.map(p => p.slice(0, 90))]) }
  const total = packet.r.reduce((n, r) => n + r[2].length, 0)
  for (;;) {
    const digits = toDigits(await pipe(new TextEncoder().encode(JSON.stringify(packet)), new CompressionStream('deflate-raw')))
    if (digits.length <= MAX_DIGITS) return { head: `${location.origin}${location.pathname}#t=`, digits, day, rooms: packet.r.length, left: total - packet.r.reduce((n, r) => n + r[2].length, 0) }
    packet.r.reduce((a, b) => (b[2].length > a[2].length ? b : a))[2].pop() // 너무 길면 가장 긴 방의 마지막 줄부터 뺌
  }
}
async function receiveTalk(code: string): Promise<{ rooms: number } | string> {
  try {
    const p: TalkPacket = JSON.parse(new TextDecoder().decode(await pipe(fromDigits(code), new DecompressionStream('deflate-raw'))))
    if (p?.v !== 1 || !/^\d{4}-\d{2}-\d{2}$/.test(p.d) || !Array.isArray(p.r)) throw new Error('bad')
    const fresh = p.r.slice(0, 20).map(([room, at, points]) => ({ date: p.d, room: String(room).slice(0, 40), updatedAt: String(at).slice(0, 10), points: points.slice(0, 12).map(x => String(x).slice(0, 90)) }))
    useWorkLogStore.setState(s => ({ digests: [...s.digests.filter(d => !(d.date === p.d && fresh.some(f => f.room === d.room))), ...fresh] }))
    return { rooms: fresh.length }
  } catch { return '대화 요점을 읽지 못했어요. PC에서 QR을 새로 열어 다시 찍어 주세요.' }
}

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
export async function receivePhoneLink(): Promise<{ tasks: number; at: number; rooms?: number } | string | null> {
  const talk = location.hash.match(/^#t=(\d+)$/)?.[1]
  if (talk) {
    history.replaceState(null, '', location.pathname + location.search)
    const r = await receiveTalk(talk)
    return typeof r === 'string' ? r : { tasks: 0, at: 0, rooms: r.rooms }
  }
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
