import { sizeOf } from './vfs.js';
import { Shell } from './shell.js';
import { decode, contextTip } from './decoder.js';
import { interpret, aiStatus, hasThai, fromKedmanee } from './translate.js';
import { offlineInterpret } from './offline.js';
import { LEVELS, PHASES, STRICT, PHASE_ORDER, GUI, EG, phaseLabel, lamParts, markLamGone, tagLam } from './levels.js';
import { BLANK, maskCommand, skeleton, commandNames, tokens, unquote } from './mask.js';
import { isMuted, setMuted } from './voice.js';
import { worldFor, saveWorld, levelStart, forgetWorld, keptFiles, restoreKept } from './world.js';
import { logInput, clearJournal } from './journal.js';
import { playSub } from './subs.js';
import { session, key, signOut } from './account.js';
import { track } from './sync.js';
import { CHECKPOINTS, runQuiz } from './quiz.js';
import { PAGES as PIKI_PAGES, mountPiki, findPage } from './piki.js';
import { icon } from './icons.js';

// Static buttons in index.html mark where their icon goes with data-ic.
document.querySelectorAll('[data-ic]').forEach(el => { el.outerHTML = icon(el.dataset.ic); });

const WHO = {
  lam: ['น้องล่าม'], kru: ['ครูสมใจ'], root: ['พี่รูท'],
  lung: ['ลุงภารโรงเอก'], virus: ['ไวรัสมั่วซั่ว'], serv: ['ป้าเซิร์ฟ'],
};
const KNOWN = new Set(Object.keys(Shell.prototype.cmds));
const $ = s => document.querySelector(s);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------- progress (per player; signed-in players' saves also live on the server, see sync.js) ----------
const SAVE_KEY = key('lamshell.progress.v1');
let progress = { unlocked: 0, stars: {}, cards: [], seen: {} };
try { Object.assign(progress, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')); } catch {}
progress.seen ||= {};
progress.quiz ||= {};   // checkpoint -> { best, tries, passed }
// Progress used to be a bare level index, which shifts whenever levels are added. Phase 2 grew from 8 to 9
// levels (2-9 is new), so an old save that reached phase 3 moves one slot on. From now on the furthest level is
// also kept by id and wins over the index.
if (!progress.unlockedId && progress.unlocked >= 17) progress.unlocked += 1;
if (progress.unlockedId) {
  const i = LEVELS.findIndex(l => l.id === progress.unlockedId);
  if (i >= 0) progress.unlocked = i;
}
// The final level was called 5-7 before it became LAST.
if (progress.unlockedId === '5-7') progress.unlockedId = 'LAST';
if (progress.stars['5-7']) { progress.stars.LAST = progress.stars['5-7']; delete progress.stars['5-7']; }
if (progress.unlockedId === 'LAST') progress.unlocked = LEVELS.length - 1;
progress.unlockedId = LEVELS[Math.min(progress.unlocked, LEVELS.length - 1)].id;
// Commands the player has already met (name -> the level it first worked in). In phase 1 น้องล่าม stops running
// those for the player. A save from before this existed gets them from the levels it has finished.
if (!progress.used) {
  progress.used = {};
  for (const l of LEVELS.slice(0, progress.unlocked).filter(l => !l.tutorial))
    for (const t of tokens(l.solution)) if (KNOWN.has(t) && !progress.used[t]) progress.used[t] = l.id;
}
const save = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(progress)); } catch {} };

// ---------- terminal ----------
const lines = $('#lines');
const input = $('#cmd');
const term = $('#term');
const feed = $('#feed');     // everything the game says lives here, so `clear` in the terminal never loses it
let pending = null;      // { resolve, text, hidden } while a program asks for input
let busy = false;
const history = [];
let histPos = 0;

function scroll() { term.scrollTop = term.scrollHeight; }

