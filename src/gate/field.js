// Instanced halftone dot field (KONSEP §1). One WebGL context, one fixed canvas. CPU does no per-dot work:
// uniforms only per frame. gsap.ticker is the only clock (the caller drives render()).
import * as THREE from 'three';
import { lattice, gatePlate, figToPx, pxToFig, samplePlate, CENTROID } from './plates.js';

const VERT = /* glsl */`
attribute vec2 aHome;
attribute vec3 aInfo; // seed, class, parity + 2*coarse
uniform sampler2D uPlateA; uniform sampler2D uPlateB;
uniform float uMix; uniform vec2 uMixDir; uniform float uGateA; uniform float uGateB; uniform float uGainA; uniform float uGainB;
uniform vec4 uRect; uniform vec2 uView; uniform float uPitch; uniform float uDpr;
uniform float uTime; uniform float uBreath; uniform float uReduced; uniform float uIntro; uniform float uCoarse;
uniform vec3 uCursor; uniform vec2 uLensC; uniform float uLensR;
uniform vec4 uScan; uniform vec4 uSweep;
uniform vec4 uPart[5]; uniform vec2 uImp[5];
uniform float uSplit; uniform float uAlpha; uniform float uLayer;
varying vec2 vUv; varying float vR; varying float vT; varying float vA; varying float vQ;

float tone(float L){ return pow(clamp((L - 0.035) / 0.965, 0.0, 1.0), 1.25); }
vec2 toPx(vec2 f){ return vec2(uRect.x + (f.x + 1.0) * 0.5 * uRect.z, uRect.y + (1.0 - f.y / 1.6) * uRect.w); }
vec2 toFig(vec2 px){ return vec2((px.x - uRect.x) / uRect.z * 2.0 - 1.0, (1.0 - (px.y - uRect.y) / uRect.w) * 1.6); }
vec2 rot45(vec2 p){ float c = 0.70710678; return vec2((p.x - p.y) * c, (p.x + p.y) * c); }

void main(){
  float seed = aInfo.x, cls = aInfo.y;
  float par = mod(aInfo.z, 2.0), coarse = floor(aInfo.z / 2.0);
  float unit = uRect.z * 0.5;
  float P = uPitch;
  vec2 home;
  if (uLayer < 0.5) home = aHome;
  else if (uLayer < 1.5) { P = uPitch * 0.5; home = toFig(uLensC + rot45(aHome) * P); }
  else { home = toFig(uCursor.xy + aHome * uLensR); }

  vec2 tuv = vec2((home.x + 1.0) * 0.5, home.y / 1.6);
  float inside = step(0.0, tuv.x) * step(tuv.x, 1.0) * step(0.0, tuv.y) * step(tuv.y, 1.0);
  vec4 A = texture2D(uPlateA, tuv); vec4 B = texture2D(uPlateB, tuv);
  vec2 n01 = vec2((home.x + 1.0) * 0.5, home.y / 1.6);
  float delay = (dot(n01 - 0.5, uMixDir) + 0.5) * 0.7 + seed * 0.3;
  float k = clamp((uMix * 1.6 - delay) / 0.6, 0.0, 1.0); k = k * k * (3.0 - 2.0 * k);
  float L = mix(A.r * uGainA, B.r * uGainB, k) * inside;
  float part = k < 0.5 ? floor(A.g * 255.0 / 50.0 + 0.5) * uGateA : floor(B.g * 255.0 / 50.0 + 0.5) * uGateB;
  float T = tone(L);
  float rMul = 1.0, aMul = 1.0;
  vec2 pos = home;
  float motion = 1.0 - uReduced;

  rMul *= 1.0 + 0.035 * sin(6.2831853 * uTime / 6.2 + home.y * 1.7) * uBreath * motion;

  if (uScan.z > 0.0 && uLayer < 1.5) {
    float prof = (1.0 - smoothstep(0.0, max(uScan.y, 0.0001), abs(home.y - uScan.x))) * uScan.z;
    rMul *= 1.0 + 0.42 * prof; T += 0.12 * prof;
    T += 0.04 * uScan.w * step(uScan.x, home.y) * step(0.02, T);
  }
  if (uSweep.z > 0.5 && abs(part - uSweep.x) < 0.5) {
    float s = uSweep.w < 0.5 ? mix(1.30, 0.0, uSweep.y) : mix(-0.58, 0.58, uSweep.y);
    float c = uSweep.w < 0.5 ? home.y : home.x;
    float prof = 1.0 - smoothstep(0.0, 0.07, abs(c - s));
    rMul *= 1.0 + 0.42 * prof; T += 0.14 * prof;
  }

  // verdict states, per part (KONSEP §2.2–2.5)
  if (part > 0.5 && part < 3.5) {
    int pi = int(part + 0.5);
    vec4 st = uPart[pi];
    float mode = st.x, t = st.y, kk = st.z;
    if (mode > 0.5 && mode < 1.5) { // PASS: condense, latch
      vec2 cen = pi == 1 ? vec2(-0.42, 0.64) : (pi == 2 ? vec2(0.0, 1.37) : vec2(0.42, 0.64));
      float e = sin(3.14159 * clamp(t / 0.9, 0.0, 1.0)) * kk * motion;
      pos = home + (cen - home) * 0.03 * e;
      T = max(T, 0.55 * kk * step(0.02, T));
      T += (t > 0.55 ? 0.18 * exp(-(t - 0.55) * 9.0) : 0.0) * kk * motion;
    } else if (mode > 1.5 && mode < 2.5) { // HOLD: slow pulse from the sill, 0.9 Hz
      float d = length(home);
      rMul *= 1.0 + 0.14 * sin(6.2831853 * 0.9 * t - d * 6.0) * kk * motion;
      aMul *= mix(1.0, par, kk * uReduced);
    } else if (mode > 2.5) { // STOP: erosion from the impact point, dots fall into rubble
      vec2 I = uImp[pi];
      float dist = length(home - I);
      float R = 0.8 * pow(clamp(t / 0.6, 0.0, 1.0), 2.0);
      float ex = smoothstep(0.0, 1.0, (R - dist) / 0.12 + 0.15 * (seed - 0.5)) * kk * motion;
      float tE = 0.6 * sqrt(clamp(dist / 0.8, 0.0, 1.0));
      float tau = max(0.0, t - tE);
      float fall = 0.5 * 2.4 * tau * tau;
      float floorY = 0.02 + seed * 0.06;
      float dx = sign(home.x - I.x + 0.0001);
      vec2 off = vec2(0.0);
      if (cls < 0.5) { off.y = -min(fall, max(home.y - floorY, 0.0)); off.x = (seed - 0.5) * 0.08 * clamp(fall / (home.y + 0.01), 0.0, 1.0); }
      else if (cls < 1.5) { off.x = dx * 0.05 * min(tau, 1.0); off.y = -min(fall, max(home.y - floorY, 0.0)); }
      else { off.x = dx * (0.2 + 0.15 * seed) * min(tau * 2.0, 1.0); off.y = 0.08 * min(tau * 3.0, 1.0) - min(fall, max(home.y + 0.08 - floorY, 0.0)); T *= mix(1.0, 0.4, ex); }
      pos = home + off * ex;
      aMul *= mix(1.0, step(seed, 0.3) + step(home.y, 0.1) * 0.6, kk * uReduced);
    }
  }
  if (part > 3.5 && uPart[4].x > 0.5) T = mix(T, 1.0, uPart[4].z);

  if (home.y > 0.045) pos.x += sign(home.x) * uSplit;

  vec2 p = toPx(pos);
  float dC = distance(p, uCursor.xy);
  if (uLayer < 0.5) aMul *= mix(1.0, smoothstep(0.78 * uLensR, uLensR, dC), uCursor.z);
  else if (uLayer < 1.5) aMul *= (1.0 - smoothstep(0.86 * uLensR, uLensR, dC)) * uCursor.z;

  float intro = clamp((uIntro * 1.5 - (T * 0.5 + n01.y * 0.5)) / 0.3, 0.0, 1.0);
  aMul *= intro;
  if (uCoarse > 0.5 && uLayer < 0.5) { aMul *= coarse; P *= 2.0; }

  float r = min(P * sqrt(max(T, 0.0) / 3.14159), 0.62 * P) * rMul;
  if (uLayer > 1.5) { r = 0.9; T = 0.55; aMul = uCursor.z; }
  float aa = 0.9 / uDpr;
  float q = 2.0 * r + 2.0 * aa;
  vR = r; vQ = q; vT = T; vA = aMul * uAlpha * step(0.02, T);
  // moire guard (project-surface-dot-grids): unresolvable cells fade to average coverage
  if (P * uDpr <= 1.2) { vA *= 3.14159 * r * r / (P * P); vR = q; }
  vUv = position.xy + 0.5;
  vec2 px = p + position.xy * q;
  if (vA < 0.003) px = vec2(-9999.0);
  gl_Position = vec4(px.x / uView.x * 2.0 - 1.0, 1.0 - px.y / uView.y * 2.0, 0.0, 1.0);
}`;

