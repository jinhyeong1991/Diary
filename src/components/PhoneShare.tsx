import React, { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import QRCode from 'qrcode'
import { makePhoneLink, PHONE_KEY, receivePhoneLink } from '../utils/phoneLink'

const clock = (t: number) => new Date(t).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })

export const PhoneShare: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [qr, setQr] = useState('')
  const [info, setInfo] = useState('')
  useEffect(() => {
    makePhoneLink().then(async r => {
      setQr(`data:image/svg+xml,${encodeURIComponent(await QRCode.toString(r.url, { type: 'svg', errorCorrectionLevel: 'L', margin: 4, color: { dark: '#0A1E3C', light: '#FFFFFF' } }))}`)
      setInfo(r.tasks ? `일정 ${r.tasks}개 (${Number(r.until.slice(5, 7))}월 ${Number(r.until.slice(8))}일까지)와 남은 연차` : '남은 연차 (앞으로 3주 동안 등록된 일정이 없어요)')
    }).catch(() => setInfo('QR을 만들지 못했어요. 크롬을 최신 버전으로 바꿔 주세요.'))
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])
  return (
    <div className="ph-back" onClick={onClose}>
      <div className="ph-card" role="dialog" aria-modal="true" aria-label="휴대폰으로 보기" onClick={e => e.stopPropagation()}>
        <button className="ph-x" onClick={onClose} aria-label="닫기" autoFocus><X size={20} /></button>
        <h3>휴대폰 카메라로 찍어 주세요</h3>
        <div className="ph-qr">{qr && <img src={qr} alt="휴대폰으로 일정을 보내는 QR 코드" />}</div>
        <p><b>{info || '만드는 중이에요.'}</b></p>
        <small>네이트온 대화와 팀원 연차는 담지 않아요. PC 일정이 바뀌면 다시 찍어 주세요.</small>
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
      setMsg(r.tasks ? `PC에서 보낸 일정 ${r.tasks}개를 받았어요!` : 'PC에서 보낸 내용을 받았어요!')
      try { setAt(Number(localStorage.getItem(PHONE_KEY)) || 0) } catch { /* ignore */ }
    })
    run()
    window.addEventListener('hashchange', run)
    return () => window.removeEventListener('hashchange', run)
  }, [])
  if (!msg && !at) return null
  return <div className="ph-in" role="status">{msg && <b>{msg}</b>}{!!at && <span>{clock(at)}에 PC에서 받은 일정이에요.</span>}</div>
}
