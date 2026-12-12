// Bottom subtitle band (index.html #subs): the line being said right now, under the terminal like a game.
// stage.js drives it in time with the voice. Without the 3D stage (no WebGL on some school PCs) game.js plays
// the lines here on its own, timed the way stage.js times a line without a voice.
const band = () => document.getElementById('subs');

export function showSub(who, name, text) {
  const el = band();
  if (!el) return;
  el.className = 'subs show who-' + who;
  el.querySelector('.subs-who').textContent = name;
  el.querySelector('.subs-text').textContent = text;
}
export function hideSub() { band()?.classList.remove('show'); }

const lineMs = text => Math.min(7000, Math.max(2500, 1000 + [...text].length * 70));
const queue = [];
let playing = false, cut = null;

export function playSub(who, name, text, now = false) {
  if (now) { queue.length = 0; cut?.(); }
  queue.push([who, name, text]);
  if (!playing) run();
}

async function run() {
  playing = true;
  while (queue.length) {
    const [who, name, text] = queue.shift();
    showSub(who, name, text);
    const ms = queue.length > 3 ? 2500 : lineMs(text);
    await new Promise(r => { const t = setTimeout(r, ms); cut = () => { clearTimeout(t); r(); }; });
    cut = null;
    if (!queue.length) hideSub();
  }
  playing = false;
}
