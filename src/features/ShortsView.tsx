import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { Check, ChevronDown, Clapperboard, Copy, FolderOpen, Play, RefreshCw, Square, TriangleAlert } from 'lucide-react'
import { ask, factLines, itemFromUrl, sceneLines, shortsMonth, uploadBrief, type ShortFile, type ShortItem, type ShortsStatus } from '../utils/shorts'

const STEPS = ['글 읽기', '대본', '그림', '목소리', '영상']
const day = (at?: number) => (at ? new Date(at).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' }) : '')

const CopyButton: React.FC<{ text: string; label: string; main?: boolean }> = ({ text, label, main }) => {
  const [state, setState] = useState<'' | 'ok' | 'fail'>('')
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setState('ok') } catch { setState('fail') }
    setTimeout(() => setState(''), 2000)
  }
  return (
    <button className={main ? 'sh-copy-main' : 'sh-copy'} onClick={copy}>
      {state === 'ok' ? <Check size={15} /> : <Copy size={15} />} {state === 'ok' ? '복사했어요' : state === 'fail' ? '다시 눌러 주세요' : label}
    </button>
  )
}

const ShortDetail: React.FC<{ file: ShortFile }> = ({ file }) => {
  const i = file.info ?? {}
  const scenes = sceneLines(i)
  const facts = factLines(i)
  const checks = (i.scenes ?? []).map((s, n) => ({ n: n + 1, why: s.check })).filter(c => c.why)
  return (
    <div className="sh-detail">
      {!!checks.length && <div className="sh-check"><h4>올리기 전에 볼 장면</h4><ul>{checks.map(c => <li key={c.n}><b>{c.n}번</b> {c.why}</li>)}</ul></div>}
      <CopyButton main label="Grok에게 줄 글 전체 복사" text={uploadBrief(file)} />
      {!!i.title && <div><h4>제목 <CopyButton label="복사" text={i.title} /></h4><p>{i.title}</p></div>}
      {!!i.description && <div><h4>설명글 <CopyButton label="복사" text={i.description} /></h4><p>{i.description}</p></div>}
      {!!i.hashtags && <div><h4>해시태그 <CopyButton label="복사" text={i.hashtags} /></h4><p>{i.hashtags}</p></div>}
      {!!scenes.length && <div><h4>영상 내용</h4><ol>{scenes.map((s, n) => <li key={n}>{s}</li>)}</ol></div>}
      {!!facts.length && <div><h4>{i.detail?.kind === 'blog' ? '원본 글 정보' : '제품 정보'}</h4><ul>{facts.map(x => <li key={x}>{x}</li>)}</ul></div>}
      {!!i.page && <a href={i.page} target="_blank" rel="noopener noreferrer">{i.detail?.kind === 'blog' ? '원본 글' : '상품 페이지'} 열기</a>}
    </div>
  )
}

