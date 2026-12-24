import React, { useEffect, useState } from 'react'
import { answerAsk, askView, ASK_KEY } from '../store/worklog'

const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`

// 평일 오후 5시에 뜨는 "업무 내용을 기록할까요?" 팝업. preview 는 설정 확인용으로 아무것도 저장하지 않음
const WorkLogPrompt: React.FC<{ preview?: boolean; onClose?: () => void }> = ({ preview, onClose }) => {
  const [open, setOpen] = useState(() => !!preview || askView() === 'ask')
  const [step, setStep] = useState<'ask' | 'later'>('ask')

  useEffect(() => {
    if (preview) return
    const sync = () => setOpen(prev => {
      const next = askView() === 'ask'
      if (next && !prev) {
        setStep('ask')
        // 앱이 다른 창 뒤에 있어도 보이도록 윈도우 알림 (허용한 경우만)
        if ('Notification' in window && Notification.permission === 'granted') {
          const n = new Notification('업무 내용을 기록할까요?', { body: '눌러서 승낙하거나 시간을 미룰 수 있어요.', icon: './icon-192.png', tag: 'worklog', requireInteraction: true })
          n.onclick = () => { window.focus(); n.close() }
        }
      }
      return next
    })
    const onStorage = (e: StorageEvent) => { if (e.key === ASK_KEY) sync() }
    const timer = setInterval(sync, 5000)
    window.addEventListener('pulse-ask', sync)
    window.addEventListener('storage', onStorage)
    return () => { clearInterval(timer); window.removeEventListener('pulse-ask', sync); window.removeEventListener('storage', onStorage) }
  }, [preview])

  if (!open) return null

  const answer = (choice: 'approved' | 'later' | 'skip', at: string) => {
    if (!preview) answerAsk(choice, at)
    setOpen(false)
    onClose?.()
  }
  const now = new Date()
  const m = now.getHours() * 60 + now.getMinutes()
  const later = ['17:20', '17:40'].filter(t => preview || Number(t.slice(3)) + 17 * 60 > m)

  return (
    <div className="wl-overlay">
      <div className="wl-dialog" role="dialog" aria-modal="true" aria-labelledby="wl-title">
        <img src="./winter/deer.png" alt="" />
        {step === 'ask' ? (
          <>
            <h2 id="wl-title">업무 내용을 기록할까요?</h2>
            <p>승낙하면 카카오톡·네이트온·메일의 업무 내용을 읽어요.<br />그동안 마우스를 잠시 쉬어 주세요.</p>
            <button className="wl-main" onClick={() => answer('approved', hhmm(new Date()))}>네, 지금 기록해요</button>
            <button className="wl-sub" onClick={() => (later.length ? setStep('later') : answer('skip', ''))}>아니요</button>
          </>
        ) : (
          <>
            <h2 id="wl-title">그럼 언제 기록할까요?</h2>
            <p>고른 시간에 다시 여쭤볼게요.</p>
            <div className="wl-row">
              {later.map(t => <button key={t} className="wl-main" onClick={() => answer('later', t)}>5시 {t.slice(3)}분</button>)}
            </div>
            <button className="wl-sub" onClick={() => answer('skip', '')}>오늘은 기록하지 않기</button>
          </>
        )}
        {preview && <small>미리보기입니다. 실제로 기록하지 않아요.</small>}
      </div>
    </div>
  )
}

export default WorkLogPrompt
