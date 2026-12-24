import React, { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { Bell, Plus, Trash2, Eye } from 'lucide-react'
import { useWorkLogStore, WORK_KINDS, WORK_STATUSES, offReason, readAsk, type WorkKind, type WorkStatus, type WorkSource } from '../store/worklog'
import { localDateStr } from '../utils/dateUtils'
import WorkLogPrompt from '../components/WorkLogPrompt'

const dayLabel = (d: string) => {
  const date = new Date(`${d}T00:00:00`)
  return `${date.getMonth() + 1}월 ${date.getDate()}일 (${'일월화수목금토'[date.getDay()]})`
}
import { ReadNateLink } from '../components/HomeExtras'

export type WorkTab = 'work' | 'nate' | 'dev'

const TABS: Record<WorkTab, { title: string; img: string; empty: string; placeholder: string; source: WorkSource }> = {
  work: { title: '부엉이 비서 · 업무기록', img: 'owl', empty: '아직 기록이 없어요. 메일에서 찾은 업무가 여기에 쌓여요.', placeholder: '업무 내용을 직접 추가', source: '직접 입력' },
  nate: { title: '토끼 서기 · 네이트온', img: 'bunny', empty: '아직 요약이 없어요. 업무방을 읽으면 하루 요점이 여기에 쌓여요.', placeholder: '네이트온 업무를 직접 추가', source: '네이트온' },
  dev: { title: '눈사람 메신저 · 개발소통', img: 'snowman', empty: '아직 기록이 없어요. 오후 5시에 승낙하면 개발자와 나눈 업무가 여기에 쌓여요.', placeholder: '개발자에게 요청한 내용을 직접 추가', source: '카카오톡' },
}
const tabOf = (s: WorkSource): WorkTab => (s === '카카오톡' ? 'dev' : s === '네이트온' ? 'nate' : 'work')

const WorkLogView: React.FC<{ tab: WorkTab }> = ({ tab }) => {
  const { entries: all, digests: allDigests, addEntries, setStatus, removeEntry, removeDigest } = useWorkLogStore()
  const info = TABS[tab]
  const entries = useMemo(() => all.filter(e => tabOf(e.source) === tab), [all, tab])
  const [status, setFilter] = useState<WorkStatus | '전체'>('전체')
  const [query, setQuery] = useState('')
  const [title, setTitle] = useState('')
  const [kind, setKind] = useState<WorkKind>('요청')
  const [due, setDue] = useState('')
  const [preview, setPreview] = useState(false)
  const [notify, setNotify] = useState(() => ('Notification' in window ? Notification.permission : 'denied'))

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = entries
      .filter(e => status === '전체' || e.status === status)
      .filter(e => !q || [e.title, e.detail, e.owner, e.room].join(' ').toLowerCase().includes(q))
      .sort((a, b) => b.date.localeCompare(a.date) || a.time.localeCompare(b.time))
    const map = new Map<string, typeof list>()
    list.forEach(e => map.set(e.date, [...(map.get(e.date) || []), e]))
    // 요점은 상태를 고르지 않았을 때 날짜마다 맨 위에 표시
    const digests = tab === 'nate' && status === '전체'
      ? allDigests.filter(d => !q || [d.room, ...d.points].join(' ').toLowerCase().includes(q)) : []
    digests.forEach(d => { if (!map.has(d.date)) map.set(d.date, []) })
    return [...map].sort((a, b) => b[0].localeCompare(a[0]))
      .map(([date, items]) => ({ date, items, digests: digests.filter(d => d.date === date) }))
  }, [entries, allDigests, tab, status, query])

  const count = (s: WorkStatus) => entries.filter(e => e.status === s).length
  const off = offReason()
  const ask = readAsk()
  const today = off ? `오늘은 ${off}이라 쉬어요`
    : ask?.choice === 'approved' ? `오늘 ${ask.at}에 승낙했어요`
    : ask?.choice === 'later' ? `오늘은 ${ask.at}에 다시 물어봐요`
    : ask?.choice === 'skip' ? '오늘은 기록하지 않기로 했어요'
    : '오늘 오후 5시에 물어봐요'

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    addEntries([{ date: localDateStr(), time: new Date().toTimeString().slice(0, 5), source: info.source, room: tab === 'work' ? '' : '직접 추가', kind, title, due, status: '진행 중' }])
    setTitle(''); setDue('')
  }

  return (
    <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="view-container">
      <div className="retro-view-banner">
        <div className="retro-view-banner-left">
          <img src={`./winter/${info.img}.png`} alt="" className="retro-sprite" style={{ width: '36px', height: '36px' }} />
          <div>
            <div className="retro-view-banner-title">{info.title}</div>
            <div className="retro-view-banner-sub">{today}</div>
          </div>
        </div>
        {tab === 'nate'
          ? <ReadNateLink />
          : <button className="wl-chip" onClick={() => setPreview(true)}><Eye size={15} /> 팝업 미리보기</button>}
      </div>

      {notify === 'default' && (
        <section className="glass-card wl-notify">
          <span>앱이 다른 창 뒤에 있어도 5시 팝업을 알려드릴까요?</span>
          <button className="wl-chip on" onClick={() => Notification.requestPermission().then(setNotify)}><Bell size={15} /> 알림 켜기</button>
        </section>
      )}

      <section className="glass-card wl-tools">
        <div className="wl-chips" role="group" aria-label="상태">
          {(['전체', ...WORK_STATUSES] as const).map(s => (
            <button key={s} className={`wl-chip ${status === s ? 'on' : ''}`} aria-pressed={status === s} onClick={() => setFilter(s)}>{s} {s === '전체' ? entries.length : count(s)}</button>
          ))}
        </div>
        <div className="wl-find">
          <input type="search" placeholder="업무 내용, 담당자 검색" value={query} onChange={e => setQuery(e.target.value)} />
        </div>
      </section>

      <section className="glass-card">
        <form className="wl-form" onSubmit={handleAdd}>
          <select value={kind} onChange={e => setKind(e.target.value as WorkKind)} aria-label="구분">
            {WORK_KINDS.map(k => <option key={k}>{k}</option>)}
          </select>
          <input type="text" placeholder={info.placeholder} value={title} onChange={e => setTitle(e.target.value)} />
          <input type="date" value={due} onChange={e => setDue(e.target.value)} aria-label="마감일" title="마감일" />
          <button type="submit" aria-label="추가"><Plus size={18} /></button>
        </form>
      </section>

      {groups.length === 0 ? (
        <section className="glass-card wl-empty">
          <img src="./winter/bunny.png" alt="" />
          <p>{entries.length ? '조건에 맞는 기록이 없어요.' : info.empty}</p>
        </section>
      ) : groups.map(({ date, items: list, digests }) => (
        <section key={date} className="glass-card">
          <h3 className="wl-day">{dayLabel(date)} <span>{list.length > 0 && `${list.length}건`}</span></h3>
          {digests.map(d => (
            <div key={d.room} className="wl-digest">
              <div className="wl-digest-head">
                <strong>{d.room}</strong>
                <small>{d.updatedAt} 정리</small>
                <button className="wl-del" onClick={() => removeDigest(d.date, d.room)} aria-label={`${d.room} 요점 삭제`}><Trash2 size={15} /></button>
              </div>
              <ul>{d.points.map((x, i) => <li key={i}>{x}</li>)}</ul>
            </div>
          ))}
          <ul className="wl-list">
            {list.map(e => (
              <li key={e.id}>
                <span className={`wl-kind k-${e.kind}`}>{e.kind}</span>
                <div className="wl-body">
                  <strong>{e.title}</strong>
                  {e.detail && <p>{e.detail}</p>}
                  <small>{[e.source, e.room, e.time, e.owner && `담당 ${e.owner}`, e.due && `마감 ${dayLabel(e.due)}`].filter(Boolean).join(' · ')}</small>
                </div>
                <select className={`wl-status s-${e.status.replace(' ', '')}`} value={e.status} onChange={ev => setStatus(e.id, ev.target.value as WorkStatus)} aria-label={`${e.title} 상태`}>
                  {WORK_STATUSES.map(s => <option key={s}>{s}</option>)}
                </select>
                <button className="wl-del" onClick={() => removeEntry(e.id)} aria-label={`${e.title} 삭제`}><Trash2 size={16} /></button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {preview && <WorkLogPrompt preview onClose={() => setPreview(false)} />}
    </motion.div>
  )
}

export default WorkLogView
