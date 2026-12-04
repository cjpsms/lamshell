// How a VRM character moves, shared by the side-panel stage and the cutscenes.
//
// Pose code never writes the real bones. It writes "ghost" targets (one Object3D per bone, so both .rotation and
// .quaternion work), and every real bone follows its ghost through a rotational spring: arms overshoot a little and
// settle, forearms and hands trail the upper arm, the head lags the chest. That alone removes the robotic look of
// bones snapping or lerping straight to a pose.
//
// On top of the spring result go small additive layers that a person always has: breathing, a slow weight shift,
// head drift and the odd side tilt, eyes that look at someone and make small jumps (saccades), blinks at uneven
// intervals, a mouth that shapes the vowels of the line being said (and opens with the voice's loudness when the line
// has audio), head beats on stressed syllables, and hand gestures timed to the speech.
//
// The approach (procedural layers over a base pose, speech-timed beat gestures) follows what the Animama project
// does; the code here is written for this game and copies nothing from it.
import * as THREE from 'three';

export const BODY = ['hips', 'spine', 'chest', 'upperChest', 'neck', 'head', 'leftShoulder', 'rightShoulder',
  'leftUpperArm', 'rightUpperArm', 'leftLowerArm', 'rightLowerArm', 'leftHand', 'rightHand',
  'leftUpperLeg', 'rightUpperLeg', 'leftLowerLeg', 'rightLowerLeg', 'leftFoot', 'rightFoot'];
const DIGITS = ['Index', 'Middle', 'Ring', 'Little'];
export const FINGERS = ['left', 'right'].flatMap(s => [s + 'ThumbMetacarpal', s + 'ThumbProximal', s + 'ThumbDistal',
  ...DIGITS.flatMap(f => ['Proximal', 'Intermediate', 'Distal'].map(j => s + f + j))]);
const ALL = [...BODY, ...FINGERS];
export const MOODS = ['happy', 'angry', 'sad', 'surprised', 'relaxed'];
const VISEMES = ['aa', 'ih', 'ou', 'ee', 'oh'];

// Spring per bone: [frequency in Hz, damping ratio]. Below 1 damping overshoots a little; the further out a bone is,
// the softer it is, so motion travels down the arm instead of the whole arm moving as one stick.
function tune(n) {
  if (/Thumb|Index|Middle|Ring|Little/.test(n)) return [3.2, 0.9];
  if (/Hand$/.test(n)) return [2.3, 0.66];
  if (/LowerArm/.test(n)) return [1.95, 0.64];
  if (/UpperArm/.test(n)) return [1.75, 0.72];
  if (/Shoulder/.test(n)) return [2.2, 0.85];
  if (/Leg|Foot/.test(n)) return [3.2, 0.92];
  if (n === 'head') return [2.1, 0.74];
  if (n === 'neck') return [2.0, 0.8];
  return [1.6, 0.88];
}

// Smooth 1D noise in -1..1 (value noise with smoothstep).
const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
export function noise(t, seed = 0) {
  const i = Math.floor(t), f = t - i, u = f * f * (3 - 2 * f), o = seed * 101.3;
  return (hash(i + o) * (1 - u) + hash(i + 1 + o) * u) * 2 - 1;
}
const fbm = (t, seed) => noise(t, seed) * 0.7 + noise(t * 2.3, seed + 7) * 0.3;
const approach = (cur, target, rate, dt) => target + (cur - target) * Math.exp(-rate * dt);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const smooth = x => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const rand = (a, b) => a + Math.random() * (b - a);

// ---- the line being said: which vowel shape the mouth makes, syllable by syllable ----
const THAI_V = { 'ะ': 'aa', 'ั': 'aa', 'า': 'aa', 'ำ': 'aa', 'ใ': 'aa', 'ไ': 'aa', 'ิ': 'ih', 'ี': 'ih', 'ึ': 'ih', 'ื': 'ih',
  'ุ': 'ou', 'ู': 'ou', 'เ': 'ee', 'แ': 'ee', 'โ': 'oh', 'อ': 'oh', '็': 'ee' };
