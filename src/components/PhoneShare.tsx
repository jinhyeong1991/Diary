import React, { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import QRCode from 'qrcode'
import { makePhoneLink, makeTalkCode, PHONE_KEY, receivePhoneLink } from '../utils/phoneLink'

const clock = (t: number) => new Date(t).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })

const INK = { dark: '#0A1E3C', light: '#FFFFFF' }
const svg = (s: string) => `data:image/svg+xml,${encodeURIComponent(s)}`

export const PhoneShare: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [mode, setMode] = useState<'plan' | 'talk'>('plan')
  const [qr, setQr] = useState('')
  const [info, setInfo] = useState('')
  const [url, setUrl] = useState('')
  const [copied, setCopied] = useState('')
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied('복사했어요. 카톡 나와의 채팅에 붙여넣으세요') } catch { setCopied('복사하지 못했어요. 다시 눌러 주세요') }
  }
  useEffect(() => {
    let alive = true
    setQr(''); setInfo(''); setUrl(''); setCopied('')
    const fail = () => { if (alive) setInfo('QR을 만들지 못했어요. 크롬을 최신 버전으로 바꿔 주세요.') }
    if (mode === 'talk') {
      makeTalkCode().then(async r => {
        if (!alive) return
        if (!r) { setInfo('아직 정리된 대화가 없어요.'); return }
        const code = await QRCode.toString([{ data: r.head, mode: 'byte' }, { data: r.digits, mode: 'numeric' }] as unknown as string, { type: 'svg', errorCorrectionLevel: 'L', margin: 4, color: INK })
        if (!alive) return
        setQr(svg(code))
        setInfo(`${Number(r.day.slice(5, 7))}월 ${Number(r.day.slice(8))}일 대화방 ${r.rooms}곳의 요점${r.left ? ` (길어서 ${r.left}줄은 빠졌어요)` : ''}`)
      }).catch(fail)
      return () => { alive = false }
    }
    makePhoneLink().then(async r => {
      if (!alive) return
      setUrl(r.url)
      setQr(svg(await QRCode.toString(r.url, { type: 'svg', errorCorrectionLevel: 'L', margin: 4, color: INK })))
      setInfo(r.tasks ? `일정 ${r.tasks}개 (${Number(r.until.slice(5, 7))}월 ${Number(r.until.slice(8))}일까지)와 남은 연차` : '남은 연차 (앞으로 3주 동안 등록된 일정이 없어요)')
    }).catch(fail)
    return () => { alive = false }
  }, [mode])
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])
  return (
    <div className="ph-back" onClick={onClose}>
      <div className={`ph-card ${mode}`} role="dialog" aria-modal="true" aria-label="휴대폰으로 보기" onClick={e => e.stopPropagation()}>
        <button className="ph-x" onClick={onClose} aria-label="닫기" autoFocus><X size={20} /></button>
        <h3>휴대폰 카메라로 찍어 주세요</h3>
        <div className="ph-tabs" role="group" aria-label="보낼 내용">
          <button className={mode === 'plan' ? 'on' : ''} aria-pressed={mode === 'plan'} onClick={() => setMode('plan')}>내 일정</button>
          <button className={mode === 'talk' ? 'on' : ''} aria-pressed={mode === 'talk'} onClick={() => setMode('talk')}>네이트온 주요 대화</button>
        </div>
        <div className="ph-qr">{qr && <img src={qr} alt="휴대폰으로 일정을 보내는 QR 코드" />}</div>
        <p><b>{info || '만드는 중이에요.'}</b></p>
        {url && <button className="ph-copy" onClick={copy}>{copied || '카톡으로 보낼 링크 복사'}</button>}
        {mode === 'talk' ? <small>회사 대화라서 내 휴대폰으로 직접 찍을 때만 옮겨져요. 서버나 카카오톡을 거치지 않아요. 화면을 캡처해 보내지 마세요.</small> : <small>QR과 링크에는 내 일정이 들어 있으니 나에게만 보내세요. 네이트온 대화와 팀원 연차는 담지 않아요. PC 일정이 바뀌면 다시 보내 주세요.</small>}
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
      setMsg(r.rooms ? `네이트온 대화방 ${r.rooms}곳의 요점을 받았어요!` : r.tasks ? `PC에서 보낸 일정 ${r.tasks}개를 받았어요!` : 'PC에서 보낸 내용을 받았어요!')
      try { setAt(Number(localStorage.getItem(PHONE_KEY)) || 0) } catch { /* ignore */ }
    })
    run()
    window.addEventListener('hashchange', run)
    return () => window.removeEventListener('hashchange', run)
  }, [])
  if (!msg && !at) return null
  return <div className="ph-in" role="status">{msg && <b>{msg}</b>}{!!at && <span>{clock(at)}에 PC에서 받은 일정이에요.</span>}</div>
}
