import {fromTTML} from './ttml.js'

const stamp = /(\d{1,3}):(\d{2})(?:[.:,](\d{1,3}))?/g
const seconds = m => Number(m[1]) * 60 + Number(m[2]) + Number((m[3] || '').padEnd(3, '0')) / 1000
const bracket = () => new RegExp('\\[' + stamp.source + '\\]', 'g')
const angle = () => new RegExp('<' + stamp.source + '>', 'g')

// Secondary lines can be explicitly marked {bg} or {translation}. Unmarked
// lines sharing a timestamp are treated as translations of the first line.
export function parseLyrics(source) {
  const offset = Number(source.match(/\[offset:([+-]?\d+)\]/i)?.[1] || 0) / 1000
  const lines = []
  for (const row of source.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const tags = [...row.matchAll(bracket())]
    if (!tags.length) continue
    let body = row.slice(tags.at(-1).index + tags.at(-1)[0].length)
    const role = body.match(/^\{(bg|translation)\}/i)?.[1].toLowerCase() || ''
    if (role) body = body.replace(/^\{(?:bg|translation)\}/i, '')
    const wordTags = [...body.matchAll(angle())]
    const label = body.replace(angle(), '').trim()
    for (const tag of tags) {
      const time = Math.max(0, seconds(tag) + offset)
      const words = []
      let end
      if (tags.length === 1 && wordTags.length) {
        const intro = body.slice(0, wordTags[0].index)
        if (intro.trim()) words.push({time, text: intro})
        wordTags.forEach((w, i) => {
          const part = body.slice(w.index + w[0].length, wordTags[i + 1]?.index)
          const t = Math.max(0, seconds(w) + offset)
          if (part.trim()) {
            if (/^\s/.test(part) && words.length && !/\s$/.test(words.at(-1).text)) words.at(-1).text += ' '
            words.push({time: t, text: part.trimStart()})
            end = undefined
          } else if (words.length) {
            end = t
            words.at(-1).end = t
          }
        })
      }
      words.sort((a,b) => a.time - b.time)
      lines.push({time, text: label, words, end, role})
    }
  }
  if (!lines.length) return {timed: false, lines: source.trim() ? source.trim().split(/\r?\n/).map(text => ({text, words: []})) : []}
  lines.sort((a,b) => a.time - b.time)
  const grouped = []
  const secondary = []
  for (const line of lines) {
    const previous = grouped.at(-1)
    if (line.role) { secondary.push(line); continue }
    if (previous?.time === line.time) {
      ;(previous.translation ??= []).push(line)
    } else grouped.push(line)
  }
  for (const line of secondary) {
    const index = indexAt(grouped, line.time)
    const lead = grouped[index]
    const next = grouped[index + 1]
    if (lead && (lead.time === line.time || (next && line.time < next.time) ||
        (lead.end !== undefined && line.time < lead.end) ||
        line.time - lead.time < 6)) {
      ;(lead[line.role] ??= []).push(line)
    } else {
      const standalone = {...line, role: ''}
      grouped.splice(index + 1, 0, standalone)
    }
  }
  return {timed: true, lines: grouped}
}

export function formatTimestamp(time) {
  const ms = Math.max(0, Math.round(Number(time) * 1000) || 0)
  return String(Math.floor(ms / 60000)).padStart(2, '0') + ':' +
    String(Math.floor(ms % 60000 / 1000)).padStart(2, '0') + '.' + String(ms % 1000).padStart(3, '0')
}

export function exportTimedLines(lines) {
  const format = (line, time, role = '', shift = 0) => {
    let body = line.text.replace(/[\r\n]/g, ' ')
    if (line.words?.length) {
      body = line.words.map(word => '<' + formatTimestamp(word.time + shift) + '>' + word.text +
        (Number.isFinite(word.end) ? '<' + formatTimestamp(word.end + shift) + '>' : '')).join('')
    }
    return '[' + formatTimestamp(time) + ']' + (role ? '{' + role + '}' : '') + body
  }
  return lines.filter(line => Number.isFinite(line.time)).flatMap(line => {
    const shift = Number.isFinite(line.originalTime) ? line.time - line.originalTime : 0
    const result = [format(line, line.time, '', shift)]
    for (const kind of ['bg', 'translation']) for (const part of line[kind] || []) {
      result.push(format(part, part.time + shift, kind, shift))
    }
    return result
  }).join('\n')
}

