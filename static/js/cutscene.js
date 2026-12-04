// Story cutscenes: a full-screen stage where several VRM characters act at once (walk in, wave, sleep, cheer,
// glitch), with subtitles. Models are borrowed from the side-panel stage and handed back after.
// Everything is animated in code: poses are targets that motion.js springs toward, with breathing, weight shift,
// blinking, lip shapes and gaze layered on top. While someone speaks, the others turn to look at them, the speaker's
// hands move with the line, and the camera drifts a little toward them.
import * as THREE from 'three';
import { load, lend, giveBack, restPose } from './stage.js';
import { playVoice, stopVoice, voiceLevel } from './voice.js';
import { rigOf, noise } from './motion.js';
import { Scenery, prepRenderer } from './scenery.js';
import { FrameGuard, reducedMotion } from './gfx.js';

const NAMES = { lam: 'น้องล่าม', kru: 'ครูสมใจ', root: 'พี่รูท', lung: 'ลุงภารโรงเอก', virus: 'ไวรัสมั่วซั่ว' };
const sin = Math.sin, abs = Math.abs, cos = Math.cos;
export const WAVE = { uy: 0.35, uz: 0.2, lz: -1.75, twist: 0, hand: -1.2 };   // exported so the pose can be tuned live
const breath = t => [sin(t * 1.7) * 0.01, 0, 0];

