// Offline interpreter: a small Thai phrase dictionary used when Claude is unreachable (no server, or the web demo).
// It covers the everyday sentences of phases 1-3 ("ดูไฟล์", "เข้าห้องพักครู", "ก๊อปการบ้านไปไว้ใน backup",
// "ls ไฟล์ที่ซ่อนอยู่", ...) and returns the same shape as server.py: { command, confidence, explain, parts, reply }.
// It follows the same rules as the AI prompt: translate literally (errors are the lesson), never add sudo unless the
// player asked for admin rights, and in phase 3 keep the command name the player typed.

// Thai words for places and files that have no Thai name in the level's own aliases.
const PLACES = {
  'ห้องพักครู': 'teachers_room', 'ห้องครู': 'teachers_room', 'ห้องแล็บ': 'lab', 'แล็บ': 'lab', 'ห้องทดลอง': 'lab',
  'ห้องสมุด': 'library', 'ชมรม': 'club', 'โรงยิม': 'gym', 'ยิม': 'gym', 'เวที': 'stage', 'ห้องเก็บของ': 'storage',
  'ห้องเซิร์ฟเวอร์': 'server_room', 'เซิร์ฟเวอร์': 'server_room', 'ห้องสอบ': 'exam_room2', 'ตู้เซฟ': 'vault',
  'ที่หลบภัย': 'backup', 'อัลบั้ม': 'photos', 'รูปภาพ': 'photos', 'โครงงาน': 'projects',
  'ดาวน์โหลด': 'Downloads', 'บันทึก': 'notes', 'รายงาน': 'report.txt', 'คะแนน': 'scores.csv', 'จดหมาย': 'letter.txt',
  'การบ้าน': 'homework.txt', 'ข้อสอบ': 'exam.txt', 'รูปรุ่น': 'class_photo.jpg', 'เกรด': 'grades.txt', 'ไวรัส': 'virus.exe', 'log': 'system.log',
};
// รูท but not the รูท inside ครูที่/ครูทำ/ครูทุก (a Thai vowel or tone mark right after it = another word).
const SUDO = /sudo|สิทธิ์|สิทธิ|แอดมิน|admin|root|(?<!ค)รูท(?![\u0E30-\u0E3A\u0E47-\u0E4E])|ผู้ดูแล/i;

const GLOSS = {
  ls: 'list = ดูรายชื่อของในห้อง', cd: 'change directory = ย้ายไปอยู่ห้องอื่น', cat: 'แสดงเนื้อหาไฟล์บนจอ',
  mkdir: 'make directory = สร้างโฟลเดอร์', cp: 'copy = ก๊อป ของเดิมยังอยู่', mv: 'move = ย้าย (หรือเปลี่ยนชื่อ)',
  rm: 'remove = ลบ ไม่มีถังขยะ', find: 'ค้นหา ลงไปทุกห้องข้างใน', sudo: 'ทำในนามแอดมิน (root)', poweroff: 'ปิดเครื่อง',
  pwd: 'print working directory = บอกว่าตอนนี้อยู่ที่ไหน', touch: 'สร้างไฟล์เปล่า (ถ้ามีอยู่แล้วก็แค่อัปเดตเวลา)',
  '-a': 'all = รวมไฟล์ที่ซ่อนอยู่', '-l': 'แสดงแบบละเอียด', '-r': 'recursive = ทั้งโฟลเดอร์ ลงไปทุกชั้น',
  '-p': 'สร้างชั้นที่ยังไม่มีให้ครบ', '-name': 'ค้นจากชื่อ', '-type': 'ชนิดของที่หา', f: 'f = ไฟล์ (ไม่เอาโฟลเดอร์)',
  '-size': 'ขนาด', '.': 'ห้องที่อยู่ตอนนี้ (และทุกห้องข้างใน)', '..': 'ห้องที่ใหญ่กว่าหนึ่งชั้น', '~': 'บ้านของเรา (/home/student)',
};

