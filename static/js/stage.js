// Character stage at the top of the side panel: whoever is speaking shows up here, head and shoulders.
// Movement comes from motion.js (springs toward a pose plus breathing, weight shift, eyes on the player, blinks,
// lip shapes from the line's text and loudness); the room around them from scenery.js, in the light of the story's
// time of day (setMood).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import { playVoice, stopVoice, voiceLevel } from './voice.js';
import { rigOf, BODY, noise } from './motion.js';
import { Scenery, prepRenderer } from './scenery.js';
import { FrameGuard, reducedMotion } from './gfx.js';
import { showSub, hideSub } from './subs.js';

const MODELS = {
  lam: 'models/lam.vrm', kru: 'models/kru.vrm', root: 'models/root.vrm', lung: 'models/lung.vrm', virus: 'models/virus.vrm',
  serv: 'models/serv.vrm',
};
const IMAGES = {};   // 2D fallback per character, if a model is ever missing
export const POSED = BODY;
export const IDLE_FACE = { lam: { happy: 0.4 } };   // expression weights while standing idle

let box, canvas, img, nameEl, renderer, scene, camera, clock, scenery, guard;
const cache = {};          // who -> Promise<VRM>
let cur = null;            // VRM on screen
let curWho = 'lam';
let talkUntil = 0, mood = 'neutral';
const queue = [];
let playing = false;
let lent = false;          // a cutscene has borrowed the models
let asleep = false;        // story: น้องล่าม is asleep (phase 4 until she wakes)
let act = null;            // a short wordless reaction playing: { kind, t0, dur }
let tagEl = null;
const shot = { pos: new THREE.Vector3(), aim: new THREE.Vector3() };   // the framed camera, before hand-held drift
let push = 0;              // eased 0..1: the camera leans in a little while someone talks

export function initStage(el) {
  box = el;
  canvas = el.querySelector('canvas');
  img = el.querySelector('img');
  nameEl = el.querySelector('.cast-name');
  tagEl = document.createElement('div');
  tagEl.className = 'react-tag';
  el.appendChild(tagEl);
  renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  prepRenderer(renderer);
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(22, 1, 0.1, 30);
  scenery = new Scenery(renderer, scene, { bust: true });
  box.style.background = scenery.fogColor;
  guard = new FrameGuard();
  clock = new THREE.Clock();
  new ResizeObserver(resize).observe(el);
  initMouse();
  resize();
  renderer.setAnimationLoop(tick);
  // น้องล่าม stands on stage until someone speaks.
  box.classList.add('loading');
  load('lam').then(v => { if (!cur) showVRM(v); }).catch(() => {}).finally(() => box.classList.remove('loading'));
  // Warm the cache one model at a time so the first line of each character doesn't wait on a 15-20MB download.
  Object.keys(MODELS).reduce((p, who) => p.then(() => load(who).catch(() => {})), Promise.resolve());
}

// The light of where the story is (see scenery.js MOODS); eases over about a second.
export function setMood(name) {
  if (!scenery) return;
  scenery.setMood(name);
  box.style.background = scenery.fogColor;
}

// Lines are queued so an intro with several speakers plays in order. Each line gets time to be "said",
// then a short pause; switching characters fades out and back in instead of cutting.
const MIN_LINE = 2500, MAX_LINE = 7000, PER_CHAR = 70, PAUSE = 500, FADE = 250;
const wait = ms => new Promise(r => setTimeout(r, ms));
export function speak(who, name, text, m = 'neutral', { now = false } = {}) {
  if (now) { queue.length = 0; cutLine?.(); }   // a question the player must answer: say it right away
  queue.push({ who, name, text, m });
  if (!playing) play();
}

// The current line's timer; calling it ends the line early.
let cutLine = null;
let wasCut = false;
const lineWait = ms => new Promise(r => { const t = setTimeout(r, ms); cutLine = () => { clearTimeout(t); wasCut = true; stopVoice(); r(); }; });

