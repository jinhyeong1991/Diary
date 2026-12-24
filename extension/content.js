const refresh = () => {
  if (!chrome.runtime?.id) return clearInterval(timer) // 확장이 갱신되면 이전 스크립트는 멈춤
  chrome.runtime.sendMessage('feed').then(feed => {
    if (!feed) return
    localStorage.setItem('pulse-feed', JSON.stringify(feed))
    window.dispatchEvent(new Event('pulse-feed'))
  }).catch(() => {})
}
const timer = setInterval(refresh, 5 * 60 * 1000)
refresh()