// Thai vowel typos: ุ/ู and ิ/ี are folded together on both sides (the text and every keyword) before matching.
const nz = s => s.replace(/ุ/g, 'ู').replace(/ิ/g, 'ี');
const reCache = new Map();
const nzRe = re => reCache.get(re) || (reCache.set(re, new RegExp(nz(re.source), re.flags)), reCache.get(re));
// Teen speech: รัย/ไร = อะไร, มั่ง = บ้าง.
const slang = s => nz(s).replace(/รัย/g, 'อะไร').replace(/(?<!อะ)ไร(?![่-๋])/g, 'อะไร').replace(/มั่ง/g, 'บ้าง');

// The folder listing sent with each request ("name/", "  nested.txt", "big.iso (700M)") -> entries with their path.
function parseTree(tree) {
  const top = [], all = [], byPath = new Map(), stack = [];
  for (const line of (tree || '').split('\n')) {
    const m = /^( *)(.+?)(\/)?(?: \((\d+)M\))?$/.exec(line);
    if (!m || !m[2] || m[2] === '(ว่างเปล่า)') continue;
    const depth = m[1].length / 2;
    stack.length = depth;
    stack[depth] = m[2];
    const e = { name: m[2], dir: !!m[3], mb: m[4] ? +m[4] : 0, depth, path: stack.join('/') };
    all.push(e);
    byPath.set(e.path, e);
    if (!depth) top.push(e);
  }
  return { top, all, byPath };
}

const quote = n => (/[\s*?]/.test(n) ? `"${n}"` : n);
const stem = n => n.replace(/\.[^.]+$/, '');

// The one tree entry at the end of dirs/base (dirs = folder names, base = file or folder name), or null.
// A bare name may also match a file without its extension (day1 -> day1.txt) when stemOk.
function findPath(T, dirs, base, stemOk) {
  const tail = base ? [...dirs, base] : dirs;
  if (!tail.length) return null;
  const hits = T.all.filter(e => {
    const segs = e.path.split('/');
    if (segs.length < tail.length) return false;
    const mine = segs.slice(-tail.length);
    for (let i = 0; i < tail.length - 1; i++) if (mine[i] !== tail[i]) return false;
    const a = mine[tail.length - 1], b = tail[tail.length - 1];
    return a === b || (stemOk && !e.dir && !b.includes('.') && stem(a) === b);
  });
  if (hits.length === 1) return hits[0].path;
  const exact = hits.filter(e => e.path === tail.join('/'));
  return exact.length === 1 ? exact[0].path : null;
}

const GAP_IN = /^\s*(ที่\s*)?(อยู่\s*)?(ข้าง)?ใน\s*(ห้อง|โฟลเดอร์|แฟ้ม)?\s*$/, GAP_SP = /^\s*(ห้อง|โฟลเดอร์)?\s*$/;

