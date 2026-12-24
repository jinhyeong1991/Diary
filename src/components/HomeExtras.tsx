import { SHORTS_KEY, type PhoneShort } from '../utils/phoneLink'
import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { ChevronUp, Clapperboard, ExternalLink, MessageCircle, RefreshCw, Smartphone } from 'lucide-react'
import { KOREAN_HOLIDAYS } from '../utils/koreanHolidays'
import { localDateStr } from '../utils/dateUtils'
import { useMyLeave } from '../utils/myLeave'
import { useWorkLogStore } from '../store/worklog'
import { PhoneShare } from './PhoneShare'

interface Post { title: string; link: string; at?: number; comments?: number }
interface Feed { updatedAt: number; news: Record<string, Post[]>; loa: Post[] }

// [키, 이름, 네이버 뉴스 분야 주소]
const NEWS_TABS: Array<[string, string, string]> = [
  ['news', '최신', 'https://news.naver.com/'], ['economy', '경제', 'https://news.naver.com/section/101'], ['society', '사회', 'https://news.naver.com/section/102'],
  ['politics', '정치', 'https://news.naver.com/section/100'], ['international', '세계', 'https://news.naver.com/section/104'], ['culture', '문화', 'https://news.naver.com/section/103'],
  ['entertainment', '연예', 'https://m.entertain.naver.com/'], ['sports', '스포츠', 'https://m.sports.naver.com/'],
]

// 새 소식은 크롬 확장(extension 폴더)이 이 컴퓨터에만 넣어 줌. 공개 주소에는 뉴스가 올라가지 않음
export function useFeed() {
  const read = (): Feed | null => {
    try {
      const f = JSON.parse(localStorage.getItem('pulse-feed') || 'null')
      return f && Array.isArray(f.loa) && f.news && typeof f.news === 'object' ? f : null
    } catch { return null }
  }
  const [feed, setFeed] = useState<Feed | null>(read)
  const [, tick] = useState(0)
  useEffect(() => {
    const load = () => setFeed(read())
    window.addEventListener('pulse-feed', load)
    const timer = setInterval(() => tick(n => n + 1), 60000)
    return () => { window.removeEventListener('pulse-feed', load); clearInterval(timer) }
  }, [])
  return feed
}

const isPhone = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)

const ago = (at?: number) => {
  if (!at) return ''
  const m = Math.max(0, Math.round((Date.now() - at) / 60000))
  return m < 1 ? '방금' : m < 60 ? `${m}분 전` : m < 1440 ? `${Math.floor(m / 60)}시간 전` : `${Math.floor(m / 1440)}일 전`
}

/* ───────── 한 줄 속보 ───────── */
export const NewsTicker: React.FC<{ feed: Feed | null }> = ({ feed }) => {
  const items = useMemo(() => {
    const all = feed?.news.news ?? []
    return [...all.filter(i => i.title.includes('[속보]')), ...all.filter(i => !i.title.includes('[속보]'))].slice(0, 12)
  }, [feed])
  const [i, setI] = useState(0)
  const [hold, setHold] = useState(false)
  const still = useReducedMotion()
  useEffect(() => {
    if (hold || items.length < 2) return
    const timer = setInterval(() => setI(n => n + 1), 3500)
    return () => clearInterval(timer)
  }, [hold, items.length])
  if (!items.length) return null
  const item = items[i % items.length]
  const breaking = item.title.includes('[속보]')
  return (
    <div className="hx-ticker" onMouseEnter={() => setHold(true)} onMouseLeave={() => setHold(false)} onFocus={() => setHold(true)} onBlur={() => setHold(false)}>
      <div className="hx-roll">
        <AnimatePresence initial={false}>
          <motion.a
            key={i}
            href={item.link}
            target="_blank"
            rel="noopener noreferrer"
            initial={still ? { opacity: 0 } : { y: '100%' }}
            animate={{ y: 0, opacity: 1 }}
            exit={still ? { opacity: 0 } : { y: '-100%' }}
            transition={{ duration: 0.55, ease: [0.4, 0, 0.2, 1] }}
          >
            <span className={`hx-live ${breaking ? '' : 'calm'}`}>{breaking ? '속보' : '뉴스'}</span>
            <span className="hx-roll-title">{item.title.replace('[속보]', '').trim()}</span>
            <small>{ago(item.at)}</small>
          </motion.a>
        </AnimatePresence>
      </div>
      <button onClick={() => setI(n => n + 1)} aria-label="다음 뉴스" title="다음 뉴스"><ChevronUp size={18} /></button>
    </div>
  )
}

