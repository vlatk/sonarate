import {fromTTML} from './ttml.js'
const stamp = /(\d{1,3}):(\d{2})(?:[.:,](\d{1,3}))?/g;
const seconds = m => Number(m[1]) * 60 + Number(m[2]) + Number((m[3] || '').padEnd(3, '0')) / 1000;

export function parseLyrics(source) {
  const offset = Number(source.match(/\[offset:([+-]?\d+)\]/i)?.[1] || 0) / 1000;
  const lines = [];
  for (const row of source.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const tags = [...row.matchAll(new RegExp('\\[' + stamp.source + '\\]', 'g'))];
    if (!tags.length) continue;
    const body = row.slice(tags.at(-1).index + tags.at(-1)[0].length);
    const wordTags = [...body.matchAll(new RegExp('<' + stamp.source + '>', 'g'))];
    const label = body.replace(new RegExp('<' + stamp.source + '>', 'g'), '').trim();
    for (const tag of tags) {
      const time = Math.max(0, seconds(tag) + offset);
      const words = [];
      let end;
      if (tags.length === 1 && wordTags.length) {
        const intro = body.slice(0, wordTags[0].index);
        if (intro.trim()) words.push({time, text: intro});
        wordTags.forEach((w, i) => {
          const part = body.slice(w.index + w[0].length, wordTags[i + 1]?.index);
          const t = Math.max(0, seconds(w) + offset);
          if (part.trim()){ words.push({time: t, text: part});end=undefined }
          else if (words.length) end = t;
        });
      }
      lines.push({time, text: label, words, end});
    }
  }
  if (lines.length) return {timed: true, lines: lines.sort((a,b) => a.time-b.time)};
  return {timed: false, lines: source.trim().split(/\r?\n/).map(text => ({text, words: []}))};
}