// Names the player mentioned, in order: English words that match something here, and Thai words from the aliases.
// A name that is not in this folder becomes its path when it sits once deeper in the tree ("day1" -> lab/notes/day1.txt),
// and "X ใน(ห้อง) A B" / "A B" join into A/B/X when that path exists.
function namesIn(text, req, T, { resolve = true, keepLast = false } = {}) {
  const found = [];
  const aliases = { ...PLACES };
  for (const [k, v] of Object.entries(req.aliases || {})) aliases[k] = String(v).split(/\s/)[0];
  const here = T.top.map(e => e.name);
  const add = (name, at, end) => { if (name && !found.some(f => f.name === name)) found.push({ name, at, end }); };
  const keys = Object.keys(aliases).map(k => [k, nz(k)]);
  for (const [k, th] of keys) {
    const at = text.indexOf(th);
    if (at >= 0 && !keys.some(([, o]) => o !== th && o.includes(th) && text.includes(o))) add(aliases[k], at, at + th.length);
  }
  const low = text.toLowerCase();
  let scan = text;
  // names with a separator also written with spaces: "teachers room" = teachers_room
  for (const e of T.all) {
    if (e.name.length < 4 || !/[ _-]/.test(e.name)) continue;
    for (const v of [e.name, e.name.replace(/[_-]/g, ' ')]) {
      const i = low.indexOf(v.toLowerCase());
      if (i >= 0) { add(e.name, i, i + v.length); scan = scan.slice(0, i) + ' '.repeat(v.length) + scan.slice(i + v.length); break; }
    }
  }
  // "รูป" / "วิดีโอ" with no name: the one picture/video in this room, if there is exactly one.
  for (const [re, ext] of [[/รูป(?!ภาพ|รุ่น)/, /\.(jpe?g|png|gif)$/i], [/วิดีโอ|วีดีโอ|คลิป/, /\.(mp4|mkv|mov)$/i]]) {
    const m = re.exec(text), hits = T.top.filter(e => !e.dir && ext.test(e.name));
    if (m && hits.length === 1) add(hits[0].name, m.index, m.index + m[0].length);
  }
  for (const m of scan.matchAll(/[A-Za-z0-9_.~\-/"]+/g)) {
    const w = m[0].replace(/"/g, '');
    if (/^(sudo|ls|cd|cat|mkdir|cp|mv|rm|find|pwd|poweroff|mb|m|gb|copy|move|delete|remove|search|list|go|read|into|to|in|all|hidden|file|files|folder|home|back|new|make|create|please|the|a)$/i.test(w) || /^\d+$/.test(w) || /^-/.test(w)) continue;
    const exact = here.find(n => n.toLowerCase() === w.toLowerCase());
    const close = exact || here.find(n => n.toLowerCase().startsWith(w.toLowerCase()) && w.length >= 3);
    add(close || w, m.index, m.index + m[0].length);
  }
  const items = found.sort((a, b) => a.at - b.at);
  if (!resolve) return items.map(f => f.name);

  const out = [];
  for (let i = 0; i < items.length; i++) {
    const f = items[i];
    // following names joined to this one: "X ใน A B" (A/B/X) or, for folders, "A B" (A/B)
    const chain = [];
    let end = f.end, gapRe = GAP_IN;
    for (let k = i + 1; k < items.length && gapRe.test(text.slice(end, items[k].at)); k++) { chain.push(items[k]); end = items[k].end; gapRe = GAP_SP; }
    let hit = null, used = 0;
    for (let n = chain.length; n >= 1 && !hit; n--) {
      const dirs = chain.slice(0, n).flatMap(c => c.name.split('/'));
      hit = findPath(T, dirs, f.name, true);
      used = n;
    }
    if (!hit && items[i + 1] && GAP_SP.test(text.slice(f.end, items[i + 1].at))) {
      const run = [f];
      for (let k = i + 1, e2 = f.end; k < items.length && GAP_SP.test(text.slice(e2, items[k].at)); k++) { run.push(items[k]); e2 = items[k].end; }
      for (let n = run.length; n >= 2 && !hit; n--) { hit = findPath(T, run.slice(0, n).flatMap(c => c.name.split('/')), '', false); used = n - 1; }
    }
    if (hit) { out.push({ name: hit }); i += used; } else out.push({ name: f.name });
  }
  // a lone name that is not here: its one match deeper down
  const names = out.map(o => o.name);
  return names.map((n, i) => {
    if (T.byPath.has(n) || (keepLast && i === names.length - 1 && names.length > 1)) return n;
    const dirs = names.filter((o, j) => j !== i && !o.includes('.'));
    const hit = findPath(T, [], n, !(i === names.length - 1 && names.length >= 2));
    if (hit) return hit;
    const bases = T.all.filter(e => e.name === n || (!e.dir && !n.includes('.') && stem(e.name) === n));
    const narrow = bases.filter(e => dirs.some(d => e.path.split('/').slice(0, -1).includes(d)));
    return narrow.length === 1 ? narrow[0].path : n;
  });
}

const kindOf = (T, name) => { const e = T.byPath.get(String(name).replace(/\/+$/, '')); return e ? (e.dir ? 'dir' : 'file') : /\/$/.test(name) ? 'dir' : null; };
const isDir = (T, name) => kindOf(T, name) === 'dir';
const sizeOver = text => { const m = /(?:ใหญ่|เกิน|มากกว่า|>)\D{0,12}(\d+)\s*(?:mb|m|เมก|เม็ก)?/i.exec(text); return m ? +m[1] : 0; };

// find: a full file name (with an extension) is searched exactly, a word or part of a name gets wildcards.
function findCmd(text, plainFirst, where, sudo) {
  const full = (text.match(/[a-z0-9_\-]+\.[a-z0-9]+/) || [])[0];
  if (full) return `${sudo}find ${where} -name ${quote(full)}`;
  const word = (text.match(/[a-z0-9_]{2,}/g) || []).find(w => !/^(find|search|mb)$/.test(w)) ||
    (plainFirst && stem(plainFirst).replace(/s$/, ''));
  return word ? `${sudo}find ${where} -name "*${word}*"` : null;
}

// The last cp in recent lines that copied a folder without -r, with -r added.
function cpFix(recent, T) {
  for (const line of [...(recent || [])].reverse()) {
    const m = /^(sudo\s+)?cp\s+(.+)$/.exec(String(line).trim());
    if (!m) continue;
    const toks = m[2].split(/\s+/);
    if (toks.some(t => /^-[a-zA-Z]*[rR]/.test(t))) continue;
    const rest = toks.filter(t => !t.startsWith('-'));
    if (rest.length >= 2 && isDir(T, rest[0].replace(/"/g, ''))) return `${m[1] || ''}cp -r ${m[2]}`;
  }
  return null;
}
const lastMkdir = recent => [...(recent || [])].reverse().find(l => /^(sudo\s+)?mkdir\s/.test(String(l).trim()));

// What to say when a how-to question names nothing to act on.
const HOWTO = [
  [/เปลี่ยนชื่อ|rename/, 'เปลี่ยนชื่อใน Linux ใช้ mv ชื่อเก่า ชื่อใหม่ เช่น mv rpeort.txt report.txt บอกชื่อไฟล์มาด้วยนะ น้องล่ามจะได้เขียนให้'],
  [/ก๊อป|ก็อป|ก้อป|คัดลอก|สำเนา|copy/, 'ก๊อปใช้ cp ต้นทาง ปลายทาง เช่น cp a.txt backup/ ถ้าก๊อปทั้งโฟลเดอร์ต้องใส่ -r เป็น cp -r โฟลเดอร์ ปลายทาง บอกชื่อมาด้วยนะ'],
  [/ย้าย|move/, 'ย้ายใช้ mv ต้นทาง ปลายทาง เช่น mv a.txt backup/ บอกชื่อไฟล์กับที่ที่จะย้ายไปด้วยนะ'],
  [/ลบ|ทิ้ง|delete|remove/, 'ลบใช้ rm ชื่อไฟล์ ลบแล้วไม่มีถังขยะ บอกด้วยนะว่าจะลบอะไร'],
  [/สร้าง|mkdir/, 'สร้างโฟลเดอร์ใช้ mkdir ชื่อ ส่วนไฟล์เปล่าใช้ touch ชื่อ บอกชื่อที่อยากได้ด้วยนะ'],
];

// The command for a Thai request (phases 1-2): a command line, null, or { reply } when only advice can be given.
function intent(raw0, req) {
  const T = parseTree(req.tree);
  // Plain substring matching, no word cutting: Thai particles like ที/อะ also sit inside words (ที่, มีอะไร).
  const raw = slang(raw0).replace(/\s+/g, ' ').trim();
  const text = raw.toLowerCase();
  const has = re => nzRe(re).test(text);
  const names = namesIn(raw, req, T, { keepLast: has(/เปลี่ยนชื่อ|rename/) });
  const plain = namesIn(raw, req, T, { resolve: false });
  const sudo = has(SUDO) ? 'sudo ' : '';
  const first = names[0], last = names[names.length - 1];
  const r = (flag, name) => (req.phase === 1 && isDir(T, name) ? flag : '');
  const ask = has(/ไง|ยังไง|อย่างไร|ได้ไหม|ได้มั้ย|แก้/);

  if (has(/ปิด\s*(คอม|เครื่อง)|ดับเครื่อง|shut\s*down|power\s*off|ชัต\s*ดาวน์|ชัท\s*ดาวน์/)) return sudo + 'poweroff';
  if (/(^|[^a-z])pwd(?![a-z])/.test(text)) return 'pwd';
  // a question about the last cp that failed ("แก้ยังไง", "ก๊อปทั้งโฟลเดอร์ทำยังไง")
  if (!names.length && ask && has(/แก้|ก๊อป|ก็อป|ก้อป|cp|copy|คัดลอก/)) {
    const fixed = cpFix(req.recent, T);
    if (fixed) return fixed;
  }
  if (!names.length && ask) { const h = HOWTO.find(([re]) => has(re)); if (h) return { reply: h[1] }; }
  // "เราอยู่ไหน" = pwd, but "ไฟล์เกรดอยู่ไหน" asks where a thing is = find
  if (!names.length && has(/ตอนนี้อยู่|ที่อยู่ตอนนี้/)) return 'pwd';
  const where = has(/อยู่(ที่|ตรง|โฟลเดอร์|ห้อง)?ไหน|ที่อยู่ตอนนี้|ตำแหน่ง/);
  if (where && !names.length && !has(/ไฟล์/)) return 'pwd';
  if (where || has(/หา|ค้น|search|find/)) {
    const mb = sizeOver(text);
    if (mb) return `${sudo}find . -type f -size +${mb}M`;
    return findCmd(text, plain[0], '.', sudo);
  }
  // "สร้างไฟล์ hello.txt" = an empty file (the practice room's first make-something step)
  if (has(/สร้างไฟล์|ไฟล์ใหม่|ไฟล์เปล่า|new file|touch/) && !has(/โฟลเดอร์/)) {
    const name = plain[plain.length - 1] || (text.match(/ชื่อ\s*([^\s]+)/) || [])[1];
    return name ? `touch ${quote(name)}` : null;
  }
  if (has(/สร้าง|ทำโฟลเดอร์|new folder|mkdir/)) {
    const name = plain[plain.length - 1] || (text.match(/ชื่อ\s*([^\s]+)/) || [])[1];
    if (!name) { const again = has(/อีก(รอบ|ที|ครั้ง)/) && lastMkdir(req.recent); return again || null; }
    return `${sudo}mkdir ${/\/./.test(name) || has(/ซ้อน|หลายชั้น|ทุกชั้น/) ? '-p ' : ''}${quote(name)}`;
  }
  if (has(/เปลี่ยนชื่อ|rename/)) {
    if (names.length >= 2) return `${sudo}mv ${quote(first)} ${quote(last)}`;
    return { reply: HOWTO[0][1] };
  }
  if (has(/ก๊อป|ก็อป|ก้อป|คัดลอก|สำเนา|copy|สำรอง/) && names.length >= 2) {
    const k = kindOf(T, first);
    const all = k === 'dir' ? req.phase === 1 || has(/โฟลเดอร์|ทั้ง/) : k === null && has(/ทั้งโฟลเดอร์|ทั้งหมด|ทั้งตู้|ทั้งห้อง/);
    return `${sudo}cp ${all ? '-r ' : ''}${quote(first)} ${quote(last)}${isDir(T, last) ? '/' : ''}`;
  }
  if (has(/ย้าย|move|เอา.*ไป(ใส่|ไว้|เก็บ)|เก็บ.*(ไว้)?(ใน|ที่)/)) {
    // a move with only one name must not fall through to "ไป" = cd
    return names.length >= 2 ? `${sudo}mv ${quote(first)} ${quote(last)}${isDir(T, last) ? '/' : ''}` : null;
  }
  if (has(/ลบ|ทิ้ง|กำจัด|delete|remove/)) {
    const mb = sizeOver(text);
    if (mb) {
      let big = T.top.filter(e => !e.dir && e.mb > mb).map(e => e.name);
      if (has(/ขยะ|junk/)) big = big.filter(n => /junk/.test(n));
      return big.length ? `${sudo}rm ${big.map(quote).join(' ')}` : null;
    }
    if (!first) return null;
    const all = has(/ทั้งโฟลเดอร์|ทั้งหมด/) || r('-r', first);
    return `${sudo}rm ${all ? '-r ' : ''}${names.map(quote).join(' ')}`;
  }
  if ((has(/อ่าน|เปิดไฟล์|เปิดอ่าน|เนื้อหา|ข้างในไฟล์|read|เขียนว่า|ว่าไง|ว่าอะไร|เขียนอะไร/) || has(/เปิด/) && !isDir(T, first || '/')) && first) return `${sudo}cat ${quote(first)}`;
  if (first && first.startsWith('/') && has(/เข้า|ไป|cd|go/)) return `cd ${quote(first)}`;   // a full path
  if (has(/กลับบ้าน|ไปบ้าน|เข้าบ้าน|cd\s*บ้าน|\bhome\b/) && !/\//.test(text)) return 'cd ~';
  if (has(/ถอย|ออก|ย้อนกลับ|กลับไป|กลับ|ขึ้นไปชั้น|back/) && !first) return 'cd ..';
  if (has(/เข้า|ไปที่|ไปห้อง|เดินไป|ไป|go/) && first && kindOf(T, first) !== 'file') return `cd ${quote(first)}`;
  if (has(/ดู(?!แล)|มีอะไร|มีไร|อะไรบ้าง|มีไฟล์|รายชื่อ|list|แสดง|ส่อง|ของในห้อง|โชว์|show|ลิส|ซ่อน|hidden|มีไหม/) || /(^|[^a-z])ls(?![a-z])/.test(text)) {
    if (first && has(/เปิด|อ่าน/)) return `${sudo}cat ${quote(first)}`;
    const opts = (has(/ซ่อน|hidden/) ? 'a' : '') + (has(/ละเอียด|ขนาด/) ? 'l' : '');
    return `ls${opts ? ' -' + opts : ''}${first && isDir(T, first) ? ' ' + quote(first) : ''}`;
  }
  if (sudo) return { reply: 'sudo ใช้ใส่หน้าคำสั่งอื่นเพื่อทำในนามแอดมิน เช่น sudo rm ชื่อไฟล์ บอกมาด้วยนะว่าจะให้ทำอะไร' };
  return null;
}

// Phase 3: the player typed the real command name; the rest may be Thai. Keep the command, translate the rest.
function args(cmd, rest, req) {
  const T = parseTree(req.tree);
  rest = slang(rest);
  const text = rest.toLowerCase();
  const names = namesIn(rest, req, T);
  const plain = (rest.match(/(^|\s)(-\S+|[A-Za-z0-9_.~/"*-]+)/g) || []).map(s => s.trim()).filter(s => !/^[ก-๙]/.test(s));
  switch (cmd) {
    case 'ls': {
      const o = (/ซ่อน|hidden|all|ทั้งหมด/.test(text) ? 'a' : '') + (/ละเอียด|ขนาด|detail/.test(text) ? 'l' : '');
      return `ls${o ? ' -' + o : ''}${names[0] && isDir(T, names[0]) ? ' ' + names[0] : ''}`;
    }
    case 'cd':
      if (/บ้าน|home/.test(text)) return 'cd ~';
      if (/ถอย|ออก|ย้อน|back|ชั้นบน/.test(text)) return 'cd ..';
      return names[0] ? `cd ${quote(names[0])}` : null;
    case 'mkdir': {
      const path = plain.find(p => /\//.test(p)) || names[names.length - 1];
      return path ? `mkdir ${/\/./.test(path) || /ซ้อน|ทุกชั้น|หลายชั้น|create/.test(text) ? '-p ' : ''}${path.replace(/"/g, '')}` : null;
    }
    case 'cp': case 'mv': {
      if (names.length < 2) return null;
      const all = cmd === 'cp' && (/ทั้งโฟลเดอร์|ทั้งหมด|ทั้งตู้|all|whole/.test(text) || isDir(T, names[0]) && /โฟลเดอร์/.test(text));
      const dest = names[names.length - 1];
      return `${cmd} ${all ? '-r ' : ''}${quote(names[0])} ${quote(dest)}${isDir(T, dest) && cmd === 'cp' ? '/' : ''}`;
    }
    case 'rm': {
      const mb = sizeOver(text);
      if (mb) {
        let big = T.top.filter(e => !e.dir && e.mb > mb).map(e => e.name);
        if (/ขยะ|junk/.test(text)) big = big.filter(n => /junk/.test(n));
        return big.length ? `rm ${big.map(quote).join(' ')}` : null;
      }
      return names.length ? `rm ${/ทั้งโฟลเดอร์|ทั้งหมด/.test(text) ? '-r ' : ''}${names.map(quote).join(' ')}` : null;
    }
    case 'find': {
      const mb = sizeOver(text);
      const where = /ทั้งเครื่อง|ทุกที่/.test(text) ? '/' : '.';
      if (mb) return `find ${where} -type f -size +${mb}M`;
      return findCmd(text, null, where, '');
    }
    case 'cat': return names[0] ? `cat ${quote(names[0])}` : null;
    case 'sudo': { const [c, ...more] = rest.trim().split(/\s+/); const inner = c && args(c, more.join(' '), req); return inner ? 'sudo ' + inner : null; }
    default: return null;
  }
}

// Every part of a command explained, for the phase 2 lessons and phase 3 highlights.
function partsOf(command) {
  const parts = [];
  for (const tok of command.match(/"[^"]*"|\S+/g) || []) {
    let meaning = GLOSS[tok];
    if (!meaning && /^-[a-z]{2,}$/.test(tok)) meaning = [...tok.slice(1)].map(c => GLOSS['-' + c] || c).join(' + ');
    if (!meaning && /\*/.test(tok)) meaning = `ชื่ออะไรก็ได้ที่มี ${tok.replace(/["*]/g, '')} อยู่ (* = อะไรก็ได้, "..." ให้ find ได้ดอกจันไปใช้เอง)`;
    if (!meaning && /^\+\d+M$/.test(tok)) meaning = `ใหญ่กว่า ${tok.slice(1, -1)} MB`;
    if (!meaning && tok.includes('/')) meaning = `path: ${tok.replace(/\/$/, '').split('/').join(' → ')}`;
    if (!meaning) meaning = `ชื่อไฟล์/โฟลเดอร์ ${tok.replace(/"/g, '')}`;
    parts.push({ token: tok, meaning });
  }
  return parts;
}

export function offlineInterpret(req) {
  const text = (req.text || '').trim();
  const T = parseTree(req.tree);
  const dir = T.top.find(e => e.dir && !e.name.startsWith('.')), file = T.top.find(e => !e.dir && !e.name.startsWith('.') && /\.(txt|md|csv|log)$/.test(e.name));
  const eg = ['"ดูไฟล์"', dir && `"เข้า ${dir.name}"`, file && `"อ่าน ${file.name}"`].filter(Boolean).join(' ');
  let reply = `น้องล่ามยังไม่รู้จักประโยคนี้ ลองพูดง่ายๆ เช่น ${eg} หรือพิมพ์คำสั่งจริงเลยก็ได้`;
  let command = null;
  if (req.phase === 3) {
    const [cmd, ...rest] = text.split(/\s+/);
    command = args(cmd, rest.join(' '), req);
  } else {
    const got = intent(text, req);
    if (got && typeof got === 'object') reply = got.reply; else command = got;
  }
  if (!command) return { command: null, confidence: 0, explain: '', parts: [], reply, offline: true, dictionary: true };
  const parts = partsOf(command);
  const main = command.replace(/^sudo /, '').split(' ')[0];
  return {
    command, confidence: 0.8, parts: req.phase === 1 ? [] : parts,
    // phases 2-3 show the gloss in the parts already
    explain: req.phase === 1 ? `${main} ${GLOSS[main] ? '= ' + GLOSS[main].replace(/^[a-z ]+= /, '') : ''}`.trim() : '',
    reply: '', dictionary: true,
  };
}
