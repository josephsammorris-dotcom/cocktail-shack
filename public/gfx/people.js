// The people on the beach. One system draws everybody: each person has their own build, clothes, hair and blended
// animation, but all people sharing a mesh are drawn in one instanced call. Every frame the CPU poses 28 bones per
// person and writes them to a texture; the vertex shader does the skinning.
import * as THREE from 'three';

const MAX = 640, NB = 28, M = 2.62;             // people, bones, world units per metre
const B = {};                                   // bone name -> index
const _q = new Float32Array(NB * 4), _p = new Float32Array(NB * 3), _v = new THREE.Vector3(), _m = new THREE.Matrix4(), _im = new THREE.Matrix4();
const lin = c => { const x = new THREE.Color(c); return [x.r, x.g, x.b]; };

// what people look like
export const SKIN = ['#f0c6a4', '#e3ae86', '#d39a70', '#b87f56', '#a5714e', '#8a5a3e', '#734a35', '#f4d3b8'];
export const HAIR = ['#2a1d15', '#4b3020', '#7a4d2b', '#c79a55', '#e6cb8f', '#15110f', '#8f3f1e', '#9a9188'];
export const BRIGHT = ['#ff5a4e', '#ffb224', '#12b5a6', '#3a86ff', '#ff6fa8', '#8f5bff', '#ffffff', '#ffd93b', '#36c275', '#ff8a3c', '#0f3d63', '#f5e6c8'];
const PATTERN = { plain: 0, stripes: 1, floral: 2, dots: 3, check: 4, vstripes: 5, block: 6 };
const HIDE = { tee: 1, vest: 1, hoodie: 2, shorts: 4, trousers: 8, dress: 16, sarong: 32 };

const pick = (a, r) => a[Math.floor(r() * a.length)];
/** A random beachgoer. `cold` puts them in hoodies and trousers. */
export function randomLook(r = Math.random, { sex, cold = false, kid = false, swim = false } = {}) {
  sex ||= r() < .5 ? 'm' : 'f';
  const c1 = pick(BRIGHT, r), c2 = pick(BRIGHT, r), pat = () => pick(['plain', 'plain', 'stripes', 'floral', 'floral', 'dots', 'check', 'vstripes', 'block'], r);
  const L = { sex, kid, skin: pick(SKIN, r), hairCol: pick(HAIR, r), swim: pick(BRIGHT.filter(c => c !== '#ffffff'), r), swimPat: pat(), top: null, topCol: c1, topCol2: c2, topPat: pat(), bottom: null, botCol: c2, botCol2: pick(BRIGHT, r), botPat: pat(), acc: [] };
  if (sex === 'm') { L.hair = pick(['parted', 'parted', 'buzz', 'buzz', 'long'], r); L.beard = !kid && r() < .3; }
  else L.hair = pick(['long', 'long', 'buns', 'buns', 'parted'], r);
  if (cold) { L.top = 'hoodie'; L.topPat = pick(['plain', 'plain', 'block', 'stripes'], r); L.bottom = r() < .75 ? 'trousers' : 'shorts'; L.botPat = 'plain'; L.botCol = pick(['#33486b', '#6b5a48', '#2f3d47', '#8a7a62', '#4c6b8a'], r); }
  else if (kid) { L.sex = 'm'; L.top = 'tee'; L.bottom = 'shorts'; if (sex === 'f') { L.hair = pick(['long', 'buns'], r) === 'buns' ? 'long' : 'long'; } }
  else if (sex === 'm') { if (!swim) L.top = r() < .34 ? null : r() < .6 ? 'tee' : 'vest'; L.bottom = 'shorts'; }
  else if (!swim) { const k = r(); if (k < .34) { L.top = 'dress'; } else if (k < .55) { L.top = r() < .5 ? 'tee' : 'vest'; L.bottom = 'shorts'; } else if (k < .75) L.bottom = 'sarong'; }
  const a = r(); if (!cold && !kid) { if (a < .26) L.acc.push('shades'); if (L.hair === 'long' ? r() < .22 : L.hair !== 'buns' && r() < .3) L.acc.push(L.hair === 'long' || r() < .55 ? 'straw' : 'cap'); } else if (cold && L.hair !== 'long' && L.hair !== 'buns' && r() < .35) L.acc.push('cap');
  L.accCol = pick(BRIGHT, r); L.height = kid ? .58 + r() * .14 : .95 + r() * .11; L.build = kid ? .9 : .84 + r() * r() * .42;
  return L;
}

// ---------------------------------------------------------------- shaders
const VERT_PARS = /* glsl */`
  attribute float part; attribute vec4 bj; attribute vec4 bw; attribute float row;
  uniform highp sampler2D boneTex; uniform highp sampler2D lookTex; uniform vec3 jHip; uniform vec4 jBody;
  varying float vPart; varying vec3 vBind; varying vec2 vPuv; flat varying vec4 vL0; flat varying vec4 vL1; flat varying vec4 vL2; flat varying vec4 vL3;
  mat4 boneAt(float b){ int x = int(b + .5) * 3, y = int(row + .5); vec4 a = texelFetch(boneTex, ivec2(x, y), 0), c = texelFetch(boneTex, ivec2(x + 1, y), 0), d = texelFetch(boneTex, ivec2(x + 2, y), 0);
    return mat4(a.x, c.x, d.x, 0., a.y, c.y, d.y, 0., a.z, c.z, d.z, 0., a.w, c.w, d.w, 1.); }
  vec4 lk(int i){ return texelFetch(lookTex, ivec2(i, int(row + .5)), 0); }`;