async function play() {
  playing = true;
  while (queue.length) {
    const { who, name, text, m } = queue.shift();
    let dur = Math.min(MAX_LINE, Math.max(MIN_LINE, 1000 + [...text].length * PER_CHAR));
    if (queue.length > 3) dur = MIN_LINE;          // long backlog: keep up, but never cut mid-word
    const swap = who !== curWho;
    if (swap) { box.classList.add('swap'); await wait(FADE); }
    curWho = who;
    nameEl.textContent = name;
    nameEl.className = 'cast-name who-' + who;
    if (IMAGES[who]) {
      showImage(who);
      box.classList.add('talking');
    } else if (MODELS[who]) {
      box.classList.add('loading');
      try { showVRM(await load(who)); } catch (e) { console.warn('stage: model failed', who, e); }
      box.classList.remove('loading');
    }
    box.classList.remove('swap');
    mood = m;
    showSub(who, name, text);
    const voiced = await playVoice(who, text);   // voiced line: its real length decides how long we talk
    if (voiced) dur = voiced + 250;
    talkUntil = performance.now() + (voiced || dur);
    if (cur) rigOf(cur).say(text, voiced || dur - 300, !!voiced);
    wasCut = false;
    await lineWait(dur);
    cutLine = null;
    if (cur) rigOf(cur).hush();
    box.classList.remove('talking');
    if (!queue.length) hideSub();
    if (queue.length && !wasCut) await wait(PAUSE);   // a cut line hands over at once
  }
  playing = false;
  const l = later;
  later = null;
  if (l && performance.now() < l.until) setTimeout(() => react(l.kind, l.label), 400);
}

export function load(who) {
  if (!cache[who]) {
    const loader = new GLTFLoader();
    loader.register(p => new VRMLoaderPlugin(p));
    cache[who] = loader.loadAsync(MODELS[who]).then(gltf => {
      const vrm = gltf.userData.vrm;
      VRMUtils.removeUnnecessaryVertices(gltf.scene);
      VRMUtils.combineSkeletons(gltf.scene);
      VRMUtils.rotateVRM0(vrm);
      vrm.scene.traverse(o => { o.frustumCulled = false; });
      restPose(vrm);
      return vrm;
    });
  }
  return cache[who];
}

// Standing at ease, at the origin, everything settled (models load in a T-pose).
export function restPose(vrm) {
  vrm.scene.position.set(0, 0, 0);
  vrm.scene.rotation.set(0, 0, 0);
  const rig = rigOf(vrm);
  rig.rest();
  rig.snap();
  rig.hush();
}

function showVRM(vrm) {
  if (lent) return;
  if (cur !== vrm) {
    if (cur) { scene.remove(cur.scene); scenery.removeActor(cur); }
    restPose(vrm);
    scene.add(vrm.scene);
    scenery.addActor(vrm);
    cur = vrm;
    vrm.update(0);
    vrm.scene.updateMatrixWorld(true);
    frame();
  }
  img.hidden = true;
  canvas.hidden = false;
}

function showImage(who) {
  img.src = IMAGES[who];
  img.hidden = false;
  canvas.hidden = true;
}

// Head-and-shoulders framing: from the real top of the model (ears, hair, hats) down to the chest,
// with the same headroom for every character. The camera sits a little to the right and above, looking slightly
// down, like a person standing in front of them.
const HEADROOM = 0.07;   // metres of empty space above the tallest point
function frame() {
  if (!cur) return;
  const head = cur.humanoid.getRawBoneNode('head').getWorldPosition(new THREE.Vector3());
  const top = new THREE.Box3().setFromObject(cur.scene).max.y + HEADROOM;
  const bottom = head.y - 0.36;
  const mid = (top + bottom) / 2, half = (top - bottom) / 2;
  const dist = half / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  shot.pos.set(head.x + dist * 0.12, mid + 0.04, head.z + dist);
  shot.aim.set(head.x, mid, head.z);
}