// Each pose returns target rotations per bone ([x, y, z]) on top of standing at ease, and optionally: lift (metres),
// face weights, eyes (1 = shut), curl {left, right} (finger curl, 1 = relaxed, 4 = fist), hands (the speaker may
// gesture), stiff (spring speed: high = snappy), jitterX. t = seconds since the pose started.
const POSES = {
  idle: () => ({ hands: true }),
  listen: () => ({ hands: true }),
  // Elbow out at about shoulder height, forearm up, palm to the camera, waving from the elbow.
  wave: t => ({
    rightUpperArm: [0, WAVE.uy, WAVE.uz], rightLowerArm: [WAVE.twist, 0, WAVE.lz + sin(t * 7) * 0.34],
    rightHand: [WAVE.hand, 0, sin(t * 7 + 0.7) * 0.16], curl: { right: 0.25 },
    head: [0, 0, 0.1], spine: [0, 0, -0.03], face: { happy: 0.55 },
  }),
  // Arm out toward the camera, index finger straight, the rest folded.
  point: () => ({ rightUpperArm: [0, 1.3, 0.12], rightLowerArm: [0, 0.12, 0], rightHand: [0, 0, -0.05], head: [0.04, 0, 0], chest: [0.03, -0.08, 0], point: 'right' }),
  cheer: t => ({
    leftUpperArm: [-0.15, 0, 0.85 + sin(t * 9) * 0.1], rightUpperArm: [-0.15, 0, -0.85 - sin(t * 9) * 0.1],
    leftLowerArm: [0, -0.2, 0.35], rightLowerArm: [0, 0.2, -0.35], curl: { left: 3.6, right: 3.6 },
    head: [-0.12, 0, 0], chest: [-0.04, 0, 0], lift: abs(sin(t * 5.5)) * 0.06, face: { happy: 0.85 },
  }),
  shock: t => ({
    leftUpperArm: [-0.1, 0, -1.05], rightUpperArm: [-0.1, 0, 1.05], leftLowerArm: [0, -2.5, -0.4], rightLowerArm: [0, 2.5, 0.4],   // hands up to the chest
    curl: { left: 0.5, right: 0.5 }, head: [-0.12, 0, sin(t * 18) * 0.015], chest: [-0.08, 0, 0], spine: [-0.03, 0, 0], face: { surprised: 0.9 }, stiff: 1.8,
  }),
  sad: t => ({
    head: [0.3, 0, 0.06], neck: [0.08, 0, 0], chest: [0.1 + sin(t * 1.1) * 0.01, 0, 0],
    leftShoulder: [0, 0, -0.07], rightShoulder: [0, 0, 0.07], leftUpperArm: [0.02, 0, -1.3], rightUpperArm: [0.02, 0, 1.3], face: { sad: 0.75 },
  }),
  sleep: t => ({
    head: [0.45, 0, 0.16], neck: [0.15, 0, 0], chest: [0.08 + sin(t * 0.9) * 0.02, 0, 0], spine: [0.05, 0, 0],
    leftShoulder: [0, 0, -0.06], rightShoulder: [0, 0, 0.06], leftUpperArm: [0.04, 0, -1.32], rightUpperArm: [0.04, 0, 1.32],
    curl: { left: 1.3, right: 1.3 }, face: { relaxed: 0.35 }, eyes: 1, breathe: 2,
  }),
  stir: t => ({   // half-waking: the head lifts a little and falls back
    head: [0.3 - abs(sin(t * 1.6)) * 0.22, 0, 0.1], neck: [0.1, 0, 0], chest: [0.06, 0, 0], face: { relaxed: 0.2 }, eyes: 1,
  }),
  wake: t => ({ head: [-0.05, 0, sin(t * 2) * 0.05], face: { surprised: Math.max(0, 0.7 - t * 0.35) } }),
  nod: t => ({ head: [abs(sin(t * 4.2)) * 0.16, 0, 0], neck: [abs(sin(t * 4.2)) * 0.05, 0, 0], hands: true }),
  bow: () => ({
    spine: [0.28, 0, 0], chest: [0.08, 0, 0], head: [0.18, 0, 0], hips: [0.06, 0, 0],
    leftUpperArm: [-0.25, 0, -1.2], rightUpperArm: [-0.25, 0, 1.2], leftLowerArm: [0, -1.25, -1.0], rightLowerArm: [0, 1.25, 1.0],   // hands together in front
    face: { happy: 0.4 }, lookW: 0.2,
  }),
  glitch: (t, a) => {   // the virus: jerky random twitches, grinning
    if (!a.j || t > a.jT) { a.jT = t + 0.05 + Math.random() * 0.12; a.j = [0, 0, 0, 0, 0].map(() => Math.random() * 2 - 1); }
    const j = a.j;
    return {
      head: [j[0] * 0.25, j[1] * 0.35, j[2] * 0.2], chest: [j[3] * 0.1, j[4] * 0.2, 0],
      leftUpperArm: [0, 0, -0.9 + j[1] * 0.4], rightUpperArm: [0, 0, 0.9 + j[2] * 0.4], curl: { left: 2.2, right: 2.2 },
      lift: abs(j[4]) * 0.04, face: { happy: 0.8, angry: j[0] > 0.3 ? 0.6 : 0 }, jitterX: j[3] * 0.03, stiff: 3.5, lookW: 0.4,
    };
  },
  laugh: t => ({   // head back, one hand on the stomach, shoulders shaking
    head: [-0.2 + abs(sin(t * 9)) * 0.07, 0, 0.05], chest: [-0.06 + sin(t * 14) * 0.02, 0, 0],
    rightUpperArm: [-0.15, 0, 1.2], rightLowerArm: [0, 2.15, 1.0], curl: { right: 0.8 },
    leftUpperArm: [0.05, 0, -1.2], face: { happy: 1 }, stiff: 1.3,
  }),
};
export const POSE_TEST = Object.keys(POSES);

const CAM_Y = 1.16, AIM_Y = 0.9, CAM_Z = 4.6;
let baseZ = CAM_Z;   // far enough that the tallest character (พี่รูท) fits head to toe
let el, canvas, renderer, scene, camera, clock, scenery, guard;
const actors = new Map();   // who -> actor
let skipped = false, advance = null, speaker = null;
const cam = { x: 0, aimX: 0, z: CAM_Z, push: 0 };

class Skip extends Error {}

