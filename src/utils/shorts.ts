// Puture View 확장(pulse-bridge.js)과 대화하는 창구. API 키는 확장 안에만 있고 앱은 받지 않음
import { useEffect } from 'react'
import { offReason } from '../store/worklog'
import { localDateStr } from './dateUtils'

export interface ShortItem { kind?: 'blog' | 'goods'; code: string; title: string; url: string; at?: number }
export interface ShortsStatus {
  error?: string
  version: string
  server: { on: boolean; old?: boolean; folder?: string; exists?: boolean; files: { name: string; path: string; mb: number; at: number }[]; done: string[] }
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
