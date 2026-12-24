import { useScheduleStore, useUserStore } from '../store/useStore'
import { localDateStr } from './dateUtils'
import { leaveCycle, recordedLeave } from './myLeave'
import { useWorkLogStore, WORK_KINDS, WORK_SOURCES, WORK_STATUSES, type WorkEntry } from '../store/worklog'
import { ask, shortsMonth, type ShortsStatus } from './shorts'

// 내 일정과 남은 연차만 주소의 # 뒤에 담아 QR로 휴대폰에 넘김. # 뒤는 서버로 전송되지 않음
// 네이트온 대화 요점과 팀원 연차는 화면의 QR에만 넣고 복사용 링크에는 내 연차만 넣음. 업무기록, API 키는 어디에도 넣지 않음
interface Packet { v: 1; n: string; t: number; l: [number, string, number]; d: Record<string, [number, string, 0 | 1][]>; c?: LeavePacket }
// m: [이름, 색], d: 날짜 -> [연차인 사람 번호들, 반차인 사람 번호들]
interface LeavePacket { m: [string, string][]; d: Record<string, [number[], number[]]> }

const DAYS = 21
const MAX = 1700 // QR이 너무 촘촘하면 휴대폰이 못 읽음
export const PHONE_KEY = 'pulse-phone'
const LEAVE_KEY = 'pulse-phone-leave' // PC에서 받은 연차 목록. 다시 받을 때 이것만 바꾸고 휴대폰에서 직접 적은 연차는 둠

function leavePacket(onlyMe: boolean): LeavePacket {
  const { name, teamMembers, teamVacations, teamHalfDayVacations, leaveRenew } = useUserStore.getState()
  const who = teamMembers.filter(m => !onlyMe || m.name === name)
  const { from } = leaveCycle(leaveRenew)
  const out: LeavePacket = { m: who.map(m => [m.name.slice(0, 20), m.color]), d: {} }
  const put = (rec: Record<string, string[]>, slot: 0 | 1) => {
    for (const [day, ids] of Object.entries(rec)) {
      if (day < from) continue
      const nums = who.flatMap((m, i) => (ids.includes(m.id) ? [i] : []))
      if (nums.length) (out.d[day] ??= [[], []])[slot] = nums
    }
  }
  put(teamVacations, 0); put(teamHalfDayVacations, 1)
  return out
}