const ShortsView: React.FC = () => {
  const [month, setMonth] = useState(shortsMonth)
  const [st, setSt] = useState<ShortsStatus | null>(null)
  const [linked, setLinked] = useState<boolean | null>(null)
  const [posts, setPosts] = useState<ShortItem[]>([])
  const [goods, setGoods] = useState<ShortItem[]>([])
  const [listMsg, setListMsg] = useState('')
  const [tab, setTab] = useState<'blog' | 'goods'>('blog')
  const [picked, setPicked] = useState<ShortItem[]>([])
  const [msg, setMsg] = useState('')
  const [link, setLink] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [linkMsg, setLinkMsg] = useState('')
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(async () => {
    try {
      const s = await ask<ShortsStatus>('status', { month }, 10000)
      if (!s || s.error || !s.server) return
      setSt(s); setLinked(true)
    } catch { setLinked(false) }
  }, [month])
  const loadLists = useCallback(async () => {
    setListMsg('목록을 가져오는 중이에요.')
    try {
      const r = await ask<{ posts: ShortItem[]; goods: ShortItem[]; errors: string[]; error?: string }>('lists', {}, 45000)
      setPosts(r.posts ?? []); setGoods(r.goods ?? []); setListMsg([r.error, ...(r.errors ?? [])].filter(Boolean).join(' · '))
    } catch { setListMsg('') }
  }, [])

  useEffect(() => {
    refresh()
    const timer = setInterval(refresh, 15000)
    const onMessage = (e: MessageEvent) => { if (e.source === window && e.data?.from === 'puture' && !e.data.id) refresh() }
    window.addEventListener('message', onMessage)
    return () => { clearInterval(timer); window.removeEventListener('message', onMessage) }
  }, [refresh])
  useEffect(() => { if (linked) loadLists() }, [linked, loadLists])

  const done = useMemo(() => new Set([...(st?.server.done ?? []), ...(st?.made ?? []).map(m => m.code)]), [st])
  const waiting = new Set((st?.queue ?? []).map(q => q.url))
  const now = st?.now ?? null
  const running = !!now && !now.end && Date.now() - now.beat < 3 * 60000
  const stuck = !!now && !now.end && !running
  const list = tab === 'blog' ? posts : goods
  const ended = !!now?.end
  // 가장 최근에 만든 쇼츠는 내용을 펼쳐서 보여 줌
  const newest = st?.server.files[0]?.path
  useEffect(() => { if (newest) setOpen(newest) }, [newest])
  const endCount = now?.count ?? 0
  useEffect(() => { if (ended) setMsg(m => (m.startsWith('제작을 시작') ? (endCount ? `쇼츠 ${endCount}개를 완성했어요!` : '') : m)) }, [ended, endCount])
  const isPicked = (i: ShortItem) => picked.some(p => p.url === i.url)
  const won = (n: number) => (st?.cost ? `그림 약 ${(st.cost.won * n).toLocaleString()}원` : `그림 ${6 * n}장 요금`)

  const call = async (type: string, data: object, ok: string) => {
    setBusy(true); setMsg('')
    try {
      const r = await ask<{ error?: string }>(type, data, 60000)
      setMsg(r?.error || ok)
      if (!r?.error && type === 'make') setPicked([])
    } catch { setMsg('확장이 답하지 않아요. 앱을 새로고침해 주세요.') }
    setBusy(false); refresh()
  }
  const addLink = (e: React.FormEvent) => {
    e.preventDefault()
    if (!link.trim()) return
    const made = itemFromUrl(link)
    if (typeof made === 'string') { setLinkMsg(made); return }
    const item = [...posts, ...goods].find(x => x.code && x.code === made.code) ?? made
    if (isPicked(item)) { setLinkMsg('이미 담은 주소예요.'); return }
    if (waiting.has(item.url)) { setLinkMsg('지금 만들고 있는 주소예요.'); return }
    if (picked.length >= 5) { setLinkMsg('한 번에 5개까지 만들 수 있어요.'); return }
    setPicked([...picked, item]); setLink('')
    setLinkMsg(item.code && done.has(item.code) ? '담았어요. 전에 만든 적이 있는 글이에요.' : running ? '담았어요. 지금 작업이 끝나면 만들 수 있어요.' : "담았어요. 위에서 '만들기'를 눌러 주세요.")
  }
  const choose = async () => {
    setBusy(true); setMsg('')
    try {
      const r = await ask<ShortItem[] | { error: string }>('pick', { month }, 60000)
      if (Array.isArray(r)) {
        setPicked(r); setTab(r[0]?.kind === 'goods' ? 'goods' : 'blog')
        const b = r.filter(x => x.kind === 'blog').length
        setMsg(!r.length ? '아직 안 만든 글이나 상품을 찾지 못했어요.' : b === r.length ? `새 글 ${b}개를 골랐어요.` : b ? `새 글 ${b}개와 상품 ${r.length - b}개를 골랐어요.` : `새 글이 없어서 상품 ${r.length}개를 골랐어요.`)
      } else setMsg(r?.error || '')
    } catch { setMsg('확장이 답하지 않아요. 앱을 새로고침해 주세요.') }
    setBusy(false)
  }

  return (
    <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="view-container">
      <div className="retro-view-banner">
        <div className="retro-view-banner-left">
          <img src="./winter/owl.png" alt="" className="retro-sprite" style={{ width: '36px', height: '36px' }} />
          <div>
            <div className="retro-view-banner-title">올빼미 감독 · 네이버 쇼츠</div>
            <div className="retro-view-banner-sub">{linked ? (st?.server.on ? (st.server.old ? '서버를 다시 실행해 주세요' : '촬영 준비 완료') : '서버실행.bat을 켜 주세요') : linked === false ? '확장을 연결해 주세요' : '확인하는 중'}</div>
          </div>
        </div>
        {linked && <button className="wl-chip" onClick={() => call('studio', {}, '')}><Clapperboard size={15} /> 스토리보드 열기</button>}
      </div>

      {linked === false && (
        <section className="glass-card sh-guide">
          <h3>Puture View 확장과 연결해 주세요</h3>
          <ol>
            <li>크롬 주소창에 <b>chrome://extensions</b>를 입력해요.</li>
            <li><b>Puture View</b> 카드의 새로고침(↻)을 눌러요.</li>
            <li>이 화면에서 F5를 눌러요.</li>
          </ol>
        </section>
      )}

      {linked && st && (!st.server.on || st.server.old) && (
        <section className="glass-card sh-warn">
          <TriangleAlert size={20} />
          <p><b>{st.server.old ? '서버 창을 닫고 다시 실행해 주세요.' : '영상 서버가 꺼져 있어요.'}</b> TNC_clip_maker 폴더의 <b>서버실행.bat</b>을 켜면 바로 이어져요.</p>
        </section>
      )}

      {linked && st && (
        <>
          <section className="glass-card sh-stage">
            <div className="sh-stage-top">
              <div className="sh-months" role="group" aria-label="저장할 달">
                {[...new Set([shortsMonth(), shortsMonth() % 12 + 1, month])].map(m => (
                  <button key={m} className={m === month ? 'on' : ''} aria-pressed={m === month} onClick={() => setMonth(m)}>{m}월</button>
                ))}
              </div>
              <span className="sh-count">{month}월 폴더에 <b>{st.server.files.length}</b>개</span>
            </div>

            {running || stuck ? (
              <div className="sh-run" aria-live="polite">
                <strong>{now?.title}</strong>
                <ol>
                  {STEPS.map((s, i) => <li key={s} className={i + 1 < (now?.step ?? 0) ? 'done' : i + 1 === now?.step ? 'on' : ''}><i>{i + 1 < (now?.step ?? 0) ? <Check size={14} /> : i + 1}</i>{s}</li>)}
                </ol>
                <p>{stuck ? '3분 넘게 소식이 없어요. 제작 탭이 닫혔다면 멈춤을 누르고 다시 시작해 주세요.' : [now?.msg, now?.left ? `다음 ${now.left}개 대기` : ''].filter(Boolean).join(' · ')}</p>
                <button className="wl-chip" disabled={busy} onClick={() => call('stop', {}, '지금 하는 단계까지만 하고 멈출게요.')}><Square size={13} /> 멈춤</button>
              </div>
            ) : (
              <div className="sh-go">
                {picked.length ? (
                  <>
                    <ul>{picked.map(p => <li key={p.url}><span>{p.title}</span><button onClick={() => setPicked(picked.filter(x => x.url !== p.url))} aria-label={`${p.title} 빼기`}>빼기</button></li>)}</ul>
                    <button className="sh-main" disabled={busy || !st.server.on || st.server.old} onClick={() => call('make', { items: picked, month }, '제작을 시작했어요. 다른 일을 하셔도 돼요.')}>쇼츠 {picked.length}개 만들기</button>
                    <small>{won(picked.length)} + 대본·성우 사용량 (어색한 장면을 다시 그리면 그림값이 더 들어요)</small>
                  </>
                ) : (
                  <>
                    <p>새 글 2개를 먼저 고르고, 없으면 티앤씨 상품으로 채워요.</p>
                    <button className="sh-main" disabled={busy} onClick={choose}>{busy ? '고르는 중' : '만들 글 2개 골라줘'}</button>
                  </>
                )}
              </div>
            )}
            {now?.end && !!now.fails?.length && <div className="sh-fail">{now.fails.map(f => <p key={f.title}><b>{f.title}</b> {f.why}</p>)}</div>}
            {msg && <p className="sh-msg" role="status">{msg}</p>}
          </section>

          <div className="sh-grid">
            <section className="glass-card hx-card">
              <header className="hx-head">
                <h3>무엇으로 만들까요?</h3>
                <button onClick={loadLists}><RefreshCw size={13} /> 새로고침</button>
              </header>
              <form className="sh-link" onSubmit={addLink}>
                <input type="text" inputMode="url" value={link} onChange={e => { setLink(e.target.value); setLinkMsg('') }} placeholder="블로그 글이나 상품 주소 붙여넣기" aria-label="글이나 상품 주소" />
                <button type="submit" disabled={!link.trim()}>담기</button>
              </form>
              {linkMsg && <p className="sh-link-msg" role="status">{linkMsg}</p>}
              <div className="hx-tabs" role="group" aria-label="재료">
                <button className={tab === 'blog' ? 'on' : ''} aria-pressed={tab === 'blog'} onClick={() => setTab('blog')}>블로그 글</button>
                <button className={tab === 'goods' ? 'on' : ''} aria-pressed={tab === 'goods'} onClick={() => setTab('goods')}>티앤씨 상품</button>
              </div>
              {listMsg && <p className="hx-none">{listMsg}</p>}
              <ul className="sh-list">
                {list.map(i => {
                  const state = waiting.has(i.url) ? '제작 중' : done.has(i.code) ? '완료' : ''
                  return (
                    <li key={i.url}>
                      <button className={isPicked(i) ? 'on' : ''} aria-pressed={isPicked(i)} disabled={waiting.has(i.url)} onClick={() => setPicked(isPicked(i) ? picked.filter(x => x.url !== i.url) : [...picked, i].slice(-5))}>
                        <i>{isPicked(i) && <Check size={14} />}</i>
                        <span>{i.title}</span>
                        <small className={state === '완료' ? 'ok' : ''}>{state || day(i.at)}</small>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </section>

            <div className="sh-side">
              <section className="glass-card hx-card">
                <header className="hx-head">
                  <h3>{month}월 완성 쇼츠</h3>
                  {st.server.exists && <button onClick={() => call('openFolder', { path: st.server.folder }, '폴더를 열었어요.')}><FolderOpen size={14} /> 폴더 열기</button>}
                </header>
                {st.server.files.length ? (
                  <ul className="sh-files">
                    {st.server.files.map(f => {
                      const made = st.made.find(m => m.path === f.path)
                      return (
                        <li key={f.path}>
                          <div className="sh-file">
                          <button className="sh-play" onClick={() => call('play', { path: f.path }, '')} aria-label={`${f.name} 재생`}><Play size={15} /></button>
                          <button className="sh-name" aria-expanded={open === f.path} onClick={() => setOpen(open === f.path ? null : f.path)}><span>{f.name.replace(/_/g, ' ')}</span><small>{day(f.at)} · {f.mb}MB{!!made && made.warn + made.qc > 0 && <em> · 확인할 장면 {made.warn + made.qc}개</em>}</small><ChevronDown size={18} className={open === f.path ? 'up' : ''} /></button>
                          </div>
                          {open === f.path && (f.info ? <ShortDetail file={f} /> : <p className="sh-old">영상 서버 창을 닫고 서버실행.bat을 다시 켜면 설명글과 내용이 보여요.</p>)}
                        </li>
                      )
                    })}
                  </ul>
                ) : <p className="hx-none">아직 완성한 쇼츠가 없어요.</p>}
              </section>

              <section className="glass-card sh-auto">
                <div>
                  <b>근무일마다 자동으로 2개</b>
                  <small>주말·공휴일·연차에는 쉬어요. 하루 {won(2)}</small>
                </div>
                <select value={st.auto.hour} aria-label="자동 제작 시각" onChange={e => call('setAuto', { on: st.auto.on, hour: Number(e.target.value) }, '시각을 바꿨어요.')}>
                  {[9, 10, 11, 12, 13, 14, 15, 16, 17].map(h => <option key={h} value={h}>{h < 12 ? `오전 ${h}` : `오후 ${h === 12 ? 12 : h - 12}`}시</option>)}
                </select>
                <button className={`sh-switch ${st.auto.on ? 'on' : ''}`} role="switch" aria-checked={st.auto.on} aria-label="자동 제작" onClick={() => call('setAuto', { on: !st.auto.on, hour: st.auto.hour }, st.auto.on ? '자동 제작을 껐어요.' : '자동 제작을 켰어요.')}><i /></button>
              </section>
            </div>
          </div>
        </>
      )}
    </motion.div>
  )
}

export default ShortsView
