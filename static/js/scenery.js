// What the characters stand in: a seamless studio backdrop (the floor curves up into the back wall), lit for the time
// of day the story is at. Before this the characters floated on a flat gradient; now they stand on a floor, cast a
// shadow on it, and the light has a direction.
//
// Each mood is one moment of the story: inside the server (opening), the virus (red), school morning (phase 1-2),
// afternoon (after the exam), dusk (phase 3, ends at 18:40), night (phase 4, faces lit by the monitor), dark (the night
// she doesn't wake) and dawn (the ending). Light through a window falls on the floor where the story has daylight or
// moonlight, with dust floating in the beams. Nothing else decorates the stage.
import * as THREE from 'three';
import { noise } from './motion.js';
import { settings, onTier, reducedMotion } from './gfx.js';

// wall/floor: backdrop colours. fog: what the far edges fade into (also the page colour behind the canvas).
// key/fill/rim: [colour, intensity]. pool: a soft top light making a pool on the floor. win: window light colour and
// strength (null = no window). dust: [colour, amount, rise speed]. toon: rim colour on the characters' outline.
export const MOODS = {
  server:  { wall: 0x203047, floor: 0x182435, fog: 0x060b14, amb: [0x8b9ab3, 0.6], key: [0xe6eeff, 2.3], fill: [0x5d7fc4, 0.45], rim: [0x8cc6ff, 2.8], pool: [0xbcd6ff, 12], win: null, dust: [0xa9cdff, 0.7, 0.02], toon: 0x6fb2ff },
  alert:   { wall: 0x33181c, floor: 0x241013, fog: 0x0b0305, amb: [0x8f7d80, 0.45], key: [0xfff0ee, 2.0], fill: [0x7a1a24, 0.5], rim: [0xff3a3a, 3.6], pool: [0xff5848, 8], win: null, dust: [0xff6b5e, 0.8, 0.12], toon: 0xff3b4e, flicker: true },
  morning: { wall: 0x8a939c, floor: 0x6b737b, fog: 0x1c232b, amb: [0xc4d0dc, 1.0], key: [0xfff1de, 2.6], fill: [0xc2d4ff, 0.7], rim: [0xffffff, 1.8], pool: [0xfff4e6, 9], win: [0xfff0d6, 0.6], dust: [0xfff2dc, 1, 0.01], toon: 0xdbe8ff },
  day:     { wall: 0x958b80, floor: 0x756d64, fog: 0x221c15, amb: [0xd8ccbc, 1.0], key: [0xfff0d8, 2.6], fill: [0xd6d9ff, 0.6], rim: [0xffe9c4, 1.8], pool: [0xfff0d8, 9], win: [0xffe8c0, 0.65], dust: [0xfff0d0, 1, 0.01], toon: 0xffe6c0 },
  dusk:    { wall: 0x6e5f66, floor: 0x564a50, fog: 0x1a1018, amb: [0xb0a4b0, 0.65], key: [0xffb380, 2.5], fill: [0x7d8ad0, 0.5], rim: [0xffc38c, 2.4], pool: [0xffc8a0, 6], win: [0xffa45e, 0.8], dust: [0xffd2a4, 1, 0.01], toon: 0xffb27a },
  night:   { wall: 0x262c3a, floor: 0x1b202b, fog: 0x05070d, amb: [0x7d8296, 0.35], key: [0xc8cfe4, 1.15], fill: [0xb8c8e6, 0.35], rim: [0x9bbcff, 1.8], pool: [0x9fb4e8, 5], win: [0xa8c0ff, 0.5], dust: [0xc0d2ff, 0.6, 0.005], toon: 0x8fb4ff, monitor: true },
  dark:    { wall: 0x20242f, floor: 0x171a23, fog: 0x05060b, amb: [0x7a8098, 0.35], key: [0xbcc6e4, 1.2], fill: [0x4c5a90, 0.3], rim: [0x8fa6ff, 2.4], pool: [0x9aaee8, 6], win: [0x9fb4ff, 0.4], dust: [0xb7c6ff, 0.5, 0.005], toon: 0x8aa2ff },
  dawn:    { wall: 0xa89590, floor: 0x857470, fog: 0x2a1e24, amb: [0xe8d0cc, 1.0], key: [0xffd9a8, 2.6], fill: [0xd8c0e0, 0.5], rim: [0xfff0cc, 2.6], pool: [0xffe6c8, 9], win: [0xffdcaa, 0.9], dust: [0xffe6c2, 1.2, 0.01], toon: 0xffe2b0 },
};
// Old cutscene background names.
const ALIAS = { future: 'server' };

