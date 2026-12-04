// Graphics quality for the 3D views. School computers can be slow, so the tier starts from a guess about the machine
// and steps down by itself when frames take too long; the choice is remembered. ?gfx=low|mid|high forces one.
const KEY = 'lamshell.gfx';
const TIERS = ['low', 'mid', 'high'];
export const SETTINGS = {
  low: { dpr: 1, shadows: false, dust: 0, shafts: false },
  mid: { dpr: 1.25, shadows: false, dust: 0.5, shafts: true },
  high: { dpr: 2, shadows: true, dust: 1, shafts: true },
};

let forced = null;
try { const p = new URLSearchParams(location.search).get('gfx'); if (TIERS.includes(p)) forced = p; } catch {}
function guess() {
  const cores = navigator.hardwareConcurrency || 4, mem = navigator.deviceMemory || 4;
  if (/Android|iPhone|iPad/.test(navigator.userAgent) || cores <= 2 || mem <= 2) return 'low';
  if (cores <= 4 || mem <= 4) return 'mid';
  return 'high';
}
let saved = null;
try { saved = localStorage.getItem(KEY); } catch {}
let tier = forced || (TIERS.includes(saved) ? saved : guess());

const subs = new Set();
export const settings = () => SETTINGS[tier];
export const tierName = () => tier;
export function onTier(fn) { subs.add(fn); return () => subs.delete(fn); }
export const reducedMotion = (() => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } })();

function drop() {
  const i = TIERS.indexOf(tier);
  if (forced || i <= 0) return;
  tier = TIERS[i - 1];
  try { localStorage.setItem(KEY, tier); } catch {}
  subs.forEach(f => f(SETTINGS[tier]));
}

// Feed it every rendered frame's dt. After a warm-up, three seconds averaging under ~34 fps drops one tier.
export class FrameGuard {
  constructor() { this.reset(); }
  reset() { this.warm = 0; this.sum = 0; this.n = 0; }
  frame(dt) {
    if (dt > 0.25) return;            // a background tab or a stall, not the scene's cost
    if (this.warm < 2.5) { this.warm += dt; return; }
    this.sum += dt; this.n++;
    if (this.sum < 3) return;
    if (this.sum / this.n > 1 / 34) { drop(); this.warm = 0; }
    this.sum = 0; this.n = 0;
  }
}