function build() {
  el = document.createElement('div');
  el.className = 'cs';
  el.hidden = true;
  el.innerHTML = `
    <div class="cs-bg"></div>
    <canvas></canvas>
    <div class="cs-vignette"></div>
    <div class="cs-fx"></div>
    <div class="cs-caption"></div>
    <div class="cs-sub" hidden><b></b><span></span></div>
    <button class="cs-skip">ข้าม</button>
    <div class="cs-hint">คลิก / Enter = ไปต่อ · Esc = ข้าม</div>`;
  document.body.appendChild(el);
  canvas = el.querySelector('canvas');
  renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  prepRenderer(renderer);
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(26, 1, 0.1, 40);
  camera.position.set(0, CAM_Y, CAM_Z);
  camera.lookAt(0, AIM_Y, 0);
  scenery = new Scenery(renderer, scene);
  guard = new FrameGuard();
  try { if (new URLSearchParams(location.search).has('csdebug')) window.__cs = { scene, scenery, actors, camera, renderer, S }; } catch {}
  clock = new THREE.Clock();
  new ResizeObserver(resize).observe(el);
  el.querySelector('.cs-skip').onclick = e => { e.stopPropagation(); skipped = true; advance?.(); };
  el.addEventListener('click', () => advance?.());
  window.addEventListener('keydown', e => {
    if (el.hidden) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Escape') { skipped = true; advance?.(); } else if (e.key === 'Enter' || e.key === ' ') advance?.();
  }, true);
}

function resize() {
  const w = el.clientWidth, h = el.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  // Keep everyone in frame on narrow screens by backing the camera off.
  baseZ = w / h < 1.2 ? CAM_Z * (1.2 / (w / h)) : CAM_Z;
  camera.updateProjectionMatrix();
}

const _head = new THREE.Vector3();
function tick() {
  const dt = Math.min(clock.getDelta(), 0.1), t = clock.elapsedTime, now = performance.now();
  const sp = speaker && actors.get(speaker);
  const spHead = sp ? sp.vrm.humanoid.getRawBoneNode('head').getWorldPosition(_head) : null;
  for (const a of actors.values()) {
    const v = a.vrm, rig = rigOf(v), pt = (now - a.poseAt) / 1000;
    rig.rest();
    const P = (POSES[a.pose] || POSES.idle)(pt, a) || {};
    for (const k in P) if (Array.isArray(P[k])) rig.set(k, P[k]);
    if (P.curl) for (const side in P.curl) rig.curl(side, P.curl[side]);
    if (P.point) { rig.curl(P.point, 3.6, ['Middle', 'Ring', 'Little']); rig.curl(P.point, 0.15, ['Index']); }

    // walking: accelerate, cruise, slow down before the mark; the gait follows the distance covered
    const dx = a.tx - a.x;
    const vt = Math.sign(dx) * Math.min(a.vmax, Math.sqrt(2 * 1.4 * abs(dx)));
    a.vx += (vt - a.vx) * (1 - Math.exp(-5 * dt));
    if (abs(dx) < 0.004 && abs(a.vx) < 0.03) { a.x = a.tx; a.vx = 0; }
    a.x += a.vx * dt;
    const w = Math.min(1, abs(a.vx) / 0.5);
    if (w > 0.02) { a.phase += abs(a.vx) * dt / 0.62 * Math.PI; walk(rig, a.phase, w); }
    const isSpeaker = a === sp;
    if (isSpeaker && P.hands && w < 0.1) rig.speechHands(1);

    // turn toward where we're walking; face the scene again when we stop
    const yawT = w > 0.15 ? Math.sign(a.vx) * 1.1 : a.ry;
    a.yaw += (yawT - a.yaw) * (1 - Math.exp(-5 * dt));
    v.scene.rotation.y = a.yaw;
    a.lift += ((P.lift || 0) + (w > 0.02 ? 0.018 * abs(cos(a.phase)) * w : 0) - a.lift) * (1 - Math.exp(-14 * dt));
    v.scene.position.set(a.x + (P.jitterX || 0), a.lift, 0);
    v.scene.updateMatrixWorld();

    // the speaker looks at the player; everyone else looks at the speaker
    const look = !isSpeaker && spHead ? spHead : camera.position;
    rig.update(dt, {
      look, lookW: P.eyes ? 0 : P.lookW ?? 1, breathe: P.breathe || 1, sway: w > 0.1 ? 0 : 1, legs: true,
      face: { ...a.face, ...(P.face || {}) }, eyes: P.eyes ?? null, level: isSpeaker ? voiceLevel() : null,
      stiff: P.stiff || (w > 0.1 ? 1.5 : 1),
    });
    v.update(dt);
  }
  moveCamera(dt, t, sp);
  scenery.update(dt);
  renderer.render(scene, camera);
  guard.frame(dt);
}

