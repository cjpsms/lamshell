// The step between "here is the whole command" and "work it out alone": the same command with the names left
// blank, so the player keeps the shape (which word goes where) and fills in the rest.
//   cp -r club club_bak            ->  cp -r ___ ___
//   find . -name "*grade*"         ->  find . -name "*___*"
//   cd nong_lam → ./wake.sh        ->  cd ___ → ./___
export const BLANK = '___';
const JOIN = new Set(['|', '||', '&&', ';']);
const OPS = new Set([...JOIN, '>', '>>', '<', '2>', '2>>', '&>', '2>&1', '2>/dev/null', '/dev/null']);
// Not names: new syntax a level teaches, kept visible.
const SYNTAX = new Set(['.', '..', '~', '/', '-', '~/', './', '../']);
const WRAP = new Set(['sudo', 'xargs']);   // the next word is a command too

export const tokens = s => s.match(/"[^"]*"|'[^']*'|\S+/g) || [];
export const unquote = t => t.replace(/^(["'])(.*)\1$/, '$2');

// Hide the name, keep what is syntax around it (quotes, wildcards, ./ ~/ /).
function blankOne(tok) {
  const q = /^(["'])(.*)\1$/.exec(tok);
  if (q) return q[1] + blankOne(q[2]) + q[1];
  if (/[*?]/.test(tok)) return tok.replace(/[^*?]+/g, BLANK);
  const m = /^(\.\/|~\/|\/)(.+)$/.exec(tok);
  return m ? m[1] + BLANK : BLANK;
}

// known: Set of command names. hide(word): should this argument be blanked? flags: blank the options instead.
// -> { text, blanks, hidden: [original tokens that were blanked] }
export function maskCommand(cmd, known, hide = () => true, flags = false) {
  let cmdPos = true;
  const hidden = [];
  const out = tokens(cmd).map(tok => {
    if (cmdPos) {
      cmdPos = WRAP.has(tok);
      if (known.has(tok)) return tok;
      hidden.push(tok);
      return blankOne(tok);
    }
    if (OPS.has(tok)) { cmdPos = JOIN.has(tok); return tok; }
    if (/^-./.test(tok)) {
      if (!flags) return tok;
      hidden.push(tok);
      return tok.startsWith('--') ? '--' + BLANK : '-' + BLANK;
    }
    if (flags || SYNTAX.has(tok) || !hide(unquote(tok))) return tok;
    hidden.push(tok);
    return blankOne(tok);
  });
  return { text: out.join(' '), blanks: hidden.length, hidden };
}

// A level's solution line (may hold several commands joined by → / แล้ว / และ, and notes in brackets).
export function skeleton(solution, known) {
  const parts = solution.split(/(\s+(?:→|แล้ว|และ)\s+|\s*\([^)]*\)\s*)/);
  const mask = flags => {
    let blanks = 0;
    const text = parts.map((p, i) => {
      if (i % 2 || !p.trim()) return p;
      const m = maskCommand(p, known, () => true, flags);
      blanks += m.blanks;
      return m.text;
    }).join('').trim();
    return { text, blanks };
  };
  const names = mask(false);
  return names.blanks ? names : mask(true);   // nothing but options (ls -a): the option is what to work out
}

// The command names in a line (after sudo/xargs and after every | && ;), known or not.
export function commandNames(cmd) {
  let cmdPos = true;
  const names = [];
  for (const tok of tokens(cmd)) {
    if (cmdPos) { names.push(tok); cmdPos = WRAP.has(tok); }
    else if (JOIN.has(tok)) cmdPos = true;
  }
  return names;
}