function resize() {
  const w = box.clientWidth, h = box.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

function tick() {
  const dt = Math.min(clock.getDelta(), 0.1), t = clock.elapsedTime;
  if (!cur || canvas.hidden || lent) return;
  const rig = rigOf(cur);
  const talking = performance.now() < talkUntil;
  const sleeping = asleep && curWho === 'lam' && !talking;

  if (act && (talking || t - act.t0 > act.dur)) act = null;
  const actK = act ? (t - act.t0) / act.dur : 0;
  rig.rest();
  cur.scene.position.y = 0;
  // Talking: the line's mood. Standing idle: น้องล่าม smiles, everyone else stays neutral.
  let face;
  if (act && actK < 0.85) face = REACT[act.kind].face;
  else if (sleeping) face = { relaxed: 0.35 };
  else if (talking) face = mood !== 'neutral' ? { [mood]: 0.6 } : {};
  else face = IDLE_FACE[curWho] || {};
  if (sleeping) {   // head dropped forward, shoulders loose
    rig.set('head', [0.4, 0, 0.14]); rig.set('neck', [0.12, 0, 0]); rig.set('chest', [0.07, 0, 0]);
    rig.set('leftShoulder', [0, 0, -0.06]); rig.set('rightShoulder', [0, 0, 0.06]);
  }
  if (act) reactPose(n => rig.bone(n), act.kind, actK, t);
  else rig.speechHands(0.75);
  const m = mouseFrame(dt, t, { talking, sleeping, bone: n => rig.bone(n) });
  if (m.face) face = m.face;
  rig.update(dt, {
    look: m.look || camera.position, lookW: sleeping ? 0 : 1, glances: !act && !m.look, breathe: sleeping ? 2 : 1, sway: 0.7,
    head: sleeping ? 0.3 : 1, face, eyes: sleeping ? 1 : m.eyes ?? null, level: voiceLevel(), stiff: act ? 1.6 : 1,
  });
  box.classList.toggle('asleep', sleeping);
  cur.update(dt);

  // hand-held camera: a slow drift, and a slight lean in while someone is talking
  push += ((talking ? 1 : 0) - push) * (1 - Math.exp(-1.5 * dt));
  const hh = reducedMotion ? 0 : 1;
  camera.position.copy(shot.pos).lerp(shot.aim, 0.04 * push * hh);
  camera.position.x += noise(t * 0.25, 41) * 0.006 * hh; camera.position.y += noise(t * 0.21, 43) * 0.005 * hh;
  camera.lookAt(shot.aim.x + noise(t * 0.19, 47) * 0.004 * hh, shot.aim.y + noise(t * 0.17, 53) * 0.003 * hh, shot.aim.z);
  scenery.update(dt);
  renderer.render(scene, camera);
  guard.frame(dt);
}

// Wordless reactions (wrong / tooBad / overstep / tooGood / offTask): a face, a body move and a stamped tag
// beside the character. Skipped while someone is talking, so it never fights a spoken line. Returns true if shown.
const REACT = {
  wrong:    { dur: 1.8, face: { surprised: 0.6 } },
  tooBad:   { dur: 2.4, face: { sad: 0.9 } },
  overstep: { dur: 2.2, face: { angry: 0.55, surprised: 0.35 } },
  tooGood:  { dur: 2.0, face: { happy: 0.4, surprised: 0.1 } },   // VRoid's full 'happy' closes both eyes: keep them open
  offTask:  { dur: 2.2, face: { surprised: 0.3, happy: 0.2 } },
};
// Arm poses as directions in the body's frame (x = her left, y = up, z = toward the camera): where the upper arm
// points and where the forearm points. aim() turns them into bone rotations, so a pose is "hand to the mouth",
// not a pile of guessed angles.
const ARMS = {
  wrong:    { right: [[-0.4, -1, 0.15], [-0.25, 0.6, 0.7], [-0.4, 0.25, 0.8]],                                     // shrug, palms up: "huh?"
              left:  [[0.4, -1, 0.15], [0.25, 0.6, 0.7], [0.4, 0.25, 0.8]] },
  overstep: { left: [[0.08, -0.12, 0.3], [-0.04, 0.55, 0.45]] },                                                    // finger up, wagging: "no no"

  offTask:  { right: [[-0.21, 0.12, 0.04], [0.3, 0.12, -0.04]] },                                                     // scratching the head
};
let later = null;   // a reaction that came in while someone was talking: played right after, if still fresh
export function react(kind, label) {
  if (!REACT[kind]) return false;
  if (playing || performance.now() < talkUntil) { later = { kind, label, until: performance.now() + 6000 }; return true; }
  if (!cur || lent || canvas.hidden) return false;
  if (asleep && curWho === 'lam') return false;
  act = { kind, t0: clock.elapsedTime, dur: REACT[kind].dur };
  tagEl.textContent = label;
  tagEl.className = 'react-tag';
  void tagEl.offsetWidth;   // restart the CSS animation
  tagEl.className = 'react-tag show r-' + kind;
  box.classList.remove('jolt');
  if (kind === 'overstep') { void box.offsetWidth; box.classList.add('jolt'); }
  return true;
}
export const onStage = () => curWho;

const _rest = { right: new THREE.Vector3(-1, 0, 0), left: new THREE.Vector3(1, 0, 0) };
const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _qr = new THREE.Quaternion(), _qt = new THREE.Quaternion(), _qc = new THREE.Quaternion(), _v = new THREE.Vector3(), _e = new THREE.Euler();
// pose = [upper arm dir, forearm dir, hand (finger) dir or null, forearm twist in radians (turns the palm)]
function aim(bone, side, [u, f, h, tw = 0], w) {
  const s = side === 'left' ? -1 : 1, R = _rest[side];
  _qa.setFromUnitVectors(R, _v.set(...u).normalize());
  _v.set(...f).normalize().applyQuaternion(_qb.copy(_qa).invert());
  _qb.setFromUnitVectors(R, _v).multiply(_qt.setFromAxisAngle(R, tw));
  bone(side + 'UpperArm').quaternion.slerpQuaternions(_qr.setFromEuler(_e.set(0, 0, s * 1.25)), _qa, w);
  bone(side + 'LowerArm').quaternion.slerpQuaternions(_qr.setFromEuler(_e.set(0, 0, s * 0.1)), _qb, w);
  const hand = bone(side + 'Hand');
  if (h) {
    _v.set(...h).normalize().applyQuaternion(_qr.copy(_qa).multiply(_qb).invert());
    hand.quaternion.slerpQuaternions(_qr.identity(), _qc.setFromUnitVectors(R, _v), w);
  }
}
function curl(bone, side, amt, fingers = ['Index', 'Middle', 'Ring', 'Little']) {
  const s = side === 'left' ? -1 : 1;
  for (const f of fingers) for (const j of ['Proximal', 'Intermediate', 'Distal']) bone(side + f + j)?.rotation.set(0, 0, s * amt);
}
const smooth = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);