const VERT_SKIN = /* glsl */`
  vec4 wN = bw / 255.; mat4 sk = boneAt(bj.x) * wN.x + boneAt(bj.y) * wN.y; if (wN.z > 0.) sk += boneAt(bj.z) * wN.z + boneAt(bj.w) * wN.w;
  vec3 bindP = position / 15000.; vPart = part; vBind = bindP;`;
function patch(mat, kind, U) {
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_PARS)
      .replace('#include <beginnormal_vertex>', `${VERT_SKIN} vPuv = uv; vec3 objectNormal = normalize(mat3(sk) * normal);
        ${kind === 'body' ? 'vL0 = lk(0); vL1 = lk(1); vL2 = lk(2); vL3 = lk(0);' : kind === 'hair' ? 'vL0 = lk(1);vL1=vL0;vL2=vL0;vL3=vL0;' : 'bool top = part > 4.5 ? false : (uTop > .5); vL0 = lk(top ? 3 : 5); vL1 = lk(top ? 4 : 6); vL2 = lk(7); vL3 = vL0;'}`)
      .replace('#include <begin_vertex>', 'vec3 transformed = (sk * vec4(bindP, 1.)).xyz;');
    if (kind === 'cloth') s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTop;');
    const FP = /* glsl */`
      varying float vPart; varying vec3 vBind; varying vec2 vPuv; flat varying vec4 vL0; flat varying vec4 vL1; flat varying vec4 vL2; flat varying vec4 vL3;
      uniform sampler2D skinTex, hairTex, eyeTex, clothTex, clothN, motif; uniform vec4 jBody; uniform float uTime; float pRough;
      vec3 pattern(vec3 a, vec3 b, float id, vec3 p){
        float u = abs(p.x) > .24 && p.y > 1.3 ? p.z * 1.0 + .3 : p.x + sign(p.z + .02) * .5; vec2 q = vec2(u, p.y);
        if (abs(p.x) > .24 && p.y > 1.25) q = vec2(p.z, p.x * sign(p.x));
        if (id < .5) return a;
        if (id < 1.5) return mix(a, b, smoothstep(.45, .55, abs(fract(q.y * 11.) - .5) * 2.));
        if (id < 2.5) { vec4 m = texture2D(motif, q * vec2(3.4, 3.4)); vec3 c = mix(a, b, m.r); return mix(mix(c, a * .45 + b * .1, m.g), vec3(1., .85, .4), m.b); }
        if (id < 3.5) { vec2 g = fract(q * 14. + vec2(0., 0.)) - .5; return mix(b, a, smoothstep(.2, .26, length(g))); }
        if (id < 4.5) { vec2 g = step(.5, fract(q * 9.)); return mix(a, b, (g.x + g.y) * .4); }
        if (id < 5.5) return mix(a, b, smoothstep(.55, .65, abs(fract(q.x * 15.) - .5) * 2.));
        return p.y > 1.28 ? a : p.y > 1.20 ? vec3(1.) : b; }`;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + FP)
      .replace('#include <map_fragment>', kind === 'body' ? /* glsl */`
        int hide = int(vL0.a + .5); float ax = abs(vBind.x);        // skin under clothes is not drawn, so it can't poke through
        if ((hide & 3) > 0 && vBind.y > jBody.x + .05 && vBind.y < jBody.y - .13 && ax < jBody.z + ((hide & 2) > 0 ? .40 : -.04)) discard;
        if ((hide & 12) > 0 && vBind.y < jBody.x + .02 && vBind.y > ((hide & 8) > 0 ? .22 : jBody.w + .17) && ax < .4) discard;
        if ((hide & 16) > 0 && vBind.y < jBody.y - .20 && vBind.y > .66 && ax < (vBind.y < jBody.x + .1 ? .3 : jBody.z - .05)) discard;
        pRough = .5;
        if (vPart < .5) { vec4 t = texture2D(skinTex, vPuv); vec3 r = t.rgb * 2.; float m = 1. - clamp((t.a * 255. - 55.) / 200., 0., 1.); r = pow(max(r, 0.), vec3(1.6));
          vec3 sw = pattern(vL2.rgb, mix(vL2.rgb, vec3(1.), .8), vL2.a, vBind * 1.6);
          diffuseColor.rgb = mix(vL0.rgb * clamp(r, .25, 1.7), sw * clamp(r.g, .5, 1.3), m); pRough = mix(.46, .8, m); }
        else if (vPart < 1.5) { diffuseColor.rgb = pow(texture2D(eyeTex, vPuv).rgb, vec3(2.2)) * 1.25; pRough = .12; }
        else { diffuseColor.rgb = vL1.rgb * .6; pRough = .9; }`
        : kind === 'hair' ? /* glsl */`float hv = texture2D(hairTex, vPuv).r; diffuseColor.rgb = vL0.rgb * mix(.35, 1.75, smoothstep(.25, .95, hv)); pRough = .55;`
        : /* glsl */`vec3 cl = pow(texture2D(clothTex, vBind.xy * 5. + vBind.z * 5.).rgb, vec3(2.2)); diffuseColor.rgb = pattern(vL0.rgb, vL1.rgb, vL0.a, vBind) * (.72 + .5 * cl.r); pRough = .86;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = pRough;')
      // a little red light through skin and a soft edge on cloth and hair, for warmth
      .replace('#include <emissivemap_fragment>', kind === 'body' ? 'float fr = pow(1. - saturate(dot(normalize(vViewPosition), normal)), 3.); if (vPart < .5) totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .42, .25) * fr * uSun * .35;' : 'float fr = pow(1. - saturate(dot(normalize(vViewPosition), normal)), 3.); totalEmissiveRadiance += diffuseColor.rgb * fr * uSun * .45;')
      .replace('uniform float opacity;', 'uniform float opacity; uniform vec3 uSun;');
  };
  mat.customProgramCacheKey = () => 'people-' + kind;
  return mat;
}
function depthPatch(U) {
  const m = new THREE.MeshDepthMaterial();
  m.onBeforeCompile = s => { Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_PARS).replace('#include <begin_vertex>', `${VERT_SKIN} vec3 transformed = (sk * vec4(bindP, 1.)).xyz;`); };
  m.customProgramCacheKey = () => 'people-depth';
  return m;
}

// a tropical print: red = petals, green = leaves, blue = flower centres
function motifTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 256, 256);
  x.globalCompositeOperation = 'lighter';
  const wrap = (px, py, f) => { for (const dx of [-256, 0, 256]) for (const dy of [-256, 0, 256]) { x.save(); x.translate(px + dx, py + dy); f(); x.restore(); } };
  for (const [px, py, s, a] of [[60, 60, 1.1, 0], [190, 80, .8, 1], [120, 180, 1.2, 2], [230, 210, .9, .5], [20, 200, .7, 1.5]]) {
    wrap(px, py, () => { x.rotate(a); x.scale(s, s); x.fillStyle = '#0f0'; for (const r of [.4, 2.6, 4.4]) { x.save(); x.rotate(r); for (let i = -3; i <= 3; i++) { x.save(); x.translate(28, 0); x.rotate(i * .28); x.beginPath(); x.ellipse(20, 0, 24, 3.6, 0, 0, 7); x.fill(); x.restore(); } x.restore(); } });
    wrap(px, py, () => { x.rotate(a); x.scale(s, s); x.globalCompositeOperation = 'source-over'; x.fillStyle = '#f00'; for (let i = 0; i < 5; i++) { x.save(); x.rotate(i * 1.2566); x.beginPath(); x.ellipse(19, 0, 17, 12, 0, 0, 7); x.fill(); x.restore(); } x.fillStyle = '#f0f'; x.beginPath(); x.arc(0, 0, 6, 0, 7); x.fill(); x.globalCompositeOperation = 'lighter'; });
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}

// ---------------------------------------------------------------- arm targets
const _a = [0, 0, 0], _bq = new THREE.Quaternion(), _bm = new THREE.Matrix4(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _bx = new THREE.Vector3(), _by = new THREE.Vector3(), _bz = new THREE.Vector3(), _m2 = new THREE.Matrix4();
/** The turn that takes a T-pose arm bone (pointing out along ±x, elbow hinge along ∓y) to point along d with hinge n. */
function armTurn(s, d, n, out) {
  _bx.set(s, 0, 0); _by.set(0, -s, 0); _bz.crossVectors(_bx, _by);
  _x.copy(d).normalize(); _y.copy(n).addScaledVector(_x, -n.dot(_x)).normalize(); _z.crossVectors(_x, _y);
  _bm.makeBasis(_x, _y, _z); _m2.makeBasis(_bx, _by, _bz).transpose(); return out.setFromRotationMatrix(_bm.multiply(_m2));
}

export class People {
  static async load(base, manager) {
    const buf = await fetch(base + 'people.bin').then(r => r.arrayBuffer());
    const tl = new THREE.TextureLoader(manager), tex = (n, srgb, rep) => tl.loadAsync(base + 'tex/' + n + '.webp').then(t => { t.colorSpace = THREE.NoColorSpace; t.flipY = false; t.anisotropy = 4; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; });
    const [skin_m, skin_f, n_m, n_f, hair1, hair2, eye, cloth, clothN] = await Promise.all([tex('skin_m'), tex('skin_f'), tex('skin_m_n'), tex('skin_f_n'), tex('hair_1'), tex('hair_2'), tex('eye'), tex('cloth_c', 0, 1), tex('cloth_n', 0, 1)]);
    return new People(buf, { skin_m, skin_f, n_m, n_f, hair1, hair2, eye, cloth, clothN });
  }
  constructor(buf, T) {
    const hl = new DataView(buf).getUint32(0, true), H = this.H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hl))), base = 8 + hl;
    H.bones.forEach((b, i) => (B[b] = i)); this.parent = H.parent; this.clips = {};
    for (const c of H.clips) this.clips[c.name] = { ...c, q: new Int16Array(buf, base + c.q, c.frames * NB * 4), p: new Int16Array(buf, base + c.p, c.frames * 3) };
    this.J = { m: H.joints.m, f: H.joints.f }; this.group = new THREE.Group(); this.group.name = 'people';
    this.boneData = new Float32Array(NB * 3 * MAX * 4); this.boneTex = new THREE.DataTexture(this.boneData, NB * 3, MAX, THREE.RGBAFormat, THREE.FloatType);
    this.lookData = new Float32Array(8 * MAX * 4); this.lookTex = new THREE.DataTexture(this.lookData, 8, MAX, THREE.RGBAFormat, THREE.FloatType); this.lookTex.needsUpdate = true;
    const sh = this.shared = { boneTex: { value: this.boneTex }, lookTex: { value: this.lookTex }, uSun: { value: new THREE.Color(1, 1, 1) }, uTime: { value: 0 }, eyeTex: { value: T.eye }, clothTex: { value: T.cloth }, clothN: { value: T.clothN }, motif: { value: motifTexture() } };
    const jb = s => { const J = this.J[s]; return { value: new THREE.Vector4(J[0][1], J[4][1], J[7][0], J[21][1]) }; };
    const std = o => new THREE.MeshStandardMaterial({ metalness: 0, ...o });
    const mats = {};
    for (const s of ['m', 'f']) mats['body_' + s] = patch(std({ normalMap: T['n_' + s], normalScale: new THREE.Vector2(.55, .55) }), 'body', { ...sh, skinTex: { value: T['skin_' + s] }, jBody: jb(s) });
    for (const k of [1, 2]) mats['hair' + k] = patch(std({ side: THREE.DoubleSide }), 'hair', { ...sh, hairTex: { value: T['hair' + k] } });
    for (const s of ['m', 'f']) for (const t of [0, 1]) mats[`cloth_${s}${t}`] = patch(std({ side: THREE.DoubleSide }), 'cloth', { ...sh, uTop: { value: t }, jBody: jb(s) });
    this.mats = mats; this.depth = depthPatch(sh);
    this.sets = {};
    for (const m of H.meshes) {
      const ib = new THREE.InterleavedBuffer(new Int16Array(buf, base + m.pos, m.n * 4), 4), kind = m.name.slice(0, -2);
      const at = { position: new THREE.InterleavedBufferAttribute(ib, 3, 0), part: new THREE.InterleavedBufferAttribute(ib, 1, 3), normal: new THREE.BufferAttribute(new Int8Array(buf, base + m.nor, m.n * 4), 4, true), uv: new THREE.BufferAttribute(new Uint16Array(buf, base + m.uv, m.n * 2), 2, true), bj: new THREE.BufferAttribute(new Uint8Array(buf, base + m.sj, m.n * 4), 4), bw: new THREE.BufferAttribute(new Uint8Array(buf, base + m.sw, m.n * 4), 4) };
      const mat = kind === 'body' ? mats[m.name] : ['long', 'buns'].includes(kind) ? mats.hair2 : ['parted', 'buzz', 'beard'].includes(kind) ? mats.hair1 : mats[`cloth_${m.sex}${['tee', 'vest', 'hoodie', 'dress'].includes(kind) ? 1 : 0}`];
      this.addSet(m.name, at, m.lods.map(l => new Uint16Array(buf, base + l.o, l.n)), mat);
    }
    this.buildAccessories(sh);
    this.groundFn = () => 0; this.all = []; this.free = Array.from({ length: MAX }, (_, i) => MAX - 1 - i);
  }
  addSet(name, at, lods, mat) {
    this.sets[name] = lods.map(ix => {
      const g = new THREE.InstancedBufferGeometry(); for (const k in at) g.setAttribute(k, at[k]); g.setIndex(new THREE.BufferAttribute(ix, 1));
      const row = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1); row.setUsage(THREE.DynamicDrawUsage); g.setAttribute('row', row); g.instanceCount = 0;
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
      const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; mesh.customDepthMaterial = this.depth; mesh.visible = false; mesh.matrixAutoUpdate = false;
      this.group.add(mesh); return { mesh, row, n: 0 };
    });
  }

  // ---- things people wear and hold, each fixed to one bone. Colours are baked in; magenta means "the person's colour"
  buildAccessories(sh) {
    const mat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide });
    mat.onBeforeCompile = s => {
      Object.assign(s.uniforms, sh);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 tint; varying vec4 vTint; ' + VERT_PARS)
        .replace('#include <beginnormal_vertex>', `${VERT_SKIN} vec3 objectNormal = normalize(mat3(sk) * normal); vTint = tint; vec3 ac = lk(7).rgb; if (tint.r > .99 && tint.g < .01 && tint.b > .99) vTint.rgb = ac;`).replace('#include <begin_vertex>', 'vec3 transformed = (sk * vec4(bindP, 1.)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vTint;').replace('#include <map_fragment>', 'diffuseColor.rgb = vTint.rgb;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vTint.a;');
    };
    mat.customProgramCacheKey = () => 'people-acc'; this.accMat = mat;
    const P = '#ff00ff', T = THREE;
    const tf = (g, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => g.applyMatrix4(new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new T.Vector3(sx, sy, sz)));
    // positions are relative to the bone's joint, in metres, in the T-pose (right arm points along -x)
    const glass = () => [[tf(new T.CylinderGeometry(.043, .03, .13, 14), 0, .055, 0), P, .08], [tf(new T.CylinderGeometry(.047, .043, .035, 14, 1, true), 0, .135, 0), '#e8f6ff', .05], [tf(new T.TorusGeometry(.03, .009, 6, 14), .043, .13, 0, 0, .3, 0), '#ffb52e', .5], [tf(new T.CylinderGeometry(.004, .004, .14, 5), -.015, .15, .01, .15, 0, .25), '#ff4f6d', .4], [tf(new T.ConeGeometry(.055, .028, 10, 1), .02, .19, -.01, .3, 0, -.35), '#ffd93b', .7], [tf(new T.CylinderGeometry(.002, .002, .1, 4), .012, .15, -.005, .3, 0, -.35), '#c9a06a', .7]];
    const LIST = {
      shades: ['head', [[tf(new T.CylinderGeometry(.027, .027, .008, 18), .031, .094, .106, Math.PI / 2, 0, -.2, 1, 1, .8), '#101418', .05], [tf(new T.CylinderGeometry(.027, .027, .008, 18), -.031, .094, .106, Math.PI / 2, 0, .2, 1, 1, .8), '#101418', .05], [tf(new T.BoxGeometry(.13, .006, .008), 0, .107, .104), P, .4], [tf(new T.BoxGeometry(.004, .008, .11), .074, .104, .05), P, .4], [tf(new T.BoxGeometry(.004, .008, .11), -.074, .104, .05), P, .4]]],
      straw: ['head', [[tf(new T.CylinderGeometry(.085, .118, .12, 20), 0, .23, -.005, -.08, 0, 0), '#e2c27c', .95], [tf(new T.CylinderGeometry(.116, .12, .03, 20, 1, true), 0, .188, 0, -.08, 0, 0, 1.03), P, .8], [tf(new T.TorusGeometry(.15, .045, 5, 28), 0, .176, 0, Math.PI / 2 - .08, 0, 0, 1, 1, .22), '#d9b66d', .95], [tf(new T.CylinderGeometry(.215, .15, .014, 28, 1), 0, .177, 0, -.08, 0, 0), '#d9b66d', .95]]],
      cap: ['head', [[tf(new T.SphereGeometry(.118, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), 0, .135, -.008, -.12, 0, 0, 1, .98, 1.08), P, .85], [tf(new T.CylinderGeometry(.085, .085, .01, 18, 1, false, -Math.PI / 2, Math.PI), 0, .148, .088, .16, 0, 0, 1.12, 1, 1.15), P, .85], [tf(new T.SphereGeometry(.01, 6, 5), 0, .243, -.02), '#ffffff', .8]]],
      phones: ['head', [[tf(new T.TorusGeometry(.105, .011, 8, 24, Math.PI), 0, .115, 0), '#15181d', .35], [tf(new T.CylinderGeometry(.042, .042, .035, 16), .1, .1, 0, 0, 0, Math.PI / 2), '#15181d', .3], [tf(new T.CylinderGeometry(.042, .042, .035, 16), -.1, .1, 0, 0, 0, Math.PI / 2), '#15181d', .3], [tf(new T.CylinderGeometry(.026, .026, .04, 14), .105, .1, 0, 0, 0, Math.PI / 2), P, .3], [tf(new T.CylinderGeometry(.026, .026, .04, 14), -.105, .1, 0, 0, 0, Math.PI / 2), P, .3]]],
      whistle: ['spine_03', [[tf(new T.TorusGeometry(.1, .004, 5, 20), 0, .13, .08, 1.2, 0, 0), '#222222', .6], [tf(new T.BoxGeometry(.03, .02, .015), 0, .04, .135), '#ffcc33', .3]]],
      // held upright when the forearm points forward: in the T-pose the glass points forward out of the fist
      glass: ['hand_r', glass().map(([g, c, r]) => [tf(g, -.085, -.035, .0, Math.PI / 2, 0, 0).applyMatrix4(new T.Matrix4().makeTranslation(0, 0, -.03)), c, r])],
      phone: ['hand_r', [[tf(new T.BoxGeometry(.012, .075, .15), -.09, -.03, .05), '#0b0e13', .1]]],
      shaker: ['hand_r', [[tf(new T.CylinderGeometry(.038, .045, .15, 16), -.09, -.04, .02, Math.PI / 2, 0, 0), '#d8dee6', .14], [tf(new T.CylinderGeometry(.022, .038, .05, 16), -.09, -.04, .115, Math.PI / 2, 0, 0), '#eef2f6', .1]]],
    };
    for (const [name, [bone, parts]] of Object.entries(LIST)) for (const sex of ['m', 'f']) {
      const J = this.J[sex][B[bone]], fit = sex === 'f' && bone === 'head' ? .97 : 1, up = sex === 'f' && bone === 'head' ? (name === 'shades' ? .008 : 0) : 0; let n = 0, ni = 0; for (const [g] of parts) { n += g.attributes.position.count; ni += g.index.count; }
      const pos = new Int16Array(n * 4), nor = new Int8Array(n * 4), bj = new Uint8Array(n * 4), bw = new Uint8Array(n * 4), tint = new Float32Array(n * 4), idx = new Uint16Array(ni); let o = 0, io = 0;
      for (const [g, c, r] of parts) { const P0 = g.attributes.position, N0 = g.attributes.normal, col = c === P ? [1, 0, 1] : lin(c);
        for (let i = 0; i < P0.count; i++) { const k = (o + i) * 4; pos.set([(P0.getX(i) * fit + J[0]) * 15000, (P0.getY(i) * fit + up + J[1]) * 15000, (P0.getZ(i) * fit + J[2]) * 15000, 5], k); nor.set([N0.getX(i) * 127, N0.getY(i) * 127, N0.getZ(i) * 127], k); bj[k] = B[bone]; bw[k] = 255; tint.set([...col, r], k); }
        for (let i = 0; i < g.index.count; i++) idx[io + i] = g.index.array[i] + o; o += P0.count; io += g.index.count; }
      const ib = new THREE.InterleavedBuffer(pos, 4);
      this.addSet(name + '_' + sex, { position: new THREE.InterleavedBufferAttribute(ib, 3, 0), part: new THREE.InterleavedBufferAttribute(ib, 1, 3), normal: new THREE.BufferAttribute(nor, 4, true), bj: new THREE.BufferAttribute(bj, 4), bw: new THREE.BufferAttribute(bw, 4), tint: new THREE.BufferAttribute(tint, 4) }, [idx], mat);
    }
  }

  // ---------------------------------------------------------------- people
  /** Make a person: an Object3D to move about, with play(), arm targets and so on in f.person. */
  create(look, { clip = 'idle-a', size = 1, lod = null } = {}) {
    const f = new THREE.Object3D(), p = f.person = new Person(this, f, look);
    f.scale.setScalar(size); p.lodFixed = lod; p.play(clip, { fade: 0 }); this.all.push(p); p.row = this.free.pop() ?? MAX - 1; p.setLook(look);
    f.userData = { baseScale: size };
    return f;
  }
  remove(f) { const p = f.person; if (!p || p.dead) return; p.dead = true; f.removeFromParent(); this.free.push(p.row); this.all.splice(this.all.indexOf(p), 1); }

  /** Pose everybody who can be seen and fill the draw lists. */
  update(dt, camera, quality = 1) {
    for (const k in this.sets) for (const l of this.sets[k]) l.n = 0;
    let shown = 0; const cp = camera.position, zoom = 50 / camera.fov;
    for (const p of this.all) {
      const f = p.f; let vis = f.visible; for (let a = f.parent; vis && a; a = a.parent) vis = a.visible; if (vis && !f.parent) vis = false;
      p.advance(dt); if (!vis) continue;
      f.updateWorldMatrix(true, false); const e = f.matrixWorld.elements, d = Math.hypot(e[12] - cp.x, e[13] - cp.y, e[14] - cp.z) / zoom;
      if (Math.abs(e[0]) + Math.abs(e[2]) < .02) continue;
      this.pose(p); shown++;
      const lod = p.lodFixed ?? (d < 34 * quality ? 0 : d < 105 * quality ? 1 : 2);
      for (const name of p.parts) { const S = this.sets[name], s = S[Math.min(lod, S.length - 1)]; s.row.array[s.n++] = p.row; }
    }
    for (const k in this.sets) for (const l of this.sets[k]) { l.mesh.visible = l.n > 0; if (l.n) { l.mesh.geometry.instanceCount = l.n; l.row.needsUpdate = true; } }
    this.boneTex.needsUpdate = true; this.shared.uTime.value += dt; this.shown = shown;
  }

  sample(c, t, q, p, w) {                        // w = 1 writes, w < 1 blends over what's there
    const x = Math.max(0, Math.min(1, t / c.dur)) * (c.frames - 1), a = Math.min(c.frames - 2, Math.floor(x)), f = x - a, A = a * NB * 4, Q = c.q, C = A + NB * 4;
    for (let i = 0; i < NB * 4; i += 4) {
      let x0 = Q[A + i] + (Q[C + i] - Q[A + i]) * f, y0 = Q[A + i + 1] + (Q[C + i + 1] - Q[A + i + 1]) * f, z0 = Q[A + i + 2] + (Q[C + i + 2] - Q[A + i + 2]) * f, w0 = Q[A + i + 3] + (Q[C + i + 3] - Q[A + i + 3]) * f;
      let l = 1 / Math.sqrt(x0 * x0 + y0 * y0 + z0 * z0 + w0 * w0); x0 *= l; y0 *= l; z0 *= l; w0 *= l;
      if (w < 1) { const s = q[i] * x0 + q[i + 1] * y0 + q[i + 2] * z0 + q[i + 3] * w0 < 0 ? -w : w, k = 1 - w; x0 = q[i] * k + x0 * s; y0 = q[i + 1] * k + y0 * s; z0 = q[i + 2] * k + z0 * s; w0 = q[i + 3] * k + w0 * s; l = 1 / Math.sqrt(x0 * x0 + y0 * y0 + z0 * z0 + w0 * w0); x0 *= l; y0 *= l; z0 *= l; w0 *= l; }
      q[i] = x0; q[i + 1] = y0; q[i + 2] = z0; q[i + 3] = w0;
    }
    for (let k = 0; k < 3; k++) { const v = (c.p[a * 3 + k] + (c.p[a * 3 + 3 + k] - c.p[a * 3 + k]) * f) / 8000; p[k] = w < 1 ? p[k] * (1 - w) + v * w : v; }
  }
  pose(P) {
    const J = this.J[P.sex], q = _q, pos = _p, root = P.root;
    if (P.prev && P.fade < 1) { this.sample(P.prev.c, P.prev.t, q, root, 1); this.sample(P.cur.c, P.cur.t, q, root, P.fade * P.fade * (3 - 2 * P.fade)); } else this.sample(P.cur.c, P.cur.t, q, root, 1);
    const premul = (i, bq) => { const o = i * 4, x = q[o], y = q[o + 1], z = q[o + 2], w = q[o + 3], a = bq.x, b = bq.y, c = bq.z, d = bq.w; q[o] = d * x + a * w + b * z - c * y; q[o + 1] = d * y - a * z + b * w + c * x; q[o + 2] = d * z + a * y - b * x + c * w; q[o + 3] = d * w - a * x - b * y - c * z; };
    // leaning the upper body, and turning the head to look at something
    if (Math.abs(P.lean) > .01 || Math.abs(P.twist) > .01) for (const [i, k] of [[1, .35], [2, .7], [3, 1], [4, 1], [5, .6], [6, 1], [7, 1], [8, 1], [9, 1], [10, 1], [11, 1], [12, 1], [13, 1], [14, 1], [15, 1], [16, 1], [17, 1], [18, 1], [19, 1]]) premul(i, _bq.setFromEuler(_e.set(P.lean * k, P.twist * k, 0, 'YXZ')));
    if (Math.abs(P.look) > .02 || Math.abs(P.lookUp) > .02) { premul(4, _bq.setFromEuler(_e.set(-P.lookUp * .35, P.look * .4, 0, 'YXZ'))); premul(5, _bq.setFromEuler(_e.set(-P.lookUp, P.look, 0, 'YXZ'))); }
    const S = P.shape; pos[0] = J[0][0] + root[0]; pos[1] = J[0][1] + root[1] * P.hipK + P.drop; pos[2] = J[0][2] + root[2];
    const W = P.f.matrixWorld.elements, gy = P.ground ? this.groundFn(W[12], W[14]) : 0, D = this.boneData, base = P.row * NB * 12;
    for (let i = 0; i < NB; i++) {
      const o = i * 4, pr = this.parent[i];
      if (pr >= 0) { let x = J[i][0] - J[pr][0], y = J[i][1] - J[pr][1], z = J[i][2] - J[pr][2]; if (i === 7 || i === 14) x *= S.shoulder; const a = q[pr * 4], b = q[pr * 4 + 1], c = q[pr * 4 + 2], d = q[pr * 4 + 3], tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x);
        pos[i * 3] = pos[pr * 3] + x + d * tx + b * tz - c * ty; pos[i * 3 + 1] = pos[pr * 3 + 1] + y + d * ty + c * tx - a * tz; pos[i * 3 + 2] = pos[pr * 3 + 2] + z + d * tz + a * ty - b * tx; }
      if ((i === 7 || i === 14) && P.arms) this.reach(P, i, q, pos, J);
      if ((i === 21 || i === 25) && P.kick) premul(i, _bq.setFromEuler(_e.set(P.kick, 0, 0)));
      // bone matrix: turn about the joint, with the build's thickness, then the person's place in the world
      const x = q[o], y = q[o + 1], z = q[o + 2], w = q[o + 3], s = S.s, sx = s[i * 3], sy = s[i * 3 + 1], sz = s[i * 3 + 2];
      const m0 = (1 - 2 * (y * y + z * z)) * sx, m1 = 2 * (x * y - z * w) * sy, m2 = 2 * (x * z + y * w) * sz, m4 = 2 * (x * y + z * w) * sx, m5 = (1 - 2 * (x * x + z * z)) * sy, m6 = 2 * (y * z - x * w) * sz, m8 = 2 * (x * z - y * w) * sx, m9 = 2 * (y * z + x * w) * sy, m10 = (1 - 2 * (x * x + y * y)) * sz;
      const jx = J[i][0], jy = J[i][1], jz = J[i][2], tx = pos[i * 3] - (m0 * jx + m1 * jy + m2 * jz), ty = pos[i * 3 + 1] - (m4 * jx + m5 * jy + m6 * jz), tz = pos[i * 3 + 2] - (m8 * jx + m9 * jy + m10 * jz), k = base + i * 12;
      for (let r = 0; r < 3; r++) { const a = W[r] * M, b = W[r + 4] * M, c = W[r + 8] * M; D[k + r * 4] = a * m0 + b * m4 + c * m8; D[k + r * 4 + 1] = a * m1 + b * m5 + c * m9; D[k + r * 4 + 2] = a * m2 + b * m6 + c * m10; D[k + r * 4 + 3] = a * tx + b * ty + c * tz + W[r + 12] + (r === 1 ? gy : 0); }
    }
    if (P.wantHand) P.hand.set(pos[P.wantHand * 3], pos[P.wantHand * 3 + 1], pos[P.wantHand * 3 + 2]).multiplyScalar(M);
  }
  /** Two-bone IK: bend the arm so the hand gets to a point in the person's own space (metres), blended by weight. */
  reach(P, i, q, pos, J) {
    const s = i === 7 ? 1 : -1, A = P.arms[i === 7 ? 0 : 1]; if (A.w < .01) return;
    const L1 = Math.abs(J[i + 1][0] - J[i][0]), L2 = Math.abs(J[i + 2][0] - J[i + 1][0]) + .06; _v.set(A.at.x - pos[i * 3], A.at.y - pos[i * 3 + 1], A.at.z - pos[i * 3 + 2]);
    let d = _v.length(); const mx = (L1 + L2) * .995; if (d > mx) { _v.multiplyScalar(mx / d); d = mx; } if (d < .12) { _v.setLength(.12); d = .12; }
    const ca = Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d))), sa = Math.sqrt(1 - ca * ca); _dir.copy(_v).normalize();
    _pole.copy(A.pole).addScaledVector(_dir, -A.pole.dot(_dir)); if (_pole.lengthSq() < 1e-4) _pole.set(0, -1, .01).addScaledVector(_dir, _dir.y); _pole.normalize();
    _u.copy(_dir).multiplyScalar(ca).addScaledVector(_pole, sa); _l.copy(_v).addScaledVector(_u, -L1).normalize(); _n.crossVectors(_u, _l); if (_n.lengthSq() < 1e-5) _n.crossVectors(_dir, _pole).negate(); _n.normalize();
    armTurn(s, _u, _n, _qa); armTurn(s, _l, _n, _qb); if (A.roll) _qb.premultiply(_bq.setFromAxisAngle(_l, A.roll * s));
    for (const [k, Q] of [[i, _qa], [i + 1, _qb], [i + 2, _qb]]) { const o = k * 4; _bq.set(q[o], q[o + 1], q[o + 2], q[o + 3]).slerp(Q, A.w); q[o] = _bq.x; q[o + 1] = _bq.y; q[o + 2] = _bq.z; q[o + 3] = _bq.w; }
    // fingers follow the hand, curled when holding something
    for (const [k, c] of [[i + 3, .5], [i + 4, 1], [i + 5, .35]]) { _qa.copy(_bq); if (A.grip) _qa.multiply(_qc.setFromAxisAngle(_by.set(0, 0, 1), -s * A.grip * c)); const o = k * 4; q[o] = _qa.x; q[o + 1] = _qa.y; q[o + 2] = _qa.z; q[o + 3] = _qa.w; }
  }
}
const _e = new THREE.Euler(), _dir = new THREE.Vector3(), _pole = new THREE.Vector3(), _u = new THREE.Vector3(), _l = new THREE.Vector3(), _n = new THREE.Vector3(), _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _qc = new THREE.Quaternion();

class Person {
  constructor(sys, f, look) { this.sys = sys; this.f = f; this.root = [0, 0, 0]; this.cur = null; this.prev = null; this.fade = 1; this.fadeT = .25; this.lean = this.twist = this.look = this.lookUp = this.drop = this.kick = 0; this.arms = null; this.hand = new THREE.Vector3(); this.parts = []; this.held = null; this.lookAt = null; this.ground = true; this.phase = Math.random() * 10; }
  /** Clothes, hair and build. Safe to call again to change outfit. */
  setLook(L) {
    this.style = L; const sex = this.sex = L.sex, D = this.sys.lookData, o = this.row * 32, set = (i, c, w = 0) => D.set([...lin(c), w], o + i * 4), pt = n => PATTERN[n] ?? 0;
    const hide = (HIDE[L.top] || 0) | (HIDE[L.bottom] || 0);
    set(0, L.skin, hide); set(1, L.hairCol || '#2a1d15'); set(2, L.swim || '#0f3d63', pt(L.swimPat)); set(3, L.topCol || '#fff', pt(L.topPat)); set(4, L.topCol2 || '#fff'); set(5, L.botCol || '#fff', pt(L.botPat)); set(6, L.botCol2 || '#fff'); set(7, L.accCol || '#ff5a4e'); this.sys.lookTex.needsUpdate = true;
    const hat = L.acc?.some(a => a === 'straw' || a === 'cap'), hair = hat && L.hair === 'parted' ? 'buzz' : L.hair;
    this.base = ['body_' + sex]; if (hair && this.sys.sets[hair + '_' + sex]) this.base.push(hair + '_' + sex); if (L.beard) this.base.push('beard_m'); if (L.top && this.sys.sets[L.top + '_' + sex]) this.base.push(L.top + '_' + sex); if (L.bottom && this.sys.sets[L.bottom + '_' + sex]) this.base.push(L.bottom + '_' + sex); for (const a of L.acc || []) this.base.push(a + '_' + sex);
    this.refresh();
    // build: thickness of each bone. Arms are along x in the T-pose, everything else along y
    const s = new Float32Array(NB * 3).fill(1), b = L.build || 1, male = sex === 'm', limb = (male ? .9 : .97) * (.55 + .45 * b), torso = b > 1 ? 1 + (b - 1) * 1.35 : .72 + .28 * b, belly = b > 1.02 ? 1 + (b - 1) * 2.2 : torso, set3 = (i, x, y, z) => { s[i * 3] = x; s[i * 3 + 1] = y; s[i * 3 + 2] = z; };
    set3(0, torso, 1, belly); set3(1, torso * (b > 1.02 ? 1.05 : 1), 1, belly); set3(2, torso, 1, (torso + belly) / 2); set3(3, torso * (male ? .95 : 1), 1, torso);
    for (const k of [6, 13]) { set3(k, 1, limb, limb); for (const j of [1, 2]) set3(k + j, 1, limb * (male ? .92 : 1), limb * (male ? .92 : 1)); }
    for (const k of [20, 24]) { set3(k, limb, 1, limb); set3(k + 1, limb, 1, limb); }
    const hd = L.kid ? 1.42 : 1.1; set3(5, hd, hd, hd); if (L.kid) for (const k of [9, 10, 11, 12, 16, 17, 18, 19]) set3(k, 1.1, 1.15, 1.15);
    this.shape = { s, shoulder: (male ? .93 : .98) * (L.kid ? .86 : 1) }; this.hipK = 1; this.size = L.height || 1;
  }
  refresh() { this.parts = this.held ? [...this.base, this.held + '_' + this.sex] : this.base; }
  hold(what, colour) { this.held = what; if (colour) { this.sys.lookData.set(lin(colour), this.row * 32 + 28); this.sys.lookTex.needsUpdate = true; } this.refresh(); }
  /** Cross-fade to a clip. Asking for the clip that's already playing does nothing. */
  play(name, { fade = .28, speed = 1, loop = true, offset = null, restart = false } = {}) {
    const c = this.sys.clips[name]; if (!c) throw new Error('no clip ' + name);
    if (this.cur?.c === c && !restart) { this.cur.speed = speed; return; }
    this.prev = fade > 0 ? this.cur : null; this.fade = this.prev ? 0 : 1; this.fadeT = fade; this.cur = { c, t: offset ?? (loop ? this.phase % c.dur : 0), speed, loop };
  }
  get done() { return !this.cur.loop && this.cur.t >= this.cur.c.dur; }
  /** Send a hand to a point in the person's own space, metres. side 0 = left, 1 = right. */
  arm(side, x, y, z, { w = 1, pole = [side ? -.5 : .5, -1, -.35], grip = 0, roll = 0 } = {}) {
    this.arms ||= [0, 1].map(() => ({ at: new THREE.Vector3(0, 1, .4), goal: new THREE.Vector3(0, 1, .4), pole: new THREE.Vector3(0, -1, 0), w: 0, wGoal: 0, grip: 0, roll: 0 }));
    const A = this.arms[side]; A.goal.set(x, y, z); if (A.w < .02) A.at.copy(A.goal); A.pole.fromArray(pole).normalize(); A.wGoal = w; A.grip = grip; A.roll = roll;
  }
  freeArms() { if (this.arms) for (const A of this.arms) A.wGoal = 0; }
  advance(dt) {
    for (const l of [this.cur, this.prev]) if (l) { l.t += dt * l.speed; if (l.loop) { l.t %= l.c.dur; if (l.t < 0) l.t += l.c.dur; } else l.t = Math.min(l.t, l.c.dur); }
    if (this.fade < 1) { this.fade = Math.min(1, this.fade + dt / this.fadeT); if (this.fade >= 1) this.prev = null; }
    if (this.arms) { const k = 1 - Math.exp(-dt * (this.armRate || 14)); for (const A of this.arms) { A.at.lerp(A.goal, k); A.w += (A.wGoal - A.w) * k; } }
    let look = 0, up = 0; if (this.lookAt) { const p = this.f.position, dx = this.lookAt.x - p.x, dz = this.lookAt.z - p.z; let a = Math.atan2(dx, dz) - this.f.rotation.y; a = Math.atan2(Math.sin(a), Math.cos(a)); if (Math.abs(a) < 1.9) { look = Math.max(-1.05, Math.min(1.05, a)); up = Math.max(-.5, Math.min(.75, Math.atan2((this.lookAt.y ?? 4) - 4.2, Math.hypot(dx, dz)))); } }
    const k = 1 - Math.exp(-dt * 6); this.look += (look - this.look) * k; this.lookUp += (up - this.lookUp) * k;
  }
}
export { B as BONE, M as METRE };