const LATIN_V = { a: 'aa', e: 'ee', i: 'ih', o: 'oh', u: 'ou' };
// Spread the text's vowels over the line's length at a speaking rate, keeping pauses where the text has spaces.
export function syllables(text, dur) {
  const tok = [];
  for (const ch of text) {
    const v = THAI_V[ch] || LATIN_V[ch.toLowerCase()];
    if (v) tok.push(v);
    else if (/[\s.,!?…~:;()"]/.test(ch)) { if (tok.length && tok[tok.length - 1] !== '-') tok.push('-'); }
  }
  while (tok[tok.length - 1] === '-') tok.pop();
  if (!tok.some(v => v !== '-')) tok.push('aa', 'oh', 'ih');
  const n = Math.max(2, Math.round(dur * 5.4));
  const out = [];
  for (let i = 0; i < n; i++) {
    const v = tok[Math.floor(i * tok.length / n)];
    out.push({ v, amp: v === '-' ? 0 : rand(0.55, 1), stress: v !== '-' && Math.random() < 0.3 });
  }
  return out;
}

export class Rig {
  constructor(vrm) {
    this.vrm = vrm;
    this.b = {}; this.g = {}; this.q = {}; this.w = {}; this.k = {};
    for (const n of ALL) {
      const node = vrm.humanoid.getNormalizedBoneNode(n);
      if (!node) continue;
      this.b[n] = node;
      this.g[n] = new THREE.Object3D();
      this.q[n] = node.quaternion.clone();
      this.w[n] = new THREE.Vector3();
      this.k[n] = tune(n);
    }
    this.dummy = new THREE.Object3D();
    this.seed = Math.random() * 100;
    this.t = 0;
    this.face = {};                   // smoothed expression weights
    this.blinkAt = 1 + Math.random() * 2; this.blinkT = -1; this.doubleBlink = false;
    this.tilt = 0; this.tiltTarget = 0; this.tiltAt = rand(3, 7);
    this.look = { yaw: 0, pitch: 0 };
    this.sacc = new THREE.Vector3(); this.saccAt = 0;
    this.glance = null; this.glanceAt = rand(6, 12);
    this.lookObj = new THREE.Object3D();
    if (vrm.lookAt) { vrm.lookAt.target = this.lookObj; vrm.lookAt.autoUpdate = true; }
    this.talk = null;
    this.mouthOpen = 0;
    this.rest();
    this.snap();
  }

  // The ghost a pose writes to (a throwaway object for a bone this model doesn't have).
  bone(n) { return this.g[n] || this.dummy; }
  set(n, [x, y, z]) { this.bone(n).rotation.set(x, y, z); }

  // Standing at ease: arms hang with soft elbows, fingers curl a little more from index to little finger.
  rest() {
    for (const n in this.g) this.g[n].rotation.set(0, 0, 0);
    this.set('leftUpperArm', [-0.06, 0, -1.33]); this.set('rightUpperArm', [-0.06, 0, 1.33]);
    this.set('leftLowerArm', [0, -0.24, -0.05]); this.set('rightLowerArm', [0, 0.24, 0.05]);
    this.curl('left', 1); this.curl('right', 1);
  }
  // amt 1 = relaxed hand, 0 = flat, about 4 = fist.
  curl(side, amt, digits = DIGITS) {
    const s = side === 'left' ? -1 : 1;
    digits.forEach((f, i) => {
      const base = (0.16 + i * 0.06) * amt;
      this.set(side + f + 'Proximal', [0, 0, s * base]);
      this.set(side + f + 'Intermediate', [0, 0, s * base * 1.35]);
      this.set(side + f + 'Distal', [0, 0, s * base * 0.9]);
    });
    if (digits === DIGITS) {
      this.set(side + 'ThumbProximal', [0, -s * 0.12 * Math.min(amt, 2), s * 0.08 * Math.min(amt, 2)]);
      this.set(side + 'ThumbDistal', [0, 0, s * 0.1 * Math.min(amt, 2)]);
    }
  }
  // Jump straight to the targets (a new scene, a character that just appeared).
  snap() {
    for (const n in this.g) { this.q[n].copy(this.g[n].quaternion); this.w[n].set(0, 0, 0); this.b[n].quaternion.copy(this.q[n]); }
  }

  // Start a line: its length in ms and whether real audio plays (then voiceLevel() opens the mouth).
  say(text, ms, voiced = false) {
    const dur = Math.max(0.6, ms / 1000);
    const syl = syllables(text, dur);
    const beats = [];
    for (let t = rand(0.25, 0.6); t < dur - 0.5; t += rand(1.5, 2.6)) {
      const r = Math.random();
      beats.push({ t, hold: rand(0.45, 0.9), side: r < 0.45 ? 'right' : r < 0.7 ? 'left' : 'both', kind: ['open', 'open', 'chest', 'flick'][Math.floor(Math.random() * 4)] });
    }
    this.talk = { t0: this.t, dur, syl, beats, voiced };
  }
  hush() { this.talk = null; }
  get talking() { return !!this.talk && this.t - this.talk.t0 < this.talk.dur; }

  // Hand gestures while speaking, written onto the ghosts (call after the pose, before update()). w = 0..1.
  speechHands(w = 1) {
    if (!this.talking || w <= 0) return;
    const tt = this.t - this.talk.t0;
    for (const b of this.talk.beats) {
      if (tt < b.t - 0.3 || tt > b.t + b.hold) continue;
      for (const side of b.side === 'both' ? ['left', 'right'] : [b.side]) this.beatPose(side, b.kind, w);
    }
  }
  beatPose(side, kind, w) {
    const s = side === 'left' ? -1 : 1, u = this.bone(side + 'UpperArm'), l = this.bone(side + 'LowerArm'), h = this.bone(side + 'Hand');
    const mix = (o, [x, y, z]) => o.rotation.set(o.rotation.x + (x - o.rotation.x) * w, o.rotation.y + (y * s - o.rotation.y) * w, o.rotation.z + (z * s - o.rotation.z) * w);
    // Forearm angles were solved for where the hand should end up (in front of the body, toward the middle):
    // the elbow flexes about the lower arm's y axis.
    if (kind === 'open') {          // hand forward and a little up, fingers open: "you see"
      mix(u, [-0.3, 0, 1.2]); mix(l, [0, 1.7, 0.3]); mix(h, [0, 0, -0.15]); this.curl(side, 0.4);
    } else if (kind === 'chest') {  // hand to the chest: "we", "me"
      mix(u, [-0.15, 0, 1.2]); mix(l, [0, 2.3, 0.65]); mix(h, [0, 0, 0.1]); this.curl(side, 0.7);
    } else {                        // a small lift of the forearm
      mix(u, [-0.15, 0, 1.25]); mix(l, [0, 1.4, 0.2]); mix(h, [0, 0, -0.25]); this.curl(side, 0.6);
    }
  }

  // One frame. o: { look: world point to face (null = straight ahead), lookW 0..1 (0 for eyes shut / sleeping),
  // glances (idle looks away now and then), breathe (1 normal, 2 asleep), sway 0..1, legs (weight shift bends a knee),
  // face {mood: weight}, eyes (1 = shut), stiff (spring speed factor), level (voice loudness 0..1 or null), head 0..1 }
  update(dt, o = {}) {
    dt = Math.min(dt, 0.1);
    this.t += dt;
    const t = this.t, sd = this.seed;
    // 1. springs toward the ghosts
    const steps = Math.max(1, Math.ceil(dt * 120)), h = dt / steps, mult = o.stiff || 1;
    for (const n in this.g) for (let i = 0; i < steps; i++) this.spring(n, h, mult);

    // 2. additive layers, as small Euler offsets per bone
    const off = {};
    const add = (n, x, y, z) => { const a = off[n] || (off[n] = [0, 0, 0]); a[0] += x; a[1] += y; a[2] += z; };
    const br = o.breathe ?? 1;
    if (br) {   // ~13 breaths a minute, slower and deeper asleep; the chest rises, shoulders lift, the head stays level
      const ph = t * (br > 1 ? 0.16 : 0.22) * Math.PI * 2, inhale = 0.5 - 0.5 * Math.cos(ph), b = (inhale * 2 - 1 + Math.sin(ph * 2 + 0.4) * 0.08) * br;
      add('spine', 0.004 * b, 0, 0); add('chest', -0.012 * b, 0, 0); add('upperChest', -0.01 * b, 0, 0);
      add('leftShoulder', 0, 0, 0.022 * inhale * br); add('rightShoulder', 0, 0, -0.022 * inhale * br);
      add('neck', 0.006 * b, 0, 0); add('head', 0.008 * b, 0, 0);
    }
    const sw = o.sway ?? 1;
    if (sw) {   // weight moves from foot to foot every several seconds; the spine counters so the head stays over the feet
      const s = fbm(t * 0.09, sd) * sw, yaw = fbm(t * 0.06, sd + 3) * sw;
      add('hips', 0, yaw * 0.025, s * 0.03); add('spine', 0, -yaw * 0.012, -s * 0.018); add('chest', 0, yaw * 0.02, -s * 0.01);
      add('neck', 0, 0, -s * 0.006);
      if (o.legs) {
        add('leftUpperLeg', 0, 0, -s * 0.03); add('rightUpperLeg', 0, 0, -s * 0.03);
        const kl = Math.max(0, s), kr = Math.max(0, -s);
        add('leftUpperLeg', -0.05 * kl, 0, 0); add('leftLowerLeg', 0.1 * kl, 0, 0); add('leftFoot', -0.05 * kl, 0, 0);
        add('rightUpperLeg', -0.05 * kr, 0, 0); add('rightLowerLeg', 0.1 * kr, 0, 0); add('rightFoot', -0.05 * kr, 0, 0);
      }
    }
    const hw = o.head ?? 1;
    if (hw) {   // the head is never perfectly still, and tilts to one side now and then
      add('head', fbm(t * 0.31, sd + 11) * 0.014 * hw, fbm(t * 0.23, sd + 13) * 0.024 * hw, fbm(t * 0.27, sd + 17) * 0.012 * hw);
      if (t > this.tiltAt) { this.tiltTarget = Math.random() < 0.4 ? 0 : rand(0.04, 0.11) * (Math.random() < 0.5 ? -1 : 1); this.tiltAt = t + rand(3.5, 9); }
      this.tilt = approach(this.tilt, this.tiltTarget * hw, 2.2, dt);
      add('head', 0, 0, this.tilt); add('neck', 0, 0, this.tilt * 0.3);
    }
    // talking: head beats on stressed syllables, more head movement through the phrase
    let syl = null, sylU = 0;
    if (this.talking) {
      const tt = t - this.talk.t0, n = this.talk.syl.length, x = tt / this.talk.dur * n, i = Math.min(n - 1, Math.floor(x));
      syl = this.talk.syl[i]; sylU = x - i;
      let nod = 0;
      for (let j = Math.max(0, i - 2); j <= i; j++) if (this.talk.syl[j].stress) { const k = (x - j) / 1.6; if (k >= 0 && k < 1) nod += Math.sin(k * Math.PI) * 0.035; }
      add('head', nod * hw, fbm(t * 0.6, sd + 23) * 0.03 * hw, 0); add('neck', nod * 0.4 * hw, 0, 0);
    }

    // 3. where the eyes and head point
    const lw = o.lookW ?? 1;
    const head = this.b.head, hp = head.getWorldPosition(_v1);
    // nothing to look at: straight ahead, 3 m out
    const target = o.look ? _v2.copy(o.look) : _v2.copy(hp).add(_v3.set(0, 0, 3).applyQuaternion(this.vrm.scene.getWorldQuaternion(_q1)));
    if (o.glances && !this.talking) {   // idle: now and then look somewhere else for a moment
      if (!this.glance && t > this.glanceAt) this.glance = { until: t + rand(0.8, 1.8), dx: rand(0.5, 0.9) * (Math.random() < 0.5 ? -1 : 1), dy: rand(-0.25, 0.15) };
      if (this.glance) {
        if (t > this.glance.until) { this.glance = null; this.glanceAt = t + rand(5, 12); this.blinkAt = t; }
        else target.add(_v3.set(this.glance.dx, this.glance.dy, 0).applyQuaternion(this.vrm.scene.getWorldQuaternion(_q1)));
      }
    }
    const loc = _v3.copy(target).sub(hp).applyQuaternion(this.vrm.scene.getWorldQuaternion(_q1).invert());
    const yaw = clamp(Math.atan2(loc.x, Math.max(0.2, loc.z)), -1.1, 1.1) * lw, pitch = clamp(-Math.atan2(loc.y, Math.hypot(loc.x, loc.z)), -0.4, 0.4) * lw;
    const big = Math.abs(yaw - this.look.yaw) > 0.35;
    this.look.yaw = approach(this.look.yaw, yaw, 4.5, dt); this.look.pitch = approach(this.look.pitch, pitch, 4.5, dt);
    if (big && this.blinkT < 0 && Math.random() < 0.6) this.blinkAt = t;   // people blink on a big turn of the head
    add('chest', 0, this.look.yaw * 0.14, 0); add('neck', this.look.pitch * 0.35, this.look.yaw * 0.3, 0); add('head', this.look.pitch * 0.5, this.look.yaw * 0.42, 0);
    if (t > this.saccAt) {   // small eye jumps, more often while listening than while speaking
      const d = hp.distanceTo(target);
      this.sacc.set(rand(-1, 1) * 0.035 * d, rand(-0.6, 0.6) * 0.025 * d, 0);
      this.saccAt = t + (Math.random() < 0.25 ? rand(0.15, 0.3) : rand(0.5, 2.2));
    }
    this.lookObj.position.copy(target).add(this.sacc);
    if (this.vrm.lookAt) this.vrm.lookAt.autoUpdate = lw > 0.05;

    // 4. pose the real bones: spring result times the offsets
    for (const n in this.b) {
      const bone = this.b[n];
      bone.quaternion.copy(this.q[n]);
      const a = off[n];
      if (a) bone.quaternion.multiply(_q2.setFromEuler(_e.set(a[0], a[1], a[2])));
    }

    // 5. face: mood, blink, mouth
    const em = this.vrm.expressionManager;
    if (!em) return;
    const face = o.face || {};
    for (const k of MOODS) {
      this.face[k] = approach(this.face[k] || 0, face[k] || 0, 7, dt);
      em.setValue(k, this.face[k]);
    }
    let blink;
    if (o.eyes != null && o.eyes > 0.5) { blink = approach(em.getValue('blink'), o.eyes, 9, dt); this.blinkT = -1; }
    else {
      if (this.blinkT < 0 && t > this.blinkAt) { this.blinkT = 0; }
      if (this.blinkT >= 0) {
        this.blinkT += dt;
        const b = this.blinkT;
        blink = b < 0.07 ? b / 0.07 : b < 0.1 ? 1 : Math.max(0, 1 - (b - 0.1) / 0.13);
        if (b > 0.23) {
          this.blinkT = -1;
          if (!this.doubleBlink && Math.random() < 0.15) { this.doubleBlink = true; this.blinkAt = t + 0.08; }
          else { this.doubleBlink = false; this.blinkAt = t + Math.min(7, 1.2 + -Math.log(1 - Math.random()) * 2.6); }
        }
      } else blink = 0;
      // a big smile already narrows VRoid eyes: keep blinks from fighting it
      blink = Math.max(blink, o.eyes || 0);
    }
    em.setValue('blink', clamp(blink, 0, 1));
    let open = 0, shape = null;
    if (syl) {
      const env = Math.pow(Math.sin(Math.PI * clamp(sylU * 1.15, 0, 1)), 0.8) * syl.amp;
      if (o.level != null && this.talk.voiced) open = clamp(o.level * 1.6, 0, 1) * (0.55 + 0.45 * env);
      else open = env;
      shape = syl.v === '-' ? null : syl.v;
    }
    this.mouthOpen = approach(this.mouthOpen, open, 22, dt);
    for (const v of VISEMES) {
      const target = shape === v ? this.mouthOpen * 0.72 : v === 'aa' && shape ? this.mouthOpen * 0.12 : 0;
      em.setValue(v, approach(em.getValue(v), target, 24, dt));
    }
  }

  spring(n, h, mult) {
    const q = this.q[n], w = this.w[n], tq = this.g[n].quaternion;
    _dq.copy(q).invert().premultiply(tq);
    if (_dq.w < 0) _dq.set(-_dq.x, -_dq.y, -_dq.z, -_dq.w);
    const cw = Math.min(1, _dq.w), ang = 2 * Math.acos(cw), sn = Math.sqrt(1 - cw * cw);
    if (sn < 1e-6) _err.set(0, 0, 0); else _err.set(_dq.x, _dq.y, _dq.z).multiplyScalar(ang / sn);
    const [f, z] = this.k[n], om = 2 * Math.PI * f * mult;
    w.addScaledVector(_err, om * om * h).multiplyScalar(1 / (1 + 2 * z * om * h));
    const a = w.length() * h;
    if (a > 1e-9) { _ds.setFromAxisAngle(_ax.copy(w).normalize(), a); q.premultiply(_ds).normalize(); }
  }
}

const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _ax = new THREE.Vector3(), _err = new THREE.Vector3();
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _dq = new THREE.Quaternion(), _ds = new THREE.Quaternion(), _e = new THREE.Euler();

// One Rig per model, kept on the model so the stage and the cutscenes share it.
export function rigOf(vrm) { const d = vrm.scene.userData; return d.rig || (d.rig = new Rig(vrm)); }