// Body move for the reaction playing, k = 0..1 through it. Writes over the idle pose for this frame.
// Each pose gets its hands into the frame somewhere different, so they read apart even as a still.
function reactPose(bone, kind, k, t) {
  const env = smooth(k / 0.16) * smooth((1 - k) / 0.2);             // snap in, hold, ease out
  const hit = Math.max(0, 1 - k * 4);                                // a sharp start that dies fast
  const arms = ARMS[kind];
  if (arms) for (const side of ['right', 'left']) if (arms[side]) {
    aim(bone, side, arms[side], env);
  }
  if (kind === 'wrong') {            // shrug: shoulders up, palms up, head tilted ("huh?")
    bone('leftShoulder').rotation.z = 0.18 * env;
    bone('rightShoulder').rotation.z = -0.18 * env;
    bone('head').rotation.z = 0.15 * env;
    bone('head').rotation.x = -0.1 * hit;
  } else if (kind === 'tooBad') {    // give up: head drops, shoulders sag, arms hang, body sinks with a sigh
    const sigh = Math.sin(Math.min(1, k * 1.6) * Math.PI);           // one big breath out
    bone('head').rotation.x = 0.42 * env;
    bone('neck').rotation.x = 0.12 * env;
    bone('chest').rotation.x = (0.12 + 0.05 * sigh) * env;
    bone('leftShoulder').rotation.z = -0.12 * env;
    bone('rightShoulder').rotation.z = 0.12 * env;
    bone('leftUpperArm').rotation.z = -1.25 - 0.15 * env;
    bone('rightUpperArm').rotation.z = 1.25 + 0.15 * env;
    bone('neck').rotation.y = Math.sin(t * 2.2) * 0.05 * env;
    cur.scene.position.y = -0.035 * env;
  } else if (kind === 'overstep') {  // index finger up and wagging "no no", lean in, small head shake
    curl(bone, 'left', 1.4 * env, ['Middle', 'Ring', 'Little']);
    for (const j of ['Proximal', 'Distal']) bone('leftThumb' + j)?.rotation.set(0, 0.6 * env, -0.4 * env);
    bone('leftHand').rotation.z = Math.sin(t * 16) * 0.35 * env;
    bone('chest').rotation.x = 0.06 * env;
    bone('head').rotation.z = -0.08 * env;
    bone('neck').rotation.y = Math.sin(t * 16) * 0.05 * env;
  } else if (kind === 'tooGood') {   // peace sign by the cheek, head tilted into it
    // Angles solved for: upper arm down and forward, forearm up to the cheek (Euler XYZ on the normalized rig).
    const P = { uz: 0.775, uy: 0.94, lz: -2.4, ly: -0.54, curl: 1.3, tilt: 0.16 };
    const up = bone('rightUpperArm'), lo = bone('rightLowerArm');
    up.rotation.set(0, P.uy * env, 1.25 + (P.uz - 1.25) * env);
    lo.rotation.set(0, P.ly * env, 0.1 + (P.lz - 0.1) * env);
    curl(bone, 'right', P.curl * env, ['Ring', 'Little']);
    for (const j of ['Proximal', 'Distal']) bone('rightThumb' + j)?.rotation.set(0, -0.6 * env, 0.4 * env);
    bone('rightIndexProximal')?.rotation.set(0, 0, -0.15 * env);
    bone('rightMiddleProximal')?.rotation.set(0, 0, 0.15 * env);
    bone('head').rotation.z = -P.tilt * env;
    bone('head').rotation.x = -0.04 * env;
    cur.scene.position.y = Math.abs(Math.sin(t * 9)) * 0.012 * env * (k < 0.4 ? 1 : 0);
  } else if (kind === 'offTask') {   // "...huh?": scratch the head, lean the other way, look aside
    bone('spine').rotation.z = -0.06 * env;
    bone('head').rotation.z = 0.2 * env;
    bone('neck').rotation.y = 0.18 * env;
    bone('rightHand').rotation.z = Math.sin(t * 14) * 0.25 * env;
  }
}