// A walking step cycle, with weight w (0..1) so starting and stopping blend in and out. Thighs swing, the knee bends
// most in mid-swing, the pelvis turns with the leading leg and the chest turns against it, arms swing opposite.
function walk(rig, ph, w) {
  const L = sin(ph), kl = Math.pow(Math.max(0, cos(ph)), 1.5), kr = Math.pow(Math.max(0, -cos(ph)), 1.5);
  const g = rig.bone.bind(rig);
  const addR = (n, x, y, z) => { const r = g(n).rotation; r.set(r.x + x * w, r.y + y * w, r.z + z * w); };
  addR('leftUpperLeg', -0.42 * L - 0.12 * kl, 0, 0); addR('rightUpperLeg', 0.42 * L - 0.12 * kr, 0, 0);
  addR('leftLowerLeg', 0.08 + 0.7 * kl, 0, 0); addR('rightLowerLeg', 0.08 + 0.7 * kr, 0, 0);
  addR('leftFoot', -0.2 * kl + 0.1 * Math.max(0, L), 0, 0); addR('rightFoot', -0.2 * kr + 0.1 * Math.max(0, -L), 0, 0);
  addR('hips', 0, 0.08 * L, 0.035 * L); addR('spine', 0.04, -0.05 * L, -0.02 * L); addR('chest', 0, -0.07 * L, 0); addR('head', 0, 0.04 * L, 0);
  addR('leftUpperArm', 0.34 * L, 0, 0.03); addR('rightUpperArm', -0.34 * L, 0, -0.03);
  addR('leftLowerArm', 0, -0.25 * Math.max(0, -L), 0); addR('rightLowerArm', 0, 0.25 * Math.max(0, L), 0);
}

// Back the camera off until everyone in the scene (not walking out) fits; drift a little toward the speaker, lean in
// while they talk, and move like a hand-held camera (not at all with reduced motion).
function moveCamera(dt, t, sp) {
  const k = 1 - Math.exp(-1.2 * dt);
  const many = [...actors.values()].filter(a => abs(a.tx) < 2.4).length > 1;
  const fx = sp && many ? sp.x * 0.25 : 0;
  cam.x += (fx - cam.x) * k;
  cam.aimX += ((sp && many ? sp.x * 0.35 : 0) - cam.aimX) * k;
  const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect;
  let need = 0;
  for (const a of actors.values()) if (abs(a.tx) < 2.4) need = Math.max(need, abs(a.x - cam.x) + 0.6);
  cam.z += (Math.max(baseZ, need / half) - cam.z) * (1 - Math.exp(-3 * dt));
  cam.push += ((sp ? 1 : 0) - cam.push) * (1 - Math.exp(-0.8 * dt));
  const hh = reducedMotion ? 0 : 1;
  camera.position.set(cam.x + noise(t * 0.22, 61) * 0.014 * hh, CAM_Y + noise(t * 0.19, 67) * 0.01 * hh, cam.z * (1 - 0.04 * cam.push * hh));
  camera.lookAt(cam.aimX + noise(t * 0.17, 71) * 0.008 * hh, AIM_Y + noise(t * 0.15, 73) * 0.006 * hh, 0);
}

// ---------- script API ----------
const sleep = ms => new Promise(r => setTimeout(r, ms));
function check() { if (skipped) throw new Skip(); }

// Wait ms, or until the player clicks / presses Enter.
function waitOrClick(ms) {
  check();
  return new Promise(r => {
    const t = setTimeout(done, ms);
    function done() { clearTimeout(t); advance = null; r(); }
    advance = done;
  }).then(check);
}

