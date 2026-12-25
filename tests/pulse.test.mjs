import test from 'node:test'
import assert from 'node:assert/strict'
import {waveformEnvelope, bassPeak} from '../src/pulse.js'

test('envelope has 110 finite bars and follows channel energy', () => {
  const left = new Float32Array(1100)
  const right = new Float32Array(1100)
  right.fill(.5, 550)
  const bars = waveformEnvelope({
    length: 1100, numberOfChannels: 2,
    getChannelData: i => [left, right][i]
  })
  assert.equal(bars.length, 110)
  assert.ok(bars.slice(0, 55).every(v => v === 0))
  assert.ok(bars.slice(55).every(v => v === 1))
})

test('silent and empty buffers remain finite', () => {
  assert.deepEqual(waveformEnvelope({length: 0, numberOfChannels: 0}), Array(110).fill(0))
  const bars = waveformEnvelope({
    length: 10, numberOfChannels: 1, getChannelData: () => new Float32Array(10)
  })
  assert.ok(bars.every(v => v === 0))
})

test('bass transients rise above an adapting baseline', () => {
  const hit = bassPeak(.7, .1, .1, .016)
  assert.ok(hit.strength > 0 && hit.baseline > .1)
  assert.equal(bassPeak(.7, .7, .7, .016).strength, 0)
  assert.equal(bassPeak(0, .1, .1, .016).strength, 0)
})