function indexAt(lines, time) {
  let lo = 0, hi = lines.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (lines[mid].time <= time) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

export function mountLyrics(root, {lang = 'en', key, getTime, seek}) {
  const ru = lang === 'ru';
  const t = (en, russian) => ru ? russian : en;
  const storageKey = 'sonarate.lyrics.' + String(key);
  let saved = {source: '', offset: 0};
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) || 'null');
    if (value && typeof value.source === 'string') saved = {
      source: value.source, offset: Number.isFinite(value.offset) ? value.offset : 0
    };
  } catch {}
  let parsed = saved.source.trim() ? parseLyrics(saved.source) : null;
  let active = -2, wordIndex = -2, frame = 0, expanded = false, disposed = false;
  const host = document.createElement('section');
  host.className = 'sr-lyrics';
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
      <div class="sr-lyrics-count" aria-live="off"></div>
    </div>
    <footer class="sr-lyrics-foot"><span class="sr-lyrics-status"></span>
      <label class="sr-lyrics-offset"><span></span><input type="number" step="0.1" aria-label="Lyrics offset in seconds"><span>s</span></label>
    </footer>
    <div class="sr-lyrics-editor" hidden>
      <div class="sr-lyrics-editor-card" role="dialog" aria-modal="true">
        <strong></strong><textarea spellcheck="false"></textarea>
        <div class="sr-lyrics-editor-actions"><button type="button" data-action="cancel"></button>
        <button type="button" data-action="save" class="sr-lyrics-primary"></button></div>
      </div>
    </div>
    <input type="file" accept=".lrc,.txt,.ttml,.xml,text/plain" hidden>`;
  root.append(host);
  const q = s => host.querySelector(s);
  const all = s => [...host.querySelectorAll(s)];
  const labels = {
    import: t('Import', 'Импорт'), edit: t('Paste / edit', 'Вставить / изменить'),
    expand: t('Fullscreen', 'На весь экран'), cancel: t('Cancel', 'Отмена'), save: t('Save locally', 'Сохранить локально')
  };
  all('[data-action]').forEach(b => {
    const action = b.dataset.action;
    b.textContent = action === 'expand' ? '⛶' : labels[action];
    if (action === 'expand') { b.title = labels.expand; b.setAttribute('aria-label', labels.expand); }
  });
  q('.sr-lyrics-title strong').textContent = t('Lyrics', 'Текст песни');
  q('.sr-lyrics-empty strong').textContent = t('No lyrics yet', 'Текста пока нет');
  q('.sr-lyrics-empty p').textContent = t('Import an LRC, TTML or TXT file, or paste your own lyrics. Stored on this device only.', 'Импортируйте LRC, TTML или TXT либо вставьте свой текст. Он хранится только на этом устройстве.');
  q('.sr-lyrics-editor-card strong').textContent = t('Edit lyrics', 'Редактировать текст');
  q('textarea').setAttribute('aria-label', t('Lyrics text', 'Текст песни'));
  q('.sr-lyrics-offset span').textContent = t('Offset', 'Сдвиг');
  const list = q('.sr-lyrics-list'), stage = q('.sr-lyrics-stage');
  const editor = q('.sr-lyrics-editor'), file = q('input[type=file]'), offset = q('input[type=number]');
  let rows = [];
  function persist() {
    try { localStorage.setItem(storageKey, JSON.stringify(saved)); return true; }
    catch { q('.sr-lyrics-status').textContent = t('Local storage unavailable', 'Локальное хранилище недоступно'); return false; }
  }
  function render() {
    active = -2; wordIndex = -2;
    list.replaceChildren();
    rows = [];
    q('.sr-lyrics-empty').hidden = !!parsed;
    q('.sr-lyrics-window').hidden = !parsed;
    q('.sr-lyrics-window').classList.toggle('is-plain', !!parsed && !parsed.timed);
    q('.sr-lyrics-foot').hidden = !parsed;
    q('.sr-lyrics-count').textContent = '';
    if (!parsed) return;
    offset.value = String(saved.offset);
    q('.sr-lyrics-offset').hidden = !parsed.timed;
    q('.sr-lyrics-status').textContent = parsed.timed ? t('Synced lyrics', 'Синхронный текст') : t('Plain text', 'Обычный текст');
    parsed.lines.forEach(line => {
      const row = document.createElement(parsed.timed ? 'button' : 'div');
      row.className = 'sr-lyrics-line';
      row.dir = 'auto';
      if (parsed.timed) {
        row.type = 'button';
        row.addEventListener('click', () => seek(Math.max(0, line.time - saved.offset)));
      }
      if (line.words.length) {
        line.words.forEach(w => {
          const span = document.createElement('span');
          span.className = 'sr-lyrics-word';
          span.textContent = w.text;
          row.append(span);
        });
      } else row.textContent = line.text;
      list.append(row);
      rows.push(row);
    });
    tick();
  }
  function center(i) {
    if (i < 0 || !rows[i]) { list.style.transform = 'translateY(0px)'; return; }
    const row = rows[i];
    list.style.transform = 'translateY(' + (stage.clientHeight / 2 - row.offsetTop - row.offsetHeight / 2) + 'px)';
  }
  function tick() {
    if (!parsed?.timed) return;
    const time = Number(getTime()) + saved.offset;
    const i = indexAt(parsed.lines, time);
    if (i !== active) {
      rows[active]?.classList.remove('is-active');
      rows[i]?.classList.add('is-active');
      active = i; wordIndex = -2;
      center(i);
    }
    const line = parsed.lines[i];
    const wi = line?.words.length ? indexAt(line.words, time) : -1;
    if (line?.words.length && rows[i]) {
      [...rows[i].children].forEach((el, n) => {
        if (wi !== wordIndex) {
          el.classList.toggle('is-sung', n < wi);
          el.classList.toggle('is-current', n === wi);
        }
        if (n === wi) {
          const start = line.words[n].time;
          const end = line.words[n+1]?.time ?? line.end ?? parsed.lines[i+1]?.time ?? start + 1;
          const progress = Math.max(0, Math.min(1, (time-start) / Math.max(.03, end-start)));
          el.style.setProperty('--sr-fill', (progress * 100) + '%');
        }
      });
      wordIndex = wi;
    }
    const next = parsed.lines[i+1]?.time;
    const remaining = next - time;
    const gap = i < 0 || (line && next - (line.end ?? line.words.at(-1)?.time ?? line.time) >= 4 &&
      time >= (line.end ?? (line.words.at(-1)?.time ?? line.time) + 1));
    const count = gap && remaining > 0 && remaining <= 3 ? String(Math.ceil(remaining)) : '';
    if (q('.sr-lyrics-count').textContent !== count) q('.sr-lyrics-count').textContent = count;
  }
  function loop() {
    if (disposed) return;
    if (host.isConnected && host.getClientRects().length) tick();
    frame = requestAnimationFrame(loop);
  }
  function closeEditor() { editor.hidden = true; q('[data-action=edit]').focus(); }
  function openEditor() {
    q('textarea').value = saved.source;
    editor.hidden = false;
    q('textarea').focus();
  }
  function apply(source) {
    saved.source = source;
    parsed = source.trim() ? parseLyrics(source) : null;
    render();
    persist();
  }
  function expand(value) {
    expanded = value;
    host.classList.toggle('is-expanded', value);
    const b = q('[data-action=expand]');
    b.title = value ? t('Exit fullscreen', 'Выйти из полноэкранного режима') : labels.expand;
    b.setAttribute('aria-label', b.title);
    if (parsed?.timed) center(active);
  }
  function click(event) {
    const button = event.target.closest('button[data-action]');
    if (!button || !host.contains(button)) return;
    switch (button.dataset.action) {
      case 'import': file.click(); break;
      case 'edit': openEditor(); break;
      case 'cancel': closeEditor(); break;
      case 'save': apply(q('textarea').value); closeEditor(); break;
      case 'expand': expand(!expanded); break;
    }
  }
  function onKey(event) {
    if (event.key === 'Escape') {
      if (!editor.hidden) { event.stopPropagation(); closeEditor(); }
      else if (expanded) expand(false);
    }
  }
  file.addEventListener('change', async () => {
    const chosen = file.files[0];
    file.value = '';
    if (!chosen) return;
    try {
      const source = await chosen.text();
      if(source.length>400000)throw Error('size')
      if (!disposed) apply(/\.(ttml|xml)$/i.test(chosen.name)?fromTTML(source):source);
    } catch { if (!disposed) alert(t('Could not read lyrics. Check format and timestamps.', 'Не удалось прочитать текст. Проверьте формат и таймкоды.')); }
  });
  offset.addEventListener('change', () => {
    const value = Number(offset.value);
    saved.offset = Number.isFinite(value) ? value : 0;
    persist();
    tick();
  });
  host.addEventListener('click', click);
  document.addEventListener('keydown', onKey);
  const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => {
    if (parsed?.timed) center(active);
  }) : null;
  observer?.observe(stage);
  render();
  frame = requestAnimationFrame(loop);
  return () => {
    disposed = true;
    cancelAnimationFrame(frame);
    observer?.disconnect();
    document.removeEventListener('keydown', onKey);
    host.removeEventListener('click', click);
    host.remove();
  };
}