const S = {
  bg(name) { el.querySelector('.cs-bg').className = 'cs-bg bg-' + name; scenery.setMood(name); },
  fx(name, ms = 700) {
    const f = el.querySelector('.cs-fx');
    f.className = 'cs-fx';
    void f.offsetWidth;
    f.className = 'cs-fx fx-' + name;
    setTimeout(() => { if (f.classList.contains('fx-' + name)) f.className = 'cs-fx'; }, ms);
  },
  async caption(text, ms = 2600) {
    const c = el.querySelector('.cs-caption');
    c.textContent = text;
    c.classList.add('show');
    await waitOrClick(ms);
    c.classList.remove('show');
    await sleep(400);
    check();
  },
  async enter(who, { x = 0, from = null, pose = 'idle', ry = 0, face = {} } = {}) {
    check();
    const vrm = await load(who);
    check();
    restPose(vrm);
    scene.add(vrm.scene);
    scenery.addActor(vrm);
    const start = from === 'left' ? -2.8 : from === 'right' ? 2.8 : x;
    const a = { who, vrm, x: start, tx: x, vx: 0, vmax: 1.0, phase: 0, yaw: from ? (from === 'left' ? 1.1 : -1.1) : ry, lift: 0, ry, pose, poseAt: performance.now(), face };
    vrm.scene.position.set(start, 0, 0);
    vrm.scene.rotation.y = a.yaw;
    actors.set(who, a);
    return a;
  },
  exit(who, to = 'right') {
    const a = actors.get(who);
    if (!a) return;
    a.tx = to === 'left' ? -3.4 : 3.4;
    a.vmax = 1.15;
    setTimeout(() => { if (actors.get(who) === a) S.vanish(who); }, 4500);
  },
  vanish(who) {
    const a = actors.get(who);
    if (!a) return;
    scene.remove(a.vrm.scene);
    scenery.removeActor(a.vrm);
    actors.delete(who);
    if (speaker === who) speaker = null;
  },
  pose(who, pose, face) {
    const a = actors.get(who);
    if (!a) return;
    a.pose = pose;
    a.poseAt = performance.now();
    if (face) a.face = face;
  },
  move(who, x) { const a = actors.get(who); if (a) { a.tx = x; a.vmax = 0.9; } },
  face(who, ry) { const a = actors.get(who); if (a) a.ry = ry; },
  async say(who, text, { pose, ms } = {}) {
    check();
    const a = actors.get(who);
    if (pose && a) S.pose(who, pose);
    const voiced = await playVoice(who, text);
    const dur = ms || voiced || Math.min(6500, Math.max(2200, 900 + [...text].length * 65));
    if (a) { rigOf(a.vrm).say(text, dur, !!voiced); speaker = who; }
    const sub = el.querySelector('.cs-sub');
    sub.hidden = false;
    sub.className = 'cs-sub who-' + who;
    sub.querySelector('b').textContent = NAMES[who] || who;
    sub.querySelector('span').textContent = text;
    try { await waitOrClick(dur + 900); } finally {
      stopVoice();   // a click moves on and cuts the audio too
      if (a) rigOf(a.vrm).hush();
      if (speaker === who) speaker = null;
    }
    sub.hidden = true;
  },
  wait: ms => waitOrClick(ms),
};