function ansi(text) {
  let out = '', open = false;
  const parts = text.split(/\x1b\[([0-9;]*)m/);
  parts.forEach((p, i) => {
    if (i % 2 === 0) { out += esc(p); return; }
    if (open) { out += '</span>'; open = false; }
    const cls = { '1;34': 'a-blue', '1;31': 'a-red', '1;32': 'a-exe', '32': 'a-green', '90': 'a-gray' }[p];
    if (cls) { out += `<span class="${cls}">`; open = true; }
  });
  return out + (open ? '</span>' : '');
}

function add(html, cls = '') {
  const d = document.createElement('div');
  d.className = 'ln ' + cls;
  d.innerHTML = html;
  lines.appendChild(d);
  scroll();
  return d;
}

function note(html, cls = '') {
  const d = document.createElement('div');
  d.className = 'f ' + cls;
  d.innerHTML = html;
  feed.appendChild(d);
  feed.scrollTop = feed.scrollHeight;
  return d;
}

// Grey line in the terminal showing the command น้องล่าม actually ran for you.
function ranLine(cmd, label = 'น้องล่ามแปล') {
  add(`↳ ${esc(label)}: <b>${esc(cmd)}</b>`, 'cmt');
}

// Short dim line in the terminal for what the game did (or did not do), so a command never ends in silence.
function tline(text) { add('↳ ' + esc(text), 'cmt'); }

// An explanation that only repeats a part's meaning is dropped; so is the dictionary credit.
function cleanExplain(r, partsShown = true) {
  const e = (r.explain || '').replace(/\s*\(แปลจากพจนานุกรมในเกม\)\s*/g, '').trim();
  if (!e || !partsShown) return e;
  const n = t => t.replace(/[\s"'`]/g, '');
  const ne = n(e);
  const dup = (r.parts || []).some(p => p.meaning && n(p.meaning).length >= 4 && (ne.includes(n(p.meaning)) || n(p.meaning).includes(ne)));
  return dup ? '' : e;
}

function write(kind, s) {
  const text = s.endsWith('\n') ? s.slice(0, -1) : s;
  add(ansi(text), kind === 'err' ? 'err' : 'out');
}

// Character stage (3D models). Loaded on the side: if three.js or a model fails, the game still works.
let stage = null;
const earlyLines = [];   // lines said before the stage finished loading (the first level's intro)
let stageOff = false;    // no 3D: the bottom subtitles play on their own (subs.js)
import('./stage.js').then(m => {
  m.initStage($('#cast'));
  stage = m;
  earlyLines.splice(0).forEach(a => m.speak(...a));
}).catch(e => {
  console.warn('stage off:', e);
  stageOff = true;
  earlyLines.splice(0).forEach(([who, name, text, , o]) => playSub(who, name, text, o.now));
});

const SCENE_NAMES = { intro: 'เปิดเรื่อง: ป้าเซิร์ฟกับน้องล่าม', nowake: 'น้องล่ามไม่ตื่น', timeskip: 'สามเดือนต่อมา', ending: 'ตอนจบ' };
// Story cutscenes (full screen, 3D). Also optional: without them the levels still play.
const cutscenes = import('./cutscene.js').catch(e => { console.warn('cutscenes off:', e); return null; });
async function cutscene(name) {
  const m = await cutscenes;
  if (!m) return;
  // No WebGL (old school PCs, some embedded browsers): skip the scene, never lose the level behind it.
  try { await m.playCutscene(name); } catch (e) { console.warn('cutscene skipped:', e); }
  progress.seen[name] = true;
  save();
  renderSide();
  input.focus();
}

// น้องล่าม is knocked out from phase 4 until she wakes at the end of phase 5.
const lamAsleep = () => STRICT.has(L.lv.phase) && !(L.passed && L.lv.lamWakes);

function moodFor(who, text) {
  if (who === 'virus') return 'happy';      // smug
  if (/ดีมาก|เก่ง|เยี่ยม|ผ่าน|ได้แล้ว|สำเร็จ|ขอบใจ|ขอบคุณ|เจอแล้ว/.test(text)) return 'happy';
  if (/หลง|ห้าม|ระวัง|พัง|ไม่ได้|ผิด|ช่วยด้วย|เต็ม|ด่วน/.test(text)) return 'surprised';
  return 'neutral';
}

// Deleting น้องล่าม's brain for real is game over (cj, 2026-09-28): the save is wiped and the game starts again.
// progress.lamGone marks a game over not yet acknowledged (the tab was closed during the scene).
const gone = () => !!progress.lamGone;

function say(who, text, extraHtml = '', now = false) {
  const [name] = WHO[who];
  const el = note(`<div class="who">${name}</div>${esc(text)}${extraHtml}`, 'say who-' + who);
  const line = [who, name, text, moodFor(who, text), { now }];
  if (stage) stage.speak(...line); else if (stageOff) playSub(who, name, text, now); else earlyLines.push(line);
  return el;
}

// A yes/no question from a character: asked in the side panel (spoken on stage, with buttons);
// the terminal only shows "(y/n)" so it can still be answered from the keyboard.
async function ask(who, text, extraHtml = '') {
  const el = say(who, text, extraHtml, true);
  const btns = document.createElement('div');
  btns.className = 'qbtns';
  btns.innerHTML = '<button data-a="y">ใช่</button><button data-a="n">ไม่</button>';
  el.appendChild(btns);
  feed.scrollTop = feed.scrollHeight;
  btns.onclick = e => { const a = e.target.dataset.a; if (a && pending) submit(a); };
  const a = await io.prompt('(y/n) ', { yn: true });
  if (a === null && cutIn) {   // the player typed a new command instead of answering: drop the question
    btns.querySelectorAll('button').forEach(b => { b.disabled = true; });
    return null;
  }
  const yes = !!a && /^y|ใช่/i.test(a.trim());
  btns.querySelectorAll('button').forEach(b => { b.disabled = true; if (b.dataset.a === (yes ? 'y' : 'n')) b.classList.add('chosen'); });
  return yes;
}
function sys(text, cls = '') { note(esc(text), 'sys ' + cls); }

const io = {
  write,
  clear: () => { lines.innerHTML = ''; },
  prompt: (text, opts = {}) => new Promise(resolve => {
    pending = { resolve, text, hidden: !!opts.hidden, yn: !!opts.yn };
    setPrompt();
    input.focus();
  }),
};

const HOST = 'student@ป้าเซิร์ฟ';
const label = () => PHASES[L.lv.phase].prompt;
// "$" hugs the path like bash; the phase prompts (ภาษาคน>, eng>, cmd>) get a space.
const promptHTML = () => `<span class="pcwd"><span class="pu">${HOST}</span><span>:</span>${esc(L.sh.pretty())}</span>` +
  `<span class="plabel">${label() === '$' ? '$' : ' ' + esc(label())}</span> `;

function setPrompt() {
  if (pending) {
    $('#pcwd').innerHTML = '';
    $('#plabel').textContent = pending.text;
    $('#plabel').style.marginLeft = '0';
    input.type = pending.hidden ? 'password' : 'text';
  } else {
    $('#pcwd').innerHTML = L ? `<span class="pu">${HOST}</span><span>:</span>${esc(L.sh.pretty())}` : '';
    $('#plabel').textContent = L ? label() : '$';
    $('#plabel').style.marginLeft = L && label() !== '$' ? '.6ch' : '0';
    if (L) $('#tabtitle').textContent = `${HOST}: ${L.sh.pretty()}`;
    input.type = 'text';
  }
  // A .5 level's step says what to type: grey text inside the input that stays while the player types over it
  // (cj: "พิมพ์ตามเลย"). A step that isn't typing (press a button) shows its hint as the placeholder instead.
  const step = !pending && L && !L.passed ? nextStep()?.[2] : null;
  suggest = stepExample(step);
  showGhost();
  input.placeholder = pending || suggest ? '' : step?.hint ? step.hint : L && L.lv.phase === 1 ? 'พิมพ์ภาษาไทยได้เลย…' : L && L.lv.phase === 2 ? 'ถามเป็นภาษาไทย หรือพิมพ์คำสั่งเอง…' : '';
}

let suggest = '';
// The example for the next step. A card that left the names blank must not be undone by the grey text.
function stepExample(step) {
  if (!step?.type) return '';
  const c = L.cardUp && L.cardMask;
  return c && commandNames(c.cmd).join(' ') === commandNames(step.type).join(' ') && step.type !== c.text ? c.text : step.type;
}
// Typed part hidden (the real input text sits on top), the rest of the example in grey. Gone once the typing
// stops matching the example, so a player who says it their own way isn't shown a wrong tail.
function showGhost() {
  const v = input.value, g = $('#ghost');
  g.innerHTML = suggest && suggest.startsWith(v) ? `<span class="typed">${esc(v)}</span>${esc(suggest.slice(v.length))}` : '';
}
input.addEventListener('input', showGhost);
input.addEventListener('keyup', showGhost);   // Enter and history keys change the value without an input event
input.addEventListener('keydown', e => {
  if (e.key === 'Enter') {
    const v = input.value;
    input.value = '';
    submit(v);
  } else if (e.key === 'ArrowUp' && !pending) {
    if (histPos > 0) { histPos--; input.value = history[histPos]; e.preventDefault(); }
  } else if (e.key === 'ArrowDown' && !pending) {
    if (histPos < history.length) { histPos++; input.value = history[histPos] || ''; e.preventDefault(); }
  } else if (e.key === 'c' && e.ctrlKey && pending) {
    add(esc(pending.text) + '^C', 'out');
    const p = pending; pending = null; setPrompt(); p.resolve(null);
  }
});
term.addEventListener('click', () => { if (!getSelection().toString()) input.focus(); });

// A command typed while น้องล่าม is still thinking, or instead of answering her (y/n), wins: her advice is dropped and
// the command runs as soon as the current one finishes (cj's 1-8 bug: `sudo cat exam.txt` was taken as a "no").
let cutIn = null, thinking = false;
const YN = /^(y|yes|n|no|ใช่|ไม่|ไม่ใช่)$/i;

async function submit(v) {
  if (pending?.yn && v.trim() && !YN.test(v.trim())) {
    cutIn = v;
    const p = pending; pending = null; setPrompt(); p.resolve(null);
    return;
  }
  if (pending) {
    add(esc(pending.text) + (pending.hidden ? '' : esc(v)), 'out');
    const p = pending; pending = null; setPrompt(); p.resolve(v);
    return;
  }
  if (thinking && v.trim()) { cutIn = v; sys('(ข้ามคำแนะนำของน้องล่าม ไปทำคำสั่งใหม่)'); return; }
  if (busy || building || !L) return;
  const text = v.trim();
  add(promptHTML() + esc(v), 'echo');
  if (!text) return;
  history.push(text); histPos = history.length;
  busy = true;
  input.classList.add('busy');
  const lvAt = L.lv, histAt = L.hist.length, typedAt = Date.now();
  try {
    await handle(text);
    const ran = L.lv === lvAt && L.hist.length > histAt ? L.hist[L.hist.length - 1] : null;
    // Only the real playthrough becomes น้องล่าม's memories, not replays.
    if (L.live) logInput({ lv: lvAt.id, phase: lvAt.phase, said: text, ran: ran?.line || null, code: ran ? ran.code : null });
    track('input', { t: typedAt, lv: lvAt.id, phase: lvAt.phase, live: L.live, said: text, ran: ran?.line || null, exit: ran ? ran.code : null,
      ai: !!ran?.translated, err: ran?.stderr ? ran.stderr.split('\n').find(Boolean) : null, ms: Date.now() - L.t0 });
    if (L.lv === lvAt) afterInput();
  }
  catch (e) { console.error(e); sys('เกมสะดุด: ' + e.message, 'fail'); }
  finally {
    busy = false; input.classList.remove('busy'); setPrompt(); input.focus();
    if (cutIn) { const t = cutIn; cutIn = null; submit(t); }
  }
}

// ---------- level state ----------
let L = null;

function treeFor() {
  const out = [];
  const walk = (node, depth, indent) => {
    for (const [k, n] of Object.entries(node.kids)) {
      if (out.length > 90) return;
      const big = n.t === 'f' && sizeOf(n) >= 1_000_000 ? ` (${Math.round(sizeOf(n) / 1048576)}M)` : '';
      out.push(indent + k + (n.t === 'd' ? '/' : '') + big);
      if (n.t === 'd' && !n.priv && depth < 3) walk(n, depth + 1, indent + '  ');
    }
  };
  const node = L.fs.get(L.sh.cwd);
  if (node) walk(node, 1, '');
  return out.join('\n') || '(ว่างเปล่า)';
}

function aiReq(text) {
  return {
    level: L.lv.id, phase: L.lv.phase, text, cwd: L.sh.pretty(), tree: treeFor(), code: session?.code,
    aliases: L.lv.aliases || {}, recent: L.hist.slice(-2).map(r => r.line),
  };
}

let loading = 0, building = false;
// The light in the character box follows the story's clock: Monday-Tuesday mornings, Wednesday daytime, 18:40 in
// front of the server room, the night before the exam, Thursday afternoon, the virus's quarantine, and the March
// morning she wakes up (light names in scenery.js).
function lightFor(lv) {
  if (lv.id === '3-8') return 'dusk';
  return { 1: 'morning', 2: 'morning', 3: 'day', 4: 'night', B: 'day', R: 'alert', 5: 'dawn' }[lv.phase] || 'morning';
}

async function loadLevel(idx, { replay = false, reset = false } = {}) {
  const lv = LEVELS[idx];
  quizOpen = false;
  if (gone()) return gameOver();
  // The next phase opens only after its checkpoint quiz (only on the way forward: finished phases stay open).
  const cp = checkpointBefore(idx);
  if (cp && !progress.quiz[cp]?.passed && idx === progress.unlocked && !replay) return openQuiz(cp, idx);
  const token = ++loading;
  // The level at the front of progress plays on the real, saved machine; older levels on a rebuilt copy.
  const live = idx === progress.unlocked;
  building = true;   // commands typed while the machine is being built would land on the old level
  input.classList.add('busy');
  let fs;
  try { fs = (reset && live && levelStart(lv.id)) || await worldFor(idx, live); }
  finally { if (token === loading) { building = false; input.classList.remove('busy'); } }
  if (token !== loading) return;   // another level was picked while this one was being built
  tagLam(fs);
  const sh = new Shell(fs, io, { cwd: lv.cwd, password: lv.password || 'pass123', programs: lv.programs });
  L = { idx, lv, fs, sh, live, t0: Date.now(), kept: keptFiles(fs), hist: [], attempts: 0, aiUsed: 0, typedReal: false, hint: 0, decoderOpened: false, passed: false, shownPower: false };
  // A question left open in the previous level (sudo password, y/n) must not swallow this level's first command.
  // Drop it without resolving: resolving would let the old level's command carry on and print into this one.
  if (pending) { pending = null; busy = false; input.classList.remove('busy'); }
  io.clear();
  feed.innerHTML = '';
  stage?.clearQueue();
  earlyLines.length = 0;
  renderSide();
  setPrompt();
  track('level_start', { lv: lv.id, phase: lv.phase, live, replay });
  if (lv.cutsceneBefore && !progress.seen[lv.cutsceneBefore] && !replay) await cutscene(lv.cutsceneBefore);
  if (L.lv !== lv) return;   // the player picked another level during the scene
  stage?.setAsleep(lamAsleep());
  stage?.setMood?.(lightFor(lv));
  const first = LEVELS.findIndex(x => x.phase === lv.phase) === idx;
  sys(lv.place);
  if (!live) sys('(เล่นซ้ำ: เครื่องนี้จำลองตามเนื้อเรื่องตอนด่านนี้ ทำอะไรก็ไม่กระทบเครื่องจริงของเธอ)');
  if (first && !replay) sys(`${phaseLabel(lv.phase)}: ${PHASES[lv.phase].name}  ${PHASES[lv.phase].lam}`, 'phase');
  if (replay) sys('ย้อนเวลาแล้ว โลกกลับเป็นเหมือนตอนเริ่มด่าน', 'phase');
  else for (const [who, t] of lv.intro) { say(who, t); await sleep(250); }
  // Piki tip on the phase's first real level, not its practice level (cj: the first screen had too much on it).
  const firstReal = LEVELS.findIndex(x => x.phase === lv.phase && !x.tutorial) === idx;
  if (firstReal && !replay && L.lv === lv) pikiTip(lv);
  if (L.lv === lv) armIdle();
  input.focus();
}

// Nobody would know Piki exists: say so (text only, no voice) at the start of every phase, more firmly once
// nobody translates any more.
function pikiTip(lv) {
  const strict = STRICT.has(lv.phase);
  const el = note(`${icon('book')} <b>Piki</b> คู่มือคำสั่งของเครื่องนี้ ${strict ? 'ต่อจากนี้ไม่มีใครแปลให้แล้ว ติดตรงไหนเปิดอ่านได้ ไม่หักดาว' : 'อยากรู้ละเอียดว่าคำสั่งไหนทำอะไร เปิดอ่านได้ ไม่หักดาว'}` +
    `<br>เปิดได้ 3 ทาง: ปุ่ม <b>+</b> บนแถบแท็บ · ปุ่ม <b>Piki</b> ใต้ภารกิจ · พิมพ์ <code>piki ชื่อคำสั่ง</code> เช่น <code>piki cd</code>` +
    ` <button class="pkopen">${icon('book', 14)}เปิด Piki</button>`, 'sys pktip');
  el.querySelector('.pkopen').onclick = () => openPiki();
}

// ---------- checkpoint quizzes ----------

// The quiz that stands before level idx (the first level of phases 2, 3, 4 and the bridge), or null.
function checkpointBefore(idx) {
  const lv = LEVELS[idx];
  if (!lv || lv.tutorial) return null;   // the .5 practice level is played before the quiz (cj)
  let j = idx - 1;
  while (j >= 0 && LEVELS[j].tutorial) j--;
  const prev = LEVELS[j];
  return prev && lv && CHECKPOINTS[prev.phase] && prev.phase !== lv.phase ? prev.phase : null;
}

async function openQuiz(cp, idx) {
  ++loading;
  quizOpen = true;
  closePiki();   // the quiz checks what the player knows: no encyclopedia during it
  if (pending) { pending = null; busy = false; input.classList.remove('busy'); }
  L = null;   // no level while the quiz is up: the terminal ignores input
  building = false;
  input.classList.remove('busy');
  feed.innerHTML = '';
  stage?.clearQueue();
  stage?.setAsleep(false);
  $('#lvid').textContent = 'เช็กพอยต์ ' + cp;
  $('#lvtitle').textContent = CHECKPOINTS[cp].title.replace(/^.*?: /, 'ประตูของป้าเซิร์ฟ: ');
  $('#lvphase').textContent = `ก่อนเข้า ${phaseLabel(LEVELS[idx].phase)} · ${PHASES[LEVELS[idx].phase].name}`;
  $('#mission').textContent = 'ตอบคำถาม 5 ข้อในเทอร์มินัล (พิมพ์เลข 1-4) ถูกอย่างน้อย 4 ข้อ (80%) เพื่อเปิดโซนถัดไป';
  $('#steps').innerHTML = '';
  $('#gui').hidden = true;
  const q0 = progress.quiz[cp];
  $('#lvstars').textContent = q0 ? `สถิติ ${q0.best}/5` : '';
  $('#hint').disabled = true;
  $('#hint').innerHTML = icon('bulb') + 'ไม่มีใบ้';
  $('#reset').disabled = true;
  $('#hintnote').textContent = '';
  $('#tabtitle').textContent = 'ป้าเซิร์ฟ: เช็กพอยต์ ' + cp;
  const token = loading;
  const term = {
    print: (html, cls = 'out') => add(html, cls),
    ask: text => io.prompt(text),
    say: (who, text) => say(who, text),
  };
  io.clear();
  for (;;) {
    track('quiz_start', { phase: cp, cp });
    const r = await runQuiz(cp, term);
    if (token !== loading) return;   // another level was opened meanwhile
    if (r.quit) return loadLevel(idx - 1);
    track('quiz', { phase: cp, cp, score: r.score, total: r.total, passed: r.passed, answers: r.answers });
    const q = progress.quiz[cp] ||= { best: 0, tries: 0, passed: false };
    q.tries++;
    q.best = Math.max(q.best, r.score);
    q.passed ||= r.passed;
    save();
    if (r.next === 'retry') { io.clear(); continue; }
    return loadLevel(r.next === 'continue' ? idx : idx - 1);
  }
}

// ---------- Piki (the encyclopedia tab) ----------
// Opens as a second tab of the terminal window. A page unlocks when the player has reached the level that
// introduces it. Every page view is logged (research: how much players look things up), but costs no stars.
let quizOpen = false;
const piki = mountPiki($('#piki'), {
  unlocked: p => LEVELS.findIndex(l => l.id === p.at) <= progress.unlocked,
  lockedText: p => `(ปลดล็อกเมื่อไปถึงด่าน ${p.at})`,
  onView: p => track('piki', { lv: L?.lv.id, phase: L?.lv.phase, page: p.id }),
});
function openPiki(pageId) {
  if (quizOpen) return;
  $('#pikitab').hidden = false;
  $('#piki').hidden = false;
  $('#termtab').classList.remove('on');
  $('#pikitab').classList.add('on');
  piki.refresh();
  piki.show(pageId);
}
function showTerminal() {
  $('#piki').hidden = true;
  $('#pikitab').classList.remove('on');
  $('#termtab').classList.add('on');
  input.focus();
}
function closePiki() {
  showTerminal();
  $('#pikitab').hidden = true;
}
$('#pikiplus').onclick = () => openPiki();
$('#pikibtn').onclick = () => openPiki();
$('#pikitabbtn').onclick = () => openPiki();
$('#pikiclose').onclick = closePiki;
$('#termtab').onclick = showTerminal;

// ---------- input handling per phase ----------

async function handle(text) {
  // `piki` / `piki find`: open the encyclopedia (a game command, works in every phase)
  const pk = /^piki(?:\s+(.+))?$/i.exec(text);
  if (pk) { openPiki(findPage(pk[1])); if (pk[1] && !findPage(pk[1])) sys(`Piki ไม่มีหน้า "${pk[1]}" ลองค้นในช่องค้นหาของ Piki`); return; }
  if (L.passed && L.challenge && !hasThai(text)) return challenge(text);
  L.typing = text;
  if (L.lv.tutorial && !L.passed) return practice(text);   // run() stores it on the result: the .5 levels check what was said
  const phase = L.lv.phase;
  const first = text.split(/\s+/)[0];
  const realFirst = !hasThai(first) && KNOWN.has(first);

  const miss = STRICT.has(phase) ? null : nearMiss(first);
  if (miss) { await run(text); say('lam', miss); return; }

  if (phase === 1) {
    if (realFirst && !hasThai(text)) { L.typedReal = true; return runAndHelp(text); }
    return translateAndRun(text);
  }

  // Phase 2 (ห้องเรียนน้องล่าม): a real command runs; anything else gets taught, never run for you.
  if (phase === 2) {
    if (realFirst && !hasThai(text)) { L.typedReal = true; return runAndHelp(text); }
    if (hasThai(text) && kedmaneeHint(text)) return;
    return teach(text);
  }

  if (phase === 3) {
    if (!realFirst) {
      await run(text);
      if (!kedmaneeHint(text)) say('lam', 'คำแรกต้องเป็นชื่อคำสั่งจริงนะ ส่วนที่เหลือค่อยพิมพ์ภาษาคนได้');
      return;
    }
    const rest = text.slice(first.length);
    if (!hasThai(rest) && !humanWords(rest)) { L.typedReal = true; return runAndHelp(text); }
    return translateAndRun(text);
  }

  // phase 4 / bridge: exact syntax only
  await run(text);
  if (hasThai(text)) kedmaneeHint(text);
}

// Phase 3 lets the part after the command be human language, English included (`mkdir create projects/x`).
// A word counts as human only if it's on this list and isn't a real name here (a file in this folder or a
// name from the mission), so `mkdir backup` still runs as typed.
const HUMAN_EN = new Set(('create make new all every everything each file files folder folders directory dir hidden ' +
  'secret show list see find search look inside into in to from the a an and with named called name big bigger large ' +
  'larger than small copy move delete remove rename go back home up down whole entire nested layers deep please ' +
  'including include also only just here there it them this that of for').split(' '));
function humanWords(rest) {
  const here = L.fs.get(L.sh.cwd);
  const names = new Set([...Object.keys(here?.kids || {}), ...(L.lv.mission.match(/[A-Za-z0-9_.\-]+/g) || [])]);
  return rest.split(/\s+/).some(w => HUMAN_EN.has(w.toLowerCase()) && !names.has(w));
}

// A real command name typed slightly wrong: the tip that says what exactly is wrong, or null.
function nearMiss(first) {
  if (!first || hasThai(first) || KNOWN.has(first)) return null;
  const low = first.toLowerCase();
  if (KNOWN.has(low)) return `Linux ถือว่าตัวพิมพ์ใหญ่กับตัวเล็กเป็นคนละตัว ${first} จึงไม่ใช่ ${low} ชื่อคำสั่งต้องพิมพ์ตัวเล็กทั้งหมด`;
  let m = /^([a-z]+)[,:]$/.exec(low);
  if (m && KNOWN.has(m[1])) return `มีเครื่องหมาย ${first.slice(-1)} ติดมาหลัง ${m[1]} ลบออก แล้วเว้นวรรคหนึ่งครั้งก่อนส่วนถัดไป`;
  m = /^([a-z]+)([.\/~-].*)$/.exec(first);
  if (m && KNOWN.has(m[1].toLowerCase())) return `ลืมเว้นวรรค: ต้องพิมพ์ ${m[1].toLowerCase()} แล้วเว้นวรรคหนึ่งครั้ง ตามด้วย ${m[2]} (ไม่อย่างนั้นเครื่องจะอ่านทั้งก้อน ${first} เป็นชื่อคำสั่งเดียว)`;
  // cdpractice: a command stuck to a name that exists here
  for (const n of [...KNOWN].sort((a, b) => b.length - a.length)) {
    if (n.length >= 2 && low.startsWith(n) && low.length - n.length >= 3 && isName(first.slice(n.length)))
      return `ลืมเว้นวรรค: ต้องพิมพ์ ${n} แล้วเว้นวรรคหนึ่งครั้ง ตามด้วย ${first.slice(n.length)} (ไม่อย่างนั้นเครื่องจะอ่านทั้งก้อน ${first} เป็นชื่อคำสั่งเดียว)`;
  }
  return null;
}

// Thai words typed with the keyboard still on Thai (ิฟแาีย = backup) become the English word when it is a real
// command or a name in this level, so น้องล่าม gets the word the player meant.
function fixKedmaneeWords(text) {
  const here = L.fs.get(L.sh.cwd);
  const names = new Set([...Object.keys(here?.kids || {}), ...(L.lv.mission.match(/[A-Za-z0-9_.\-]+/g) || [])]);
  const fixed = [];
  const out = text.split(/(\s+)/).map(w => {
    if (!hasThai(w)) return w;
    const conv = fromKedmanee(w);
    if (/^[\x21-\x7e]+$/.test(conv) && (KNOWN.has(conv) || names.has(conv) || names.has(conv.replace(/\/$/, '')))) { fixed.push(`${w} = ${conv}`); return conv; }
    return w;
  }).join('');
  if (fixed.length) say('lam', `ลืมเปลี่ยนภาษาคีย์บอร์ดหรือเปล่า? (${fixed.join(', ')}) เราเดาให้แล้วนะ`);
  return out;
}

function kedmaneeHint(text) {
  const conv = fromKedmanee(text);
  const w = conv.split(/\s+/)[0];
  if (conv !== text && KNOWN.has(w)) {
    say(STRICT.has(L.lv.phase) ? 'root' : 'lam', `ลืมเปลี่ยนภาษาคีย์บอร์ดหรือเปล่า? (${text.split(/\s+/)[0]} = ${w})  ลองกดปุ่มเปลี่ยนภาษา (ปุ่ม ~ หรือ Alt+Shift) แล้วพิมพ์ ${conv} ใหม่`);
    return true;
  }
  return false;
}

async function think(text) {
  const el = note('<span class="dots">น้องล่ามกำลังคิด</span>', 'thinking');
  thinking = true;
  const r = await interpret(aiReq(text)).finally(() => { thinking = false; });
  el.remove();
  return cutIn ? { cancelled: true } : r;
}

function showTranslation(r, later = false) {
  let cmd = esc(r.command);
  for (const p of L.lv.phase === 3 ? r.parts || [] : []) {
    if (!p.token || p.token === r.command) continue;
    const t = esc(p.token);
    if (cmd.includes(t)) cmd = cmd.replace(t, `<mark title="${esc(p.meaning)}">${t}</mark>`);
  }
  const partsLine = (r.parts || []).filter(p => p.token && p.meaning && p.token !== r.command)
    .map(p => `<span class="pp"><mark>${esc(p.token)}</mark> = "${esc(p.meaning)}"</span>`).join('');
  if (!later) ranLine(r.command);   // a delete is shown as run only once it is confirmed
  const ex = cleanExplain(r, !!partsLine && L.lv.phase === 3);
  note(`<span class="tag">น้องล่ามแปล</span><code class="cmdt">${cmd}</code>` +
      (partsLine && L.lv.phase === 3 ? `<div class="parts">${partsLine}</div>` : '') +
      (ex ? `<div class="explain">${esc(ex)}</div>` : ''), 'trans');
}

// The lesson: the command, what every part of it means, then "type it yourself".
function lessonCard(r, tag = 'น้องล่ามสอน') {
  const parts = (r.parts || []).filter(p => p.token && p.meaning)
    .map(p => `<li><code>${esc(p.token)}</code> = ${esc(p.meaning)}</li>`).join('');
  L.cardUp = true; L.cardMask = null;
  const ex = cleanExplain(r, !!parts);
  note(`<span class="tag">${esc(tag)}</span><code class="cmdt big">${esc(r.command)}</code>` +
       (parts ? `<ul class="lesson">${parts}</ul>` : '') +
       (ex ? `<div class="explain">${esc(ex)}</div>` : ''), 'trans');
}

async function teach(text, given) {
  const r = given || await think(fixKedmaneeWords(text));
  if (r.cancelled) return;
  if (!r.command) {
    if (!r.offline) track('untranslated', { lv: L.lv.id, phase: L.lv.phase, said: text });
    say('lam', r.reply || 'เรายังไม่เข้าใจ ลองบอกอีกแบบนะ');
    tline('น้องล่ามยังไม่เข้าใจประโยคนี้ (ดูข้อความของน้องล่าม) ไม่ได้รันอะไร');
    return;
  }
  r.command = await safeCommand(r.command);
  L.aiUsed++;
  L.asked = (L.asked || 0) + 1;
  // First ask: the command with the names left blank. Asking for the same thing again gets the whole line.
  const what = commandNames(r.command).join(' ');
  const again = L.lastTaught === what;
  L.lastTaught = what;
  if (!again && fillIn(r, 'น้องล่ามสอน: เติมชื่อเอง', 'โครงคำสั่งเป็นแบบนี้ ช่องว่างคือชื่อที่เธอต้องเติมเอง ลองพิมพ์ดูนะ ถ้าไม่ไหวถามเราซ้ำอีกรอบได้')) {
    tline('น้องล่ามสอนโครงคำสั่งให้แล้ว (ดูการ์ดของน้องล่าม) เติมช่องว่างแล้วพิมพ์เองได้เลย ไม่ได้รันอะไร');
    return;
  }
  lessonCard(r);
  say('lam', `ลองพิมพ์ ${r.command} เองดูสิ`);
  tline('น้องล่ามสอนคำสั่งให้แล้ว (ดูการ์ดของน้องล่าม) พิมพ์เองได้เลย ไม่ได้รันอะไร');
}

// Never teach or run a command that fails only because a name is not in this folder: when the missing name
// exists exactly once further down, use that path. Anything else is left as it is.
async function safeCommand(cmd) {
  for (let i = 0; i < 3; i++) {
    const ghostFs = L.fs.clone();
    const ghost = new Shell(ghostFs, { write() {}, clear() {}, prompt: async () => null }, { cwd: L.sh.cwd, password: L.lv.password || 'pass123', programs: L.lv.programs });
    ghost.sudoAuth = L.sh.sudoAuth;
    let res;
    try { res = await ghost.exec(cmd); } catch { return cmd; }
    if (!res || res.code === 0) return cmd;
    const m = /'([^'\/]+)': No such file or directory|^[\w.-]+: ([^:'\/]+): No such file or directory/m.exec(res.stderr || '');
    const name = m && (m[1] || m[2]);
    if (!name) return cmd;
    const base = L.sh.cwd.replace(/\/$/, '') + '/';
    const hits = L.fs.allPaths().filter(p => p.startsWith(base) && p.replace(/\/$/, '').split('/').pop() === name);
    if (hits.length !== 1) return cmd;
    const rel = hits[0].slice(base.length).replace(/\/$/, '');
    let done = false;
    const next = tokens(cmd).map(t => {
      if (done || unquote(t) !== name) return t;
      done = true;
      return t.startsWith('"') ? `"${rel}"` : t.startsWith("'") ? `'${rel}'` : rel;
    }).join(' ');
    if (!done || next === cmd) return cmd;
    cmd = next;
  }
  return cmd;
}

