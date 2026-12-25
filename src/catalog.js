const MB = 'https://musicbrainz.org/ws/2'
const CAA = 'https://coverartarchive.org'
const validId = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
let queue = Promise.resolve(), nextRequest = 0

// Share the rate limit across searches and release lookups, including failures.
function musicBrainz(path, params) {
  const request = queue.then(async () => {
    const wait = nextRequest - Date.now()
    if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait))
    nextRequest = Date.now() + 1100
    const response = await fetch(MB + path + '?' + new URLSearchParams({...params, fmt:'json'}), {
      signal: AbortSignal.timeout(10000), headers: {Accept:'application/json'}
    })
    if (!response.ok) throw Error('MusicBrainz unavailable')
    return response.json()
  })
  queue = request.catch(() => {})
  return request
}
const escapeTerm = value => String(value || '').replace(/[+!(){}\[\]^"~*?:\\/|&-]/g, '\\$&')
const credit = list => (list || []).map(c => (c.name || c.artist?.name || '') + (c.joinphrase || '')).join('').trim() || '—'
const normalize = s => String(s || '').normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ')
function artwork(id) {
  let hash = 0
  for (const char of id || '') hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return hash % 12
}
function preferredRelease(releases = [], album = '') {
  return releases.filter(r => validId(r.id)).slice().sort((a, b) => {
    const rank = r => (album && normalize(r.title) === normalize(album) ? 8 : 0)
      + (r.status === 'Official' ? 4 : 0)
      + (r['release-group']?.['primary-type'] === 'Album' ? 2 : 0)
      + (r.date ? 1 : 0)
    return rank(b) - rank(a) || String(a.date || '9999').localeCompare(String(b.date || '9999'))
  })[0]
}
function recordingTrack(recording, release) {
  const id = recording?.id
  if (!validId(id) || !recording.title) return null
  return {
    id, title:recording.title.slice(0, 140), artist:credit(recording['artist-credit']).slice(0, 140),
    art:artwork(release?.id || id), album:(release?.title || '').slice(0, 140),
    release:validId(release?.id) ? release.id : '',
    duration:Number.isFinite(recording.length) && recording.length > 0 ? recording.length / 1000 : 0
  }
}

export async function recordings(query) {
  if (typeof query !== 'string' || !query.trim()) return []
  try {
    const data = await musicBrainz('/recording', {query:query.trim(), limit:25})
    return (data.recordings || []).flatMap(r => {
      const track = recordingTrack(r, preferredRelease(r.releases))
      return track ? [track] : []
    })
  } catch { return [] }
}

async function findRelease(track) {
  if (validId(track?.release)) return {id:track.release, title:track.album || ''}
  if (!track?.title || !track?.artist) return null
  const query = 'recording:"' + escapeTerm(track.title) + '" AND artist:"' + escapeTerm(track.artist) + '"'
  const data = await musicBrainz('/recording', {query, limit:15})
  const matches = (data.recordings || []).filter(r => validId(r.id) && r.releases?.length)
  function score(r) {
    const artist = normalize(credit(r['artist-credit']))
    const title = normalize(r.title)
    const duration = Number(track.duration)
    const difference = duration > 0 && r.length > 0 ? Math.abs(duration - r.length / 1000) : null
    return (title === normalize(track.title) ? 20 : 0)
      + (artist === normalize(track.artist) ? 20 : 0)
      + (difference === null ? 0 : difference <= 2 ? 10 : difference <= 6 ? 4 : -15)
      + (Number(r.score) || 0) / 100
  }
  matches.sort((a, b) => score(b) - score(a))
  const best = matches[0]
  if (!best || normalize(best.title) !== normalize(track.title) ||
      normalize(credit(best['artist-credit'])) !== normalize(track.artist)) return null
  if (track.duration > 0 && best.length > 0 && Math.abs(track.duration - best.length / 1000) > 10) return null
  return preferredRelease(best.releases, track.album)
}

export async function lookupCover(track) {
  try {
    const release = await findRelease(track)
    if (!release) return null
    const response = await fetch(CAA + '/release/' + release.id + '/front-500', {
      redirect:'follow', signal:AbortSignal.timeout(12000)
    })
    if (!response.ok) return null
    const blob = await response.blob()
    if (!blob.size || !blob.type.startsWith('image/')) return null
    return {blob, release:release.id, album:release.title || track?.album || ''}
  } catch { return null }
}

export async function albumTracks(track) {
  try {
    const release = await findRelease(track)
    if (!release) return []
    const data = await musicBrainz('/release/' + release.id, {inc:'recordings artist-credits'})
    const album = {id:release.id, title:data.title || release.title}
    return (data.media || []).slice().sort((a,b) => a.position - b.position).flatMap(medium =>
      (medium.tracks || []).slice().sort((a,b) => a.position - b.position).flatMap(t => {
        const recording = t.recording || {}
        const item = recordingTrack({
          ...recording, title:t.title || recording.title, length:t.length || recording.length,
          'artist-credit':t['artist-credit'] || recording['artist-credit'] || data['artist-credit']
        }, album)
        if (item) return [item]
        if (!t.title) return []
        return [{
          id:'mb-' + release.id + '-' + medium.position + '-' + t.position,
          title:t.title.slice(0, 140), artist:credit(t['artist-credit'] || data['artist-credit']).slice(0, 140),
          art:artwork(release.id), album:(album.title || '').slice(0, 140), release:release.id,
          duration:Number.isFinite(t.length) && t.length > 0 ? t.length / 1000 : 0
        }]
      })
    )
  } catch { return [] }
}