// ---------- the story ----------
const SCRIPTS = {
  // Dev only: walk in, then hold each pose so it can be judged. playCutscene('_poses')
  async _poses() {
    S.bg('future');
    await S.enter('lam', { x: 0, from: 'left' });
    await S.wait(3500);
    for (const p of POSE_TEST) { S.pose('lam', p); await S.wait(2500); }
  },
  // Dev only: two characters under every light. playCutscene('_moods')
  async _moods() {
    S.bg('server');
    await S.enter('lam', { x: -0.5 });
    await S.enter('kru', { x: 0.55, ry: -0.25 });
    for (const m of ['server', 'morning', 'day', 'dusk', 'night', 'dark', 'alert', 'dawn']) { S.bg(m); await S.wait(4000); }
  },
  // Before 1-1: ป้าเซิร์ฟ, น้องล่าม and her guess log, and the night มั่วซั่ว wakes up.
  async intro() {
    S.bg('future');
    await S.caption('โรงเรียนนี้มีเซิร์ฟเวอร์เก่าเครื่องหนึ่ง ทุกคนเรียกว่าป้าเซิร์ฟ', 3000);
    await S.caption('การบ้าน เกรด ข้อสอบ อยู่ในเครื่องนี้หมด', 2600);
    await S.caption('ในป้าเซิร์ฟมีล่ามตัวเล็กๆ อาศัยอยู่', 2400);
    await S.enter('lam', { x: 0, pose: 'wave' });
    await S.wait(600);
    await S.say('lam', 'สวัสดี! เราชื่อน้องล่าม ใครพิมพ์ภาษาไทยมา เราแปลเป็นคำสั่งให้');
    await S.say('lam', 'พิมพ์ไทยมั่วๆ มาได้เลย แปลไม่ออกเราก็เดาเอา เราเดาเก่งนะ', { pose: 'cheer' });
    S.pose('lam', 'idle');
    await S.caption('ทุกครั้งที่เดา น้องล่ามจดไว้ในไฟล์ guess.log ไม่มีใครเคยเปิดอ่าน ไม่มีใครเคยลบ', 3600);
    await S.caption('คืนวันอาทิตย์', 2000);
    S.fx('glitch', 900);
    S.bg('alert');
    S.move('lam', -0.55);
    S.face('lam', 0.35);
    await S.enter('virus', { x: 0.6, from: 'right', pose: 'glitch', ry: -0.35 });
    await S.wait(900);
    S.pose('lam', 'shock');
    await S.say('virus', 'ดูไฟล์... ปิดคอมดิ... ฮ่าๆๆ ข้าคือมั่วซั่ว!', { pose: 'laugh' });
    await S.say('virus', 'เครื่องนี้ต่อไปเป็นของข้า', { pose: 'glitch' });
    await S.say('lam', 'ไม่นะ... ทำไมเสียงมันคุ้นๆ', { pose: 'shock' });
    S.fx('glitch', 700);
    S.exit('virus', 'right');
    await S.wait(900);
    S.bg('morning');
    S.move('lam', 0);
    S.face('lam', 0);
    await S.say('lam', 'เช้านี้ใครเปิดห้องคอมคนแรก...', { pose: 'sad' });
    await S.say('lam', 'เธอนั่นแหละ! เปิด terminal แล้วมาช่วยกันนะ', { pose: 'point' });
    S.pose('lam', 'wave');
    await S.caption('เปิด terminal...', 1800);
  },

  // After R4: she's out of quarantine, but doesn't wake up.
  async nowake() {
    S.bg('dark');
    await S.enter('lam', { x: 0, pose: 'sleep' });
    await S.caption('./wake.sh ...', 1800);
    S.fx('pulse', 900);
    S.pose('lam', 'stir');
    await S.wait(2600);
    S.pose('lam', 'sleep');
    S.fx('fail', 800);
    await S.caption('[FAIL] น้องล่ามยังไม่ตื่น', 2200);
    S.move('lam', 0.5);
    await S.enter('root', { x: -0.6, from: 'left', ry: 0.3 });
    await S.wait(900);
    await S.say('root', 'ออกจากห้องขังมาได้แล้ว แต่น้องยังไม่ตื่น...', { pose: 'sad' });
    await S.say('root', 'มั่วซั่วชิ้นสุดท้ายมุดเข้าไปอุดสมองน้อง ปนอยู่กับความทรงจำ ลบผิดไฟล์เดียว น้องอาจจำเราไม่ได้อีกเลย', { pose: 'idle' });
    await S.say('root', 'พี่ขอเวลาหาวิธีที่ไม่พลาด', { pose: 'nod' });
    await S.enter('kru', { x: -1.25, from: 'left', ry: 0.3 });
    await S.wait(800);
    await S.say('kru', 'ระหว่างนี้ ครูมีงานด่วนในเครื่องเยอะเลย ช่วยครูก่อนได้ไหมจ๊ะ', { pose: 'idle' });
    await S.enter('virus', { x: 1.3, from: 'right', pose: 'glitch', ry: -0.4 });
    S.fx('glitch', 700);
    await S.say('virus', 'หลับยาวไปเลยล่ามน้อย ข้าจะอยู่ในหัวเจ้าตลอดไป', { pose: 'laugh' });
    S.exit('virus', 'right');
  },

  // After R4 too: just the time skip.
  async timeskip() {
    S.bg('dark');
    await S.caption('3 เดือนต่อมา...', 3000);
    await S.caption('เดือนมีนาคม อีกอาทิตย์เดียวพี่รูทจะจบ ม.6', 3000);
  },


  // After LAST: the blocks are gone, she wakes up.
  async ending() {
    S.bg('dark');
    await S.enter('lam', { x: 0, pose: 'sleep' });
    await S.caption('ไฟล์ .block ชิ้นสุดท้ายหายไปแล้ว...', 2400);
    S.fx('pulse', 900);
    S.pose('lam', 'stir');
    await S.wait(1800);
    S.fx('white', 1400);
    S.bg('dawn');
    S.pose('lam', 'wake');
    await S.wait(1200);
    await S.say('lam', 'หืม...? ที่นี่ที่ไหน...');
    await S.enter('virus', { x: 2.1, pose: 'glitch', ry: -0.5 });
    S.fx('glitch', 600);
    await S.say('virus', 'ไม่จริง... ข้าแพ้คนที่อ่าน error เป็นงั้นเหรอ...', { pose: 'shock' });
    S.fx('glitch', 900);
    S.vanish('virus');
    S.pose('lam', 'idle', { happy: 0.5 });
    S.move('lam', 0.2);
    await S.enter('root', { x: -0.75, from: 'left', ry: 0.3, face: { happy: 0.4 } });
    await S.enter('kru', { x: 1.1, from: 'right', ry: -0.3, face: { happy: 0.5 } });
    await S.wait(1000);
    await S.say('root', 'ตื่นแล้ว!', { pose: 'nod' });
    S.pose('root', 'idle');
    S.face('lam', 0);
    await S.say('lam', 'เราอ่านความทรงจำของตัวเองแล้ว ตอนเราหลับ เธอสั่งคอมได้เองหมดเลยนี่นา', { pose: 'idle' });
    await S.say('lam', 'ต่อไปเราไม่เดาแทนแล้วนะ ถ้า error ตัวไหนอ่านไม่ออก ค่อยถามเรา แต่เราจะอยู่ข้างๆ ตลอด', { pose: 'wave' });
    S.pose('lam', 'idle', { happy: 0.5 });
    await S.say('kru', 'เก่งมากเลย ว่างๆ สอนครูพิมพ์ ls บ้างนะ', { pose: 'bow' });
    S.pose('kru', 'idle');
    await S.say('root', 'อาทิตย์หน้าพี่จบแล้ว ป้าเซิร์ฟฝากด้วยนะ แล้วเปลี่ยนรหัสด้วย pass123 มันง่ายไป', { pose: 'nod' });
    S.pose('lam', 'cheer');
    await S.caption('จบแล้ว ขอบคุณที่ช่วยน้องล่าม', 3500);
  },
};

