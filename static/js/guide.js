// Teacher guide reader: renders teacher/*.md (served at teacher-docs/) so the guide works on a school LAN
// with no internet. Handles only the Markdown the guide uses: headings, paragraphs, lists, tables,
// indented code, rules, bold, inline code and links. No dependency, so it works offline.

import { PAGES } from './piki.js';
import { LEVELS } from './levels.js';

const DOCS = [
  ['README.md', 'เริ่มที่นี่'],
  ['command-card', 'การ์ดคำสั่ง'],
  ['guide.md', 'คู่มือครู'],
  ['curriculum-map.md', 'เทียบหลักสูตร'],
  ['lesson-plans.md', 'แผนการสอน'],
  ['classroom-flow.md', 'ลำดับในคาบ'],
  ['worksheets.md', 'ใบงาน'],
  ['exit-tickets.md', 'คำถามท้ายคาบ'],
  ['rubric.md', 'เกณฑ์ประเมิน'],
  ['accessibility.md', 'การเข้าถึง'],
];
const REPO = 'https://github.com/cjpsms/lamshell/blob/main/';
// Ready-made PDFs (made by scripts/make-pdf.mjs from this same page), offered as downloads on that doc.
const PDFS = {
  'worksheets.md': [['lamshell-worksheets.pdf', 'ดาวน์โหลดใบงาน (PDF)'], ['lamshell-worksheets-key.pdf', 'ดาวน์โหลดเฉลย (PDF)']],
};
const nav = document.getElementById('docs');
const view = document.getElementById('doc');

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function href(url) {
  if (/^https?:/.test(url)) return [url, true];
  const [file, frag] = url.split('#');
  if (DOCS.some(d => d[0] === file)) return ['#' + file + (frag ? '/' + frag : ''), false];
  // ../README.th.md and other repo files are not served here: send them to GitHub.
  return [REPO + file.replace(/^\.\.\//, ''), true];
}

function inline(text) {
  const codes = [];
  // Outside tables `\|` stays as written, as on GitHub; table cells are un-escaped by cells().
  let s = text.replace(/`([^`]+)`/g, (_, c) => { codes.push(c); return `\u0000${codes.length - 1}\u0000`; });
  s = esc(s);
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, url) => {
    const [h, ext] = href(url.replace(/&amp;/g, '&'));
    return `<a href="${esc(h)}"${ext ? ' target="_blank" rel="noopener"' : ''}>${label}</a>`;
  });
  s = s.replace(/(^|[\s(])(https?:\/\/[^\s)<]+)/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>');
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  // ____ in the worksheets is space to write in: draw it as a line about as long as the underscores were.
  s = s.replace(/_{4,}/g, m => `<span class="blank" style="--n:${m.length}"></span>`);
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${esc(codes[i])}</code>`);
}

// Split a table row on | that is neither inside `code` nor escaped as \|. In table cells only, `\|` is how
// Markdown writes a pipe; GitHub shows it as `|` (inside code too), and so must we.
function cells(line) {
  const out = []; let cur = '', code = false, prev = '';
  for (const ch of line.trim().replace(/^\||\|$/g, '')) {
    if (ch === '`') code = !code;
    if (ch === '|' && !code && prev !== '\\') { out.push(cur.trim()); cur = ''; } else cur += ch;
    prev = ch;
  }
  out.push(cur.trim());
  return out.map(c => c.replace(/\\\|/g, '|'));
}