const COVE = { width: 20, front: 5, back: -4.2, radius: 1.8, height: 7 };
// the window light's patch on the floor: centre, turn, half width and half depth (metres)
const WIN = { x: 1.1, z: -1.5, rot: 0.42, hw: 1.3, hd: 0.95 };

function coveGeometry({ width, front, back, radius, height }) {
  const prof = [];   // (z, y) along the floor, the curve, then up the wall
  const flatEnd = back + radius;
  for (let i = 0; i <= 14; i++) prof.push([front + (flatEnd - front) * i / 14, 0]);
  for (let i = 1; i <= 18; i++) { const a = i / 18 * Math.PI / 2; prof.push([flatEnd - Math.sin(a) * radius, radius - Math.cos(a) * radius]); }
  for (let i = 1; i <= 10; i++) prof.push([back, radius + (height - radius) * i / 10]);
  const xs = 12, pos = [], uv = [], idx = [];
  let len = 0;
  prof.forEach(([z, y], j) => {
    if (j) len += Math.hypot(z - prof[j - 1][0], y - prof[j - 1][1]);
    for (let i = 0; i <= xs; i++) { pos.push(-width / 2 + width * i / xs, y, z); uv.push(i / xs, len); }
  });
  for (let j = 0; j < prof.length - 1; j++) for (let i = 0; i < xs; i++) {
    const a = j * (xs + 1) + i, b = a + 1, c = a + xs + 1, d = c + 1;
    idx.push(a, b, c, b, d, c);   // counter-clockwise seen from above / in front, so the surface faces the camera
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// Soft round blob: contact shadows and the dust sprites.
const blobTexture = () => canvasTexture(128, 128, (g, w, h) => {
  const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.45, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, w, h);
});
// A beam: bright core, soft sides, a few faint streaks, fading out toward the floor.
const shaftTexture = () => canvasTexture(128, 512, (g, w, h) => {
  const img = g.createImageData(w, h);
  const streak = Array.from({ length: w }, (_, x) => 0.75 + 0.25 * Math.sin(x * 0.37 + Math.sin(x * 0.11) * 3));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = (x / (w - 1)) * 2 - 1, v = y / (h - 1);
    const a = Math.exp(-u * u * 3.2) * streak[x] * Math.pow(1 - v, 1.4) * Math.min(1, v * 8);
    const i = (y * w + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = 255; img.data[i + 3] = Math.round(255 * a);
  }
  g.putImageData(img, 0, 0);
});

const DUST_VS = `
  uniform float uTime, uSize, uRise, uScale;
  attribute float aSeed;
  varying float vA;
  void main() {
    vec3 p = position;
    float s = aSeed * 6.2831;
    p.x += sin(uTime * 0.11 + s) * 0.25 + sin(uTime * 0.37 + s * 3.0) * 0.06;
    p.z += cos(uTime * 0.09 + s * 2.0) * 0.2;
    p.y = mod(p.y + uTime * uRise * (0.6 + aSeed) + sin(uTime * 0.23 + s) * 0.12, 3.2);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float near = smoothstep(0.25, 1.4, -mv.z);
    gl_PointSize = uSize * uScale * (0.5 + aSeed) / -mv.z;
    vA = near * (0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * (0.6 + aSeed) + s * 5.0))) * smoothstep(0.0, 0.3, p.y) * (1.0 - smoothstep(2.6, 3.2, p.y));
  }`;
const DUST_FS = `
  uniform vec3 uColor; uniform float uOpacity; uniform sampler2D uMap;
  varying float vA;
  void main() {
    float a = texture2D(uMap, gl_PointCoord).r;
    gl_FragColor = vec4(uColor, a * vA * uOpacity);
  }`;

export function prepRenderer(renderer) {
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.type = THREE.PCFShadowMap;
}

export class Scenery {
  // bust: the side panel's head-and-shoulders shot (no contact shadows, dust behind the character).
  constructor(renderer, scene, { bust = false } = {}) {
    this.renderer = renderer; this.scene = scene; this.bust = bust;
    this.cur = null;                    // live values, eased toward the mood
    this.mood = 'server';
    this.toonVrms = new Set();
    this.blobs = new Map();
    this.t = 0;
    const blob = blobTexture();

    this.amb = new THREE.HemisphereLight(0xffffff, 0x222222, 1);
    this.key = new THREE.DirectionalLight(0xffffff, 2);
    this.key.position.set(1.7, 3.0, 2.6);
    this.key.shadow.mapSize.set(bust ? 512 : 1024, bust ? 512 : 1024);
    Object.assign(this.key.shadow.camera, { left: -4, right: 4, top: 3, bottom: -1, near: 0.5, far: 12 });
    this.key.shadow.bias = -0.0004; this.key.shadow.normalBias = 0.03; this.key.shadow.radius = 5; this.key.shadow.blurSamples = 12;
    this.fill = new THREE.DirectionalLight(0xffffff, 0.5); this.fill.position.set(-2.6, 1.2, 2.2);
    this.rim = new THREE.DirectionalLight(0xffffff, 1.5); this.rim.position.set(-1.2, 2.6, -3.2);
    this.pool = new THREE.SpotLight(0xffffff, 10, 0, 0.62, 1, 1.6); this.pool.position.set(0, 5.2, 1.6); this.pool.target.position.set(0, 0, -0.6);
    this.monitor = new THREE.PointLight(0xd2ecff, 0, 3, 1.5); this.monitor.position.set(0, 1.0, 1.3);
    scene.add(this.amb, this.key, this.key.target, this.fill, this.rim, this.pool, this.pool.target, this.monitor);

    // the backdrop: one material, floor and wall colours mixed by height
    this.coveMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 });
    // Window light is worked out on the surface itself: a patch of four panes with a frame cross, soft at the edges,
    // lying on the floor behind the characters (sunlight from a window off to the right).
    this.coveU = { uFloor: { value: new THREE.Color() }, uWall: { value: new THREE.Color() }, uWin: { value: new THREE.Color() }, uWinI: { value: 0 } };
    this.coveMat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, this.coveU);
      sh.vertexShader = 'varying vec3 vWP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = `uniform vec3 uFloor, uWall, uWin;