function saveLeave(c: LeavePacket): number {
  if (!Array.isArray(c?.m) || typeof c.d !== 'object' || !c.d) return 0
  const old: string[] = (() => { try { const v = JSON.parse(localStorage.getItem(LEAVE_KEY) || '[]'); return Array.isArray(v) ? v : [] } catch { return [] } })()
  const u = useUserStore.getState()
  const members = [...u.teamMembers]
  const ids = c.m.slice(0, 60).map(([rawName, color]) => {
    const n = String(rawName).slice(0, 20)
    const hit = members.find(m => m.name === n)
    if (hit) return hit.id
    members.push({ id: `pc-${n}`, name: n, vacationDays: 15, color: /^#[0-9a-f]{3,8}$/i.test(color) ? color : '#5C94FC' })
    return `pc-${n}`
  })
  const full = { ...u.teamVacations }
  const half = { ...u.teamHalfDayVacations }
  const drop = (rec: Record<string, string[]>, day: string, id: string) => { if (rec[day]) rec[day] = rec[day].filter(x => x !== id) }
  const keep = old.filter(k => {
    const [day, id] = k.split('|')
    if (!ids.includes(id)) return true
    drop(full, day, id); drop(half, day, id)
    return false
  })
  const got: string[] = []
  for (const [day, slots] of Object.entries(c.d)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Array.isArray(slots)) continue
    slots.slice(0, 2).forEach((nums, slot) => nums.forEach(i => {
      const id = ids[i]
      if (!id) return
      drop(full, day, id); drop(half, day, id)
      const rec = slot ? half : full
      rec[day] = [...(rec[day] ?? []), id]
      got.push(`${day}|${id}`)
    }))
  }
  useUserStore.setState({ teamMembers: members, teamVacations: full, teamHalfDayVacations: half })
  try { localStorage.setItem(LEAVE_KEY, JSON.stringify([...keep, ...got])) } catch { /* ignore */ }
  return got.length
}

// 받은 달력에 들어 있는 내 연차 일수. 남은 연차에서 두 번 빠지지 않게 함
function myDays(c: LeavePacket, name: string, renew: string): number {
  const me = c.m.findIndex(m => m[0] === name)
  const { from, next } = leaveCycle(renew)
  return Object.entries(c.d).filter(([d]) => d >= from && d < next).reduce((n, [, [a, b]]) => n + (a.includes(me) ? 1 : 0) + (b?.includes(me) ? 0.5 : 0), 0)
}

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
  const cal = plan.c = leavePacket(false)
  const today = localDateStr()
  const talk = todayTalk()
  const lines = () => talk?.r.reduce((n, r) => n + r[2].length, 0) ?? 0
  const all = lines()
  for (;;) {
    const code = await squeeze({ p: plan, k: talk })
    const days = Object.keys(plan.d).sort()
    if (code.length <= MAX_CODE || (days.length <= 1 && lines() === 0)) {
      return { head: `${location.origin}${location.pathname}?n=${Math.floor(Date.now() / 60000).toString(36)}#a=`, code, tasks: Object.values(plan.d).flat().length, until: days.at(-1), rooms: talk?.r.length ?? 0, left: all - lines(), leaves: Object.entries(cal.d).filter(([d]) => d >= today).reduce((n, [, [a, b]]) => n + a.length + b.length, 0) }
    }
    const past = Object.keys(cal.d).filter(d => d < today).sort()
    if (past.length) delete cal.d[past[0]]
    else if (days.length > 3) delete plan.d[days.at(-1)!]
    else if (lines() > 0) talk!.r.reduce((a, b) => (b[2].length > a[2].length ? b : a))[2].pop()
    else delete plan.d[days.at(-1)!]
  }
}