// ---------- the mouse ----------
// Whoever is on stage follows the pointer with their eyes and head. Over the top of the head the cursor becomes a
// hand: press to pat, hold and move to stroke (eyes close, head leans into it). Three more:
//   poke the face   -> flinches back with puffed cheeks; poke three times quickly and they turn away, sulking
//   come back       -> the pointer enters the box after a while away: a wave hello
//   shake the mouse -> fast circles over the box make them dizzy, head wobbling round
// Only the face and pose change; nothing is said, so a spoken line is never interrupted.
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), _hp = new THREE.Vector3(), _pt = new THREE.Vector3();
const ms = {
  at: -1e9,           // performance.now() of the last pointer move anywhere on the page
  inside: false, leftAt: -1e9,
  down: false, pat: 0, roll: 0, rollV: 0, lastX: 0,
  pokes: [], sulkUntil: 0,
  shake: 0, lastMove: null,
  touch: null,        // { kind: 'poke' | 'wave' | 'dizzy', t0, dur, side }
};
const FOLLOW_MS = 2500;   // keep looking at a pointer that stopped moving for this long

function pointerNdc(e) {
  const r = canvas.getBoundingClientRect();
  if (!r.width) return false;
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  return true;
}
// Where the pointer is on a plane through the head, facing the camera (world space): for hit tests.
function pointerPoint(out) {
  const hp = cur.humanoid.getRawBoneNode('head').getWorldPosition(_hp);
  ray.setFromCamera(ndc, camera);
  return out.copy(ray.ray.origin).addScaledVector(ray.ray.direction, camera.position.distanceTo(hp));
}
// What to look at: 1 m out from the head toward the camera, moved sideways/up by the pointer's place on screen
// (camera axes), so the centre of the box means "look at me" and the edges of the page turn the head about 40°.
const _cx = new THREE.Vector3(), _cy = new THREE.Vector3(), _cz = new THREE.Vector3();
function lookPoint(out) {
  const hp = cur.humanoid.getRawBoneNode('head').getWorldPosition(_hp);
  camera.matrixWorld.extractBasis(_cx, _cy, _cz);
  const x = THREE.MathUtils.clamp(ndc.x, -2, 2), y = THREE.MathUtils.clamp(ndc.y, -2, 2);
  return out.copy(camera.position).sub(hp).normalize().add(hp).addScaledVector(_cx, x * 0.42).addScaledVector(_cy, y * 0.3);
}
// Which part of the character is under the pointer: 'head' (top of the head), 'face' or null.
function region() {
  if (!cur || lent || canvas.hidden) return null;
  const hp = cur.humanoid.getRawBoneNode('head').getWorldPosition(_hp).clone(), p = pointerPoint(_pt);
  const dx = Math.abs(p.x - hp.x), dy = p.y - hp.y;
  if (dx < 0.12 && dy > 0.115 && dy < 0.26) return 'head';
  if (dx < 0.085 && dy > -0.02 && dy <= 0.115) return 'face';
  return null;
}
const busyTalking = () => playing || performance.now() < talkUntil;
const sleepingNow = () => asleep && curWho === 'lam' && !busyTalking();

