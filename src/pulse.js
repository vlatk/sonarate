const BARS = 110
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n))

// RMS across channels in each time bucket, with bounded sampling work.
export function waveformEnvelope(buffer) {
  const count = buffer.length
  if (!count || !buffer.numberOfChannels) return Array(BARS).fill(0)
  const channels = Array.from({length: buffer.numberOfChannels}, (_, i) => buffer.getChannelData(i))
  const levels = Array.from({length: BARS}, (_, i) => {
    const start = Math.floor(i * count / BARS)
    const end = Math.floor((i + 1) * count / BARS)
    const stride = Math.max(1, Math.floor((end - start) / 2048))
    let sum = 0, samples = 0
    for (let j = start; j < end; j += stride) {
      for (const channel of channels) {
        sum += channel[j] ** 2
        samples++
      }
    }
    return samples ? Math.sqrt(sum / samples) : 0
  })
  const peak = Math.max(...levels)
  return levels.map(v => peak ? Math.pow(v / peak, .65) : 0)
}

// Compare short-term bass energy with a slowly moving baseline.
export function bassPeak(energy, baseline, previous, elapsed) {
  const next = baseline + (energy - baseline) * (1 - Math.exp(-Math.max(0, elapsed) / .65))
  const strength = clamp((energy - Math.max(.035, baseline * 1.28, previous * 1.08)) * 4, 0, 1)
  return {baseline: next, strength}
}

export function createPulse(audio) {
  let context, source, analyser, bins, frame = 0, last = 0, previous = 0, baseline = 0
  let lastBeat = -Infinity, ring = null, envelope = null, generation = 0
  const waves = new Set()
  let painted = []
  function clearWave() {
    for (const [bar, height] of painted) bar.style.height = height
    painted = []
  }

  function currentRing() {
    return typeof document === 'undefined' ? null : document.querySelector('.ring')
  }
  function clearRing() {
    for (const wave of waves) wave.remove()
    waves.clear()
    if (ring) ring.style.removeProperty('--pulse-scale')
    ring = null
  }
  function emit(strength = 1) {
    const target = currentRing()
    if (!target) return
    if (ring !== target) { clearRing(); ring = target }
    if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const wave = document.createElement('span')
    wave.className = 'pulse-ripple'
    wave.setAttribute('aria-hidden', 'true')
    wave.style.setProperty('--pulse-strength', String(clamp(strength, .2, 1)))
    ring.appendChild(wave)
    waves.add(wave)
    const remove = () => { wave.remove(); waves.delete(wave) }
    wave.addEventListener('animationend', remove, {once: true})
    // Also release nodes when the stylesheet is absent or animations are disabled.
    setTimeout(remove, 1200)
  }
  function stop() {
    if (frame) cancelAnimationFrame(frame)
    frame = 0
    last = 0
    previous = baseline = 0
    lastBeat = -Infinity
    clearRing()
  }
  function tick(now) {
    frame = 0
    if (audio.paused || audio.ended || !analyser) { stop(); return }
    analyser.getByteFrequencyData(bins)
    const hz = context.sampleRate / analyser.fftSize
    const low = Math.max(1, Math.floor(35 / hz))
    const high = Math.min(bins.length - 1, Math.ceil(160 / hz))
    let sum = 0
    for (let i = low; i <= high; i++) sum += (bins[i] / 255) ** 2
    const energy = Math.sqrt(sum / Math.max(1, high - low + 1))
    const elapsed = last ? Math.min((now - last) / 1000, .1) : 0
    const peak = bassPeak(energy, baseline, previous, elapsed)
    baseline = peak.baseline
    previous = energy
    last = now
    if (peak.strength > .12 && now - lastBeat > 180) {
      emit(peak.strength)
      lastBeat = now
    }
    const target = currentRing()
    if (target !== ring) { clearRing(); ring = target }
    if (ring && !(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches)) {
      ring.style.setProperty('--pulse-scale', String(1 + energy * .025))
    }
    paint(audio.duration ? audio.currentTime / audio.duration : 0)
    frame = requestAnimationFrame(tick)
  }
  function start() {
    if (!frame && analyser && !audio.paused && !audio.ended) frame = requestAnimationFrame(tick)
  }
  function activate() {
    try {
      const AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext
      if (!AudioContextClass) return
      if (!context) context = new AudioContextClass()
      if (!source) {
        // Once attached, always retain a path to the speakers.
        source = context.createMediaElementSource(audio)
        source.connect(context.destination)
      }
      if (!analyser) {
        const node = context.createAnalyser()
        node.fftSize = 2048
        node.smoothingTimeConstant = .55
        source.connect(node)
        analyser = node
        bins = new Uint8Array(node.frequencyBinCount)
      }
      if (context.state === 'suspended') {
        Promise.resolve(context.resume()).then(start).catch(() => {})
      }
      start()
    } catch { /* Playback remains available without analysis. */ }
  }
  audio.addEventListener('play', start)
  audio.addEventListener('pause', stop)
  audio.addEventListener('ended', stop)

  function paint(progress) {
    if (typeof document === 'undefined') return
    const bars = document.querySelectorAll('#wave i')
    if (!envelope) return
    if (painted.length === bars.length && painted.every(([bar], i) => bar === bars[i])) return
    clearWave()
    bars.forEach((bar, i) => {
      if (i < BARS) {
        painted.push([bar, bar.style.height])
        bar.style.height = (8 + 88 * envelope[i]).toFixed(2) + '%'
      }
    })
    // The host owns the lit state and seek position.
  }
  async function measure(file) {
    const id = ++generation
    envelope = null
    clearWave()
    if (!file || file.size > 32 * 1024 * 1024 ||
        (Number.isFinite(audio.duration) && audio.duration > 1800)) return
    try {
      const Offline = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext
      if (!Offline) return
      // Decode separately from the playback graph. Limit input size and discard PCM
      // immediately after reducing it to 110 values.
      const decoder = new Offline(1, 1, 11025)
      const bytes = await file.arrayBuffer()
      if (id !== generation) return
      const buffer = await decoder.decodeAudioData(bytes)
      if (id !== generation) return
      envelope = waveformEnvelope(buffer)
      paint()
    } catch { /* Keep the existing fallback waveform. */ }
  }
  function reset() {
    generation++
    envelope = null
    clearWave()
    stop()
  }
  return {activate, reset, measure, paint, tap: () => emit(1)}
}