// A name the player can already see: something on the machine, or a name written in the mission.
function isName(w) {
  const bare = w.replace(/\/+$/, '');
  if (!bare || /[*?]/.test(bare)) return false;
  if (L.fs.exists(L.sh.abs(bare))) return true;
  const said = L.lv.mission.match(/[A-Za-z0-9_.~\/\-]+/g) || [];
  return said.some(m => m === bare || m.replace(/\/+$/, '') === bare || m.split('/').includes(bare));
}

function blankNote(cmd, m) {
  const first = commandNames(cmd).find(n => n !== 'sudo');
  const two = m.blanks === 2 && (first === 'mv' || first === 'cp');
  const which = !two ? '' : first === 'mv' ? `ช่องแรก = ชื่อเดิม (ของที่มีอยู่) · ช่องที่สอง = ชื่อใหม่ ` : `ช่องแรก = ต้นทาง · ช่องที่สอง = ปลายทาง `;
  return `${BLANK} = ${which ? which + '(' : ''}ชื่อไฟล์หรือโฟลเดอร์ที่ต้องใส่เอง${which ? ')' : ''} ดูชื่อได้จากภารกิจ หรือพิมพ์ ls`;
}

// The lesson with the names blanked. false when the command has no name to leave out (ls, pwd, cd ..).
function fillIn(r, tag, line) {
  const m = maskCommand(r.command, KNOWN, isName);
  if (!m.blanks) return false;
  const gone = new Set(m.hidden.map(unquote));
  L.cardUp = true; L.cardMask = { cmd: r.command, text: m.text };
  const parts = (r.parts || []).filter(p => p.token && p.meaning && p.token !== r.command && !gone.has(unquote(p.token)) &&
      !m.hidden.some(h => p.token.includes(unquote(h))))
    .map(p => `<li><code>${esc(p.token)}</code> = ${esc(p.meaning)}</li>`).join('');
  note(`<span class="tag">${esc(tag)}</span><code class="cmdt big">${esc(m.text)}</code>` +
       (parts ? `<ul class="lesson">${parts}</ul>` : '') +
       `<div class="explain">${esc(blankNote(r.command, m))}</div>`, 'trans');
  say('lam', line);
  track('fill_in', { lv: L.lv.id, phase: L.lv.phase, cmd: r.command, blanks: m.blanks });
  return true;
}

