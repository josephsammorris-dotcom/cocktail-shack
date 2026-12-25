// Building blocks: surfaces, and a Kit that gathers hundreds of small parts into one mesh per surface.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const MODELS = ['boulder2', 'boulder3', 'boulder4', 'boulder5', 'boulder6', 'cliff', 'coastcliff', 'lifebuoy', 'chest', 'barrel', 'stool', 'crate', 'lime', 'lemon', 'ukulele', 'boombox', 'shell', 'shrub'];
export const MAT = {}, MODEL = {}, WIND = { uT: { value: 0 }, uWind: { value: .5 }, uSunV: { value: new THREE.Color() }, uSunD: { value: new THREE.Vector3(0, 1, 0) }, uGlow: { value: .4 } };
export const seeded = seed => { let a = seed | 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
export function canvasTex(w, h, draw, { srgb = true, wrap = false } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.userData = { canvas: c }; return t;
}
export async function loadKit(base, manager) {
  const tl = new THREE.TextureLoader(manager), gl = new GLTFLoader(manager); gl.setMeshoptDecoder(MeshoptDecoder);
  const tex = (n, srgb) => tl.loadAsync(`${base}tex/${n}.webp`).then(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; });
  const surf = async (name, file, o = {}) => { const [map, normalMap, r] = await Promise.all([tex(file + '_c', true), tex(file + '_n'), tex(file + '_r')]); MAT[name] = new THREE.MeshStandardMaterial({ map, normalMap, roughnessMap: r, ...o }); };
  await Promise.all([
    surf('wood', 'planks', { color: '#d9b48c' }), surf('raw', 'planksraw', { color: '#ffe9c9' }), surf('grey', 'planksgrey', { color: '#e9dccb' }), surf('thatch', 'thatch', { color: '#ffdf9f' }), surf('weave', 'weave', { color: '#f3d7a6' }), surf('bark', 'palmbark', { color: '#c9b08c' }),
    ...MODELS.map(async n => { const g = (await gl.loadAsync(`${base}models/${n}.glb`)).scene; let mesh; g.updateMatrixWorld(true); g.traverse(o => { if (o.isMesh && !mesh) mesh = o; }); const geo = mesh.geometry.clone(); for (const k in geo.attributes) { const a = geo.attributes[k]; if (a.isInterleavedBufferAttribute || a.normalized || !(a.array instanceof Float32Array)) { const f = new Float32Array(a.count * a.itemSize); for (let i = 0; i < a.count; i++) for (let j = 0; j < a.itemSize; j++) f[i * a.itemSize + j] = a.getComponent(i, j); geo.setAttribute(k, new THREE.BufferAttribute(f, a.itemSize)); } } geo.applyMatrix4(mesh.matrixWorld); MODEL[n] = { geo, mat: mesh.material }; if (/boulder|cliff/.test(n)) { mesh.material.color.setRGB(2.3, 2.0, 1.75); mesh.material.roughness = 1; } if (mesh.material.map) mesh.material.map.anisotropy = 8; }),
  ]);
  const std = (o) => new THREE.MeshStandardMaterial(o);
  MAT.paint = std({ vertexColors: true, roughness: .55 }); MAT.matte = std({ vertexColors: true, roughness: .92 }); MAT.gloss = std({ vertexColors: true, roughness: .16 }); MAT.metal = std({ vertexColors: true, roughness: .28, metalness: 1 }); MAT.rope = std({ vertexColors: true, roughness: 1 });
  MAT.glass = std({ vertexColors: true, roughness: .04, transparent: true, opacity: .42, depthWrite: false }); MAT.lamp = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }); 
  MAT.lamp.onBeforeCompile = s => { s.uniforms.uGlow = WIND.uGlow; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uGlow;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= uGlow;'); };
  MAT.bamboo = std({ vertexColors: true, roughness: .42 });
  MAT.cloth = swaying(std({ vertexColors: true, roughness: .9, side: THREE.DoubleSide }), 'cloth'); MAT.leaf = swaying(std({ vertexColors: true, roughness: .5, side: THREE.DoubleSide }), 'leaf'); MAT.straw = swaying(std({ vertexColors: true, roughness: .95, side: THREE.DoubleSide }), 'straw');
}
/** Wind in the vertex shader (attribute sway: how far a point can move), and sunlight glowing through thin things. */
export function swaying(m, kind) {
  const V = s => { Object.assign(s.uniforms, WIND); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float sway; uniform float uT, uWind; varying float vSway;').replace('#include <begin_vertex>', `#include <begin_vertex>\n vSway = sway;
      #ifdef USE_INSTANCING
        vec3 wp = (modelMatrix * instanceMatrix * vec4(position, 1.)).xyz;
      #else
        vec3 wp = (modelMatrix * vec4(position, 1.)).xyz;
      #endif
      float ga = sin(uT * 1.1 + wp.x * .06 + wp.z * .04) * .5 + sin(uT * 2.3 + wp.x * .13) * .25, fl = sin(uT * ${kind === 'leaf' ? '5.' : '3.6'} + wp.x * 1.3 + wp.y * 1.7 + wp.z * 1.1);
      transformed += (vec3(1., -.25, .35) * (uWind * (.55 + ga)) + vec3(.2, .35, .2) * fl * (.12 + .22 * uWind)) * sway;`); };
  m.onBeforeCompile = s => { V(s); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uSunV, uSunD; varying float vSway;').replace('#include <emissivemap_fragment>', `vec3 wn = inverseTransformDirection(normal, viewMatrix); totalEmissiveRadiance += diffuseColor.rgb * uSunV * max(0., -dot(wn, uSunD)) * ${kind === 'leaf' ? '.13' : kind === 'cloth' ? '.12' : '.03'};`); };
  m.customProgramCacheKey = () => 'sway-' + kind; const d = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }); d.onBeforeCompile = V; d.customProgramCacheKey = () => 'swayd-' + kind; m.userData.depth = d; return m;
}
const _c = new THREE.Color(), _m = new THREE.Matrix4(), _qq = new THREE.Quaternion(), _eu = new THREE.Euler();
export const mat4 = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
export class Kit {
  constructor() { this.by = new Map(); }
  /** Add a part. col paints it (for vertex-coloured surfaces); uv is world units per texture repeat; sway(x,y,z) lets wind move it. */
  add(mat, geo, m, { col = '#ffffff', uv = 5, sway = null, own = false, grain = 0 } = {}) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone(); const M = MAT[mat] || MODEL[mat]?.mat, model = !!MODEL[mat];
    if (M.map && !model && !own) boxUV(g, uv, grain); if (m) g.applyMatrix4(m); const n = g.attributes.position.count;
    if (M.vertexColors) { if (!g.attributes.color) { const c = new Float32Array(n * 3); _c.set(col); for (let i = 0; i < n; i++) c.set([_c.r, _c.g, _c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); } } else g.deleteAttribute('color');
    if (M.userData.depth) { if (!g.attributes.sway) { const s = new Float32Array(n), p = g.attributes.position; if (sway) for (let i = 0; i < n; i++) s[i] = sway(p.getX(i), p.getY(i), p.getZ(i)); g.setAttribute('sway', new THREE.BufferAttribute(s, 1)); } }
    const want = new Set(['position', 'normal', ...(M.map ? ['uv'] : []), ...(M.vertexColors ? ['color'] : []), ...(M.userData.depth ? ['sway'] : [])]); for (const k of Object.keys(g.attributes)) if (!want.has(k)) g.deleteAttribute(k);
    if (!this.by.has(mat)) this.by.set(mat, []); this.by.get(mat).push(g); return this;
  }
  model(name, m) { return this.add(name, MODEL[name].geo, m); }
  // everyday shapes
  box(mat, w, h, d, x, y, z, o = {}) { return this.add(mat, new THREE.BoxGeometry(w, h, d), mat4(x, y, z, o.rx, o.ry, o.rz), o); }
  cyl(mat, r0, r1, h, x, y, z, o = {}) { return this.add(mat, new THREE.CylinderGeometry(r0, r1, h, o.seg || 12, 1, !!o.open), mat4(x, y, z, o.rx, o.ry, o.rz), o); }
  ball(mat, r, x, y, z, o = {}) { return this.add(mat, new THREE.SphereGeometry(r, o.seg || 12, o.seg ? o.seg - 2 : 9), mat4(x, y, z, o.rx, o.ry, o.rz, o.sx || 1, o.sy || 1, o.sz || 1), o); }
  /** A pole between two points. */
  pole(mat, a, b, r, o = {}) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length(); const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); return this.add(mat, new THREE.CylinderGeometry(o.r1 ?? r, r, L, o.seg || 8), new THREE.Matrix4().compose(A.add(B).multiplyScalar(.5), q, new THREE.Vector3(1, 1, 1)), o); }
  /** Bamboo: a pole with raised, darker joints. */
  bamboo(a, b, r, rnd = Math.random) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length(), n = Math.max(1, Math.round(L / 1.35)), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()), one = new THREE.Vector3(1, 1, 1);
    for (let i = 0; i < n; i++) { const c = _c.setHSL(.105 + rnd() * .02, .52, .5 + rnd() * .08).getHexString(); this.add('bamboo', new THREE.CylinderGeometry(r * .97, r, L / n * .98, 9, 1, true), new THREE.Matrix4().compose(A.clone().addScaledVector(d, (i + .5) / n), q, one), { col: '#' + c }); this.add('bamboo', new THREE.CylinderGeometry(r * 1.09, r * 1.09, r * .35, 9), new THREE.Matrix4().compose(A.clone().addScaledVector(d, i / n), q, one), { col: '#9a7a3e' }); } return this; }
  build({ cast = true, receive = true } = {}) {
    const g = new THREE.Group(); for (const [k, list] of this.by) { const M = MAT[k] || MODEL[k].mat, geo = mergeGeometries(list); const mesh = new THREE.Mesh(geo, M); mesh.castShadow = cast && !['lamp', 'glass'].includes(k); mesh.receiveShadow = receive; if (M.userData.depth) mesh.customDepthMaterial = M.userData.depth; mesh.name = k; g.add(mesh); } return g;
  }
}
/** Map a texture onto each face by the direction it faces, so planks and thatch keep their real size. */
function boxUV(g, s, turn) {
  const p = g.attributes.position; g.computeVertexNormals(); const n = g.attributes.normal, uv = new Float32Array(p.count * 2); g.computeBoundingBox(); const b = g.boundingBox.getSize(new THREE.Vector3()), long = turn || (b.x >= b.y && b.x >= b.z ? 1 : b.z > b.y ? 3 : 2);
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i)); let u, v; if (ay > ax && ay > az) { u = x; v = z; if (long === 3) [u, v] = [z, x]; } else if (ax > az) { u = z; v = y; if (long === 2) [u, v] = [y, z]; } else { u = x; v = y; if (long === 2) [u, v] = [y, x]; } uv[i * 2] = u / s; uv[i * 2 + 1] = v / s; } 
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
/** Draw the same built group many times. */
export function instances(group, places, { cast = true } = {}) { const out = new THREE.Group(); for (const m of group.children) { const im = new THREE.InstancedMesh(m.geometry, m.material, places.length); places.forEach((p, i) => im.setMatrixAt(i, p)); im.castShadow = cast && m.castShadow; im.receiveShadow = true; im.customDepthMaterial = m.customDepthMaterial; im.frustumCulled = false; out.add(im); } return out; }
