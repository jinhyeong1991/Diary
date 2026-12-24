// 제목과 원문 링크만 받아옴. 본문·사진은 가져오지 않고, 어디에도 다시 올리지 않음
const NEWS = { news: 'recent', economy: 'economy', society: 'society', politics: 'politic', international: 'international', culture: 'culture', entertainment: 'entertainment', sports: 'sports' }

const get = async (url) => {
  const r = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(20000) })
  if (!r.ok) throw new Error(`${url} ${r.status}`)
  return r.text()
}
const decode = (s = '') => s.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, '')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()

async function news(name) {
  const xml = await get(`https://www.segye.com/Articles/RSSList/segye_${name}.xml`)
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, x]) => ({
    title: decode(x.match(/<title>([\s\S]*?)<\/title>/)?.[1]),
    link: decode(x.match(/<link>([\s\S]*?)<\/link>/)?.[1]),
    at: Date.parse(decode(x.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1]).replace(',', ', ')) || 0,
  })).filter(i => i.title && i.link.startsWith('https://www.segye.com/')).slice(0, 12)
}

// 사무실에서 봐도 괜찮게: 선정적인 제목은 빼고 욕설은 가림
const SKIP = /섹스|섹슼|섹시|쎅|야짤|야동|보지|자지|꼬추|가슴|노출|19금|후방/
const MASK = /씨발|시발|ㅅㅂ|ㅆㅂ|존나|졸라|좆|씹|병신|ㅂㅅ|개새끼|새끼|지랄|ㅈㄴ|ㅈ같|ㅈ망/g
async function loa() {
  const html = await get('https://lostark.inven.co.kr/')
  const from = html.indexOf('data-tab="0">', html.indexOf('content-wrap', html.indexOf('인벤 화제글')))
  return [...html.slice(from, html.indexOf('</ul>', from)).matchAll(/<li>([\s\S]*?)<\/li>/g)].map(([, x]) => ({
    title: decode(x.match(/class="txt"[^>]*>([\s\S]*?)<\/span>/)?.[1]),
    link: x.match(/href="([^"]+)"/)?.[1] ?? '',
    comments: Number(decode(x.match(/class="comment"[^>]*>([\s\S]*?)<\/div>/)?.[1]).replace(/\D/g, '')) || 0,
  })).filter(i => i.title && i.link.startsWith('https://www.inven.co.kr/') && !SKIP.test(i.title))
    .map(i => ({ ...i, title: i.title.replace(MASK, '**') })).filter(i => i.title.replace(/[*\s]/g, '').length > 2).slice(0, 10)
}

let cache = null
let running = null
async function load() {
  if (cache && Date.now() - cache.updatedAt < 4.5 * 60 * 1000) return cache
  const keys = Object.keys(NEWS)
  const got = await Promise.allSettled([loa(), ...keys.map(k => news(NEWS[k]))])
  const pick = (r, old) => (r.status === 'fulfilled' && r.value.length ? r.value : old ?? [])
  if (!got.some(r => r.status === 'fulfilled' && r.value.length)) throw new Error('모두 실패')
  cache = { updatedAt: Date.now(), loa: pick(got[0], cache?.loa), news: Object.fromEntries(keys.map((k, i) => [k, pick(got[i + 1], cache?.news[k])])) }
  return cache
}
globalThis.chrome?.runtime?.onMessage.addListener((msg, _sender, reply) => {
  if (msg !== 'feed') return
  running ??= load().finally(() => { running = null })
  running.then(reply, () => reply(null))
  return true
})