function startTouch(kind, dur, extra = {}) { ms.touch = { kind, t0: clock.elapsedTime, dur, ...extra }; }
// The same stamped word beside the character that the wordless reactions use.
function showTag(label, cls) {
  tagEl.textContent = label;
  tagEl.className = 'react-tag';
  void tagEl.offsetWidth;   // restart the CSS animation
  tagEl.className = 'react-tag show ' + cls;
}

function initMouse() {
  addEventListener('pointermove', e => {
    if (!pointerNdc(e)) return;
    ms.at = performance.now();
    if (!ms.inside) return;
    // shake meter: distance moved per second, fast circles fill it
    if (ms.lastMove) ms.shake += Math.hypot(e.clientX - ms.lastMove[0], e.clientY - ms.lastMove[1]);
    ms.lastMove = [e.clientX, e.clientY];
    if (ms.down) { ms.rollV += (e.clientX - ms.lastX) * 0.004; ms.lastX = e.clientX; }
    const r = region();
    box.classList.toggle('can-pat', r === 'head');
    box.classList.toggle('can-poke', r === 'face');
  }, { passive: true });
  box.addEventListener('pointerenter', () => {
    ms.inside = true; ms.lastMove = null;
    const away = performance.now() - ms.leftAt;
    if (away > 8000 && !ms.touch && !act && !busyTalking() && !sleepingNow()) startTouch('wave', 2.2);
  });
  box.addEventListener('pointerleave', () => {
    ms.inside = false; ms.leftAt = performance.now();
    box.classList.remove('can-pat', 'can-poke');
  });
  box.addEventListener('pointerdown', e => {
    pointerNdc(e);
    const r = region();
    if (r === 'head') {
      ms.down = true; ms.lastX = e.clientX; ms.rollV -= 0.05;
      box.classList.add('petting');
      box.setPointerCapture?.(e.pointerId);
      e.preventDefault();
    } else if (r === 'face' && !sleepingNow()) {
      const now = performance.now();
      ms.pokes = ms.pokes.filter(t => now - t < 2500).concat(now);
      if (ms.pokes.length >= 3) { ms.sulkUntil = now + 3500; ms.pokes = []; showTag('งอนแล้ว', 'r-sulk'); }
      startTouch('poke', 0.9, { side: ndc.x < 0 ? -1 : 1 });
    }
  });
  const up = () => { ms.down = false; box.classList.remove('petting'); };
  addEventListener('pointerup', up);
  addEventListener('pointercancel', up);
}