// 2번 QR: 개발자 대화·네이트온 업무기록과 완성한 네이버 쇼츠. 넘치면 설명 → 오래된 네이트온 기록 순서로 줄임
type WorkRow = [string, string, number, string, number, string, string, string, number, string]
export type PhoneShort = [title: string, url: string, tags: string, desc: string]
export const SHORTS_KEY = 'pulse-phone-shorts'
export async function makeWorkCode() {
  const since = new Date(); since.setDate(since.getDate() - 30)
  const from = localDateStr(since)
  const order = (e: WorkEntry) => (e.source === '카카오톡' ? '1' : '0') + e.date + e.time
  const w: WorkRow[] = useWorkLogStore.getState().entries.filter(e => e.date >= from && e.source !== '메일')
    .sort((a, b) => order(b).localeCompare(order(a)))
    .map(e => [e.date, e.time, WORK_SOURCES.indexOf(e.source), e.room, WORK_KINDS.indexOf(e.kind), e.title, e.detail.slice(0, 160), e.owner, WORK_STATUSES.indexOf(e.status), e.due])
  const all = w.length
  const st = await ask<ShortsStatus>('status', { month: shortsMonth() }, 6000).catch(() => null)
  const s: PhoneShort[] = (st?.made ?? []).filter(m => m.month === shortsMonth()).slice(0, 6).map(m => {
    const info = st?.server?.files?.find(f => m.path && f.path === m.path)?.info
    return [info?.title || m.title, m.url, info?.hashtags ?? '', (info?.description ?? '').slice(0, 200)]
  })
  const head = `${location.origin}${location.pathname}?n=${Math.floor(Date.now() / 60000).toString(36)}#b=`
  for (let cut = 160; ;) {
    const code = await squeeze({ v: 1, w, s })
    if (code.length <= MAX_CODE || (!w.length && !s.length)) return { head, code, dev: w.filter(r => r[2] === 0).length, nate: w.filter(r => r[2] !== 0).length, shorts: s.length, left: all - w.length }
    if (cut > 40) { cut -= 40; w.forEach(r => { r[6] = r[6].slice(0, cut) }); s.forEach(r => { r[3] = r[3].slice(0, cut) }) }
    else if (w.length) w.pop()
    else s.pop()
  }
}
function saveWork(got: { v: number; w: WorkRow[]; s: PhoneShort[] }) {
  if (got?.v !== 1 || !Array.isArray(got.w) || !Array.isArray(got.s)) throw new Error('bad')
  const day = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v) : '')
  const fresh: WorkEntry[] = got.w.slice(0, 200).filter(r => day(r[0]) && r[5]).map((r, i) => ({
    id: `pc-${i}-${r[0]}`, date: r[0], time: String(r[1]).slice(0, 5), source: WORK_SOURCES[r[2]] ?? '직접 입력', room: String(r[3]).slice(0, 60), kind: WORK_KINDS[r[4]] ?? '참고',
    title: String(r[5]).slice(0, 120), detail: String(r[6]).slice(0, 1000), owner: String(r[7]).slice(0, 40), status: WORK_STATUSES[r[8]] ?? '확인 필요', due: day(r[9]),
  }))
  useWorkLogStore.setState(s => ({ entries: [...s.entries.filter(e => !e.id.startsWith('pc-')), ...fresh] }))
  const shorts = got.s.slice(0, 10).map(r => [String(r[0]).slice(0, 120), /^https:\/\//.test(r[1]) ? String(r[1]) : '', String(r[2]).slice(0, 300), String(r[3]).slice(0, 400)])
  try { localStorage.setItem(SHORTS_KEY, JSON.stringify(shorts)) } catch { /* ignore */ }
  window.dispatchEvent(new Event(SHORTS_KEY))
  return { dev: fresh.filter(e => e.source === '카카오톡').length, nate: fresh.filter(e => e.source !== '카카오톡').length, shorts: shorts.length }
}

export async function makePhoneLink() {
  const { name, totalVacation, leaveRenew, leaveExtra } = useUserStore.getState()
  const { schedules } = useScheduleStore.getState()
  const extra = leaveExtra?.from === leaveCycle(leaveRenew).from ? leaveExtra.used : 0
  const packet: Packet = { v: 1, n: name, t: Date.now(), l: [totalVacation, leaveRenew, extra + recordedLeave(leaveRenew)], d: {}, c: leavePacket(true) }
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
export async function receivePhoneLink(): Promise<{ tasks: number; at: number; rooms: number; leaves: number; work?: { dev: number; nate: number; shorts: number } } | string | null> {
  const [, kind, code] = location.hash.match(/^#([abm])=(.+)$/) ?? []
  if (!code) return null
  history.replaceState(null, '', location.pathname + location.search)
  let p: Packet
  let rooms = 0
  try {
    const got = JSON.parse(new TextDecoder().decode(await pipe(kind !== 'm' ? unpack41(decodeURIComponent(code)) : toBytes(code), new DecompressionStream('deflate-raw'))))
    if (kind === 'b') return { tasks: 0, at: Date.now(), rooms: 0, leaves: 0, work: saveWork(got) }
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

  let leaves = 0
  const user = useUserStore.getState()
  const received = (() => { try { return !!localStorage.getItem(PHONE_KEY) } catch { return false } })()
  if ((received || user.name === '사용자') && Array.isArray(p.l)) {
    const [total, renew, used] = p.l
    if (/^\d{2}-\d{2}$/.test(renew)) {
      const me = String(p.n).slice(0, 20) || user.name
      let mine = 0
      if (p.c) { try { leaves = saveLeave(p.c); mine = myDays(p.c, me, renew) } catch { /* 연차만 건너뜀 */ } }
      useUserStore.setState({ name: String(p.n).slice(0, 20) || user.name, totalVacation: Number(total) || 0, leaveRenew: renew, leaveExtra: { from: leaveCycle(renew).from, used: Math.max(0, (Number(used) || 0) - mine) } })
      try { localStorage.setItem(PHONE_KEY, String(p.t)) } catch { /* ignore */ }
    }
  }
  return { tasks, at: Number(p.t) || Date.now(), rooms, leaves }
}