/* ───────── 분야별 뉴스 ───────── */
export const NewsCard: React.FC<{ feed: Feed | null }> = ({ feed }) => {
  const [tab, setTab] = useState(() => { try { return localStorage.getItem('pulse-news-tab') || 'news' } catch { return 'news' } })
  const choose = (k: string) => { setTab(k); try { localStorage.setItem('pulse-news-tab', k) } catch { /* ignore */ } }
  const list = (feed?.news[tab] ?? []).slice(0, 8)
  const naver = NEWS_TABS.find(t => t[0] === tab)?.[2] ?? NEWS_TABS[0][2]
  return (
    <section className="glass-card hx-card">
      <header className="hx-head">
        <h3>실시간 뉴스</h3>
        <a href={naver} target="_blank" rel="noopener noreferrer">네이버에서 보기 <ExternalLink size={13} /></a>
      </header>
      {feed && <div className="hx-tabs" role="group" aria-label="뉴스 분야">
        {NEWS_TABS.map(([k, label]) => <button key={k} className={tab === k ? 'on' : ''} aria-pressed={tab === k} onClick={() => choose(k)}>{label}</button>)}
      </div>}
      {list.length ? (
        <ul className="hx-list">
          {list.map(i => (
            <li key={i.link}>
              <a href={i.link} target="_blank" rel="noopener noreferrer">
                <span>{i.title.includes('[속보]') && <em>속보</em>}{i.title.replace('[속보]', '').trim()}</span>
                <small>{ago(i.at)}</small>
              </a>
            </li>
          ))}
        </ul>
      ) : feed ? <p className="hx-none">이 분야는 아직 새 소식이 없어요.</p> : (
        <>
          <div className="hx-go">{NEWS_TABS.map(([k, label, url]) => <a key={k} href={url} target="_blank" rel="noopener noreferrer">{label}</a>)}</div>
          <p className="hx-tip">누르면 네이버 뉴스가 열려요.{!isPhone && " 이 자리에서 바로 보려면 '연차 앱 새 소식' 확장이 있는 크롬으로 열어 주세요."}</p>
        </>
      )}
      {feed && <footer className="hx-foot"><RefreshCw size={12} /> {ago(feed.updatedAt)} 갱신 · 세계일보</footer>}
    </section>
  )
}

/* ───────── 로스트아크 ───────── */
// 매주 수요일 오전 6시 주간 초기화까지 남은 시간
function toReset(now: Date) {
  const next = new Date(now)
  next.setHours(6, 0, 0, 0)
  next.setDate(next.getDate() + ((3 - next.getDay() + 7) % 7))
  if (next <= now) next.setDate(next.getDate() + 7)
  const h = Math.floor((next.getTime() - now.getTime()) / 3600000)
  return h >= 24 ? `${Math.floor(h / 24)}일 ${h % 24}시간` : `${h}시간`
}

export const LoaCard: React.FC<{ feed: Feed | null }> = ({ feed }) => {
  const list = (feed?.loa ?? []).slice(0, 7)
  return (
    <section className="glass-card hx-card hx-loa">
      <header className="hx-head">
        <h3>로아 화제글</h3>
        <a href="https://lostark.inven.co.kr/" target="_blank" rel="noopener noreferrer">인벤 <ExternalLink size={13} /></a>
      </header>
      <div className="hx-reset"><span>주간 초기화까지</span><strong>{toReset(new Date())}</strong></div>
      <div className="hx-tabs">
        <a href="https://lostark.game.onstove.com/News/Notice/List" target="_blank" rel="noopener noreferrer">공지</a>
        <a href="https://www.inven.co.kr/board/lostark/6271?my=chuchu" target="_blank" rel="noopener noreferrer">30추</a>
        <a href="https://lostark.inven.co.kr/best/class/daily" target="_blank" rel="noopener noreferrer">직게 화제</a>
      </div>
      {list.length ? (
        <ol className="hx-list hx-rank">
          {list.map(i => (
            <li key={i.link}>
              <a href={i.link} target="_blank" rel="noopener noreferrer">
                <span>{i.title}</span>
                {!!i.comments && <small><MessageCircle size={12} /> {i.comments}</small>}
              </a>
            </li>
          ))}
        </ol>
      ) : <a className="hx-more" href="https://lostark.inven.co.kr/best/free/daily" target="_blank" rel="noopener noreferrer">오늘의 화제글 보러 가기 <ExternalLink size={14} /></a>}
    </section>
  )
}