function render(md) {
  const lines = md.replace(/\r/g, '').split('\n');
  const html = [];
  let i = 0;
  const isList = l => /^(\s*)([-*]|\d+\.)\s+/.test(l);
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    let m;
    if ((m = l.match(/^(#{1,4})\s+(.*)/))) {
      const n = m[1].length;
      html.push(`<h${n}>${inline(m[2])}</h${n}>`); i++; continue;
    }
    if (/^---+\s*$/.test(l)) { html.push('<hr>'); i++; continue; }
    if (/^ {4}/.test(l)) {
      const block = [];
      while (i < lines.length && (/^ {4}/.test(lines[i]) || (!lines[i].trim() && /^ {4}/.test(lines[i + 1] || '')))) {
        block.push(lines[i].slice(4)); i++;
      }
      html.push(`<pre><code>${esc(block.join('\n'))}</code></pre>`); continue;
    }
    if (/^\|/.test(l) && /^\|?\s*:?-{3,}/.test(lines[i + 1] || '')) {
      const head = cells(l); i += 2;
      const rows = [];
      while (i < lines.length && /^\|/.test(lines[i])) rows.push(cells(lines[i++]));
      html.push('<div class="tbl"><table><thead><tr>' + head.map(c => `<th>${inline(c)}</th>`).join('') +
        '</tr></thead><tbody>' + rows.map(r => '<tr>' + r.map(c => `<td>${inline(c)}</td>`).join('') + '</tr>').join('') +
        '</tbody></table></div>');
      continue;
    }
    if (isList(l)) {
      // One list level per indent; a non-list line indented under an item continues that item.
      const stack = [];
      while (i < lines.length && lines[i].trim() && (isList(lines[i]) || /^\s+\S/.test(lines[i]))) {
        const cur = lines[i];
        const lm = cur.match(/^(\s*)([-*]|\d+\.)\s+(.*)/);
        if (!lm) { html.push(' ' + inline(cur.trim())); i++; continue; }
        const ind = lm[1].length, tag = /\d/.test(lm[2]) ? 'ol' : 'ul';
        while (stack.length && ind < stack[stack.length - 1].ind) html.push(`</li></${stack.pop().tag}>`);
        const top = stack[stack.length - 1];
        if (!top || ind > top.ind) {
          const start = tag === 'ol' && lm[2] !== '1.' ? ` start="${parseInt(lm[2])}"` : '';
          html.push(`<${tag}${start}><li>`); stack.push({ ind, tag });
        } else html.push('</li><li>');
        html.push(inline(lm[3])); i++;
      }
      while (stack.length) html.push(`</li></${stack.pop().tag}>`);
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|---+\s*$|\||    )/.test(lines[i]) && !isList(lines[i])) {
      para.push(lines[i].trim()); i++;
    }
    html.push(`<p>${inline(para.join(' '))}</p>`);
  }
  return html.join('');
}

// One printable page built from the game's own encyclopedia (piki.js), so it changes when the game does.
function commandCard() {
  // Piki pages often open with the mistake ("cd muisc", find without 2>/dev/null); the card wants the working form.
  // Same test piki.js uses to colour error lines.
  const isErr = out => (out || '').split('\n').some(l => /^(bash|ls|cd|cat|mkdir|cp|mv|rm|find|grep|wc|xargs|sudo): |^(Sorry|Failed|Usage|Try) /.test(l));
  // A level's own answer (every step of LEVELS[].solution) never goes on the card, so the card is not a crib sheet.
  // Bracketed notes are not commands, "แล้ว" / "และ" separate steps only as words of their own, and quotes or `\ ` are
  // ignored when comparing (cat 'a b', cat "a b" and cat a\ b are the same answer).
  const norm = s => s.replace(/\\ /g, ' ').replace(/["']/g, '').replace(/\s+/g, ' ').trim();
  const answers = new Set(LEVELS.flatMap(l => String(l.solution || '').replace(/\([^)]*\)/g, ' ')
    .split(/\s*(?:→|&&|;)\s*|\s+(?:แล้ว|และ)\s+/)).map(norm).filter(Boolean));
  // First working example in page order: a terminal block with no error, or a table row that starts with the command.
  const example = p => {
    const blocks = (p.sections || []).flatMap(([, bs]) => bs);
    const ok = c => c && !answers.has(norm(c));
    for (const b of blocks) {
      if (b.code && !isErr(b.out) && ok(b.code)) return b.code;
      for (const [cell] of b.rows || []) if ((cell === p.title || cell?.startsWith(p.title + ' ')) && ok(cell)) return cell;
    }
    // The error page's example is an error on purpose; anything else with no usable example stays blank.
    const first = blocks.find(b => b.code && ok(b.code));
    return p.id === 'read-error' && first ? first.code : '';
  };
  const text = s => inline(String(s).replace(/\[\[[^|\]]+\|([^\]]+)\]\]|\[\[([^\]]+)\]\]/g, '$1$2'));
  return `<h1>การ์ดคำสั่ง</h1>
    <p>สร้างจากหน้า Piki ในเกม (<code>static/js/piki.js</code>) ตัดตัวอย่างที่ตรงกับเฉลยของด่านใดด่านหนึ่งออก
    นักเรียนจึงต้องปรับตัวอย่างให้เข้ากับภารกิจเอง พิมพ์แจกหรือติดข้างจอได้ หัวข้อที่ไม่มีตัวอย่างให้เปิดหน้า Piki ในเกม</p>
    <p>อ่าน error: <code>ชื่อโปรแกรมที่บ่น : สิ่งที่มันบ่นถึง : เหตุผล</code></p>
    <div class="tbl"><table class="card"><thead><tr><th>คำสั่ง / เรื่อง</th><th>ทำอะไร</th><th>ตัวอย่าง</th><th>พบครั้งแรก</th></tr></thead><tbody>` +
    PAGES.map(p => `<tr><td><strong>${esc(p.title)}</strong></td><td>${text(p.short)}</td>` +
      `<td>${example(p) ? `<code>${esc(example(p))}</code>` : ''}</td><td>ด่าน ${esc(p.at)}</td></tr>`).join('') +
    '</tbody></table></div>';
}

