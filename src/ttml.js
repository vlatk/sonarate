// Convert local TTML to an editable, self-contained enhanced LRC representation.
export function fromTTML(text) {
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw Error('TTML');
  const xml = new DOMParser().parseFromString(text, 'application/xml');
  if (xml.documentElement.localName !== 'tt' || xml.querySelector('parsererror')) throw Error('TTML');
  function ms(value) {
    if (!value || !/^(?:\d+:){0,2}\d+(?:\.\d+)?(?:ms|s)?$/.test(value)) return null;
    return Math.round(value.replace(/m?s$/, '').split(':').reduce((n, x) => n * 60 + Number(x), 0) * (value.endsWith('ms') ? 1 : 1000));
  }
  function fmt(n) {
    return Math.floor(n / 60000) + ':' + String(Math.floor(n % 60000 / 1000)).padStart(2, '0') + '.' + String(n % 1000).padStart(3, '0');
  }
  function role(node) {
    const value = [...(node.attributes || [])].find(a => a.localName === 'role')?.value || '';
    return /(?:^|\s)x-(?:translation|roman)/i.test(value) ? 'translation' :
      /(?:^|\s)x-bg/i.test(value) ? 'bg' : '';
  }
  const lines = [];
  for (const p of xml.getElementsByTagNameNS('*', 'p')) {
    const parts = new Map();
    function visit(node, inheritedRole = '', inheritedTime = null) {
      if (node.nodeType === 3) {
        const value = node.textContent.replace(/\s+/g, ' ').replace(/[<>\[\]]/g, '');
        let part = parts.get(inheritedRole);
        if (!part && !value.trim()) return;
        if (!part) parts.set(inheritedRole, part = {start: inheritedTime, body: ''});
        part.body += value;
        return;
      }
      if (node.nodeType !== 1) return;
      const nextRole = role(node) || inheritedRole;
      const begin = ms(node.getAttribute('begin'));
      const time = begin ?? inheritedTime;
      let part = parts.get(nextRole);
      const timed = node !== p && begin !== null && nextRole !== 'translation';
      if (timed) {
        if (!part) parts.set(nextRole, part = {start: time, body: ''});
        part.body += '<' + fmt(time) + '>';
      }
      for (const child of node.childNodes) visit(child, nextRole, time);
      const end = ms(node.getAttribute('end'));
      part = parts.get(nextRole);
      if (timed && end !== null && end > time && part) part.body += '<' + fmt(end) + '>';
    }
    visit(p);
    for (const [kind, part] of parts) {
      const start = kind === 'bg' ? part.start : (ms(p.getAttribute('begin')) ?? part.start);
      if (start === null || !part.body.trim()) continue;
      lines.push('[' + fmt(start) + ']' + (kind ? '{' + kind + '}' : '') + part.body.trim());
    }
  }
  if (!lines.length) throw Error('TTML');
  return lines.join('\n');
}