const FRAG = /* glsl */`
varying vec2 vUv; varying float vR; varying float vT; varying float vA; varying float vQ;
void main(){
  float d = length(vUv - 0.5) * vQ;
  float aa = max(fwidth(d), 0.0001);
  float a = (1.0 - smoothstep(vR - aa, vR + aa, d)) * vA;
  if (a < 0.004) discard;
  vec3 col = mix(vec3(0.722, 0.722, 0.702), vec3(0.953, 0.953, 0.937), clamp(vT, 0.0, 1.0));
  gl_FragColor = vec4(col, a);
}`;

// Floor: world-space dot grid seen in perspective (project-surface-dot-grids): fwidth footprint and a fade
// to average coverage as cells approach one pixel. Same origin and pitch for the session, so it never crawls.
const FLOOR_VERT = `varying vec2 vPx; uniform vec2 uView; void main(){ vPx = (position.xy * 0.5 + 0.5) * uView; vPx.y = uView.y - vPx.y; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const FLOOR_FRAG = /* glsl */`
varying vec2 vPx; uniform vec4 uRect; uniform float uPitchF; uniform float uFloor; uniform float uNarrow;
void main(){
  float unit = uRect.z * 0.5; float cx = uRect.x + uRect.z * 0.5; float yb = uRect.y + uRect.w;
  float yh = yb - 0.5 * unit; float dy = vPx.y - yh;
  if (vPx.y <= yb + 1.0 || uFloor <= 0.001) discard;
  float X = (vPx.x - cx) / (2.0 * dy);
  float zf = 4.0 - 2.0 * unit / dy;
  vec2 g = vec2(X, zf) / uPitchF;
  vec2 pix = max(fwidth(g), vec2(0.0001));
  float wedge = smoothstep((0.30 + 0.22 * zf) * uNarrow, 0.0, abs(X)) * exp(-1.7 * zf);
  float T = 0.62 * wedge;
  float r = min(sqrt(T / 3.14159), 0.45);
  float aa = 0.5 * max(pix.x, pix.y);
  float d = length(fract(g) - 0.5);
  float m = 1.0 - smoothstep(r - aa, r + aa, d);
  float unresolved = smoothstep(0.35, 1.0, max(pix.x, pix.y));
  m = mix(m, 3.14159 * r * r, unresolved);
  m *= 1.0 - smoothstep(0.7, 1.25, zf);
  float a = m * uFloor;
  if (a < 0.004) discard;
  gl_FragColor = vec4(mix(vec3(0.722, 0.722, 0.702), vec3(0.953, 0.953, 0.937), T), a);
}`;

function tex(p) {
  const t = new THREE.DataTexture(p.data, p.W, p.H, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

export class Field {
  constructor(canvas, { mobile = false, reduced = false, pitchPx = 6.5, unitHint = 330 } = {}) {
    this.canvas = canvas;
    this.mobile = mobile; this.reduced = reduced;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: 'high-performance' });
    if (!this.renderer.capabilities.isWebGL2) throw new Error('webgl2');
    this.dprCap = mobile ? 1.5 : 1.75;
    this.renderer.setClearColor(0x000000, 0);
    this.scene = new THREE.Scene();
    this.camera = new THREE.Camera();
    this.plates = {}; this.textures = {};
    this.pitchPx = pitchPx;
    this.state = {
      rect: { x: 0, y: 0, w: 1, h: 1 }, mix: 0, mixDir: [0, 1], A: 'gate', B: 'gate', gainA: 1, gainB: 1,
      split: 0, alpha: 1, floor: 0, narrow: 1, intro: reduced ? 1 : 0, coarse: 0,
      scan: [0, 0, 0, 0], sweep: [0, 0, 0, 0],
      parts: [0, 1, 2, 3, 4].map(() => ({ mode: 0, t0: 0, k: 0, hold: 0 })),
      imp: [[0, 0], [-0.29, 0.02], [0, 1.295], [0.29, 0.02], [0, 0]],
      cursor: { x: -9999, y: -9999, a: 0, tx: -9999, ty: -9999, ta: 0 }, lensR: mobile ? 110 : 140,
    };
    const u = {
      uPlateA: { value: null }, uPlateB: { value: null }, uMix: { value: 0 }, uMixDir: { value: new THREE.Vector2(0, 1) },
      uGateA: { value: 1 }, uGateB: { value: 1 }, uGainA: { value: 1 }, uGainB: { value: 1 },
      uRect: { value: new THREE.Vector4() }, uView: { value: new THREE.Vector2(1, 1) }, uPitch: { value: pitchPx }, uDpr: { value: 1 },
      uTime: { value: 0 }, uBreath: { value: reduced ? 0 : 1 }, uReduced: { value: reduced ? 1 : 0 }, uIntro: { value: reduced ? 1 : 0 }, uCoarse: { value: 0 },
      uCursor: { value: new THREE.Vector3(-9999, -9999, 0) }, uLensC: { value: new THREE.Vector2() }, uLensR: { value: 140 },
      uScan: { value: new THREE.Vector4() }, uSweep: { value: new THREE.Vector4() },
      uPart: { value: [0, 1, 2, 3, 4].map(() => new THREE.Vector4()) }, uImp: { value: [0, 1, 2, 3, 4].map(() => new THREE.Vector2()) },
      uSplit: { value: 0 }, uAlpha: { value: 1 }, uLayer: { value: 0 },
    };
    this.uniforms = u;
    this.unitHint = unitHint;
    this.buildBase();
    this.buildLens();
    // floor
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.floorU = { uRect: u.uRect, uView: u.uView, uPitchF: { value: 0.02 }, uFloor: { value: 0 }, uNarrow: { value: 1 } };
    this.floor = new THREE.Mesh(fg, new THREE.ShaderMaterial({ vertexShader: FLOOR_VERT, fragmentShader: FLOOR_FRAG, uniforms: this.floorU, transparent: true, depthWrite: false, depthTest: false }));
    this.floor.frustumCulled = false; this.floor.renderOrder = 0;
    this.scene.add(this.floor);
    this.time = 0;
    this.resize();
  }

  quad() {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    return g;
  }
  material(layer) {
    const uniforms = { ...this.uniforms, uLayer: { value: layer } };
    return new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms, transparent: true, depthWrite: false, depthTest: false });
  }
  buildBase() {
    if (this.base) { this.scene.remove(this.base); this.base.geometry.dispose(); }
    const pf = this.pitchPx / this.unitHint;
    this.pf = pf;
    const L = lattice(pf);
    const n = L.length / 5;
    const home = new Float32Array(n * 2), info = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { home[i * 2] = L[i * 5]; home[i * 2 + 1] = L[i * 5 + 1]; info[i * 3] = L[i * 5 + 2]; info[i * 3 + 1] = L[i * 5 + 3]; info[i * 3 + 2] = L[i * 5 + 4]; }
    const g = this.quad();
    g.setAttribute('aHome', new THREE.InstancedBufferAttribute(home, 2));
    g.setAttribute('aInfo', new THREE.InstancedBufferAttribute(info, 3));
    g.instanceCount = n;
    this.count = n;
    this.base = new THREE.Mesh(g, this.material(0));
    this.base.frustumCulled = false; this.base.renderOrder = 1;
    this.scene.add(this.base);
    if (this.floorU) this.floorU.uPitchF.value = pf * 1.6;
  }
  buildLens() {
    // fine layer at P/2, snapped to the global fine lattice so its dots never swim; plus a 48-dot rim
    const K = this.mobile ? 34 : 44, home = [], info = [];
    for (let i = -K; i <= K; i++) for (let j = -K; j <= K; j++) {
      if (Math.hypot(i, j) > K) continue;
      home.push(i, j); info.push(((i * 7 + j * 13) % 100 + 100) % 100 / 100, 0, 0);
    }
    const g = this.quad();
    g.setAttribute('aHome', new THREE.InstancedBufferAttribute(new Float32Array(home), 2));
    g.setAttribute('aInfo', new THREE.InstancedBufferAttribute(new Float32Array(info), 3));
    g.instanceCount = home.length / 2;
    this.fine = new THREE.Mesh(g, this.material(1));
    this.fine.frustumCulled = false; this.fine.renderOrder = 2;
    const rh = [], ri = [];
    for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2; rh.push(Math.cos(a), Math.sin(a)); ri.push(0, 0, 0); }
    const rg = this.quad();
    rg.setAttribute('aHome', new THREE.InstancedBufferAttribute(new Float32Array(rh), 2));
    rg.setAttribute('aInfo', new THREE.InstancedBufferAttribute(new Float32Array(ri), 3));
    rg.instanceCount = 48;
    this.rim = new THREE.Mesh(rg, this.material(2));
    this.rim.frustumCulled = false; this.rim.renderOrder = 3;
    this.scene.add(this.fine, this.rim);
    this.lensCount = home.length / 2;
  }
  setPlate(name, plate) {
    this.textures[name]?.dispose();
    this.plates[name] = plate;
    this.textures[name] = tex(plate);
  }
  resize() {
    const dpr = Math.min(devicePixelRatio || 1, this.dprCap);
    this.dpr = dpr;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.uniforms.uView.value.set(innerWidth, innerHeight);
    this.uniforms.uDpr.value = dpr;
  }
  setPart(i, mode, { t0 = this.time } = {}) { const p = this.state.parts[i]; p.mode = mode; p.t0 = t0; p.k = mode ? 1 : 0; p.hold = 0; }
  resetParts() { this.state.parts.forEach((p) => { p.mode = 0; p.k = 0; }); }
  recoverStops() { this.state.parts.forEach((p) => { if (p.mode === 3) p.recover = true; }); }
  partAt(clientX, clientY) {
    const s = this.state; const [u, v] = pxToFig(s.rect, clientX, clientY);
    const pl = this.plates[s.mix < 0.5 ? s.A : s.B];
    return pl ? samplePlate(pl, u, v).part : 0;
  }
  render(dt) {
    const s = this.state, U = this.uniforms;
    this.time += dt;
    U.uTime.value = this.time;
    // cursor smoothing rates from hover-particle-dissolve §4
    const c = s.cursor;
    const kc = 1 - Math.exp(-16 * dt);
    if (c.x < -9000) { c.x = c.tx; c.y = c.ty; }
    c.x += (c.tx - c.x) * kc; c.y += (c.ty - c.y) * kc;
    c.a += (c.ta - c.a) * (1 - Math.exp(-(c.ta > c.a ? 8 : 3.5) * dt));
    U.uCursor.value.set(c.x, c.y, this.reduced ? 0 : c.a);
    U.uLensR.value = s.lensR;
    const r = s.rect;
    U.uRect.value.set(r.x, r.y, r.w, r.h);
    const unit = r.w / 2;
    U.uPitch.value = this.pf * unit;
    // snap the fine lens lattice to the global lattice anchored at the figure origin
    const [ox, oy] = figToPx(r, 0, 0);
    const Pf = U.uPitch.value * 0.5, cs = Math.SQRT1_2;
    const lx = c.x - ox, ly = c.y - oy;
    const li = Math.round((lx * cs + ly * cs) / Pf), lj = Math.round((-lx * cs + ly * cs) / Pf);
    U.uLensC.value.set(ox + (li - lj) * cs * Pf, oy + (li + lj) * cs * Pf);
    U.uPlateA.value = this.textures[s.A]; U.uPlateB.value = this.textures[s.B];
    U.uGateA.value = s.A === 'gate' || s.A === 'portrait' ? 1 : 0; U.uGateB.value = s.B === 'gate' || s.B === 'portrait' ? 1 : 0;
    U.uGainA.value = s.gainA; U.uGainB.value = s.gainB;
    U.uMix.value = s.mix; U.uMixDir.value.set(s.mixDir[0], s.mixDir[1]);
    U.uSplit.value = s.split; U.uAlpha.value = s.alpha; U.uIntro.value = s.intro; U.uCoarse.value = s.coarse;
    U.uScan.value.set(...s.scan); U.uSweep.value.set(...s.sweep);
    s.parts.forEach((p, i) => {
      const t = this.time - p.t0;
      if (p.mode === 3) {
        if (t > 2.8 + 0.6 || p.recover) p.k = Math.max(0, p.k - 3.5 * dt);
        if (p.k <= 0) { p.mode = 0; p.recover = false; }
      }
      U.uPart.value[i].set(p.mode, t, p.k, 0);
      U.uImp.value[i].set(s.imp[i][0], s.imp[i][1]);
    });
    this.floorU.uFloor.value = s.floor; this.floorU.uNarrow.value = s.narrow;
    this.fine.visible = !this.reduced && c.a > 0.01 && !this.noLens;
    this.rim.visible = this.fine.visible;
    this.floor.visible = s.floor > 0.001 && !this.noFloor;
    this.renderer.render(this.scene, this.camera);
  }
}

// Canvas2D fallback: same plate math, drawn once (static). Used when WebGL2 is unavailable.
export function drawFallback(canvas, rect, plate, pitchPx = 7) {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr;
  canvas.style.width = innerWidth + 'px'; canvas.style.height = innerHeight + 'px';
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  const unit = rect.w / 2, pf = pitchPx / unit;
  const L = lattice(pf);
  for (let i = 0; i < L.length; i += 5) {
    const u = L[i], v = L[i + 1];
    const { L: lum } = samplePlate(plate, u, v);
    const T = Math.pow(Math.min(1, Math.max(0, (lum - 0.035) / 0.965)), 1.25);
    if (T < 0.02) continue;
    const rr = Math.min(pitchPx * Math.sqrt(T / Math.PI), 0.62 * pitchPx);
    const [x, y] = figToPx(rect, u, v);
    const c = Math.round(184 + (243 - 184) * T);
    ctx.fillStyle = `rgb(${c},${c},${c - 3})`;
    ctx.beginPath(); ctx.arc(x, y, rr, 0, Math.PI * 2); ctx.fill();
  }
}
export { gatePlate, CENTROID };