// One frame of mouse behaviour. Writes poses onto the ghosts; returns { look, face, eyes } overrides for rig.update.
function mouseFrame(dt, t, { talking, sleeping, bone }) {
  const out = {};
  if (!cur) return out;
  const now = performance.now();
  // dizzy: a meter that drains about 700 px/s; fast circles over the box fill it past the line
  // (about 1 s of circling the mouse; one quick move across the box never gets there)
  ms.shake = Math.max(0, ms.shake - 700 * dt);
  if (ms.shake > 1300 && !sleeping && !act && ms.touch?.kind !== 'dizzy') { startTouch('dizzy', 3.2); ms.shake = 0; showTag('มึนหัว', 'r-dizzy'); }
  // looking at the pointer (half way while talking: they still talk to you)
  if (!sleeping && now - ms.at < FOLLOW_MS) {
    const p = lookPoint(new THREE.Vector3());
    out.look = talking ? p.lerp(camera.position, 0.55) : p;
  }
  // pat and stroke
  ms.pat += ((ms.down ? 1 : 0) - ms.pat) * (1 - Math.exp(-(ms.down ? 6 : 3) * dt));
  ms.rollV *= Math.exp(-5 * dt);
  ms.roll += (THREE.MathUtils.clamp(ms.rollV, -0.22, 0.22) - ms.roll) * (1 - Math.exp(-8 * dt));
  const pat = ms.pat;
  if (pat > 0.01) {
    const press = sleeping ? 0.4 : 1;
    bone('head').rotation.x += 0.16 * pat * press;
    bone('neck').rotation.x += 0.05 * pat * press;
    bone('head').rotation.z += ms.roll * pat * press;
    bone('neck').rotation.z += ms.roll * 0.4 * pat * press;
    if (!sleeping) {
      bone('leftShoulder').rotation.z += 0.07 * pat; bone('rightShoulder').rotation.z -= 0.07 * pat;   // a little scrunch
      if (pat > 0.3) out.face = { happy: 0.9 * pat, relaxed: 0.2 };   // VRoid's full happy shuts the eyes: bliss
      out.look = null;
    }
  }
  // sulking after too many pokes: chin up, head turned away
  const sulk = now < ms.sulkUntil;
  if (sulk && !sleeping && !talking) {
    const k = Math.min(1, (ms.sulkUntil - now) / 600, 1 - (ms.sulkUntil - now - 2900) / 600);
    bone('head').rotation.y += 0.55 * k; bone('neck').rotation.y += 0.2 * k; bone('head').rotation.x -= 0.08 * k;
    out.face = { angry: 0.55, sad: 0.15 };
    out.look = null;
    out.eyes = 0.25;
  }
  const tc = ms.touch;
  if (!tc) return out;
  const k = (t - tc.t0) / tc.dur;
  if (k >= 1 || act || (tc.kind === 'wave' && talking)) { ms.touch = null; return out; }
  const env = smooth(k / 0.15) * smooth((1 - k) / 0.25);
  if (tc.kind === 'poke') {          // flinch away from the finger, cheeks puffed
    const hit = Math.exp(-k * 5);
    bone('head').rotation.x -= 0.1 * hit;
    bone('head').rotation.y -= 0.35 * hit * tc.side;
    bone('head').rotation.z += 0.12 * hit * tc.side;
    bone('chest').rotation.x -= 0.04 * hit;
    if (!sulk) { out.face = { surprised: 0.5 * env, angry: 0.35 * env }; out.eyes = 0.3 * env; }
  } else if (tc.kind === 'wave') {   // right hand up beside the face, waving
    aim(bone, 'right', [[-0.75, -0.3, 0.35], [-0.1, 1, 0.3], [0, 1, 0.25]], env);
    bone('rightHand').rotation.z += Math.sin(t * 13) * 0.4 * env;
    curl(bone, 'right', 0.1 * env);
    bone('head').rotation.z += -0.1 * env;
    out.face = { happy: 0.45 * env };
    out.look = null;
  } else if (tc.kind === 'dizzy') {  // head goes round, eyes half shut, a sway that slows down
    // Slow, wide circles: the bone springs smooth out anything fast, so the whole upper body goes round with the head.
    const w = env * (1 - k * 0.4), ph = (t - tc.t0) * 4.2;
    bone('head').rotation.x += Math.sin(ph) * 0.28 * w;
    bone('head').rotation.z += Math.cos(ph) * 0.32 * w;
    bone('neck').rotation.x += Math.sin(ph) * 0.1 * w;
    bone('neck').rotation.z += Math.cos(ph) * 0.12 * w;
    bone('chest').rotation.z += Math.cos(ph - 0.6) * 0.09 * w;
    bone('spine').rotation.z += Math.cos(ph - 1.2) * 0.07 * w;
    bone('spine').rotation.x += Math.sin(ph - 1.2) * 0.04 * w;
    bone('leftShoulder').rotation.z -= 0.08 * w; bone('rightShoulder').rotation.z += 0.08 * w;   // shoulders drop, arms loose
    out.face = { surprised: 0.45 * env, sad: 0.25 * env };
    out.eyes = 0.55 * env;
    out.look = null;
  }
  return out;
}

// New level: drop lines still waiting from the previous one.
export function clearQueue() { act = null; later = null; queue.length = 0; cutLine?.(); talkUntil = 0; stopVoice(); if (cur) rigOf(cur).hush(); }

export function setAsleep(v) { asleep = !!v; }

// Cutscenes borrow the VRMs (an object can only live in one scene): stop drawing and hand them over.
export function lend() {
  clearQueue();
  lent = true;
  if (cur) { scene.remove(cur.scene); scenery?.removeActor(cur); }
}
export function giveBack() {
  lent = false;
  for (const p of Object.values(cache)) p.then(v => restPose(v)).catch(() => {});
  const v = cur;
  cur = null;
  (v ? Promise.resolve(v) : load(curWho)).then(showVRM).catch(() => {});
}