function indexAt(lines, time) {
  let lo = 0, hi = lines.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (lines[mid].time <= time) lo = mid + 1
    else hi = mid
  }
  return lo - 1
}

export function mountLyrics(root, {lang = 'en', key, getTime, seek, togglePlayback, isPlaying}) {
  const t = (en, ru) => lang === 'ru' ? ru : en
  const storageKey = 'sonarate.lyrics.' + String(key)
  let saved = {source: '', offset: 0}
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) || 'null')
    if (value && typeof value.source === 'string') saved = {
      source: value.source, offset: Number.isFinite(value.offset) ? value.offset : 0
    }
  } catch {}
  let parsed = saved.source.trim() ? parseLyrics(saved.source) : null
  let active = -2, wordIndex = -2, frame = 0, expanded = false, disposed = false
  let rows = [], syncLines = [], syncIndex = 0, previousFocus = null
  const host = document.createElement('section')
  host.className = 'sr-lyrics'
  host.innerHTML = `
    <header class="sr-lyrics-head">
      <div class="sr-lyrics-title"><span class="sr-lyrics-mark" aria-hidden="true">♫</span><strong></strong></div>
      <div class="sr-lyrics-tools">
        <button type="button" data-action="import"></button>
        <button type="button" data-action="edit"></button>
        <button type="button" data-action="expand" class="sr-lyrics-expand"></button>
      </div>
    </header>
    <div class="sr-lyrics-stage">
      <div class="sr-lyrics-empty"><div class="sr-lyrics-note" aria-hidden="true">♫</div>
        <strong></strong><p></p><div class="sr-lyrics-empty-actions">
        <button type="button" data-action="import" class="sr-lyrics-primary"></button>
        <button type="button" data-action="edit"></button></div>
      </div>
      <div class="sr-lyrics-window"><div class="sr-lyrics-list"></div></div>
      <div class="sr-lyrics-count" aria-hidden="true"></div>
    </div>
    <footer class="sr-lyrics-foot"><span class="sr-lyrics-status"></span>
      <label class="sr-lyrics-offset"><span></span><input type="number" step="0.1"><span>s</span></label>
    </footer>
    <div class="sr-lyrics-editor" hidden>
      <div class="sr-lyrics-editor-card" role="dialog" aria-modal="true">
        <strong class="sr-editor-title"></strong>
        <textarea spellcheck="false"></textarea>
        <div class="sr-sync-panel" hidden>
          <p class="sr-sync-help"></p>
          <div class="sr-sync-controls">
            <button type="button" data-action="play"></button>
            <button type="button" data-action="tap" class="sr-lyrics-primary"></button>
            <button type="button" data-action="undo"></button>
          </div>
          <div class="sr-sync-rows"></div>
        </div>
        <div class="sr-lyrics-editor-actions">
          <button type="button" data-action="sync"></button>
          <button type="button" data-action="export"></button>
          <button type="button" data-action="cancel"></button>
          <button type="button" data-action="save" class="sr-lyrics-primary"></button>
        </div>
      </div>
    </div>
    <input type="file" accept=".lrc,.txt,.ttml,.xml,text/plain" hidden>`
  root.append(host)
  const q = s => host.querySelector(s)
  const all = s => [...host.querySelectorAll(s)]
  const labels = {
    import: t('Import', 'Импорт'), edit: t('Paste / edit', 'Вставить / изменить'),
    expand: t('Fullscreen', 'На весь экран'), cancel: t('Cancel', 'Отмена'), save: t('Save locally', 'Сохранить локально'),
    sync: t('Time lines', 'Расставить время'), play: t('Play / pause', 'Старт / пауза'),
    tap: t('Mark current line', 'Отметить строку'), undo: t('Undo mark', 'Отменить отметку'),
    export: t('Export LRC', 'Экспорт LRC')
  }
  all('[data-action]').forEach(b => {
    const action = b.dataset.action
    b.textContent = action === 'expand' ? '⛶' : labels[action]
    if (action === 'expand') { b.title = labels.expand; b.setAttribute('aria-label', labels.expand) }
  })
  q('.sr-lyrics-title strong').textContent = t('Lyrics', 'Текст песни')
  q('.sr-lyrics-empty strong').textContent = t('No lyrics yet', 'Текста пока нет')
  q('.sr-lyrics-empty p').textContent = t('Import a local LRC, TTML or TXT file, or paste your own lyrics.', 'Импортируйте LRC, TTML, TXT или вставьте свой текст.')
  q('.sr-editor-title').textContent = t('Edit lyrics', 'Редактировать текст')
  q('.sr-lyrics-editor-card').setAttribute('aria-label', t('Edit lyrics', 'Редактировать текст'))
  q('textarea').setAttribute('aria-label', t('Lyrics text', 'Текст песни'))
  q('.sr-sync-help').textContent = t('Play the track and mark each line as it starts. Adjust times in seconds below.', 'Включите трек и отмечайте начало строк. Время в секундах можно изменить ниже.')
  q('.sr-lyrics-offset span').textContent = t('Offset', 'Сдвиг')
  const list = q('.sr-lyrics-list'), stage = q('.sr-lyrics-stage'), win = q('.sr-lyrics-window')
  const editor = q('.sr-lyrics-editor'), file = q('input[type=file]'), offset = q('input[type=number]')
  const textarea = q('textarea'), panel = q('.sr-sync-panel'), syncRows = q('.sr-sync-rows')
  offset.setAttribute('aria-label', t('Lyrics offset in seconds', 'Сдвиг текста в секундах'))

  function persist() {
    try { localStorage.setItem(storageKey, JSON.stringify(saved)); return true }
    catch { q('.sr-lyrics-status').textContent = t('Local storage unavailable', 'Локальное хранилище недоступно'); return false }
  }
  function addText(parent, line, className) {
    const el = document.createElement('span')
    el.className = className
    el.dir = 'auto'
    if (line.words?.length) {
      for (const word of line.words) {
        const span = document.createElement('span')
        span.className = 'sr-lyrics-word'
        span.textContent = word.text
        el.append(span)
      }
    } else el.textContent = line.text
    parent.append(el)
    return el
  }
  function render() {
    active = -2; wordIndex = -2
    list.replaceChildren(); rows = []
    q('.sr-lyrics-empty').hidden = !!parsed
    win.hidden = !parsed
    win.classList.toggle('is-plain', !!parsed && !parsed.timed)
    q('.sr-lyrics-foot').hidden = !parsed
    q('.sr-lyrics-count').textContent = ''
    list.style.transform = ''
    if (!parsed) return
    offset.value = String(saved.offset)
    q('.sr-lyrics-offset').hidden = !parsed.timed
    q('.sr-lyrics-status').textContent = parsed.timed ? t('Synced lyrics', 'Синхронный текст') : t('Plain text', 'Обычный текст')
    for (const line of parsed.lines) {
      const row = document.createElement(parsed.timed ? 'button' : 'div')
      row.className = 'sr-lyrics-line'
      row.dir = 'auto'
      if (parsed.timed) {
        row.type = 'button'
        row.addEventListener('click', () => seek(Math.max(0, line.time - saved.offset)))
      }
      const lead = addText(row, line, 'sr-lyrics-lead')
      const secondary = []
      for (const kind of ['bg', 'translation']) for (const part of line[kind] || []) {
        secondary.push({line: part, el: addText(row, part, 'sr-lyrics-secondary sr-lyrics-' + kind)})
      }
      list.append(row)
      rows.push({row, lead, secondary})
    }
    tick()
  }
  function center(i) {
    const row = rows[i]?.row
    list.style.transform = row ? 'translateY(' + (stage.clientHeight / 2 - row.offsetTop - row.offsetHeight / 2) + 'px)' : 'translateY(0px)'
  }
  function paintWords(el, line, time, limit) {
    if (!line.words?.length) return
    const wi = indexAt(line.words, time)
    ;[...el.children].forEach((span, n) => {
      span.classList.toggle('is-sung', n < wi)
      span.classList.toggle('is-current', n === wi)
      if (n !== wi) span.style.removeProperty('--sr-fill')
      if (n === wi) {
        const start = line.words[n].time
        const end = line.words[n].end ?? line.words[n + 1]?.time ?? line.end ?? limit ?? start + .9
        span.style.setProperty('--sr-fill', Math.max(0, Math.min(1, (time - start) / Math.max(.03, end - start))) * 100 + '%')
      }
    })
  }
  function tick() {
    if (!parsed?.timed) return
    const time = Number(getTime()) + saved.offset
    const i = indexAt(parsed.lines, time)
    const line = parsed.lines[i]
    const next = parsed.lines[i + 1]?.time
    const release = line?.end ?? (line?.words.length ? (line.words.at(-1).end ?? line.words.at(-1).time + 1.2) : (line?.time ?? 0) + 6)
    const gap = next !== undefined && next - release >= 3
    const visible = line?.text && (line.end === undefined || time < line.end) && (!gap || time < release)
    const current = visible ? i : -1
    if (current !== active) {
      rows[active]?.row.classList.remove('is-active')
      rows[active]?.row.removeAttribute('aria-current')
      rows[current]?.row.classList.add('is-active')
      rows[current]?.row.setAttribute('aria-current', 'true')
      active = current; wordIndex = -2
      if (current >= 0) {
        center(current)
        const lead = rows[current].lead
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches && lead.animate) {
          lead.getAnimations().forEach(a => a.cancel())
          lead.animate([{transform:'translateY(.32em)', opacity:.45}, {transform:'translateY(0)', opacity:1}],
            {duration:340, easing:'cubic-bezier(.22,.74,.27,1)'})
        }
      } else center(i + 1 < rows.length ? i + 1 : i)
    }
    if (current >= 0) {
      paintWords(rows[current].lead, line, time, next)
      for (const part of rows[current].secondary) paintWords(part.el, part.line, time, next)
    }
    const remaining = next - time
    const count = current < 0 && remaining > 0 && remaining <= 3 ? String(Math.ceil(remaining)) : ''
    if (q('.sr-lyrics-count').textContent !== count) q('.sr-lyrics-count').textContent = count
  }
  function loop() {
    if (disposed) return
    if (host.isConnected && host.getClientRects().length) tick()
    frame = requestAnimationFrame(loop)
  }
  function closeEditor() {
    editor.hidden = true
    previousFocus?.focus()
  }
  function openEditor() {
    previousFocus = document.activeElement
    textarea.value = saved.source
    q('.sr-sync-help').textContent = t('Play the track and mark each line as it starts. Adjust times in seconds below.', 'Включите трек и отмечайте начало строк. Время в секундах можно изменить ниже.')
    textarea.hidden = false; panel.hidden = true
    q('[data-action=sync]').textContent = labels.sync
    editor.hidden = false; textarea.focus()
  }
  function apply(source) {
    if (typeof source !== 'string' || disposed) return
    saved.source = source
    parsed = source.trim() ? parseLyrics(source) : null
    render(); persist()
  }
  function renderSync() {
    syncRows.replaceChildren()
    syncLines.forEach((line, i) => {
      const row = document.createElement('label')
      row.className = 'sr-sync-row'
      row.classList.toggle('is-current', i === syncIndex)
      const input = document.createElement('input')
      input.type = 'number'; input.min = '0'; input.step = '0.001'
      input.value = Number.isFinite(line.time) ? String(Math.round(line.time * 1000) / 1000) : ''
      input.setAttribute('aria-label', t('Start time in seconds', 'Начало в секундах') + ' ' + (i + 1))
      input.addEventListener('change', () => {
        line.time = input.value !== '' && Number(input.value) >= 0 ? Number(input.value) : null
      })
      const label = document.createElement('span')
      label.textContent = line.text
      row.append(input, label); syncRows.append(row)
    })
    syncRows.children[syncIndex]?.scrollIntoView({block:'nearest'})
  }
  function syncSource() {
    return exportTimedLines(syncLines)
  }
  function startSync() {
    if (!panel.hidden) {
      if (!validSync()) return
      textarea.value = syncSource()
      textarea.hidden = false; panel.hidden = true
      q('[data-action=sync]').textContent = labels.sync
      return
    }
    const p = parseLyrics(textarea.value)
    syncLines = p.lines.map(line => ({...line, originalTime:p.timed ? line.time : null, time:p.timed ? line.time : null}))
    syncIndex = Math.max(0, syncLines.findIndex(line => line.time === null))
    textarea.hidden = true; panel.hidden = false
    q('[data-action=sync]').textContent = t('Text view', 'Вид текста')
    renderSync()
  }
  function mark() {
    if (syncIndex >= syncLines.length) return
    syncLines[syncIndex].time = Math.max(0, Number(getTime()) + saved.offset)
    syncIndex++
    renderSync()
  }
  function validSync() {
    if (panel.hidden || syncLines.every(line => Number.isFinite(line.time))) return true
    q('.sr-sync-help').textContent = t('Mark or enter a time for every line before saving or exporting.', 'Укажите время каждой строки перед сохранением или экспортом.')
    return false
  }
  function exportFile() {
    if (!validSync()) return
    const content = panel.hidden ? textarea.value : syncSource()
    const url = URL.createObjectURL(new Blob([content], {type:'text/plain;charset=utf-8'}))
    const link = document.createElement('a')
    link.href = url; link.download = 'lyrics.lrc'; link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  function expand(value) {
    expanded = value
    host.classList.toggle('is-expanded', value)
    const b = q('[data-action=expand]')
    b.title = value ? t('Exit fullscreen', 'Выйти из полноэкранного режима') : labels.expand
    b.setAttribute('aria-label', b.title)
    b.setAttribute('aria-pressed', String(value))
    if (parsed?.timed) center(active)
  }
  function click(event) {
    const button = event.target.closest('button[data-action]')
    if (!button || !host.contains(button)) return
    switch (button.dataset.action) {
      case 'import': file.click(); break
      case 'edit': openEditor(); break
      case 'cancel': closeEditor(); break
      case 'save': if (validSync()) { apply(panel.hidden ? textarea.value : syncSource()); closeEditor() } break
      case 'expand': expand(!expanded); break
      case 'sync': startSync(); break
      case 'tap': mark(); break
      case 'undo':
        if (syncIndex > 0) { syncIndex--; syncLines[syncIndex].time = null; renderSync() }
        break
      case 'play':
        if (togglePlayback) togglePlayback()
        else document.querySelector('.play')?.click()
        break
      case 'export': exportFile(); break
    }
  }
  function editorKey(event) {
    // Keep player shortcuts from firing while interacting with the editor.
    if (!editor.hidden && event.code === 'Space') event.stopPropagation()
  }
  function onKey(event) {
    if (event.key === 'Escape') {
      if (!editor.hidden) { event.stopPropagation(); closeEditor() }
      else if (expanded) expand(false)
    }
    if (!editor.hidden && !panel.hidden && event.code === 'Enter' && event.target === q('[data-action=tap]')) return
    if (!editor.hidden && event.key === 'Tab') {
      const focusable = all('.sr-lyrics-editor button, .sr-lyrics-editor textarea, .sr-lyrics-editor input').filter(el => el.getClientRects().length)
      if (event.shiftKey && document.activeElement === focusable[0]) { event.preventDefault(); focusable.at(-1)?.focus() }
      else if (!event.shiftKey && document.activeElement === focusable.at(-1)) { event.preventDefault(); focusable[0]?.focus() }
    }
  }
  function external(event) { apply(event.detail) }
  async function importFile() {
    const chosen = file.files[0]
    file.value = ''
    if (!chosen) return
    try {
      const source = await chosen.text()
      if (source.length > 400000) throw Error('size')
      if (!disposed) apply(/\.(ttml|xml)$/i.test(chosen.name) ? fromTTML(source) : source)
    } catch {
      if (!disposed) alert(t('Could not read lyrics. Check format and timestamps.', 'Не удалось прочитать текст. Проверьте формат и таймкоды.'))
    }
  }
  function changeOffset() {
    const value = Number(offset.value)
    saved.offset = Number.isFinite(value) ? value : 0
    persist(); tick()
  }
  file.addEventListener('change', importFile)
  offset.addEventListener('change', changeOffset)
  host.addEventListener('keydown', editorKey)
  host.addEventListener('click', click)
  root.addEventListener('sonarate-lyrics', external)
  document.addEventListener('keydown', onKey)
  const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => {
    if (parsed?.timed) center(active)
  }) : null
  observer?.observe(stage)
  render()
  frame = requestAnimationFrame(loop)
  return () => {
    disposed = true
    cancelAnimationFrame(frame); observer?.disconnect()
    root.removeEventListener('sonarate-lyrics', external)
    document.removeEventListener('keydown', onKey)
    host.removeEventListener('keydown', editorKey)
    host.removeEventListener('click', click)
    file.removeEventListener('change', importFile)
    offset.removeEventListener('change', changeOffset)
    host.remove()
  }
}
