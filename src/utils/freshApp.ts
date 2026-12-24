import { useEffect } from 'react'

// 새 버전이 올라오면 스스로 새로고침 (글을 쓰는 중이면 끝날 때까지 기다림)
export function useFreshApp() {
  useEffect(() => {
    const mine = document.querySelector<HTMLScriptElement>('script[type="module"][src*="index-"]')?.src.split('/').pop()
    if (!mine) return
    const check = async () => {
      const el = document.activeElement
      if (el instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return
      try {
        const html = await (await fetch(`./?v=${Date.now()}`, { cache: 'no-store' })).text()
        const live = html.match(/index-[\w-]+\.js/)?.[0]
        if (live && live !== mine && sessionStorage.getItem('pulse-fresh') !== live) {
          sessionStorage.setItem('pulse-fresh', live)
          location.reload()
        }
      } catch { /* 인터넷이 잠깐 끊긴 경우 */ }
    }
    const timer = setInterval(check, 3 * 60000)
    window.addEventListener('focus', check)
    return () => { clearInterval(timer); window.removeEventListener('focus', check) }
  }, [])
}
