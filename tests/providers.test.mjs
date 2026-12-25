import {test} from 'node:test'
import assert from 'node:assert/strict'
import {lookupLyrics} from '../src/providers.js'

const response = body => ({
  ok:true, status:200, text:async () => typeof body === 'string' ? body : JSON.stringify(body)
})
const track = {title:'Example',artist:'Artist',duration:120}

test('five providers normalize, rank and omit credentials', async () => {
  const calls = []
  const request = async (url, options) => {
    const u = new URL(url)
    calls.push(u)
    assert.equal(options.credentials,'omit')
    assert.ok(options.signal instanceof AbortSignal)
    switch (u.hostname) {
      case 'unison.betterlyrics.org':
        return response({success:true,data:{song:'Example',artist:'Artist',format:'lrc',lyrics:'[00:02]Unison sample'}})
      case 'api.lrcmux.dev':
        assert.equal(u.searchParams.get('level'),'word')
        return response({track:{title:'Example',artist:'Artist'},lines:[
          {start:1000,words:[{start:1000,end:1500,text:'Sample'},{start:1500,end:2000,text:'words'}]}
        ]})
      case 'lrc.red':
        if (u.pathname === '/search.json') return response({hits:[
          {title:'Example',artist:'Artist',isrc:'USABC1234567'},
          {title:'Different',artist:'Artist',isrc:'USABC1234568'}
        ]})
        assert.equal(u.pathname,'/s/USABC1234567.lrc')
        return response('[00:03]Red sample')
      case 'lrclib.net':
        return response([{trackName:'Example',artistName:'Artist',plainLyrics:'Plain sample'},
          {trackName:'Different',artistName:'Artist',syncedLyrics:'[00:04]Other sample'}])
      case 'lyricsplus.binimum.org':
        return response({ttml:''})
      default: throw Error('Unexpected mock URL')
    }
  }
  const rows = await lookupLyrics(track,request)
  assert.equal(calls.length,6)
  assert.deepEqual(rows.map(r => [r.provider,r.mode]), [
    ['LRCMux','word'],['Unison','line'],['LRC.red','line'],['LRCLIB','plain'],['LRCLIB','line']
  ])
  assert.match(rows[0].source, /<00:01\.000>Sample/)
  for (const row of rows) assert.deepEqual(Object.keys(row).sort(), ['artist','mode','provider','source','title'])
})

test('TTML responses use the local converter', async () => {
  const old = globalThis.DOMParser
  globalThis.DOMParser = class {
    parseFromString() {
      const p = {nodeType:1,childNodes:[{nodeType:3,textContent:'Local sample'}],
        getAttribute:k=>k === 'begin' ? '1s' : null,attributes:[]}
      return {documentElement:{localName:'tt'},querySelector:()=>null,getElementsByTagNameNS:()=>[p]}
    }
  }
  try {
    const rows = await lookupLyrics(track,async url => {
      if (new URL(url).hostname === 'lyricsplus.binimum.org') return response('<tt/>')
      throw Error('mock offline')
    })
    assert.deepEqual(rows,[{source:'[0:01.000]Local sample',provider:'LyricsPlus',title:'Example',artist:'Artist',mode:'line'}])
  } finally { if (old === undefined) delete globalThis.DOMParser; else globalThis.DOMParser = old }
})

test('failures are isolated and duplicate sources are removed', async () => {
  const rows = await lookupLyrics(track,async url => {
    const host = new URL(url).hostname
    if (host === 'lrclib.net') return response([{trackName:'Example',artistName:'Artist',syncedLyrics:'[00:01]Same sample'}])
    if (host === 'unison.betterlyrics.org') return response({success:true,data:{format:'lrc',lyrics:'[00:01]Same sample',song:'Example',artist:'Artist'}})
    return {ok:false,status:503}
  })
  assert.equal(rows.length,1)
  assert.equal(rows[0].source,'[00:01]Same sample')
  assert.deepEqual(await lookupLyrics({},() => { throw Error('must not request') }),[])
})

test('timeouts abort stalled requests', async () => {
  const timer = globalThis.setTimeout
  globalThis.setTimeout = (fn,ms,...args) => timer(fn,Math.min(ms,15),...args)
  const signals = []
  try {
    const rows = await lookupLyrics(track,(_url,{signal}) => {
      signals.push(signal)
      return new Promise(() => {})
    })
    assert.deepEqual(rows,[])
    assert.equal(signals.length,5)
    assert.ok(signals.every(signal => signal.aborted))
  } finally { globalThis.setTimeout = timer }
})
