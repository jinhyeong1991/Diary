// Puture View 확장(pulse-bridge.js)과 대화하는 창구. API 키는 확장 안에만 있고 앱은 받지 않음
import { useEffect } from 'react'
import { offReason } from '../store/worklog'
import { localDateStr } from './dateUtils'

export interface ShortItem { kind?: 'blog' | 'goods'; code: string; title: string; url: string; at?: number }
export interface ShortInfo {
  title?: string; description?: string; hashtags?: string; blog?: string; page?: string; voice?: string; cover?: string; name?: string
  scenes?: { note: string; check?: string; lines: { who: string; text: string }[] }[]
  detail?: {
    kind?: string; name?: string; model?: string; size?: string; price?: string; promo?: string; summary?: string; care?: string
    features?: { name: string; detail: string }[]; functions?: string[]; for_whom?: string[]; benefits?: string[]; how_to_use?: string[]
  }
}
export interface ShortFile { name: string; path: string; mb: number; at: number; info?: ShortInfo }
export interface ShortsStatus {
  error?: string
  version: string
  server: { on: boolean; old?: boolean; version?: string; folder?: string; exists?: boolean; files: ShortFile[]; done: string[] }
  now: { title?: string; step?: number; msg?: string; beat: number; left?: number; end?: boolean; count?: number; fails?: { title: string; why: string }[] } | null
  queue: ShortItem[]
  made: { url: string; code: string; title: string; path: string; month: number; at: number; warn: number; qc: number }[]
  auto: { on: boolean; hour: number; date: string }
  cost: { won: number; cuts: number } | null
}

let seq = 0
export function ask<T>(type: string, data: object = {}, timeout = 30000): Promise<T> {
  return new Promise((resolve, reject) => {
    const id = `pulse-${++seq}-${Date.now()}`
    const done = (fn: () => void) => { window.removeEventListener('message', onMessage); clearTimeout(timer); fn() }
    const onMessage = (e: MessageEvent) => {
      if (e.source === window && e.data?.from === 'puture' && e.data.id === id) done(() => resolve(e.data.data as T))
    }
    const timer = setTimeout(() => done(() => reject(new Error('no-extension'))), timeout)
    window.addEventListener('message', onMessage)
    window.postMessage({ to: 'puture', id, type, data }, location.origin)
  })
}

// 새해가 되기 전(2026년 12월)에는 1월 폴더, 그 뒤로는 그달 폴더
export function shortsMonth(today = localDateStr()) {
  return today < '2027-01-01' ? 1 : Number(today.slice(5, 7))
}

// 자동 제작: 앱이 켜져 있는 근무일에만 확장에 알림 (켜기·시각·하루 한 번은 확장이 판단)
export function useShortsAuto() {
  useEffect(() => {
    const check = () => {
      if (offReason()) return
      ask('auto', { day: localDateStr(), hour: new Date().getHours(), month: shortsMonth() }, 60000).catch(() => { /* 확장 없음 */ })
    }
    const first = setTimeout(check, 20000)
    const timer = setInterval(check, 5 * 60000)
    return () => { clearTimeout(first); clearInterval(timer) }
  }, [])
}