// Phase 1 fades too: has every command in this line already worked for the player in an earlier level?
function metBefore(cmd) {
  const names = commandNames(cmd);
  return names.length > 0 && names.every(n => progress.used[n] && progress.used[n] !== L.lv.id);
}

async function translateAndRun(text, given) {
  const r = given || await think(fixKedmaneeWords(text));
  if (r.cancelled) return;
  if (!r.command) {
    if (!r.offline) track('untranslated', { lv: L.lv.id, phase: L.lv.phase, said: text });
    say('lam', r.reply || 'น้องล่ามยังไม่เข้าใจ ลองพูดอีกแบบนะ');
    tline('น้องล่ามยังไม่เข้าใจประโยคนี้ (ดูข้อความของน้องล่าม) ไม่ได้รันอะไร');
    return;
  }
  if (L.lv.phase === 1) r.command = await safeCommand(r.command);
  L.aiUsed++;
  const what = commandNames(r.command).join(' ');
  if (L.lv.phase === 1 && !L.passed && !L.lv.tutorial && L.lastTaught !== what && metBefore(r.command)) {
    L.lastTaught = what;
    const line = `${what} เธอเคยใช้มาแล้วนะ รอบนี้ลองพิมพ์เองดู ถ้านึกไม่ออกบอกเราอีกรอบ เดี๋ยวเราทำให้`;
    if (!fillIn(r, 'เคยใช้แล้ว: ลองพิมพ์เอง', line)) { lessonCard(r, 'เคยใช้แล้ว: ลองพิมพ์เอง'); say('lam', line); }
    tline('น้องล่ามไม่ได้รันให้: เคยใช้คำสั่งนี้แล้ว ลองพิมพ์เอง (ดูการ์ดของน้องล่าม)');
    return;
  }
  if (!L.passed) L.lastTranslated = r.command;   // after the win it is the "type it yourself" target: keep it
  const isDel = /(^|[\s|;&])(rm|find\b.*-delete)\b|-delete\b/.test(r.command);
  showTranslation(r, isDel);
  if (isDel) {
    if (!(await previewDelete(r.command))) return;
    ranLine(r.command);
  } else if (r.confidence < 0.6) {
    const ok = await ask('lam', `หมายถึง ${r.command} ใช่ไหม?`);
    if (!ok) { if (ok === false) say('lam', 'โอเค งั้นลองบอกใหม่อีกแบบนะ'); return; }
  }
  if (!L.passed) { L.before = { fs: L.fs.clone(), cwd: L.sh.cwd }; L.ranForYou = true; }   // the challenge replays it from here
  await run(r.command, true);
}

// .5 practice levels (cj: "เขียนตามไปเลย ไม่ให้ออกนอกทาง"): only the step's example line is accepted, and its Thai is
// read with the phrase dictionary, not the AI, so every player sees the same instant result.
const same = (a, b) => a.replace(/\s+/g, ' ').trim() === b.replace(/\s+/g, ' ').trim();
// Any wording that ends in the same command as the step's example counts.
function sameStep(text, eg) {
  if (same(text, eg)) return true;
  if (!hasThai(eg) || !hasThai(text)) return false;
  const a = offlineInterpret(aiReq(text)).command, b = offlineInterpret(aiReq(eg)).command;
  return !!a && !!b && same(a, b);
}
async function practice(text) {
  const step = nextStep()?.[2];
  if (!step?.type) { sys(step?.hint || 'ทำตามรายการในภารกิจทีละข้อนะ', 'mission'); return; }
  if (!sameStep(text, step.type)) {
    const first = text.split(/\s+/)[0], miss = hasThai(text) ? null : nearMiss(first);
    if (miss) { say('lam', miss); tline('ยังไม่ได้รัน: ' + miss); return; }
    const eg = stepExample(step);
    sys(`ด่านซ้อม: พิมพ์ตามตัวอย่างในช่องพิมพ์ทีละตัว ข้อนี้คือ  ${eg}`, 'mission');
    tline(`ยังไม่ได้รัน: ไม่ตรงกับข้อนี้ ลองพิมพ์ตามตัวอย่างสีเทา (${eg})`);
    return;
  }
  const phase = L.lv.phase, d0 = stepsDone();
  const go = async () => {
    if (!hasThai(text) || STRICT.has(phase)) { L.typedReal = true; return phase === 4 ? run(text) : runAndHelp(text); }
    const r = { ...offlineInterpret(aiReq(text)), confidence: 1 };
    if (!r.command) { sys('ด่านซ้อมแปลประโยคนี้ไม่ได้ (บั๊กของเกม) ข้ามไปข้อต่อไปด้วยปุ่มคำใบ้ได้', 'fail'); return; }
    L.aiUsed++;
    return phase === 2 ? teach(text, r) : translateAndRun(text, r);
  };
  await go();
  // The same sentence again runs, but 0.5 counts different ways of saying it: say why nothing ticked.
  if (!L.passed && stepsDone() === d0 && hasThai(text) && phase === 1) tline('ประโยคนี้เคยใช้แล้ว ข้อนี้ต้องพูดให้ต่างจากเดิม ลองเปลี่ยนคำดู');
}

// "Look before you delete": dry-run the command on a copy of the world and list what would disappear.
async function previewDelete(cmd) {
  const ghostFs = L.fs.clone();
  const ghost = new Shell(ghostFs, { write() {}, clear() {}, prompt: async () => 'y' }, { cwd: L.sh.cwd });
  ghost.sudoAuth = true;
  await ghost.exec(cmd);
  const after = new Set(ghostFs.allPaths());
  const gone = L.fs.allPaths().filter(p => !after.has(p));
  const top = gone.filter(p => !gone.some(q => q !== p && q.endsWith('/') && p.startsWith(q)));
  if (!top.length) return true;
  const rel = p => L.sh.pretty(p.replace(/\/$/, '')).replace(L.sh.pretty() + '/', '') + (p.endsWith('/') ? '/' : '');
  const list = `<ul class="gone">${top.map(p => `<li>${esc(rel(p))}</li>`).join('')}</ul>`;
  L.looked = true;
  const yes = await ask('lam', `ดูก่อนลบ: คำสั่งนี้จะลบ ${top.length} รายการนี้ ยืนยันไหม?`, list);
  if (yes === null) { tline('ยกเลิกการลบ (พิมพ์คำสั่งใหม่แทนการตอบ y/n) ไม่มีอะไรถูกลบ'); return false; }   // cut in by a new command
  track('preview_delete', { lv: L.lv.id, phase: L.lv.phase, n: top.length, yes });
  if (yes) return true;
  say('lam', 'ยกเลิกแล้ว ไม่มีอะไรถูกลบ ดีมากที่อ่านก่อน!');
  tline('ยกเลิกการลบ ไม่มีอะไรถูกลบ');
  return false;
}

