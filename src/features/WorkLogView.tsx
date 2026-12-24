import React, { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { Bell, Plus, Trash2, Eye } from 'lucide-react'
import { useWorkLogStore, WORK_KINDS, WORK_SOURCES, WORK_STATUSES, offReason, readAsk, type WorkKind, type WorkStatus, type WorkSource } from '../store/worklog'
import { localDateStr } from '../utils/dateUtils'
import WorkLogPrompt from '../components/WorkLogPrompt'

const dayLabel = (d: string) => {
  const date = new Date(`${d}T00:00:00`)
  return `${date.getMonth() + 1}월 ${date.getDate()}일 (${'일월화수목금토'[date.getDay()]})`
}

// dev = 카카오톡 개발자 대화만 모은 '개발소통' 탭, 아니면 나머지 업무기록
const WorkLogView: React.FC<{ dev?: boolean }> = ({ dev = false }) => {
  const { entries: all, addEntries, setStatus, removeEntry } = useWorkLogStore()
  const entries = useMemo(() => all.filter(e => (e.source === '카카오톡') === dev), [all, dev])
  const [status, setFilter] = useState<WorkStatus | '전체'>('전체')
  const [source, setSource] = useState<WorkSource | '전체'>('전체')
  const [query, setQuery] = useState('')
  const [title, setTitle] = useState('')
  const [kind, setKind] = useState<WorkKind>('요청')
  const [due, setDue] = useState('')
  const [preview, setPreview] = useState(false)
  const [notify, setNotify] = useState(() => ('Notification' in window ? Notification.permission : 'denied'))

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = entries
      .filter(e => (status === '전체' || e.status === status) && (source === '전체' || e.source === source))
      .filter(e => !q || [e.title, e.detail, e.owner, e.room].join(' ').toLowerCase().includes(q))
      .sort((a, b) => b.date.localeCompare(a.date) || a.time.localeCompare(b.time))
    const map = new Map<string, typeof list>()
    list.forEach(e => map.set(e.date, [...(map.get(e.date) || []), e]))
    return [...map]
  }, [entries, status, source, query])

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
    addEntries([{ date: localDateStr(), time: new Date().toTimeString().slice(0, 5), source: dev ? '카카오톡' : '직접 입력', room: dev ? '직접 추가' : '', kind, title, due, status: '진행 중' }])
    setTitle(''); setDue('')
  }

  return (
    <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="view-container">
      <div className="retro-view-banner">
        <div className="retro-view-banner-left">
          <img src={dev ? './winter/snowman.png' : './winter/owl.png'} alt="" className="retro-sprite" style={{ width: '36px', height: '36px' }} />
          <div>
            <div className="retro-view-banner-title">{dev ? '눈사람 메신저 · 개발소통' : '부엉이 비서 · 업무기록'}</div>
            <div className="retro-view-banner-sub">{today}</div>
          </div>
        </div>
        <button className="wl-chip" onClick={() => setPreview(true)}><Eye size={15} /> 팝업 미리보기</button>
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
          {!dev && <select value={source} onChange={e => setSource(e.target.value as WorkSource | '전체')} aria-label="출처">
            {(['전체', ...WORK_SOURCES.filter(x => x !== '카카오톡')] as const).map(s => <option key={s} value={s}>{s === '전체' ? '모든 출처' : s}</option>)}
          </select>}
        </div>
      </section>

      <section className="glass-card">
        <form className="wl-form" onSubmit={handleAdd}>
          <select value={kind} onChange={e => setKind(e.target.value as WorkKind)} aria-label="구분">
            {WORK_KINDS.map(k => <option key={k}>{k}</option>)}
          </select>
          <input type="text" placeholder={dev ? '개발자에게 요청한 내용을 직접 추가' : '업무 내용을 직접 추가'} value={title} onChange={e => setTitle(e.target.value)} />
          <input type="date" value={due} onChange={e => setDue(e.target.value)} aria-label="마감일" title="마감일" />
          <button type="submit" aria-label="추가"><Plus size={18} /></button>
        </form>
      </section>

      {groups.length === 0 ? (
        <section className="glass-card wl-empty">
          <img src="./winter/bunny.png" alt="" />
          <p>{entries.length ? '조건에 맞는 기록이 없어요.' : dev ? '아직 기록이 없어요. 오후 5시에 승낙하면 개발자와 나눈 업무가 여기에 쌓여요.' : '아직 기록이 없어요. 메일과 네이트온에서 찾은 업무가 여기에 쌓여요.'}</p>
        </section>
      ) : groups.map(([date, list]) => (
        <section key={date} className="glass-card">
          <h3 className="wl-day">{dayLabel(date)} <span>{list.length}건</span></h3>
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