export const CUTSCENES = { intro: 'เปิดเรื่อง: ป้าเซิร์ฟกับน้องล่าม', nowake: 'น้องล่ามไม่ตื่น', timeskip: 'สามเดือนต่อมา', ending: 'ตอนจบ: น้องล่ามตื่นแล้ว' };

// Play one scene; resolves when it ends or is skipped. The game keeps working if anything here fails.
export async function playCutscene(name) {
  if (!SCRIPTS[name]) return;
  if (!el) build();
  skipped = false;
  lend();
  document.activeElement?.blur?.();
  el.hidden = false;
  el.classList.remove('out');
  resize();
  clock.getDelta();
  guard.reset();
  renderer.setAnimationLoop(tick);
  try { await SCRIPTS[name](); }
  catch (e) { if (!(e instanceof Skip)) console.warn('cutscene', name, e); }
  stopVoice();
  el.classList.add('out');
  await sleep(500);
  renderer.setAnimationLoop(null);
  for (const a of actors.values()) { scene.remove(a.vrm.scene); scenery.removeActor(a.vrm); }
  actors.clear();
  speaker = null;
  el.hidden = true;
  el.querySelector('.cs-caption').classList.remove('show');
  el.querySelector('.cs-sub').hidden = true;
  advance = null;
  giveBack();
}