// Phases 1-3: when a real command the player typed fails, น้องล่าม analyses it (fading by phase).
async function runAndHelp(text) {
  const res = await run(text);
  if (!res || res.code === 0 || L.passed || !res.stderr) return res;
  const el = note('<span class="dots">น้องล่ามกำลังดูว่าผิดตรงไหน</span>', 'thinking');
  thinking = true;
  const r = await interpret({ ...aiReq(text), mode: 'fix', error: res.stderr }).finally(() => { thinking = false; });
  el.remove();
  if (r.offline || cutIn) return res;
  const phase = L.lv.phase;
  const same = r.command && r.command.replace(/\s+/g, ' ').trim() === text.replace(/\s+/g, ' ').trim();
  if (phase === 3 || !r.command || same) {
    const msg = phase === 3 ? r.hint || r.explain : r.explain || r.hint;
    if (msg) say('lam', msg);
    return res;
  }
  const fx = cleanExplain(r, false);
  note(`<span class="tag">น้องล่ามช่วยแก้</span><code class="cmdt">${esc(r.command)}</code>` +
      (fx ? `<div class="explain">${esc(fx)}</div>` : ''), 'trans');
  if (phase === 2) { say('lam', 'ลองแก้แล้วพิมพ์ใหม่เองนะ'); return res; }
  const ok = await ask('lam', 'ให้เรารันแบบที่แก้แล้วไหม?');
  if (!ok) { if (ok === false) say('lam', 'โอเค ลองแก้เองนะ สู้ๆ!'); return res; }
  L.aiUsed++;
  L.typedReal = false;
  if (!L.passed) L.lastTranslated = r.command;   // after the win it is the "type it yourself" target: keep it
  if (/(^|[\s|;&])rm\b|-delete\b/.test(r.command) && !(await previewDelete(r.command))) return res;
  ranLine(r.command, 'น้องล่ามแก้');
  if (!L.passed) { L.before = { fs: L.fs.clone(), cwd: L.sh.cwd }; L.ranForYou = true; }
  return run(r.command, true);
}