uniform float uWinI;
varying vec3 vWP;
float winMask(vec3 w) {
  vec2 d = w.xz - vec2(${WIN.x.toFixed(2)}, ${WIN.z.toFixed(2)});
  float c = cos(${WIN.rot.toFixed(2)}), s = sin(${WIN.rot.toFixed(2)});
  vec2 p = vec2(c * d.x + s * d.y, -s * d.x + c * d.y);
  float box = (1.0 - smoothstep(${(WIN.hw - 0.12).toFixed(2)}, ${WIN.hw.toFixed(2)}, abs(p.x))) * (1.0 - smoothstep(${(WIN.hd - 0.12).toFixed(2)}, ${WIN.hd.toFixed(2)}, abs(p.y)));
  float frame = smoothstep(0.03, 0.1, abs(p.x)) * smoothstep(0.03, 0.1, abs(p.y));
  return box * frame * (1.0 - smoothstep(0.02, 0.35, w.y));
}
` + sh.fragmentShader
        .replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( diffuse * mix(uFloor, uWall, smoothstep(0.2, 2.4, vWP.y)), opacity );')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uWin * uWinI * winMask(vWP) * 2.2;');
    };
    this.cove = new THREE.Mesh(coveGeometry(COVE), this.coveMat);
    this.cove.receiveShadow = true;
    scene.add(this.cove);
    scene.fog = new THREE.Fog(0x000000, 7, 16);

    // the beams the window light comes down through
    const beam = map => new THREE.MeshBasicMaterial({ map, color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, fog: false });
    const sm = shaftTexture();
    this.shafts = [];
    // they come down from high on the right to the patch of light on the floor
    for (const [x, w, k] of [[1.75, 0.95, 1], [2.25, 0.6, 0.7], [2.6, 0.45, 0.5]]) {
      const m = beam(sm);
      const p = new THREE.Mesh(new THREE.PlaneGeometry(w, 5.4), m);
      p.position.set(x, 2.35, -1.7);
      p.rotation.z = -0.49;
      p.userData.k = k;
      this.shafts.push(p);
    }
    scene.add(...this.shafts);
    if (bust) {   // the bust camera sits about a metre from the face: bring the beams into its view, behind the head
      this.shafts.forEach((p, i) => { p.position.set(0.5 + i * 0.4, 1.6, -1.4 - i * 0.15); p.scale.set(0.6, 0.55, 1); });
    }

    // dust in the air
    const N = bust ? 60 : 170, pos = new Float32Array(N * 3), seed = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = bust ? (Math.random() - 0.5) * 2.2 : (Math.random() - 0.5) * 7;
      pos[i * 3 + 1] = Math.random() * 3.2;
      pos[i * 3 + 2] = bust ? -0.4 - Math.random() * 2.2 : -2.6 + Math.random() * 3.6;
      seed[i] = Math.random();
    }
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    dg.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    this.dustU = { uTime: { value: 0 }, uSize: { value: bust ? 34 : 24 }, uScale: { value: 1 }, uRise: { value: 0 }, uColor: { value: new THREE.Color() }, uOpacity: { value: 0 }, uMap: { value: blob } };
    this.dust = new THREE.Points(dg, new THREE.ShaderMaterial({ uniforms: this.dustU, vertexShader: DUST_VS, fragmentShader: DUST_FS, transparent: true, depthWrite: false }));
    this.dust.frustumCulled = false;
    this.dustN = N;
    scene.add(this.dust);

    this.blobMat = new THREE.MeshBasicMaterial({ map: blob, color: 0x000000, transparent: true, opacity: 0.5, depthWrite: false });
    this.blobGeo = new THREE.PlaneGeometry(1, 1);

    this.applyQuality(settings());
    this.offTier = onTier(s => this.applyQuality(s));
    this.setMood('server', true);
  }

  applyQuality(s) {
    this.q = s;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, s.dpr));
    this.renderer.shadowMap.enabled = s.shadows;
    this.key.castShadow = s.shadows;
    this.toonVrms.forEach(v => v.scene.traverse(o => { if (o.isMesh) o.castShadow = s.shadows; }));
    this.dust.geometry.setDrawRange(0, Math.round(this.dustN * s.dust));
    this.dust.visible = s.dust > 0;
    this.shafts.forEach(p => { p.visible = s.shafts; });
    this.renderer.shadowMap.needsUpdate = true;
    // materials compiled with or without shadow maps have to recompile
    this.scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => { m.needsUpdate = true; }); });
  }

  setMood(name, instant = false) {
    name = ALIAS[name] || name;
    const m = MOODS[name];
    if (!m) return;
    this.mood = name;
    const target = {
      wall: new THREE.Color(m.wall), floor: new THREE.Color(m.floor), fog: new THREE.Color(m.fog),
      amb: new THREE.Color(m.amb[0]), ambI: m.amb[1], key: new THREE.Color(m.key[0]), keyI: m.key[1],
      fill: new THREE.Color(m.fill[0]), fillI: m.fill[1], rim: new THREE.Color(m.rim[0]), rimI: m.rim[1],
      pool: new THREE.Color(m.pool[0]), poolI: m.pool[1], win: new THREE.Color(m.win ? m.win[0] : 0), winI: m.win ? m.win[1] : 0,
      dust: new THREE.Color(m.dust[0]), dustI: m.dust[1], rise: m.dust[2], toon: new THREE.Color(m.toon), monI: m.monitor ? 0.45 : 0,
    };
    this.target = target;
    if (instant || !this.cur) this.cur = { ...target, wall: target.wall.clone(), floor: target.floor.clone(), fog: target.fog.clone(), amb: target.amb.clone(), key: target.key.clone(), fill: target.fill.clone(), rim: target.rim.clone(), pool: target.pool.clone(), win: target.win.clone(), dust: target.dust.clone(), toon: target.toon.clone() };
  }
  get fogColor() { return '#' + new THREE.Color(MOODS[this.mood].fog).getHexString(); }

  // Characters: rim colour follows the mood, they cast shadows on high quality.
  addActor(vrm) {
    this.toonVrms.add(vrm);
    vrm.scene.traverse(o => { if (o.isMesh) o.castShadow = this.q.shadows; });
    if (!this.bust && !this.blobs.has(vrm)) {
      const b = new THREE.Mesh(this.blobGeo, this.blobMat.clone());
      b.rotation.x = -Math.PI / 2;
      b.scale.set(0.95, 0.6, 1);
      this.scene.add(b);
      this.blobs.set(vrm, b);
    }
  }
  removeActor(vrm) {
    this.toonVrms.delete(vrm);
    const b = this.blobs.get(vrm);
    if (b) { this.scene.remove(b); this.blobs.delete(vrm); }
  }

  update(dt) {
    this.t += dt;
    const c = this.cur, T = this.target, k = 1 - Math.exp(-2.5 * dt);
    for (const key of Object.keys(T)) {
      if (c[key] instanceof THREE.Color) c[key].lerp(T[key], k);
      else c[key] += (T[key] - c[key]) * k;
    }
    let flick = 1;
    if (MOODS[this.mood].flicker && !reducedMotion) {   // the virus's light: unsteady, with short dips
      flick = 0.88 + 0.12 * noise(this.t * 7, 3);
      if (noise(this.t * 1.3, 9) > 0.82) flick *= 0.55;
    }
    this.amb.color.copy(c.amb); this.amb.groundColor.copy(c.floor).multiplyScalar(0.6); this.amb.intensity = c.ambI;
    this.key.color.copy(c.key); this.key.intensity = c.keyI * flick;
    this.fill.color.copy(c.fill); this.fill.intensity = c.fillI;
    this.rim.color.copy(c.rim); this.rim.intensity = c.rimI;
    this.pool.color.copy(c.pool); this.pool.intensity = c.poolI * flick;
    this.monitor.intensity = c.monI * (0.94 + 0.06 * noise(this.t * 3, 5));
    this.coveU.uFloor.value.copy(c.floor); this.coveU.uWall.value.copy(c.wall);
    this.scene.fog.color.copy(c.fog);
    const shimmer = reducedMotion ? 1 : 0.85 + 0.15 * noise(this.t * 0.4, 1);
    this.coveU.uWin.value.copy(c.win); this.coveU.uWinI.value = c.winI * shimmer;
    this.shafts.forEach((p, i) => { p.material.color.copy(c.win); p.material.opacity = c.winI * 0.34 * p.userData.k * (reducedMotion ? 1 : 0.8 + 0.2 * noise(this.t * 0.3, i + 20)); });
    this.dustU.uTime.value = reducedMotion ? 0 : this.t;
    this.dustU.uColor.value.copy(c.dust); this.dustU.uOpacity.value = c.dustI * (this.bust ? 0.3 : 0.32); this.dustU.uRise.value = c.rise;
    this.dustU.uScale.value = this.renderer.getPixelRatio() * (this.renderer.domElement.height / this.renderer.getPixelRatio()) / 720;
    for (const v of this.toonVrms) {
      v.scene.traverse(o => {
        if (!o.material) return;
        for (const m of [].concat(o.material)) if (m.isMToonMaterial) {
          m.parametricRimColorFactor.copy(c.toon).multiplyScalar(0.32);
          m.parametricRimFresnelPowerFactor = 3.2; m.parametricRimLiftFactor = 0; m.rimLightingMixFactor = 0.35;
        }
      });
      const b = this.blobs.get(v);
      if (b) {
        const hip = v.humanoid.getNormalizedBoneNode('hips');
        hip.getWorldPosition(_p);
        b.position.set(_p.x, 0.006, _p.z + 0.02);
        b.material.opacity = (this.q.shadows ? 0.32 : 0.5) * Math.max(0, 1 - v.scene.position.y * 6);
        b.visible = v.scene.visible && v.scene.parent === this.scene;
      }
    }
  }
}
const _p = new THREE.Vector3();
