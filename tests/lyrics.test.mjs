import {test} from 'node:test'
import assert from 'node:assert/strict'
import {parseLyrics, formatTimestamp, exportTimedLines, mountLyrics} from '../src/lyrics.js'
import {fromTTML} from '../src/ttml.js'

test('plain text, repeated timestamps, offsets and empty intervals', () => {
  assert.equal(parseLyrics('One\nTwo').timed, false)
  const p = parseLyrics('[offset:+250]\n[00:02.00][00:04.00]One\n[00:03.00]\n[00:01.00]Two')
  assert.deepEqual(p.lines.map(l => [l.time,l.text]), [[1.25,'Two'],[2.25,'One'],[3.25,''],[4.25,'One']])
})

test('enhanced LRC preserves spacing, word releases and secondary lines', () => {
  const p = parseLyrics('[00:01.00]<00:01.00>One <00:01.50>two<00:02.00>\n[00:01.00]{translation}Other\n[00:01.20]{bg}<00:01.20>Echo<00:01.80>')
  assert.equal(p.lines.length, 1)
  const l = p.lines[0]
  assert.equal(l.text, 'One two')
  assert.deepEqual(l.words.map(w => [w.time,w.text]), [[1,'One '],[1.5,'two']])
  assert.equal(l.end, 2)
  assert.equal(l.words[1].end, 2)
  assert.equal(l.translation[0].text, 'Other')
  assert.equal(l.bg[0].words[0].end, 1.8)
})

test('paired synced LRC lines become translations', () => {
  const p = parseLyrics('[00:01]First\n[00:01]Second\n[00:03]Third')
  assert.equal(p.lines[0].translation[0].text, 'Second')
  assert.equal(p.lines[1].text, 'Third')
})

test('timestamp formatting and manual export round trip', () => {
  assert.equal(formatTimestamp(59.9998), '01:00.000')
  const s = exportTimedLines([{time:0,text:'One'},{time:12.345,text:'Two'}])
  assert.deepEqual(parseLyrics(s).lines.map(l => [l.time,l.text]), [[0,'One'],[12.345,'Two']])
})

test('TTML rejects declarations before parsing', () => {
  assert.throws(() => fromTTML('<!DOCTYPE tt><tt/>'))
  assert.throws(() => fromTTML('<!ENTITY x "x">'))
})

test('TTML retains timed spans, background and translation roles', () => {
  const text = value => ({nodeType:3,textContent:value})
  const el = (name, attrs, ...childNodes) => ({
    nodeType:1, localName:name, childNodes,
    attributes:Object.entries(attrs).map(([localName,value]) => ({localName,value})),
    getAttribute:k => attrs[k] ?? null
  })
  const p = el('p',{begin:'1s'},
    el('span',{begin:'1s',end:'1.5s'},text('One ')),
    el('span',{begin:'1.5s',end:'2s'},text('two')),
    el('span',{role:'x-bg',begin:'1.2s'},text('Echo')),
    el('span',{role:'x-translation'},text('Other')))
  const old = globalThis.DOMParser
  globalThis.DOMParser = class { parseFromString() { return {
    documentElement:{localName:'tt'}, querySelector:()=>null, getElementsByTagNameNS:()=>[p]
  } } }
  try {
    const l = parseLyrics(fromTTML('<tt/>')).lines[0]
    assert.equal(l.text, 'One two')
    assert.equal(l.words[1].end, 2)
    assert.equal(l.bg[0].text, 'Echo')
    assert.equal(l.translation[0].text, 'Other')
  } finally { if (old === undefined) delete globalThis.DOMParser; else globalThis.DOMParser = old }
})

test('external import listener is removed on destroy', () => {
  const old = Object.fromEntries(['document','localStorage','requestAnimationFrame','cancelAnimationFrame'].map(k => [k,globalThis[k]]))
  const listeners = new Map(), storage = new Map()
  const node = () => ({
    style:{setProperty(){},removeProperty(){}}, classList:{toggle(){},add(){},remove(){}},
    dataset:{}, children:[], setAttribute(){}, removeAttribute(){}, append(){}, replaceChildren(){},
    addEventListener(){}, removeEventListener(){}, remove(){}, querySelectorAll:()=>[],
    querySelector(){return this}, isConnected:false
  })
  globalThis.document = {...node(), createElement:node}
  globalThis.localStorage = {getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}
  globalThis.requestAnimationFrame = () => 1
  globalThis.cancelAnimationFrame = () => {}
  const root = {...node(),addEventListener:(k,fn)=>listeners.set(k,fn),removeEventListener:(k,fn)=>{if(listeners.get(k)===fn)listeners.delete(k)}}
  try {
    const destroy = mountLyrics(root,{key:'test',getTime:()=>0,seek(){}})
    listeners.get('sonarate-lyrics')({detail:'Local text'})
    assert.equal(JSON.parse(storage.get('sonarate.lyrics.test')).source,'Local text')
    destroy()
    assert.equal(listeners.size,0)
  } finally {
    for (const [k,v] of Object.entries(old)) if (v === undefined) delete globalThis[k]; else globalThis[k] = v
  }
})

test('retiming preserves enhanced words and secondary voices on export', () => {
  const line = parseLyrics('[00:01]<00:01>One <00:01.5>two<00:02>\n[00:01]{translation}Other\n[00:01.2]{bg}Echo').lines[0]
  const p = parseLyrics(exportTimedLines([{...line,originalTime:1,time:3}])).lines[0]
  assert.equal(p.time,3)
  assert.equal(p.words[1].time,3.5)
  assert.equal(p.end,4)
  assert.equal(p.bg[0].time,3.2)
  assert.equal(p.translation[0].text,'Other')
})
