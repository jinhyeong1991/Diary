import React, { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import QRCode from 'qrcode'
import { makePhoneCode, makePhoneLink, makeWorkCode, PHONE_KEY, receivePhoneLink } from '../utils/phoneLink'

const clock = (t: number) => new Date(t).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })

const INK = { dark: '#0A1E3C', light: '#FFFFFF' }
const svg = (s: string) => `data:image/svg+xml,${encodeURIComponent(s)}`

export const PhoneShare: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [page, setPage] = useState<1 | 2>(1)
  const [qr, setQr] = useState('')
  const [info, setInfo] = useState('')
  const [url, setUrl] = useState('')
  const [copied, setCopied] = useState('')
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied('복사했어요. 카톡 나와의 채팅에 붙여넣으세요') } catch { setCopied('복사하지 못했어요. 다시 눌러 주세요') }
  }
  useEffect(() => {
    let alive = true
    setQr(''); setInfo('')
    const draw = (c: { head: string; code: string }) => QRCode.toString([{ data: c.head, mode: 'byte' }, { data: c.code, mode: 'alphanumeric' }] as unknown as string, { type: 'svg', errorCorrectionLevel: 'L', margin: 4, color: INK })
    const make = page === 2 ? makeWorkCode().then(async c => {
      const code = await draw(c)
      if (!alive) return
      setQr(svg(code))
      setInfo([`개발자 대화 ${c.dev}건`, `네이트온 업무 ${c.nate}건${c.left ? ` (오래된 ${c.left}건은 빠졌어요)` : ''}`, `네이버 쇼츠 ${c.shorts}개`].join(' · '))
    }) : Promise.all([makePhoneCode(), makePhoneLink()]).then(async ([c, l]) => {
      const code = await draw(c)
      if (!alive) return
      setQr(svg(code)); setUrl(l.url)
      setInfo([c.tasks ? `일정 ${c.tasks}개 (${Number(c.until?.slice(5, 7))}월 ${Number(c.until?.slice(8))}일까지)` : '남은 연차', c.leaves ? `앞으로의 연차 ${c.leaves}건` : '', c.rooms ? `대화방 ${c.rooms}곳의 요점${c.left ? ` (길어서 ${c.left}줄은 빠졌어요)` : ''}` : ''].filter(Boolean).join(' · '))
    })
    make.catch(() => { if (alive) setInfo('QR을 만들지 못했어요. 크롬을 최신 버전으로 바꿔 주세요.') })
    return () => { alive = false }
  }, [page])
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])
  return (
    <div className="ph-back" onClick={onClose}>
      <div className="ph-card" role="dialog" aria-modal="true" aria-label="휴대폰으로 보기" onClick={e => e.stopPropagation()}>
        <button className="ph-x" onClick={onClose} aria-label="닫기" autoFocus><X size={20} /></button>
        <h3>휴대폰 카메라로 찍어 주세요</h3>
        <div className="ph-tabs" role="group" aria-label="보낼 내용">
          <button aria-pressed={page === 1} onClick={() => setPage(1)}>1. 일정·연차·오늘 대화</button>
          <button aria-pressed={page === 2} onClick={() => setPage(2)}>2. 개발자 대화·네이버 쇼츠</button>
        </div>
        <div className="ph-qr">{qr && <img src={qr} alt="휴대폰으로 일정을 보내는 QR 코드" />}</div>
        <p><b>{info || '만드는 중이에요.'}</b></p>
        <small>1번과 2번을 차례로 찍으면 모두 들어와요. 회사 내용이 들어 있으니 화면을 캡처해 보내지 마세요.</small>
        {url && page === 1 && <button className="ph-copy" onClick={copy}>{copied || '내 일정·내 연차만 카톡으로 보낼 링크 복사'}</button>}
      </div>
    </div>
  )
}

// 휴대폰 쪽: 받은 결과와 언제 받은 일정인지 표시
export const PhoneInbox: React.FC = () => {
  const [msg, setMsg] = useState('')
  const [at, setAt] = useState(() => { try { return Number(localStorage.getItem(PHONE_KEY)) || 0 } catch { return 0 } })
  useEffect(() => {
    const run = () => receivePhoneLink().then(r => {
      if (!r) return
      if (typeof r === 'string') { setMsg(r); return }
      if (r.work) { setMsg(`개발자 대화 ${r.work.dev}건, 네이트온 업무 ${r.work.nate}건, 네이버 쇼츠 ${r.work.shorts}개를 받았어요!`); return }
      setMsg(r.tasks || r.rooms || r.leaves ? `${[r.tasks && `일정 ${r.tasks}개`, r.leaves && `연차 ${r.leaves}건`, r.rooms && `대화방 ${r.rooms}곳`].filter(Boolean).join(', ')} 내용을 받았어요!` : 'PC에서 보낸 내용을 받았어요!')
      try { setAt(Number(localStorage.getItem(PHONE_KEY)) || 0) } catch { /* ignore */ }
    })
    run()
    window.addEventListener('hashchange', run)
    return () => window.removeEventListener('hashchange', run)
  }, [])
  if (!msg && !at) return null
  return <div className="ph-in" role="status">{msg && <b>{msg}</b>}{!!at && <span>{clock(at)}에 PC에서 받은 내용이에요.</span>}</div>
}
