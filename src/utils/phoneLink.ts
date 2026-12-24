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

// QR이 촘촘해지지 않게 대문자·숫자만 쓰는 방식(2바이트 = 3글자). 끝의 Z는 주소 끝 기호가 잘리지 않게 막는 표시
const ABC = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-*/:.'
const pack41 = (b: Uint8Array) => {
  let out = ''
  for (let i = 0; i < b.length; i += 2) { const n = b[i] * 256 + (b[i + 1] ?? 0); out += ABC[n % 41] + ABC[Math.floor(n / 41) % 41] + ABC[Math.floor(n / 1681)] }
  return `${b.length % 2}${out}Z`
}
const unpack41 = (s: string) => {
  const body = s.slice(1, -1)
  const out: number[] = []
  for (let i = 0; i < body.length; i += 3) { const n = ABC.indexOf(body[i]) + ABC.indexOf(body[i + 1]) * 41 + ABC.indexOf(body[i + 2]) * 1681; out.push(n >> 8, n & 255) }
  if (s[0] === '1') out.pop()
  return Uint8Array.from(out)
}
const squeeze = async (o: object) => pack41(await pipe(new TextEncoder().encode(JSON.stringify(o)), new CompressionStream('deflate-raw')))

// 오늘의 주요 대화는 회사 대화라서 복사용 링크에는 넣지 않고, 화면의 QR을 내 휴대폰으로 직접 찍을 때만 옮김
interface TalkPacket { d: string; r: [string, string, string[]][] }
const MAX_CODE = 3300
function todayTalk(): TalkPacket | null {
  const { digests } = useWorkLogStore.getState()
  const today = localDateStr()
  const day = digests.some(d => d.date === today) ? today : digests.map(d => d.date).filter(d => d <= today).sort().at(-1)
  const list = digests.filter(d => d.date === day)
  return day && list.length ? { d: day, r: list.map(d => [d.room, d.updatedAt, d.points.map(p => p.slice(0, 90))]) } : null
}
function saveTalk(k: TalkPacket): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(k?.d) || !Array.isArray(k.r)) return 0
  const fresh = k.r.slice(0, 20).map(([room, at, points]) => ({ date: k.d, room: String(room).slice(0, 40), updatedAt: String(at).slice(0, 10), points: points.slice(0, 12).map(x => String(x).slice(0, 90)) }))
  useWorkLogStore.setState(s => ({ digests: [...s.digests.filter(d => !(d.date === k.d && fresh.some(f => f.room === d.room))), ...fresh] }))
  return fresh.length
}

// QR 하나에 일정과 대화를 함께: 넘치면 먼 날짜 일정 → 가장 긴 방의 마지막 줄 순서로 뺌
export async function makePhoneCode() {
  const plan = (await makePhoneLink()).packet
  const talk = todayTalk()
  const lines = () => talk?.r.reduce((n, r) => n + r[2].length, 0) ?? 0
  const all = lines()
  for (;;) {
    const code = await squeeze({ p: plan, k: talk })
    const days = Object.keys(plan.d).sort()
    if (code.length <= MAX_CODE || (days.length <= 1 && lines() === 0)) {
      return { head: `${location.origin}${location.pathname}?n=${Math.floor(Date.now() / 60000).toString(36)}#a=`, code, tasks: Object.values(plan.d).flat().length, until: days.at(-1), rooms: talk?.r.length ?? 0, left: all - lines() }
    }
    if (days.length > 3) delete plan.d[days.at(-1)!]
    else if (lines() > 0) talk!.r.reduce((a, b) => (b[2].length > a[2].length ? b : a))[2].pop()
    else delete plan.d[days.at(-1)!]
  }
}

export async function makePhoneLink() {
  const { name, totalVacation, leaveRenew, leaveExtra } = useUserStore.getState()
  const { schedules } = useScheduleStore.getState()
  const extra = leaveExtra?.from === leaveCycle(leaveRenew).from ? leaveExtra.used : 0
  const packet: Packet = { v: 1, n: name, t: Date.now(), l: [totalVacation, leaveRenew, extra + recordedLeave(leaveRenew)], d: {} }
  const pack = async () => `${location.origin}${location.pathname}?n=${Math.floor(Date.now() / 60000).toString(36)}#m=${toText(await pipe(new TextEncoder().encode(JSON.stringify(packet)), new CompressionStream('deflate-raw')))}`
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
  return { url, tasks, until, full, packet }
}

// 휴대폰에서 받기: 전에 PC에서 받은 것만 새것으로 바꾸고, 휴대폰에서 직접 적은 일정은 그대로 둠
export async function receivePhoneLink(): Promise<{ tasks: number; at: number; rooms: number } | string | null> {
  const [, kind, code] = location.hash.match(/^#([am])=(.+)$/) ?? []
  if (!code) return null
  history.replaceState(null, '', location.pathname + location.search)
  let p: Packet
  let rooms = 0
  try {
    const got = JSON.parse(new TextDecoder().decode(await pipe(kind === 'a' ? unpack41(decodeURIComponent(code)) : toBytes(code), new DecompressionStream('deflate-raw'))))
    p = kind === 'a' ? got.p : got
    if (p?.v !== 1 || typeof p.d !== 'object' || !p.d) throw new Error('bad')
    if (kind === 'a' && got.k) rooms = saveTalk(got.k)
  } catch { return '내용을 읽지 못했어요. PC에서 QR을 새로 열어 다시 찍어 주세요.' }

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
  return { tasks, at: Number(p.t) || Date.now(), rooms }
}
