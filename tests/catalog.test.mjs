import test from 'node:test'
import assert from 'node:assert/strict'
import {lookupCover, albumTracks, recordings} from '../src/catalog.js'

const release = '11111111-1111-1111-1111-111111111111'
const first = '22222222-2222-2222-2222-222222222222'
const second = '33333333-3333-3333-3333-333333333333'
const artist = [{name:'Artist'}]
const album = {id:release, title:'Album', status:'Official'}
const recording = {id:first, title:'Song', length:123000, 'artist-credit':artist, releases:[album]}

test('catalog searches, matches, retrieves covers and orders album tracks using mocked responses', async t => {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const parsed = new URL(url)
    calls.push({url:parsed, options, time:Date.now()})
    if (parsed.hostname === 'coverartarchive.org') {
      assert.equal(options.redirect, 'follow')
      return new Response(new Blob(['image'], {type:'image/jpeg'}))
    }
    assert.equal(parsed.hostname, 'musicbrainz.org')
    if (parsed.pathname.endsWith('/recording')) return Response.json({recordings:[recording]})
    if (parsed.pathname.endsWith('/release/' + release)) {
      assert.equal(parsed.searchParams.get('inc'), 'recordings artist-credits')
      return Response.json({title:'Album', media:[
        {position:2, tracks:[{position:1, title:'Second', recording:{id:second}, length:45000}]},
        {position:1, tracks:[{position:1, title:'Song', recording, length:123000}]}
      ], 'artist-credit':artist})
    }
    throw Error('Unexpected request')
  })
  const results = await recordings('Song')
  assert.equal(results[0].id, first)
  assert.equal(results[0].duration, 123)
  assert.equal(results[0].release, release)
  const cover = await lookupCover({title:'Song', artist:'Artist', duration:124})
  assert.equal(cover.release, release)
  assert.equal(cover.album, 'Album')
  assert.equal(cover.blob.type, 'image/jpeg')
  assert.match(calls[1].url.searchParams.get('query'), /recording:"Song" AND artist:"Artist"/)
  const tracks = await albumTracks({release})
  assert.deepEqual(tracks.map(x => x.id), [first, second])
  assert.deepEqual(tracks.map(x => x.duration), [123, 45])
  assert.equal(tracks[1].artist, 'Artist')
  const mb = calls.filter(c => c.url.hostname === 'musicbrainz.org')
  for (let i = 1; i < mb.length; i++) assert.ok(mb[i].time - mb[i-1].time >= 1000)
})

test('direct cover lookup avoids MusicBrainz and failures return empty results', async t => {
  const hosts = []
  t.mock.method(globalThis, 'fetch', async url => {
    hosts.push(new URL(url).hostname)
    return new Response(null, {status:404})
  })
  assert.equal(await lookupCover({release, album:'Known'}), null)
  assert.deepEqual(hosts, ['coverartarchive.org'])
  assert.deepEqual(await albumTracks({release:'invalid'}), [])
  assert.deepEqual(await recordings(''), [])
})
