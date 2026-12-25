import {fromTTML} from './ttml.js'
import {formatTimestamp, parseLyrics} from './lyrics.js'

const TIMEOUT = 8000
const stamp = ms => formatTimestamp(ms / 1000)
const clean = value => String(value ?? '').replace(/[\[\]<>\r\n]/g, ' ')
const match = value => String(value ?? '').normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

// Each request has its own deadline, including response body consumption.
async function read(request, base, params, json = true) {
  const url = new URL(base)
  for (const [key, value] of Object.entries(params || {})) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value))
  }
  const controller = new AbortController()
  let timer
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => { controller.abort(); reject(Error('Provider timeout')) }, TIMEOUT)
  })
  try {
    return await Promise.race([deadline, (async () => {
      const response = await request(url.toString(), {signal:controller.signal, credentials:'omit'})
      if (!response.ok) throw Error('Provider HTTP ' + response.status)
      const body = await response.text()
      if (body.length > 2000000) throw Error('Provider response too large')
      const text = body.replace(/^\uFEFF/, '')
      return json ? JSON.parse(text) : text
    })()])
  } finally { clearTimeout(timer) }
}

function normalized(source, provider, title, artist, duration) {
  if (typeof source !== 'string' || !source.trim()) return null
  source = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim()
  const parsed = parseLyrics(source)
  if (!parsed.lines.some(line => line.text.trim())) return null
  const mode = parsed.timed ? (parsed.lines.some(line => line.words.length ||
    [...(line.bg || []), ...(line.translation || [])].some(part => part.words.length)) ? 'word' : 'line') : 'plain'
  return {source, provider, title:String(title || ''), artist:String(artist || ''), mode, duration:Number(duration) || 0}
}

function lrcmuxSource(data) {
  const rows = []
  for (const line of Array.isArray(data?.lines) ? data.lines : []) {
    if (!Number.isInteger(line.start) || line.start < 0) continue
    const words = (Array.isArray(line.words) ? line.words : [])
      .filter(w => Number.isInteger(w.start) && w.start >= 0 && typeof w.text === 'string')
    const pieces = words.map(w => '<' + stamp(w.start) + '>' + clean(w.text) +
      (Number.isInteger(w.end) && w.end > w.start ? '<' + stamp(w.end) + '>' : ''))
    rows.push('[' + stamp(line.start) + ']' + (pieces.length ? pieces.join(' ') : clean(line.text)))
    if (!pieces.length && Number.isInteger(line.end) && line.end > line.start) rows.push('[' + stamp(line.end) + ']')
  }
  return rows.join('\n')
}

export async function lookupLyrics(track, request = fetch) {
  const title = String(track?.title || '').trim()
  const artist = String(track?.artist || '').trim()
  const duration = Number(track?.duration) > 0 ? Math.round(Number(track.duration)) : 0
  if (!title) return []
  const params = {title, artist, ...(duration ? {duration} : {})}
  const providers = [
    async () => {
      const base = 'https://unison.betterlyrics.org'
      const get = (path, query) => read(request, base + path, query)
      const data = async (path, query) => { const r = await get(path, query); return r.success ? r.data : null }
      const candidates = hits => (Array.isArray(hits) ? hits : [hits]).filter(Boolean).map(hit => {
        if (typeof hit.lyrics !== 'string' || !['ttml','lrc'].includes(hit.format)) return null
        return normalized(hit.format === 'ttml' ? fromTTML(hit.lyrics) : hit.lyrics,
          'Unison', hit.song || title, hit.artist || artist, hit.duration)
      }).filter(Boolean)
      let hits = null
      if (/^[A-Za-z0-9_-]{11}$/.test(track?.videoId || '')) {
        try { hits = await data('/lyrics/variants/' + track.videoId, {limit:8}) } catch {}
      }
      if (!Array.isArray(hits) || !hits.length) {
        const hit = await data('/lyrics', {song:title, artist})
        if (!hit) return []
        hits = [hit]
        if (/^[A-Za-z0-9_-]{11}$/.test(hit.videoId || '')) {
          try {
            const variants = await data('/lyrics/variants/' + hit.videoId, {limit:8})
            if (Array.isArray(variants) && variants.length) hits = variants
          } catch {}
        }
      }
      return candidates(hits)
    },
    async () => {
      const data = await read(request, 'https://api.lrcmux.dev/get', {...params, level:'word', format:'json'})
      const row = normalized(lrcmuxSource(data), 'LRCMux', data.track?.title || title, data.track?.artist || artist, data.track?.duration)
      return row ? [row] : []
    },
    async () => {
      const data = await read(request, 'https://lrc.red/search.json', {q:title})
      const hits = (Array.isArray(data.hits) ? data.hits : [])
        .filter(h => match(h.title) === match(title) && (!artist || match(h.artist) === match(artist)) && /^[A-Z0-9]{12}$/.test(h.isrc || ''))
        .sort((a,b) => duration ? Math.abs((a.duration || 0)-duration)-Math.abs((b.duration || 0)-duration) : 0).slice(0,3)
      const results = await Promise.all(hits.map(async h => {
        try {
          const source = await read(request, 'https://lrc.red/s/' + h.isrc + '.lrc', null, false)
          if (!source.trimStart().startsWith('[')) return null
          return normalized(source, 'LRC.red', h.title, h.artist, h.duration)
        } catch { return null }
      }))
      return results.filter(Boolean)
    },
    async () => {
      const data = await read(request, 'https://lrclib.net/api/search', {track_name:title, artist_name:artist})
      return (Array.isArray(data) ? data : []).slice(0,30).flatMap(h => {
        const row = normalized(h.syncedLyrics || h.plainLyrics, 'LRCLIB', h.trackName || h.name || title, h.artistName || artist, h.duration)
        return row ? [row] : []
      })
    },
    async () => {
      const body = await read(request, 'https://lyricsplus.binimum.org/v1/ttml/get', params, false)
      const ttml = body.trimStart().startsWith('<') ? body : JSON.parse(body).ttml
      if (!ttml) return []
      const row = normalized(fromTTML(ttml), 'LyricsPlus', title, artist, duration)
      return row ? [row] : []
    }
  ]
  const settled = await Promise.allSettled(providers.map(provider => provider()))
  const rows = settled.flatMap(result => result.status === 'fulfilled' ? result.value : [])
  const quality = value => {
    const titleMatch = match(value.title) === match(title) ? 2 : 0
    const artistMatch = !artist || match(value.artist) === match(artist) ? 1 : 0
    return titleMatch + artistMatch
  }
  const modes = {word:2, line:1, plain:0}
  rows.sort((a,b) => quality(b)-quality(a) || modes[b.mode]-modes[a.mode] ||
    (duration ? Math.abs((a.duration || 0)-duration)-Math.abs((b.duration || 0)-duration) : 0))
  const seen = new Set()
  return rows.filter(row => {
    if (seen.has(row.source)) return false
    seen.add(row.source)
    return true
  }).map(({duration:_, ...row}) => row)
}