// Worksheets: one sheet per "## ใบงาน..." section, each with the same top band and name row, so a printout
// (or the downloadable PDF) looks like a handout. The teacher-only intro and the answer key are marked so
// they can be printed apart.
function sheetify(root) {
  const nodes = [...root.childNodes];
  root.textContent = '';
  let part = document.createElement('section');
  part.className = 'intro';
  for (const n of nodes) {
    if (n.nodeName === 'HR') { root.append(part); part = document.createElement('section'); continue; }
    part.append(n);
  }
  root.append(part);
  for (const s of root.querySelectorAll('section')) {
    const h = s.querySelector('h1, h2');
    if (!h || s.classList.contains('intro')) continue;
    if (h.tagName === 'H1') { s.className = 'key'; continue; }
    s.className = 'sheet';
    const band = document.createElement('div');
    band.className = 'band';
    // Sheets with error text to read get the 3-part reminder; the bridge sheet (reading commands) does not.
    // The pre/post test gets a plain band: a reading reminder there would give answers away.
    band.innerHTML = h.textContent.startsWith('แบบทดสอบ')
      ? '<span>ล่ามเชลล์ · แบบทดสอบ</span><span>ก่อนเรียน / หลังเรียน</span>'
      : s.querySelector('pre')
      ? '<span>ล่ามเชลล์ · ใบงานอ่าน error</span><span>อ่านให้ครบ 3 ส่วน: ใครบ่น / เรื่องอะไร / เพราะอะไร</span>'
      : '<span>ล่ามเชลล์ · ใบงานอ่านคำสั่ง</span><span>ข้อมูลไหลจากซ้ายไปขวา</span>';
    s.prepend(band);
    if (h.textContent.startsWith('แบบทดสอบ')) s.classList.add('test');   // choices side by side: one A4 page
    const old = h.nextElementSibling;
    if (old?.tagName === 'P' && old.textContent.startsWith('ชื่อ')) old.remove();
    h.insertAdjacentHTML('afterend', '<p class="who">ชื่อ <span class="blank" style="--n:30"></span> ห้อง <span class="blank" style="--n:8"></span> เลขที่ <span class="blank" style="--n:6"></span></p>');
    for (const p of s.querySelectorAll('p')) {
      const first = p.firstElementChild;
      if (first?.tagName === 'STRONG' && /^ข้อ \d+$/.test(first.textContent) && p.firstChild === first) p.classList.add('q');
      if (p.querySelector('.blank') && !p.textContent.trim()) {
        p.classList.add('lines');   // a whole answer: give two lines to write on
        p.append(p.querySelector('.blank').cloneNode());
      }
      else if (p.querySelector('.blank')) p.classList.add('fill');
    }
    // "ใครบ่น: ___ เรื่องอะไร: ___ เพราะอะไร: ___" -> one row per part, each line running to the margin,
    // because handwriting needs more room than the underscores suggest.
    for (const p of s.querySelectorAll('p.fill')) {
      const parts = [];
      let label = '';
      for (const n of p.childNodes) {
        if (n.nodeType === 3) label += n.textContent;
        else if (n.classList?.contains('blank')) { parts.push(label.trim()); label = ''; }
        else { parts.length = 0; break; }
      }
      if (parts.length < 2 || label.trim() || !parts.every(t => t.endsWith(':'))) continue;
      const grid = document.createElement('div');
      grid.className = 'parts';
      grid.innerHTML = parts.map(t => `<span>${esc(t)}</span><span class="blank"></span>`).join('');
      p.replaceWith(grid);
    }
    // A short prompt that ends in one blank ("คำสั่งที่น่าจะตั้งใจพิมพ์คือ ___"): run the line to the margin.
    // A long one ends in a full line below the question instead of a stub at the end of the wrap.
    for (const p of s.querySelectorAll('p.fill:not(.who)')) {
      if (!p.lastChild?.classList?.contains('blank')) continue;
      if (p.querySelectorAll('.blank').length === 1 && p.textContent.length < 60) p.classList.add('tail');
      else p.classList.add('tail-line');
    }
  }
}