// 붙여넣은 주소를 쇼츠 재료로 정리. 문제가 있으면 이유를 돌려줌
export function itemFromUrl(text: string): ShortItem | string {
  let u: URL
  try { u = new URL(/^https?:\/\//i.test(text.trim()) ? text.trim() : `https://${text.trim()}`) } catch { return '주소를 다시 확인해 주세요.' }
  u.protocol = 'https:'
  if (!/\.[a-z]{2,}$/i.test(u.hostname)) return '주소를 다시 확인해 주세요.'
  if (/^(m\.)?blog\.naver\.com$/.test(u.hostname)) {
    const parts = u.pathname.split('/').filter(Boolean)
    const id = u.searchParams.get('blogId') || parts[0]
    const no = u.searchParams.get('logNo') || parts[1]
    if (!id || !/^\d+$/.test(no || '')) return '블로그 첫 화면 주소예요. 글 하나를 열어서 그 주소를 넣어 주세요.'
    return { kind: 'blog', code: `BL${no}`, title: '블로그 글', url: `https://blog.naver.com/${id}/${no}` }
  }
  if (/(^|\.)tncrental\.co\.kr$/.test(u.hostname)) {
    const goods = u.searchParams.get('goods')
    if (!goods || !/^[A-Z]\d+$/.test(goods)) return '상품 상세 화면을 열어서 그 주소를 넣어 주세요.'
    return { kind: 'goods', code: goods, title: `티앤씨 상품 ${goods}`, url: `https://${u.hostname}/shop/goods_view.php?goods=${goods}` }
  }
  if (u.pathname === '/' && !u.search) return '첫 화면이 아니라 글이나 상품 하나의 주소를 넣어 주세요.'
  u.hash = ''
  return { code: '', title: u.hostname.replace(/^www\./, '') + decodeURI(u.pathname).slice(0, 40), url: u.href }
}

// 영상 내용과 제품 정보를 읽기 좋은 줄로
export const sceneLines = (i: ShortInfo) => (i.scenes ?? []).map(s => s.lines.map(l => (l.who && l.who !== '내레이션' ? `${l.who}: ${l.text}` : l.text)).join(' / ') + (s.note ? ` (${s.note.replace(/^※\s*/, '')})` : ''))
export function factLines(i: ShortInfo): string[] {
  const d = i.detail ?? {}
  return [
    (d.name || i.name) && `${d.kind === 'blog' ? '원본 글' : '제품'}: ${d.name || i.name}${d.model ? ` (${d.model})` : ''}`,
    d.summary && `한 줄 소개: ${d.summary}`,
    d.price && `렌탈료·가격: ${d.price}`,
    d.promo && `진행 중인 행사: ${d.promo}`,
    d.size && `크기: ${d.size}`,
    ...(d.features ?? []).map(f => `${f.name}: ${f.detail}`),
    !!d.functions?.length && `그 밖의 기능: ${d.functions.join(', ')}`,
    !!d.for_whom?.length && `추천 대상: ${d.for_whom.join(' / ')}`,
    !!d.benefits?.length && `핵심 내용: ${d.benefits.join(' / ')}`,
    !!d.how_to_use?.length && `방법: ${d.how_to_use.join(' → ')}`,
    d.care && `관리: ${d.care}`,
  ].filter((x): x is string => !!x)
}

// Grok에게 그대로 붙여넣을 업로드 요청서
export function uploadBrief(f: ShortFile): string {
  const i = f.info ?? {}
  const scenes = sceneLines(i)
  const facts = factLines(i)
  const part = (title: string, body?: string) => (body?.trim() ? `[${title}]\n${body.trim()}\n` : '')
  return [
    '아래 쇼츠 영상을 네이버 클립에 올리려고 해. 첨부한 영상과 아래 내용으로 업로드를 진행해 줘. 게시하기 전에 최종 글을 나에게 먼저 보여 줘.\n',
    part('영상 파일', f.path),
    part('커버 이미지', i.cover),
    part('제목', i.title || f.name.replace(/^\d+_/, '').replace(/_/g, ' ')),
    part('설명글', i.description),
    part('해시태그', i.hashtags),
    part('영상 내용', scenes.map((s, n) => `${n + 1}. ${s}`).join('\n')),
    part(i.detail?.kind === 'blog' ? '원본 글 정보' : '제품 정보', facts.map(x => `- ${x}`).join('\n')),
    part('연결할 링크', [i.page, i.blog].filter(Boolean).join('\n')),
    part('꼭 지킬 것', [
      '- 위에 없는 가격, 성능, 혜택은 쓰지 않기',
      '- 렌탈료를 쓸 때는 의무기간과 기준일을 함께 쓰기',
      "- '최저가', '1위', '100%' 같은 과장 표현 쓰지 않기",
      "- 설명글 끝에 'AI로 만든 그림과 음성이 들어 있어요' 넣기",
      ...(/typecast/i.test(i.voice ?? '') ? ['- 음성 출처: Typecast (typecast.ai)'] : []),
    ].join('\n')),
  ].filter(Boolean).join('\n').trim()
}