async function run(line, translated = false) {
  const before = new Set(L.fs.allPaths());
  const lamBefore = lamParts(L.fs);   // replays count too: deleting her is game over, full stop
  const hadSudo = L.sh.sudoAuth;
  const res = await L.sh.exec(line);
  L.errRun = res.code !== 0 ? (L.errRun || 0) + 1 : 0;
  if (!translated) L.cardUp = false;
  res.created = L.fs.allPaths().filter(p => !before.has(p));
  res.cwd = L.sh.cwd;
  res.translated = translated;
  res.said = L.typing || '';
  L.hist.push(res);
  const phase = L.lv.phase;
  // Looking around (cd ls pwd cat) in the strict phases is not a failed try.
  if (!(STRICT.has(phase) && res.code === 0 && res.cmds.length && res.cmds.every(c => LOOK.has(c.name)))) L.attempts++;
  if (STRICT.has(phase)) add(`[exit ${res.code}]`, 'code');
  if (hadSudo && !L.sudoNoted && /(^|[\s;&|(])sudo\s/.test(line)) {
    L.sudoNoted = true;
    add('(sudo จำรหัสไว้สักพัก รอบนี้เลยไม่ถามรหัส)', 'cmt');
  }
  renderDecoder(res);
  if (L.sh.flags.wiped) return wipedScene();
  if (L.sh.flags.poweroff && !L.shownPower) { L.shownPower = true; await powerScene(); }
  // A file the mission says never to delete: the level is lost, not just warned.
  const banned = L.passed ? [] : (L.lv.forbid || []).filter(p => before.has(p) && !L.fs.exists(p));
  if (banned.length) {
    track('forbid_rewind', { lv: L.lv.id, phase: L.lv.phase, cmd: line, banned });
    await forbidRewind(line, banned);
    return res;
  }
  const back = restoreKept(L.fs, L.kept);
  if (back.length) {
    const names = back.map(p => p.split('/').pop()).join(', ');
    say('kru', `เดี๋ยวๆ! จะลบไฟล์งานของครูทำไมจ๊ะ (${names}) ครูกู้คืนจากสำรองให้แล้วนะ แต่เครื่องจริงลบแล้วหายเลย ระวังด้วย`);
  }
  if (lamBefore.size) {
    const now = lamParts(L.fs);
    const lost = [...lamBefore].filter(p => !now.has(p));
    // In the rescue arc the mission itself is deleting things right next to her files, so one wrong wildcard there
    // costs the level, not the whole save.
    if (lost.length && (L.lv.phase === 'R' || L.lv.phase === 5)) {
      track('lam_rewind', { lv: L.lv.id, phase: L.lv.phase, cmd: line, lost });
      await lamRewind(line, lost);
      return res;
    }
    if (lost.length) {
      markLamGone(L.fs);
      progress.lamGone = true;
      save();
      if (L.live) saveWorld(L.lv.id, L.fs);
      track('lam_gone', { lv: L.lv.id, phase: L.lv.phase, cmd: line, lost });
      await gameOver(line);
      return res;
    }
  }
  if (L.live) saveWorld(L.lv.id, L.fs);
  const wasPassed = L.passed;
  checkLevel();
  renderSteps();
  if (!wasPassed) feel(res, back.length > 0);
  return res;
}

// ---------- reactions (stage.react: a face + a stamped tag, no words) ----------
// Not every command: events fill a meter and a reaction plays once it reaches a random 2-4,
// so it stays a surprise. Bigger events weigh more.
const TAGS = {
  wrong:    ['อ้าว!?', 'เอ๊ะ!?', 'พลาด!', 'ผิดนิดนึง'],
  tooBad:   ['ไหวไหม…', 'ใจเย็นก่อน', 'อ่าน error สิ!', 'หายใจลึกๆ'],
  overstep: ['ไม่ได้นะ!', 'เดี๋ยวๆ!', 'ทำอะไรอะ!?', 'ใครสั่ง!?'],
  tooGood:  ['โหดมาก!', 'เทพ!', 'ไวไปไหม!?', 'โปรเลย'],
  offTask:  ['…ห๊ะ?', 'ภารกิจล่ะ?', 'หลงทางป่าว', 'ทำไรอยู่'],
};
const VIRUS_TAGS = {
  wrong: ['ผิด! ฮ่าๆ', 'อ่อนหัด'], tooBad: ['ยอมแพ้ซะ!', 'ไม่ไหวล่ะสิ'], overstep: ['ลบอีก! ลบอีก!', 'ดีมาก…'],
  tooGood: ['ชิ!', 'โชคช่วยหรอก'], offTask: ['เล่นไปเถอะ', 'ดีแล้ว หลงไป'],
};
const WEIGHT = { wrong: 1, offTask: 1, tooBad: 2, tooGood: 3, overstep: 3 };
const LOOK = new Set(['ls', 'pwd', 'cat', 'cd', 'clear', 'man', 'whoami', 'history', 'tree', 'help']);
const RISKY = new Set(['rm', 'sudo', 'mv', 'poweroff', 'reboot', 'chmod']);
let meter = 0, need = 2 + Math.floor(Math.random() * 3);
const pick = a => a[Math.floor(Math.random() * a.length)];

function emote(kind) {
  meter += WEIGHT[kind];
  if (meter < need || !stage) return;
  const who = stage.onStage();
  const tags = who === 'virus' ? VIRUS_TAGS : TAGS;
  if (!stage.react(kind, pick(tags[kind]))) return;
  meter = 0;
  need = 2 + Math.floor(Math.random() * 3);
}

function feel(res, touchedKept) {
  const sol = new Set([...(L.lv.solution || '').split(/[\s|;&()]+/).filter(w => KNOWN.has(w)), ...(L.lv.cards || [])]);
  const names = res.cmds.map(c => c.name);
  if (touchedKept || res.cmds.some(c => c.code === 0 && RISKY.has(c.name) && !sol.has(c.name))) { L.streak = 0; return emote('overstep'); }
  if (res.code !== 0) {
    L.streak = (L.streak || 0) + 1;
    return emote(L.streak % 3 === 0 ? 'tooBad' : 'wrong');
  }
  L.streak = 0;
  if (!L.passed && names.length && names.every(n => !sol.has(n) && !LOOK.has(n))) emote('offTask');
}


// Short text-only scenes (no voice, no 3D) for losing her.
async function captions(cls, lines, button) {
  const ov = $('#overlay');
  ov.className = 'overlay captions ' + cls + ' show';
  ov.innerHTML = '';
  for (const [html, ms] of lines) {
    const d = document.createElement('div');
    d.className = 'cap';
    d.innerHTML = html;
    ov.appendChild(d);
    await sleep(ms);
  }
  const b = document.createElement('button');
  b.className = 'capbtn';
  b.textContent = button;
  ov.appendChild(b);
  b.focus();
  await new Promise(res => { b.onclick = res; });
  ov.className = 'overlay';
  ov.innerHTML = '';
}

async function gameOver(cmd) {
  ++loading;
  stage?.clearQueue();
  track('game_over', { lv: L?.lv.id, phase: L?.lv.phase, cmd: cmd || null });
  await captions('lamgone', [
    ...(cmd ? [[`<code>$ ${esc(cmd)}</code>`, 1600]] : []),
    ['ไฟล์สมองของน้องล่ามถูกลบ', 2200],
    ['<span class="small">rm ไม่มีถังขยะ ลบแล้วหายเลย</span>', 2000],
    ['ไม่มีล่ามคอยขวางอีกแล้ว<br>ไวรัสมั่วซั่วยึดป้าเซิร์ฟได้ทั้งเครื่อง', 2800],
    ['แล้วลามต่อไปทุกเครื่องในโลก', 2400],
    ['ไม่มีคอมเครื่องไหนเข้าใจคนอีกแล้ว<br>โลกไม่สงบสุขอีกต่อไป', 3000],
    ['<b class="gameover">GAME OVER</b>', 1400],
    ['<span class="small">บนเครื่องจริง อ่านให้ดีก่อนลบทุกครั้ง</span>', 600],
  ], 'เริ่มใหม่ตั้งแต่ต้น');
  resetAll();
}

async function forbidRewind(cmd, banned) {
  const idx = L.idx;
  const names = banned.map(p => p.split('/').pop()).join(', ');
  ++loading;
  stage?.clearQueue();
  await captions('lamgone', [
    [`<code>$ ${esc(cmd)}</code>`, 1600],
    [`${esc(names)} ถูกลบไปแล้ว ทั้งที่ภารกิจบอก <b>ห้ามลบ</b>`, 2400],
    ['<span class="small">rm ไม่มีถังขยะ ลบแล้วหายเลย ด่านนี้ยังไม่ผ่าน</span>', 2400],
    ['<span class="small">ย้อนเวลากลับไปต้นด่าน อ่านรายชื่อใน "ดูก่อนลบ" ให้ดีก่อนกด y</span>', 600],
  ], 'ย้อนเวลากลับไปต้นด่าน');
  loadLevel(idx, { replay: true, reset: true });
}

async function lamRewind(cmd, lost = []) {
  const idx = L.idx;
  const names = lost.map(p => p.replace(/\/$/, '').split('/').pop());
  const globs = (cmd.match(/\S*\*\S*/g) || []).map(g => g.replace(/^["']|["']$/g, ''));
  ++loading;
  stage?.clearQueue();
  await captions('lamgone', [
    [`<code>$ ${esc(cmd)}</code>`, 1600],
    ['ไฟล์สมองของน้องล่ามถูกลบไปด้วย', 2200],
    ...(names.length ? [[`ไฟล์ที่หาย: <b>${esc(names.join(', '))}</b>`, 2400]] : []),
    ...(globs.length ? [[`<span class="small">${esc(globs[0])} ตรงกับชื่อที่มีคำนั้นอยู่ตรงไหนก็ได้ ไฟล์ของน้องล่ามก็ชื่อเข้าข่ายด้วย</span>`, 2600]] : []),
    ['<span class="small">rm ไม่มีถังขยะ บนเครื่องจริงน้องจะหายไปตลอดกาล</span>', 2400],
    ['<span class="small">ครั้งนี้พี่รูทสำรองไว้ทัน ดูรายชื่อก่อนลบทุกครั้งนะ</span>', 600],
  ], 'ย้อนเวลากลับไปต้นด่าน');
  loadLevel(idx, { replay: true, reset: true });
}

function renderDecoder(res) {
  const items = [];
  const ctx = { res, fs: L.fs, sh: L.sh, password: L.lv.password || 'pass123' };
  for (const line of res.stderr.split('\n').filter(Boolean)) {
    const d = decode(line);
    if (!d) continue;
    if (d.tryLine) { if (items.length) items[items.length - 1].tip = d.why; continue; }
    if (!items.some(x => x.why === d.why && x.who === d.who)) items.push({ ...d, line });
  }
  for (const it of items) it.tip = contextTip(it.line, ctx) || it.tip;
  if (!items.length) return;
  const phase = L.lv.phase;
  const box = d => {
    const full = phase === 1 || phase === 2 || STRICT.has(phase);
    const rows = full
      ? `<span class="k who">ใครบ่น</span><span>${esc(d.who || '-')}</span>` +
        (d.what ? `<span class="k what">เรื่องอะไร</span><span>${esc(d.what)}</span>` : '') +
        `<span class="k why">เพราะอะไร</span><span>${esc(d.why || '(สมุดยังไม่มีคำอธิบาย ลองอ่านดูเองนะ)')}</span>`
      : `<span class="k why">เพราะอะไร</span><span>${esc(d.why || '-')}</span>`;
    return `<div class="dec"><div class="grid">${rows}</div>${d.tip ? `<div class="tip">» ลองแก้: ${esc(d.tip)}</div>` : ''}</div>`;
  };
  const html = items.slice(0, 3).map(box).join('');
  const auto = STRICT.has(phase) && !L.lv.softBook && L.errRun >= 3;
  if (auto && !L.autoBook) {
    L.autoBook = true;
    L.decoderOpened = true;
    track('decoder', { lv: L.lv.id, phase: L.lv.phase, auto: true });
    sys('(ผิดติดกัน 3 ครั้ง สมุดถอดรหัสเปิดให้เองจนจบด่านนี้)');
  }
  if (L.lv.softBook && !L.softSaid) {
    L.softSaid = true;
    sys('(ช่วงต้นของเฟสนี้สมุดถอดรหัสยังเปิดให้เอง ตั้งแต่ด่าน 4-4 ต้องกดเปิดเอง)');
  }
  if (STRICT.has(phase) && !L.lv.softBook && !L.autoBook) {
    const el = note(`<button class="book">เปิดสมุดน้องล่าม</button>`, 'decwrap');
    el.querySelector('button').onclick = () => {
      L.decoderOpened = true;
      track('decoder', { lv: L.lv.id, phase: L.lv.phase });
      el.innerHTML = html;
      feed.scrollTop = feed.scrollHeight;
      renderSide();
      stepProgress();
    };
  } else note(html, 'decwrap');
}

async function powerScene() {
  const ov = $('#overlay');
  ov.className = 'overlay power show';
  ov.innerHTML = '<div>ป้าเซิร์ฟกำลังปิดเครื่อง…</div><div class="small">Stopping all services…</div>';
  await sleep(1800);
  ov.innerHTML = '<div>…เปิดเครื่องใหม่แล้ว</div>';
  await sleep(900);
  ov.className = 'overlay';
}

async function wipedScene() {
  const ov = $('#overlay');
  ov.className = 'overlay wiped show';
  ov.innerHTML = '<div>ป้าเซิร์ฟพังทั้งเครื่อง!</div><div class="small">rm -rf --no-preserve-root / ลบทุกอย่างตั้งแต่ราก ในเครื่องจริงไม่มีปุ่มย้อนเวลา<br>ครั้งนี้เกมย้อนเวลาให้ แต่ห้ามทำบนเครื่องจริงเด็ดขาด</div>';
  await sleep(4000);
  ov.className = 'overlay';
  loadLevel(L.idx, { replay: true, reset: true });
}

// ---------- pass / stars / hints ----------

function checkLevel() {
  if (L.passed) return;
  const g = gNow();
  const f = L.lv.fail && L.lv.fail(g);
  if (f) { sys(f, 'fail'); return; }
  if (L.lv.check(g)) return pass();
  // The command worked but the mission isn't done: say so, because a silent success looks like nothing happened.
  const r = g.res;
  if (r && r.code !== 0) {
    const n = (L.lv.errNudge && L.lv.errNudge(g)) || (STRICT.has(L.lv.phase) && findPatternHint(r));
    if (n && n !== L.lastNudge) { L.lastNudge = n; say([1, 2, 3].includes(L.lv.phase) ? 'lam' : 'root', n); }
  }
  if (!r || r.code !== 0) return;
  const early = [1, 2, 3].includes(L.lv.phase);
  if (early && !L.lv.tutorial && !L.silentShown && !r.stdout && !r.stderr) {   // level 0's own line says it
    L.silentShown = true;
    sys('✓ ไม่มีข้อความตอบกลับ = ทำสำเร็จแล้ว (Linux จะเงียบเมื่อทำเสร็จ และจะบ่นเฉพาะตอนมีปัญหา)', 'win');
  }
  if (typoHint(r)) return;
  if (lostHint(r)) return;
  const n = L.lv.nudge && L.lv.nudge(g);
  if (n && n !== L.lastNudge) {
    L.lastNudge = n;
    say(early ? 'lam' : 'root', n);
    return;
  }
  // It ran fine but ticked nothing: say so in the terminal (a look-around command needs no comment).
  if (L.lv.tutorial || !r.cmds.length || r.cmds.every(c => LOOK.has(c.name)) || stepsDone() > (L.doneN || 0)) return;
  const s = nextStep();
  if (s) tline(`คำสั่งทำงานแล้ว แต่ยังไม่ตรงกับข้อไหนในภารกิจ ข้อต่อไป: ${typeof s[0] === 'function' ? s[0](g) : s[0]}`);
}

// `find . "*.mua"`: find took the pattern as a second place to search. Phases 1-3 get this from Haiku's fix;
// in the strict phases พี่รูท says it (a short rule, not the full answer).
function findPatternHint(r) {
  const m = /^find: '([^']+)': No such file or directory$/m.exec(r.stderr);
  if (!m || !r.cmds.some(c => c.name === 'find') || !/[*?]|\.\w+$/.test(m[1])) return '';
  return `find เข้าใจว่า '${m[1]}' คือที่ที่จะเข้าไปค้น ไม่ใช่ชื่อที่หา ลืม -name หรือเปล่า? รูปแบบคือ find <ค้นที่ไหน> -name "<ชื่อ>"`;
}

// Levenshtein distance, small strings only.
function editDist(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

// Created something whose name is *almost* a name from the mission (scores.cvs vs scores.csv)?
// The command succeeded silently, so without this the player just sees "not passed" and no reason.
// Built a mission path in the wrong place? e.g. `cd projects` then `mkdir -p projects/2569/science`
// makes projects/projects/2569/science. Mission paths count from the level's starting folder.
function wrongPlaceHint(r) {
  const paths = (L.lv.mission.match(/[A-Za-z0-9_.\-]+(?:\/[A-Za-z0-9_.\-]+)+/g) || []);
  const created = (r.created || []).map(p => p.replace(/\/$/, ''));
  for (const w of paths) {
    const right = L.lv.cwd + '/' + w;
    if (L.fs.exists(right)) continue;
    const bad = created.find(p => p.endsWith('/' + w) && p !== right);
    if (!bad || L.placeSaid?.has(bad)) continue;
    (L.placeSaid ||= new Set()).add(bad);
    const where = L.sh.pretty(bad), from = L.sh.pretty(L.lv.cwd);
    if (STRICT.has(L.lv.phase)) say('root', `ไปสร้างไว้ที่ ${where} ซ้อนผิดชั้น path ในภารกิจนับจาก ${from} ดู prompt ว่าตอนนี้อยู่ไหน`);
    else say('lam', `เอ๊ะ ไปได้ ${where} ซ้อนกันผิดที่ เพราะตอนสั่งเราอยู่ใน ${L.sh.pretty()} แล้ว path ในภารกิจนับจาก ${from} นะ ลอง cd กลับไปที่ ${from} ก่อนแล้วสั่งใหม่`);
    return true;
  }
  return false;
}

function typoHint(r) {
  if (wrongPlaceHint(r)) return true;
  const wanted = [...new Set(L.lv.mission.match(/[A-Za-z0-9_][A-Za-z0-9_.\-]{2,}/g) || [])];
  for (const p of r.created || []) {
    const name = p.replace(/\/$/, '').split('/').pop();
    if (wanted.includes(name)) continue;
    const near = wanted.find(w => editDist(name.toLowerCase(), w.toLowerCase()) <= (w.length < 5 ? 1 : 2));
    if (!near || L.typoSaid?.has(name)) continue;
    (L.typoSaid ||= new Set()).add(name);
    const where = L.sh.pretty(p.replace(/\/$/, ''));
    if (STRICT.has(L.lv.phase)) say('root', `เพิ่งสร้าง ${where} แต่ภารกิจบอก ${near} อ่านชื่อทีละตัวดีๆ`);
    else say('lam', `เอ๊ะ เพิ่งสร้าง ${where} ขึ้นมา แต่ภารกิจบอกว่า ${near} นะ ชื่อต่างกันนิดเดียว เครื่องถือว่าเป็นคนละไฟล์เลย ลองดูชื่อด้วย ls แล้วแก้ด้วย mv`);
    return true;
  }
  return false;
}

// Relative path from one absolute dir to another, e.g. /a/b/c -> /a/x  =>  ../../x
function relPath(from, to) {
  const f = from.split('/').filter(Boolean), t = to.split('/').filter(Boolean);
  let i = 0;
  while (i < f.length && i < t.length && f[i] === t[i]) i++;
  return [...Array(f.length - i).fill('..'), ...t.slice(i)].join('/') || '.';
}

// Wandered somewhere the mission doesn't need? Say where they are and how to get back.
// "On track" = at the target, on the way to it (an ancestor), or inside it.
function lostHint(r) {
  const cwd = L.sh.cwd;
  const target = L.lv.target || L.lv.cwd;
  const phase = L.lv.phase;
  const early = [1, 2, 3].includes(phase);
  if (r.cmds.some(c => c.name === 'ls' && c.code === 0) && !r.stdout && early) {
    sys('(ห้องนี้ว่างเปล่า ls เลยไม่แสดงอะไร)', '');
  }
  if (!r.cmds.some(c => c.name === 'cd')) return false;
  const onTrack = cwd === target || target.startsWith(cwd + '/') || cwd.startsWith(target + '/') || cwd === '/';
  if (onTrack || cwd === L.lostAt) return false;
  L.lostAt = cwd;
  const here = L.sh.pretty(cwd), back = relPath(cwd, target), goal = L.sh.pretty(target);
  if (phase === 1 || phase === 2) say('lam', `ตอนนี้เราอยู่ที่ ${here} ซึ่งไม่ใช่ที่ที่ภารกิจต้องการนะ (ต้องไปที่ ${goal}) หลงแล้วไม่เป็นไร ถอยกลับด้วย cd ${back}  หรือ cd .. เพื่อถอยทีละชั้น`);
  else if (phase === 3) say('lam', `หลงมาที่ ${here} แล้วนะ ภารกิจอยู่ที่ ${goal} ถอยออกทีละชั้นด้วย cd .. แล้ว ls ดูทาง`);
  else say('root', `ดู prompt สิ ตอนนี้อยู่ที่ ${here} ไม่ใช่ที่ที่ต้องทำภารกิจ`);
  return true;
}

function calcStars() {
  const p = L.lv.phase;
  let s;
  if (L.lv.tutorial) s = 3;   // practice levels: typing the examples through is the whole job
  else if (p === 1) s = L.typedReal && !L.ranForYou ? 3 : 2;
  else if (p === 2 || p === 3) s = L.typedReal && !L.aiUsed ? 3 : 2;
  else { s = L.attempts <= 3 ? 2 : 1; if (!L.decoderOpened && L.hint < 2) s = 3; }
  if (p === 3 && L.hint >= 1) s = Math.min(s, 2);   // in phase 3 the command name is the whole question
  if (L.hint >= 3) s = Math.min(s, 1);
  else if (L.hint >= 2) s = Math.min(s, 2);
  return s;
}

const starStr = n => '★'.repeat(n) + '☆'.repeat(3 - n);

async function pass() {
  L.passed = true;
  L.stars = calcStars();
  const id = L.lv.id;
  progress.stars[id] = Math.max(progress.stars[id] || 0, L.stars);
  progress.unlocked = Math.max(progress.unlocked, Math.min(L.idx + 1, LEVELS.length - 1));
  progress.unlockedId = LEVELS[progress.unlocked].id;
  for (const c of L.lv.cards || []) if (!progress.cards.includes(c)) progress.cards.push(c);
  // Practice levels don't count as "met before": phase 1 should still run ls for you in 1-1.
  // Only what the player typed, or what this level teaches: not whatever น้องล่ามpicked on her own.
  const taught = new Set([...(L.lv.solution || '').split(/[\s|;&()]+/), ...(L.lv.cards || [])]);
  if (!L.lv.tutorial) for (const r of L.hist) for (const c of r.cmds)
    if (c.code === 0 && KNOWN.has(c.name) && !progress.used[c.name] && (!r.translated || taught.has(c.name))) progress.used[c.name] = id;
  save();
  track('pass', { lv: id, phase: L.lv.phase, live: L.live, stars: L.stars, attempts: L.attempts, hints: L.hint, ai: L.aiUsed,
    typedReal: L.typedReal, decoder: L.decoderOpened, ms: Date.now() - L.t0, looked: lookedFirst() });
  for (const [who, t] of L.lv.outro || []) { await sleep(200); say(who, t); }
  if (L.attempts <= 2 && !L.hint && !L.aiUsed && !L.lastTranslated || Date.now() - L.t0 < 20000) emote('tooGood');   // after the outro is queued
  if (L.lv.lamSleeps) stage?.setAsleep(true);
  if (L.lv.cutsceneAfter) {
    await sleep(L.lv.outro?.length ? 2500 : 600);
    for (const name of [].concat(L.lv.cutsceneAfter)) await cutscene(name);
  }
  stage?.setAsleep(lamAsleep() || !!L.lv.lamSleeps);
  const cards = (L.lv.cards || []).map(c => `<span class="cardchip">${esc(c)}</span>`).join(' ');
  const el = note(`<div class="passbox"><div class="pt">ผ่านด่าน ${esc(id)}</div>` +
    (cards ? `<div>ได้การ์ดคำสั่ง ${cards}</div>` : '') +
    `<div class="stars">${starStr(L.stars)}</div>` +
    `<div class="why">${esc(starWhy())}</div>` +
    `<div class="btns">${L.idx < LEVELS.length - 1 ? `<button class="next">${checkpointBefore(L.idx + 1) && !progress.quiz[checkpointBefore(L.idx + 1)]?.passed ? 'เช็กพอยต์ของป้าเซิร์ฟ →' : 'ด่านถัดไป →'}</button>` : ''}<button class="again">เล่นด่านนี้อีกรอบ</button></div></div>`, 'pass');
  el.querySelector('.next')?.addEventListener('click', () => {
    const cp = checkpointBefore(L.idx + 1);
    if (cp && !progress.quiz[cp]?.passed) openQuiz(cp, L.idx + 1);   // what the button says, replay or not
    else loadLevel(L.idx + 1);
  });
  el.querySelector('.again').addEventListener('click', () => loadLevel(L.idx, { replay: true, reset: true }));
  if (L.lv.phase === 1 && !L.lv.tutorial && L.stars < 3 && L.lastTranslated && L.hint < 3) {
    L.challenge = true;
    sys(`ท้าพิมพ์เอง: พิมพ์คำสั่งจริง (บรรทัดสีเทา ↳ ในเทอร์มินัล) ด้วยมือตัวเองเพื่อรับดาวที่ 3`, 'mission');
  }
  renderSide();
}

// "Look before you delete" (research indicator): in a level where something got deleted, was there a look first
// (ls / cat / find without -delete, or น้องล่าม's preview)? null when nothing was deleted.
function lookedFirst() {
  const cmds = L.hist.flatMap(r => r.cmds);
  const del = cmds.findIndex(c => c.code === 0 && (c.name === 'rm' || (c.name === 'find' && c.args.includes('-delete')) ||
    (c.name === 'xargs' && c.args[0] === 'rm')));
  if (del < 0) return null;
  return !!L.looked || cmds.slice(0, del).some(c => ['ls', 'cat'].includes(c.name) || (c.name === 'find' && !c.args.includes('-delete')));
}

function starWhy() {
  const p = L.lv.phase;
  if (L.hint >= 3) return 'ใช้เฉลยของพี่รูท ดาวสูงสุด 1';
  if (L.lv.tutorial) return 'ซ้อมครบทุกข้อ ได้ครบ 3 ดาว';
  if (p === 1) return L.stars === 3 ? 'พิมพ์คำสั่งจริงเองทั้งด่าน ได้ครบ 3 ดาว!' : 'ดาว 3: พิมพ์คำสั่งจริงเองทั้งด่าน ไม่ให้น้องล่ามรันให้';
  if (p === 3 && L.hint >= 1) return 'ใช้คำใบ้ชื่อคำสั่ง ดาวสูงสุด 2';
  if (p === 2 || p === 3) return L.stars === 3 ? 'พิมพ์คำสั่งจริงเองทั้งด่าน ไม่ต้องให้น้องล่ามแปล!' : 'ดาว 3: พิมพ์คำสั่งจริงเองทั้งด่านโดยไม่ต้องแปล';
  const book = L.autoBook ? 'สมุดถอดรหัสเปิดให้เองเพราะผิดติดกัน' : L.lv.softBook ? 'ด่านนี้สมุดถอดรหัสเปิดให้เอง' : L.decoderOpened ? 'เปิดสมุดถอดรหัส' : '';
  if (L.stars === 3) return book ? `${book} แต่ไม่ได้ใช้คำใบ้ขั้น 2 ขึ้นไป ได้ครบ 3 ดาว` : L.hint ? 'ไม่ได้เปิดสมุดถอดรหัส ใช้แค่คำใบ้ชื่อคำสั่ง ได้ครบ 3 ดาว' : 'ไม่ได้เปิดสมุดถอดรหัสและไม่ใช้คำใบ้เลย อ่าน error เองเป็นแล้ว!';
  const why = [book, L.hint >= 2 ? `ใช้คำใบ้ขั้น ${L.hint}` : '', L.attempts > 3 ? `พิมพ์ ${L.attempts} ครั้ง` : ''].filter(Boolean).join(' · ');
  return `ดาว 3: ผ่านโดยไม่เปิดสมุดถอดรหัสและไม่ใช้คำใบ้ขั้น 2 ขึ้นไป (ครั้งนี้: ${why || 'พิมพ์ ' + L.attempts + ' ครั้ง'})`;
}

async function challenge(text) {
  const norm = s => s.trim().replace(/\s+/g, ' ').replace(/\/(\s|$)/g, '$1');
  if (!hasThai(text) && norm(text) === norm(L.lastTranslated)) {
    L.challenge = false;
    // Show what the typed command does, on a copy of the machine from just before น้องล่าม ran it: the level is
    // already won and its world must stay as it is.
    const twin = new Shell(L.before?.fs.clone() || L.fs.clone(), io, { cwd: L.before?.cwd || L.sh.cwd, password: L.lv.password || 'pass123', programs: L.lv.programs });
    twin.sudoAuth = L.sh.sudoAuth;
    await twin.exec(text);
    L.stars = 3;
    progress.stars[L.lv.id] = 3;
    save();
    sys('พิมพ์เองได้แล้ว! ได้ครบ 3 ดาว คนใช้ Linux จริงพิมพ์แบบนี้แหละ', 'win');
    renderSide();
  } else {
    sys(`ยังไม่ตรงนะ คำสั่งจริงคือ ${L.lastTranslated} (หรือกด "ด่านถัดไป" ข้ามได้)`, 'fail');
  }
}

function useHint() {
  if (!L || L.passed || L.hint >= 3) return;
  L.hint++;
  track('hint', { lv: L.lv.id, phase: L.lv.phase, step: L.hint });
  if (L.hint === 1) say('lung', 'คำสั่งที่อาจต้องใช้: ' + L.lv.hint1.join('  ·  '));
  else if (L.hint === 2) {
    // The step between "which commands" and the answer: the answer's shape, names left blank.
    const sk = skeleton(L.lv.solution, KNOWN);
    note(`<span class="tag">สมุดน้องล่าม: โครงคำสั่ง</span><code class="cmdt big">${esc(sk.text)}</code>` +
      `<div class="explain">${sk.blanks ? `${BLANK} = ส่วนที่ต้องเติมเอง (ชื่อไฟล์ โฟลเดอร์ หรือตัวเลือก) ดูชื่อได้จากภารกิจ หรือพิมพ์ ls` : 'คำสั่งนี้สั้นมาก ไม่มีชื่อให้เติม พิมพ์ตามนี้แล้วกด Enter ได้เลย'}</div>`, 'trans');
    const lastErr = [...L.hist].reverse().find(r => r.stderr);
    const d = lastErr && decode(lastErr.stderr.split('\n')[0]);
    if (d) {
      L.decoderOpened = true;
      say('lam', `(จากสมุด) error ล่าสุดคือ ${d.who} บ่นเรื่อง "${d.what || '-'}" เพราะ${d.why || 'อ่านไม่ออก'} ${d.tip ? '→ ' + d.tip : ''}`);
    }
  } else say('root', 'เฉลย: ' + L.lv.solution);
  renderSide();
}

// ---------- side panel ----------

// Multi-part missions show a checklist, so the player can see what's done and what's left.
function renderSteps() {
  const el = $('#steps');
  if (!L.lv.steps) { el.innerHTML = ''; return; }
  const g = gNow();
  // Optional steps (good habits like "look before you delete") are marked as recommended, never as missing.
  // The first unfinished step is "now": shown brighter, so the player knows what to do next.
  const now = L.lv.steps.findIndex(([, done, o]) => !o?.optional && !done(g));
  el.innerHTML = L.lv.steps.map(([t, done, o], i) =>
    `<li class="${done(g) ? 'ok' : o?.optional ? 'opt' : i === now ? 'now' : ''}">${done(g) ? '<span class="sr-only">ทำแล้ว: </span>' : ''}${esc(typeof t === 'function' ? t(g) : t)}${o?.optional ? ' <small>(แนะนำ)</small>' : ''}</li>`).join('');
}

function renderSide() {
  if (!L) return;
  const lv = L.lv;
  $('#lvid').textContent = lv.id + (lv.boss ? ' · บอส' : '');
  $('#reset').disabled = false;
  $('#lvtitle').textContent = lv.title;
  $('#lvphase').textContent = `${phaseLabel(lv.phase)} · ${PHASES[lv.phase].name}`;
  $('#mission').textContent = lv.mission;
  // Windows comparison + a link to the Piki page(s) this level introduces.
  const pages = PIKI_PAGES.filter(p => p.at === lv.id);
  $('#gui').hidden = !GUI[lv.id] && !pages.length;
  $('#gui').innerHTML = (GUI[lv.id] ? icon('mouse', 13) + esc(GUI[lv.id]) : '') +
    (pages.length ? `${GUI[lv.id] ? ' · ' : ''}${icon('book', 13)}${pages.map(p => `<a href="#" data-pk="${p.id}">${esc(p.title)}</a>`).join(', ')}` : '');
  $('#gui').title = 'เทียบกับ Windows · รูปหนังสือ = อ่านละเอียดใน Piki';
  $('#gui').querySelectorAll('[data-pk]').forEach(a => { a.onclick = e => { e.preventDefault(); openPiki(a.dataset.pk); }; });
  renderSteps();
  const best = progress.stars[lv.id] || 0;
  $('#lvstars').textContent = L.passed ? starStr(L.stars) : best ? `สถิติ ${starStr(best)}` : '☆☆☆';
  const hb = $('#hint');
  hb.disabled = L.passed || L.hint >= 3;
  // Short label; what the next hint costs goes in the tooltip (the panel was getting crowded).
  hb.innerHTML = icon('bulb') + (L.hint >= 3 ? 'ใบ้ครบแล้ว' : `คำใบ้ ${L.hint + 1}/3`);
  hb.title = hintCost(L.hint);
  $('#hintnote').textContent = '';

  // level map
  const map = $('#map');
  map.innerHTML = '';
  for (const ph of PHASE_ORDER) {
    const g = document.createElement('div');
    g.className = 'mapgroup';
    g.innerHTML = `<div class="mg">${phaseLabel(ph)}</div>`;
    const row = document.createElement('div');
    row.className = 'mrow';
    LEVELS.forEach((x, i) => {
      if (x.phase !== ph) return;
      const b = document.createElement('button');
      const s = progress.stars[x.id] || 0;
      b.className = 'lvbtn' + (i === L.idx ? ' cur' : '') + (s ? ' done' : '') + (x.boss ? ' boss' : '');
      b.disabled = i > progress.unlocked;
      b.innerHTML = `<span>${x.id}</span><small>${s ? '★'.repeat(s) : ''}</small>`;
      b.title = x.title;
      b.onclick = () => { closeMap(); loadLevel(i); };
      row.appendChild(b);
    });
    if (CHECKPOINTS[ph]) {   // the phase's checkpoint quiz, at the end of its row
      const next = LEVELS.findIndex((x, i) => i > 0 && checkpointBefore(i) === ph);
      const q = progress.quiz[ph];
      const b = document.createElement('button');
      b.className = 'lvbtn cp' + (q?.passed ? ' done' : '');
      b.disabled = next < 0 || next > progress.unlocked;
      b.innerHTML = `<span>✓${ph}</span><small>${q ? q.best + '/5' : ''}</small>`;
      b.title = CHECKPOINTS[ph].title;
      b.onclick = () => { closeMap(); openQuiz(ph, next); };
      row.appendChild(b);
    }
    g.appendChild(row);
    map.appendChild(g);
  }
  // The opening is always watchable; later scenes unlock once seen in play.
  const scenes = Object.keys(SCENE_NAMES).filter(k => k === 'intro' || progress.seen[k]);
  $('#scenes').innerHTML = scenes.map(k => `<button class="scenebtn" data-scene="${k}">▶ ${esc(SCENE_NAMES[k])}</button>`).join('');
  $('#scenes').querySelectorAll('button').forEach(b => { b.onclick = () => cutscene(b.dataset.scene); });
  $('#cards').innerHTML = progress.cards.length ? progress.cards.map(c => `<span class="cardchip">${esc(c)}</span>`).join('') : '<span class="muted">ยังไม่มีการ์ด</span>';
  const total = Object.values(progress.stars).reduce((a, b) => a + b, 0);
  $('#total').textContent = `★ ${total}/${LEVELS.length * 3}`;
}

$('#hint').onclick = useHint;
function hintCost(step) {
  return [L.lv.phase === 3 ? 'ขั้น 1 ลุงภารโรง: ชื่อคำสั่งที่ต้องใช้ (เฟสนี้ดาวสูงสุดเหลือ 2)' : 'ขั้น 1 ลุงภารโรง: คำสั่งที่อาจต้องใช้ (ไม่หักดาว)',
    'ขั้น 2 สมุดน้องล่าม: โครงคำสั่งให้เติมชื่อเอง (ดาวสูงสุดเหลือ 2)', 'ขั้น 3 พี่รูท: เฉลย (ดาวสูงสุดเหลือ 1)'][step] || '';
}

// ---------- help that comes to the player ----------
// Most stuck players never press the hint button, and a new player may not know what the box accepts at all.
// After a few inputs with no step done, or a long silence, the game says what can be typed here and puts the next
// kind of help one click away.
// What a level's checks look at. asked = lessons น้องล่าม gave this level (phase 2), decoderOpened = notebook used.
function gNow() {
  return { fs: L.fs, sh: L.sh, res: L.hist[L.hist.length - 1], hist: L.hist, asked: L.asked || 0, decoderOpened: !!L.decoderOpened };
}
// The first required step not done yet (null when all are done).
function nextStep() {
  if (!L?.lv.steps) return null;
  const g = gNow();
  return L.lv.steps.find(([, done, o]) => !o?.optional && !done(g)) || null;
}
const stepsDone = () => {
  const g = gNow();
  return (L.lv.steps || []).filter(([, done]) => done(g)).length;
};
// A step got done (by a command, a question to น้องล่าม, or opening the notebook): tick it, and in a .5 level
// introduce the next one and move the hint under the input.
function stepProgress() {
  const d = stepsDone();
  if (d <= (L.doneN || 0)) return false;
  L.doneN = d; L.noProg = 0;
  const s = nextStep();
  if (s?.[2]?.say && !L.passed) say(L.lv.coach || 'lam', s[2].say);
  renderSteps();
  setPrompt();
  return true;
}
function afterInput() {
  armIdle();
  if (L.passed) return;
  if (stepProgress()) return;
  L.noProg = (L.noProg || 0) + 1;
  if (L.noProg % (STRICT.has(L.lv.phase) ? 3 : 4) === 0) offerHelp('tries');
}
let idleT = 0;
function armIdle(ms = 70000) {
  clearTimeout(idleT);
  const lv = L?.lv;
  idleT = setTimeout(() => {
    if (!L || L.lv !== lv || L.passed || L.idleOffered || quizOpen) return;
    if (busy || pending || input.value || document.hidden || $('#overlay').classList.contains('show')) return armIdle(30000);
    L.idleOffered = true;
    offerHelp('idle');
  }, ms);
}
function offerHelp(why) {
  if ((L.offers || 0) >= 3) return;
  L.offers = (L.offers || 0) + 1;
  const ph = L.lv.phase;
  const g = gNow();
  const i = (L.lv.steps || []).findIndex(([, done, o]) => !o?.optional && !done(g));
  // A card from น้องล่าม is still waiting to be typed: that is the next move, not another sentence.
  const eg = L.cardUp ? null : EG[L.lv.id]?.[Math.max(i, 0)];
  const msg = L.cardUp ? 'น้องล่ามบอกคำสั่งไว้แล้วในกล่องข้างบน พิมพ์คำสั่งนั้นลงในช่องพิมพ์ด้วยตัวเอง (เติมช่องว่างถ้ามี) แล้วกด Enter'
    : ph === 1 ? 'ไม่รู้จะพิมพ์อะไรใช่ไหม? บอกสิ่งที่อยากให้เครื่องทำเป็นภาษาไทยธรรมดาในช่องพิมพ์ข้างล่าง แล้วกด Enter น้องล่ามจะแปลให้'
    : ph === 2 ? 'ติดอยู่หรือเปล่า? ถามน้องล่ามเป็นภาษาไทยได้ น้องจะบอกโครงคำสั่ง แล้วเธอพิมพ์คำสั่งนั้นเองในช่องเดียวกัน'
    : ph === 3 ? 'ติดอยู่หรือเปล่า? เฟสนี้คำแรกต้องเป็นชื่อคำสั่งจริง (เช่น ls cd cp) ส่วนที่เหลือพิมพ์เป็นภาษาไทยได้'
    : 'ติดอยู่หรือเปล่า? อ่าน error บรรทัดล่าสุดทีละส่วน (ใครบ่น : เรื่องอะไร : เพราะอะไร) แล้วค่อยแก้ทีละจุด';
  const el = note(`<div>${esc(msg)}</div><div class="helpbtns">` +
    (eg ? `<button class="eg" title="กดแล้วประโยคจะไปอยู่ในช่องพิมพ์ กด Enter เพื่อส่ง">ลองประโยคนี้: ${esc(eg)}</button>` : '') +
    (L.hint < 3 ? `<button class="hb">${icon('bulb', 14)}คำใบ้ ${L.hint + 1}/3</button>` : '') +
    (ph !== 1 && ph !== 2 ? `<button class="pk">${icon('book', 14)}เปิด Piki</button>` : '') + '</div>', 'sys stuck');
  el.querySelector('.eg')?.addEventListener('click', () => { input.value = eg; input.focus(); });
  const hb = el.querySelector('.hb');
  if (hb) { hb.title = hintCost(L.hint); hb.onclick = () => { hb.disabled = true; useHint(); }; }
  el.querySelector('.pk')?.addEventListener('click', () => openPiki());
  track('stuck_offer', { lv: L.lv.id, phase: ph, why, tries: L.noProg || 0, ms: Date.now() - L.t0 });
}
// "All levels" slides up over the side panel with its close button always at the top.
function closeMap() { $('#mappanel').hidden = true; }
$('#mapbtn').onclick = () => { $('#mappanel').hidden = false; };
$('#mapclose').onclick = closeMap;
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#mappanel').hidden) closeMap(); });
// Who is playing, top of the side panel.
$('#player').innerHTML = session
  ? `<b>${esc(session.name || '')}</b> @${esc(session.username || '')}<button class="linkbtn" id="signout">ออกจากระบบ</button>`
  : `บันทึกในเบราว์เซอร์นี้เท่านั้น<button class="linkbtn" id="signin-btn">ลงชื่อเข้าเล่น</button>`;
$('#signout')?.addEventListener('click', signOut);
$('#signin-btn')?.addEventListener('click', () => { try { localStorage.removeItem('lamshell.mode'); sessionStorage.removeItem('lamshell.mode'); } catch {} location.reload(); });
const soundBtn = $('#sound');
// Line icons (same stroke style as the window buttons), not emoji.
const SPEAKER = '<path d="M2 6h2.5L8 3v10L4.5 10H2z" fill="currentColor" stroke="none"/>';
const ICON_ON = `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round">${SPEAKER}<path d="M10.5 5.8a3 3 0 0 1 0 4.4"/><path d="M12.4 3.9a5.7 5.7 0 0 1 0 8.2"/></svg>`;
const ICON_OFF = `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round">${SPEAKER}<path d="M10.5 6l4 4M14.5 6l-4 4"/></svg>`;
const showSound = () => {
  soundBtn.innerHTML = isMuted() ? ICON_OFF : ICON_ON;
  soundBtn.classList.toggle('off', isMuted());
  soundBtn.title = isMuted() ? 'เปิดเสียงพากย์' : 'ปิดเสียงพากย์';
  soundBtn.setAttribute('aria-label', soundBtn.title);
};
soundBtn.onclick = () => { setMuted(!isMuted()); showSound(); };
showSound();
$('#reset').onclick = () => L && loadLevel(L.idx, { replay: true, reset: true });
function resetAll() {
  progress = { unlocked: 0, unlockedId: LEVELS[0].id, stars: {}, cards: [], seen: {}, quiz: {}, used: {} };
  save();
  forgetWorld();
  clearJournal();
  loadLevel(0);
}
$('#wipe').onclick = () => {
  if (!confirm('ล้างความคืบหน้าทั้งหมด (ดาว/การ์ด) ใช่ไหม?')) return;
  resetAll();
};

(async () => {
  const st = await aiStatus();
  const el = $('#ai');
  el.textContent = st.ok ? '' : 'แปลแบบออฟไลน์';
  el.title = st.ok ? '' : 'ไม่มี AI: น้องล่ามแปลจากพจนานุกรมในเกม (ประโยคง่ายๆ ใช้ได้)';
  el.className = 'ai ' + (st.ok ? 'on' : 'off');
  const start = Math.min(progress.unlocked, LEVELS.length - 1);
  loadLevel(start);
})();