function slug(t) { return t.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, ''); }

nav.innerHTML = DOCS.map(([f, t]) => `<a href="#${f}">${t}</a>`).join('');

async function show() {
  let hash = location.hash.slice(1) || 'README.md';
  try { hash = decodeURIComponent(hash); } catch { hash = 'README.md'; }   // e.g. "#%": open the start page
  const [file, frag] = hash.split('/');
  const doc = DOCS.find(d => d[0] === file) || DOCS[0];
  for (const a of nav.children) a.classList.toggle('on', a.getAttribute('href') === '#' + doc[0]);
  view.setAttribute('aria-busy', 'true');
  view.innerHTML = '<p class="muted">กำลังโหลด…</p>';
  try {
    if (doc[0] === 'command-card') view.innerHTML = commandCard();
    else {
      const r = await fetch('teacher-docs/' + doc[0]);
      if (!r.ok) throw new Error(r.status);
      view.innerHTML = render(await r.text());
    }
    view.className = 'doc';
    if (PDFS[doc[0]]) {
      view.classList.add('ws');
      sheetify(view);
      view.insertAdjacentHTML('afterbegin', `<p class="dl">${PDFS[doc[0]].map(([f, t], i) =>
        `<a class="btn${i ? '' : ' primary'}" href="pdf/${f}" download>${t}</a>`).join(' ')}</p>`);
    }
    for (const h of view.querySelectorAll('h1, h2, h3')) h.id = slug(h.textContent);
    document.title = `${doc[1]} · ล่ามเชลล์ คู่มือครู`;
    const target = frag && document.getElementById(slug(frag));
    if (target) target.scrollIntoView(); else window.scrollTo(0, 0);
  } catch (e) {
    view.innerHTML = `<p class="err">เปิดไฟล์ ${esc(doc[0])} ไม่ได้ (${esc(String(e.message))})</p>
      <p>ถ้าเปิดหน้านี้จากไฟล์ในเครื่องโดยตรง ให้เปิดผ่านเซิร์ฟเวอร์ของเกม (<code>./lamshell</code>) แทน
      หรืออ่านฉบับบน <a href="${REPO}teacher/${esc(doc[0])}" target="_blank" rel="noopener">GitHub</a></p>`;
  }
  view.removeAttribute('aria-busy');
}
document.getElementById('print').addEventListener('click', () => print());
addEventListener('hashchange', show);
show();