/* ───────── 다음 쉬는 날 ───────── */
const DAY = 86400000
const at = (d: string) => new Date(`${d}T00:00:00`)
const shift = (d: string, n: number) => { const x = at(d); x.setDate(x.getDate() + n); return localDateStr(x) }
const isOff = (d: string) => d in KOREAN_HOLIDAYS || [0, 6].includes(at(d).getDay())
const short = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일(${'일월화수목금토'[at(d).getDay()]})`

export const RestCard: React.FC<{ today: string }> = ({ today }) => {
  const leave = useMyLeave()
  // 평일에 걸린 공휴일부터 이어서 쉬는 날수를 셈
  const next = useMemo(() => Object.keys(KOREAN_HOLIDAYS).sort()
    .filter(d => d >= today && ![0, 6].includes(at(d).getDay()))
    .map(d => {
      let from = d; let to = d
      while (isOff(shift(from, -1))) from = shift(from, -1)
      while (isOff(shift(to, 1))) to = shift(to, 1)
      return { name: KOREAN_HOLIDAYS[d].replace(/ (연휴|대체공휴일)$/, ''), from, to, len: Math.round((at(to).getTime() - at(from).getTime()) / DAY) + 1 }
    })
    .filter((x, i, a) => a.findIndex(y => y.from === x.from) === i).slice(0, 3), [today])
  if (!next.length) return null
  const left = (d: string) => Math.round((at(d).getTime() - at(today).getTime()) / DAY)
  const [first, ...rest] = next
  const d = left(first.from)
  return (
    <section className="glass-card hx-rest">
      <div className="hx-rest-main">
        <div>
          <small>다음 쉬는 날</small>
          <strong>{d <= 0 ? '오늘은 쉬는 날!' : d === 1 ? '내일이에요!' : `${d}일 남았어요`}</strong>
          <p>{first.name} · {short(first.from)}{first.len > 1 && `부터 ${first.len}일`}</p>
        </div>
        <img src="./winter/deer.png" alt="" />
      </div>
      <ul>
        {rest.map(x => <li key={x.from}><span>{x.name}{x.len > 1 && ` ${x.len}일`}</span><b>D-{left(x.from)}</b></li>)}
        <li><span>연차 {leave.total}일 새로 채워지는 날</span><b>D-{left(leave.next)}</b></li>
      </ul>
    </section>
  )
}

/* ───────── 기록이 없는 브라우저 안내 ───────── */
export const OtherBrowserNote: React.FC<{ empty: boolean }> = ({ empty }) => {
  const [hide, setHide] = useState(() => { try { return localStorage.getItem('pulse-other-note') === 'off' } catch { return false } })
  if (!empty || hide) return null
  return (
    <div className="hx-note" role="note">
      <img src="./winter/deer.png" alt="" />
      <p><b>이 브라우저에는 아직 기록이 없어요.</b> 일정과 대화 요점은 쓰던 브라우저에만 저장돼요. {isPhone ? "PC 앱에서 '휴대폰으로 보기'를 누르고, QR을 찍거나 '카톡으로 보낼 링크'를 나에게 보내서 열면 일정이 들어와요." : "전에 쓰셨다면 바탕화면의 '연차 앱 (크롬)'으로 열어 주세요."}</p>
      <button onClick={() => { setHide(true); try { localStorage.setItem('pulse-other-note', 'off') } catch { /* ignore */ } }}>닫기</button>
    </div>
  )
}

/* ───────── 메인 바로가기 ───────── */
export const QuickBar: React.FC<{ onShorts: () => void }> = ({ onShorts }) => {
  const [phone, setPhone] = useState(false)
  const close = useCallback(() => setPhone(false), [])
  if (isPhone) return null // 네이트온 읽기와 쇼츠는 PC에서만 됨
  return (
    <div className="hx-quick">
      <ReadNateLink />
      <button className="hx-read alt" onClick={onShorts}>네이버 쇼츠 만들기 <Clapperboard size={15} /></button>
      <button className="hx-read alt" onClick={() => setPhone(true)}>휴대폰으로 보기 <Smartphone size={15} /></button>
      {phone && <PhoneShare onClose={close} />}
    </div>
  )
}

/* ───────── 네이트온 요점 ───────── */
// 시간표 없이 직접 실행하는 예약 작업 '네이트온 지금 읽기'가 있는 곳
export const ReadNateLink: React.FC = () => (
  <a className="hx-read" href="https://claude.ai/scheduled-task" target="_blank" rel="noopener noreferrer" title="열린 화면에서 '네이트온 지금 읽기'를 고르고 실행을 눌러요">
    네이트온 지금 읽기 <ExternalLink size={14} />
  </a>
)

export const NateCard: React.FC<{ date: string; onMore: () => void }> = ({ date, onMore }) => {
  const digests = useWorkLogStore(s => s.digests)
  const day = digests.some(d => d.date === date) ? date : digests.map(d => d.date).filter(d => d <= date).sort().at(-1)
  const list = digests.filter(d => d.date === day)
  return (
    <section className="glass-card hx-card hx-nate">
      <header className="hx-head">
        <h3>{day === localDateStr() ? '오늘의 주요 대화' : '주요 대화'} {day && <small>{short(day)}</small>}</h3>
        <button onClick={onMore}>전체 보기</button>
      </header>
      {list.map(d => (
        <div key={d.room} className="hx-room">
          <b>{d.room.replace(/★/g, '')}<small>{d.updatedAt} 정리</small></b>
          {d.points.map((p, i) => <p key={i}>{p}</p>)}
        </div>
      ))}
      {!list.length && <p className="hx-none">{isPhone ? "PC 앱의 '휴대폰으로 보기'에서 QR을 찍으면 오늘의 대화가 여기에 들어와요." : '아직 정리된 대화가 없어요.'}</p>}
    </section>
  )
}

/* ───────── 휴대폰 전용: PC에서 받은 개발자 대화와 네이버 쇼츠 ───────── */
const readShorts = (): PhoneShort[] => { try { const v = JSON.parse(localStorage.getItem(SHORTS_KEY) || '[]'); return Array.isArray(v) ? v : [] } catch { return [] } }
export const PhoneCards: React.FC<{ onDev: () => void }> = ({ onDev }) => {
  const entries = useWorkLogStore(s => s.entries)
  const [shorts, setShorts] = useState(readShorts)
  const [copied, setCopied] = useState(-1)
  useEffect(() => {
    const on = () => setShorts(readShorts())
    window.addEventListener(SHORTS_KEY, on)
    return () => window.removeEventListener(SHORTS_KEY, on)
  }, [])
  if (!isPhone) return null
  const dev = entries.filter(e => e.source === '카카오톡').sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time)).slice(0, 5)
  const copy = (s: PhoneShort, i: number) => navigator.clipboard?.writeText([s[0], s[3], s[2], s[1]].filter(Boolean).join('\n')).then(() => setCopied(i), () => { /* 복사 막힘 */ })
  return (
    <>
      <section className="glass-card hx-card hx-nate">
        <header className="hx-head"><h3>개발자 대화</h3><button onClick={onDev}>전체 보기</button></header>
        {dev.map(e => (
          <div key={e.id} className="hx-room">
            <b>{e.title}<small>{short(e.date)} · {e.status}</small></b>
            {e.detail && <p>{e.detail}</p>}
          </div>
        ))}
        {!dev.length && <p className="hx-none">PC의 '휴대폰으로 보기'에서 2번 QR을 찍으면 들어와요.</p>}
      </section>
      <section className="glass-card hx-card hx-nate">
        <header className="hx-head"><h3>네이버 쇼츠</h3></header>
        {shorts.map((s, i) => (
          <div key={i} className="hx-room">
            <b>{s[0]}</b>
            {s[3] && <p>{s[3]}</p>}
            {s[2] && <p>{s[2]}</p>}
            <div className="hx-shorts">
              {s[1] && <a href={s[1]} target="_blank" rel="noopener noreferrer">제품·글 보기 <ExternalLink size={14} /></a>}
              <button onClick={() => copy(s, i)}>{copied === i ? '복사했어요' : '글 복사'}</button>
            </div>
          </div>
        ))}
        {!shorts.length && <p className="hx-none">PC의 '휴대폰으로 보기'에서 2번 QR을 찍으면 완성한 쇼츠가 들어와요.</p>}
      </section>
    </>
  )
}

/* ───────── 사슴 한마디 ───────── */
const WORDS = [
  '배너 하나 올렸을 뿐인데, 누군가의 하루가 편해졌어요.', '눈길도 한 걸음씩 걸으면 어느새 숲을 지나 있어요.', '저장은 자주, 걱정은 가끔만.', '포토샵이 느린 날엔 커피가 빨라야 해요.',
  '오늘의 마감은 오늘의 나에게, 주말은 온전히 나에게.', '완벽한 시안보다 끝낸 시안이 더 멋져요.', '레이드도 업무도, 입장 전에 물약부터 챙기기.', '어깨 한번 내리고, 숨 한번 길게.',
  '재련은 실패해도 진형님은 안 터져요.', '점심 메뉴를 고민하는 시간도 엄연한 휴식이에요.', '최종_진짜최종보다 산뜻한 이름을 지어 주세요.', '눈이 뻑뻑하면 창밖 먼 곳을 20초만 바라봐요.',
  '작은 체크 하나가 모여 근사한 하루가 돼요.', '퇴근길에 좋아하는 노래 한 곡, 잊지 마세요.', '수정 요청은 관심의 다른 이름... 이라고 믿어 봐요.', '물 한 잔이 생각보다 큰 버프예요.',
]
export const DeerWord: React.FC<{ today: string }> = ({ today }) => {
  const [n, setN] = useState(() => [...today].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % WORDS.length)
  return (
    <button className="hx-word" onClick={() => setN(v => (v + 1 + Math.floor(Math.random() * (WORDS.length - 1))) % WORDS.length)} title="누르면 다른 말을 해줘요">
      <img src="./winter/bunny.png" alt="" /><span key={n}>{WORDS[n]}</span>
    </button>
  )
}
