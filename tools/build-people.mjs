// Builds public/assets/people.bin: the beach people (bodies, hair, clothes, each at three levels of detail) and their
// animations, from CC0 sources: Quaternius "Universal Base Characters" and the Mesh2Motion human animation library.
//   node build-people.mjs <base characters dir> <mesh2motion human dir> <output dir>
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { writeFileSync } from 'node:fs';
const [UBC, M2M, OUT] = process.argv.slice(2);
await MeshoptDecoder.ready; await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

// ---- vector helpers
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.hypot(...a);
const nrm = a => { const l = len(a) || 1; return mul(a, 1 / l); };
const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qinv = q => [-q[0], -q[1], -q[2], q[3]];
const qrot = (q, v) => { const [x, y, z, w] = q, u = [x, y, z], c = [y * v[2] - z * v[1], z * v[0] - x * v[2], x * v[1] - y * v[0]], d = dot(u, v), s = w * w - dot(u, u); return [2 * d * x + s * v[0] + 2 * w * c[0], 2 * d * y + s * v[1] + 2 * w * c[1], 2 * d * z + s * v[2] + 2 * w * c[2]]; };
const qn = q => { const l = Math.hypot(...q); return q.map(x => x / l); };
const slerp = (a, b, t) => { let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]; if (d < 0) { b = b.map(x => -x); d = -d; } return qn(a.map((x, i) => x + (b[i] - x) * t)); };
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---- the reduced skeleton: 28 bones; fingers are grouped
const SIDE = ['clavicle', 'upperarm', 'lowerarm', 'hand', 'middle_01', 'middle_02', 'thumb_01'];
const BONES = ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'head', ...SIDE.map(s => s + '_l'), ...SIDE.map(s => s + '_r'), 'thigh_l', 'calf_l', 'foot_l', 'ball_l', 'thigh_r', 'calf_r', 'foot_r', 'ball_r'];
const PARENT = BONES.map(b => { const s = b.slice(-2), P = { spine_01: 'pelvis', spine_02: 'spine_01', spine_03: 'spine_02', neck_01: 'spine_03', head: 'neck_01' }; const c = { clavicle: 'spine_03', upperarm: 'clavicle' + s, lowerarm: 'upperarm' + s, hand: 'lowerarm' + s, middle_01: 'hand' + s, middle_02: 'middle_01' + s, thumb_01: 'hand' + s, thigh: 'pelvis', calf: 'thigh' + s, foot: 'calf' + s, ball: 'foot' + s }; return b === 'pelvis' ? -1 : BONES.indexOf(P[b] || c[b.slice(0, -2)]); });
const reduce = name => { name = name.toLowerCase(); const s = name.slice(-2);
  if (BONES.includes(name)) return BONES.indexOf(name);
  if (name === 'root') return 0; if (name === 'head_leaf') return 5;
  if (name.startsWith('thumb')) return BONES.indexOf('thumb_01' + s);
  if (/^(index|ring|pinky|middle)_01/.test(name)) return BONES.indexOf('middle_01' + s);
  if (/^(index|ring|pinky|middle)_0[234]/.test(name)) return BONES.indexOf('middle_02' + s);
  if (name.startsWith('ball')) return BONES.indexOf('ball' + s);
  throw new Error('bone ' + name); };

async function readBody(file) {
  const doc = await io.read(file), root = doc.getRoot(), skin = root.listSkins()[0], joints = skin.listJoints();
  const map = joints.map(j => reduce(j.getName())), J = BONES.map(() => null), R = BONES.map(() => null);
  for (const j of joints) { const i = BONES.indexOf(j.getName().toLowerCase()); if (i >= 0) { J[i] = j.getWorldTranslation(); R[i] = j.getWorldRotation(); } }
  const prims = [];
  for (const m of root.listMeshes()) for (const p of m.listPrimitives()) {
    const g = s => p.getAttribute(s), n = g('POSITION').getCount(), v = [];
    for (let i = 0; i < n; i++) {
      const jj = g('JOINTS_0').getElement(i, []), ww = g('WEIGHTS_0').getElement(i, []), acc = {};
      jj.forEach((j, k) => { if (ww[k] > 0) acc[map[j]] = (acc[map[j]] || 0) + ww[k]; });
      v.push({ p: g('POSITION').getElement(i, []), n: g('NORMAL').getElement(i, []), uv: g('TEXCOORD_0').getElement(i, []), w: acc });
    }
    prims.push({ name: m.getName(), mat: p.getMaterial().getName(), v, idx: [...p.getIndices().getArray()] });
  }
  return { J, R, prims };
}
const bodies = { m: await readBody(`${UBC}/Base Characters/Godot - UE/Superhero_Male_FullBody.gltf`), f: await readBody(`${UBC}/Base Characters/Godot - UE/Superhero_Female_FullBody.gltf`) };

// ---- output meshes. part (stored with the position): 0 skin, 1 eyes, 2 eyebrows, 3 hair, 4 cloth
const meshes = [];
function emit(name, sex, list, lods) {
  const v = [], idx = [];
  for (const { v: vs, idx: ix, part } of list) { const o = v.length; for (const x of vs) v.push({ ...x, part }); for (const i of ix) idx.push(i + o); }
  const pos = new Float32Array(v.length * 3), att = new Float32Array(v.length * 5); v.forEach((x, i) => { pos.set(x.p, i * 3); att.set([...x.n, x.uv[0], x.uv[1]], i * 5); });
  const I = new Uint32Array(idx), L = [];
  for (const [ratio, err] of lods) L.push(ratio >= 1 ? I : MeshoptSimplifier.simplifyWithAttributes(I, pos, 3, att, 5, [.35, .35, .35, .25, .25], null, Math.floor(I.length * ratio / 3) * 3, err, ratio < .2 ? ['Permissive'] : [])[0]);
  meshes.push({ name, sex, v, lods: L });
  console.log(name.padEnd(12), v.length, 'v', L.map(l => l.length / 3).join(' / '));
}
const LOD = [[1, 0], [.3, .02], [.09, .08]], LODC = [[1, 0], [.35, .03], [.12, .1]];
const partOf = m => /Eye/.test(m) ? 1 : /Hair/.test(m) ? 2 : 0;
for (const s of ['m', 'f']) emit('body_' + s, s, bodies[s].prims.map(p => ({ v: p.v, idx: p.idx, part: partOf(p.mat) })), LOD);

// ---- hair, carried by the head bone. Styles are made for one body and moved over to the other
const HEAD = BONES.indexOf('head');
for (const [file, name, sex, lod] of [['Hair_Long', 'long', 'f', LOD], ['Hair_Buns', 'buns', 'f', LOD], ['Hair_SimpleParted', 'parted', 'm', LODC], ['Hair_Buzzed', 'buzz', 'm', LODC], ['Hair_BuzzedFemale', 'buzz', 'f', LODC], ['Hair_Beard', 'beard', 'm', LODC]]) {
  const doc = await io.read(`${UBC}/Hairstyles/Origin at 0/glTF (Godot)/${file}.gltf`), node = doc.getRoot().listNodes().find(n => n.getMesh()), p = node.getMesh().listPrimitives()[0];
  const T = node.getWorldTranslation(), Q = node.getWorldRotation(), S = node.getWorldScale(), g = k => p.getAttribute(k), v = [];
  for (let i = 0; i < g('POSITION').getCount(); i++) v.push({ p: add(qrot(Q, g('POSITION').getElement(i, []).map((x, k) => x * S[k])), T), n: nrm(qrot(Q, g('NORMAL').getElement(i, []))), uv: g('TEXCOORD_0').getElement(i, []), w: { [HEAD]: 1 } });
  const lo = [9, 9, 9], hi = [-9, -9, -9]; v.forEach(x => x.p.forEach((c, k) => { lo[k] = Math.min(lo[k], c); hi[k] = Math.max(hi[k], c); })); console.log(file, lo.map(x => x.toFixed(2)), hi.map(x => x.toFixed(2)));
  const idx = [...p.getIndices().getArray()];
  // long hair hangs on the shoulders: let the spine carry the ends
  if (name === 'long') for (const x of v) { const k = smooth(1.60, 1.50, x.p[1]) * .55; x.w = { [HEAD]: 1 - k, 3: k }; }
  emit(`${name}_${sex}`, sex, [{ v, idx, part: 3 }], lod);
  if (name === 'long' || name === 'parted') { const o = sex === 'm' ? 'f' : 'm', d = sub(bodies[o].J[HEAD], bodies[sex].J[HEAD]), k = sex === 'm' ? .955 : 1.045, c = bodies[sex].J[HEAD]; emit(`${name}_${o}`, o, [{ v: v.map(x => ({ ...x, p: add(add(mul(sub(x.p, c), k), c), d) })), idx, part: 3 }], lod); }
}

// ---- clothes, cut from the body: choose faces, smooth away the muscles, ease off the skin
function weld(body) {
  const src = body.prims.find(p => partOf(p.mat) === 0), key = new Map(), v = [], of = src.v.map(x => { const k = x.p.map(c => Math.round(c * 2e4)).join(); if (!key.has(k)) { key.set(k, v.length); v.push({ p: x.p, n: [0, 0, 0], w: x.w, uv: x.uv }); } const o = v[key.get(k)]; o.n = add(o.n, x.n); return key.get(k); });
  v.forEach(x => (x.n = nrm(x.n))); const idx = [];
  for (let i = 0; i < src.idx.length; i += 3) { const t = [of[src.idx[i]], of[src.idx[i + 1]], of[src.idx[i + 2]]]; if (t[0] !== t[1] && t[1] !== t[2] && t[0] !== t[2]) idx.push(...t); }
  return { v, idx };
}
const W = { m: weld(bodies.m), f: weld(bodies.f) };
function cut(sex, inside, ease, { iter = 12, min = .006, drape = 0 } = {}) {
  const B = W[sex], keep = B.v.map(x => inside(x.p, x.w)), idx = [];
  for (let i = 0; i < B.idx.length; i += 3) if (keep[B.idx[i]] && keep[B.idx[i + 1]] && keep[B.idx[i + 2]]) idx.push(B.idx[i], B.idx[i + 1], B.idx[i + 2]);
  const re = new Map(), v = [], ix = idx.map(i => { if (!re.has(i)) { re.set(i, v.length); v.push({ ...B.v[i], src: B.v[i] }); } return re.get(i); });
  const nb = v.map(() => new Set()), edge = new Map();
  for (let i = 0; i < ix.length; i += 3) for (const [a, b] of [[ix[i], ix[i + 1]], [ix[i + 1], ix[i + 2]], [ix[i + 2], ix[i]]]) { nb[a].add(b); nb[b].add(a); const k = a < b ? a + ',' + b : b + ',' + a; edge.set(k, (edge.get(k) || 0) + 1); }
  const rim = v.map(() => null); for (const [k, c] of edge) if (c === 1) { const [a, b] = k.split(',').map(Number); (rim[a] ||= []).push(b); (rim[b] ||= []).push(a); }
  let P = v.map(x => add(x.p, mul(x.n, ease(x.p))));
  for (let it = 0; it < iter; it++) {
    P = P.map((p, i) => { const ns = rim[i] || [...nb[i]]; let a = [0, 0, 0]; for (const j of ns) a = add(a, P[j]); a = mul(a, 1 / ns.length); let q = add(mul(p, .45), mul(a, .55));
      const s = v[i].src, d = dot(sub(q, s.p), s.n), want = ease(s.p) * .75; if (d < Math.max(min, want)) q = add(q, mul(s.n, Math.max(min, want) - d)); return q; });
  }
  const N = v.map(() => [0, 0, 0]); for (let i = 0; i < ix.length; i += 3) { const [a, b, c] = [ix[i], ix[i + 1], ix[i + 2]], u = sub(P[b], P[a]), w = sub(P[c], P[a]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; N[a] = add(N[a], n); N[b] = add(N[b], n); N[c] = add(N[c], n); }
  return { v: v.map((x, i) => ({ p: P[i], n: nrm(N[i]), uv: [P[i][0] + .5, P[i][1] / 2], w: x.w })), idx: ix, part: 4 };
}
const arm = (p, w) => { let s = 0; for (const b in w) if (/arm|hand|middle|thumb|clav/.test(BONES[b])) s += w[b]; return s; };
/** A skirt: rings from the waist to the hem, flaring out, swinging with the thighs. */
function skirt(sex, top, hem, flare) {
  const B = W[sex], rings = 11, seg = 36, v = [], idx = [], lim = (y, z) => { let mx = 0, a = -9, b = 9; for (const x of B.v) if (Math.abs(x.p[1] - y) < .03 && arm(x.p, x.w) < .3) { mx = Math.max(mx, Math.abs(x.p[0])); a = Math.max(a, x.p[2]); b = Math.min(b, x.p[2]); } return [mx, a, b]; };
  const [hipX, hipF, hipB] = lim(bodies[sex].J[0][1] - .02);
  for (let r = 0; r <= rings; r++) { const f = r / rings, y = top + (hem - top) * f, [x0, z0, z1] = lim(Math.max(y, bodies[sex].J[0][1] - .02)), k = 1 + flare * f * f + flare * f * .5;
    const rx = Math.max(x0, f > .3 ? hipX : 0) * k + .012, zf = Math.max(z0, f > .3 ? hipF : -9) + .012 + flare * f * .1, zb = Math.min(z1, f > .3 ? hipB : 9) - .012 - flare * f * .1, cz = (zf + zb) / 2, rz = (zf - zb) / 2;
    for (let s = 0; s < seg; s++) { const a = s / seg * Math.PI * 2, wave = 1 + Math.sin(a * 9) * .045 * f, x = Math.cos(a) * rx * wave, z = cz + Math.sin(a) * rz * wave, side = smooth(-.09, .09, x), t = smooth(.15, 1, f) * .8;
      v.push({ p: [x, y, z], n: nrm([Math.cos(a), .25 * flare, Math.sin(a)]), uv: [s / seg, y / 2], w: { 0: 1 - t, [BONES.indexOf('thigh_l')]: t * side, [BONES.indexOf('thigh_r')]: t * (1 - side) } }); }
  }
  for (let r = 0; r < rings; r++) for (let s = 0; s < seg; s++) { const a = r * seg + s, b = r * seg + (s + 1) % seg, c = a + seg, d = b + seg; idx.push(a, b, c, b, d, c); }
  return { v, idx, part: 4 };
}
for (const s of ['m', 'f']) {
  const J = bodies[s].J, waist = J[1][1] - .045, hip = J[0][1], neck = J[4][1], sh = Math.abs(J[7][0]), elbow = Math.abs(J[8][0]), knee = J[24 - 3][1], X = p => Math.abs(p[0]);
  const torso = (p, w, lo, hi) => p[1] > lo && p[1] < hi;
  emit('tee_' + s, s, [cut(s, (p, w) => p[1] > hip + .015 && X(p) < elbow - .06 && (p[1] < neck - .005 + Math.max(0, -p[2]) * .3) && (X(p) < sh ? true : arm(p, w) > .3), p => X(p) > sh + .03 ? .022 : p[1] < waist + .05 ? .026 : .016)], LODC);
  emit('vest_' + s, s, [cut(s, (p, w) => p[1] > hip + .015 && X(p) < sh + (s === 'f' ? .004 : -.03) && p[1] < neck - .035 - (X(p) < .085 ? .06 : 0), p => p[1] < waist + .05 ? .022 : .014)], LODC);
  emit('hoodie_' + s, s, [cut(s, (p, w) => p[1] > hip - .03 && X(p) < Math.abs(J[9][0]) - .02 && p[1] < neck + .035, p => X(p) > sh + .03 ? .03 : p[1] < waist ? .035 : p[1] > neck - .03 ? .035 : .03, { iter: 22 })], LODC);
  emit('shorts_' + s, s, [cut(s, p => p[1] < waist && p[1] > knee + .10 && X(p) < .3, p => .011 + smooth(hip, knee + .1, p[1]) * .034, { iter: 20 })], LODC);
  emit('trousers_' + s, s, [cut(s, p => p[1] < waist && p[1] > J[22][1] + .035 && X(p) < .3, p => .013 + smooth(knee, J[22][1], p[1]) * .014, { iter: 18 })], LODC);
}
{ const J = bodies.f.J, waist = J[1][1] - .045, neck = J[4][1], sh = Math.abs(J[7][0]);
  emit('dress_f', 'f', [cut('f', (p, w) => p[1] > waist - .03 && X2(p) < sh - .006 && p[1] < neck - .05 - (X2(p) < .078 ? .06 : 0), () => .012), skirt('f', waist + .01, .60, .32)], LODC);
  emit('sarong_f', 'f', [skirt('f', waist - .045, .47, .12)], LODC); }
function X2(p) { return Math.abs(p[0]); }

// ---- animations: each bone's turn away from the T-pose, in the body's own space, so any body can use any clip
const CLIPS = `idle-a idle-subtle idle-foldarms idle-listening idle-talking idle-talkingphone idle-rail confused head-nod yes reject angry insult greeting shiver
walk walk-female walk-relaxed walk-happy walk-carry texting-walk jog sprint run-female strafe-left strafe-right
cheer-one-arms cheer-two-arms clapping victory-fist-pump victory jumping-jacks help-two-arms backflip
dance-arm-pump dance-body-roll dance-charleston dance-reach-hip dance-simple dab
sleeping sit-ground-idle sitting-idle sitting-talking meditate laytoidle kneel fixing-kneeling farm-plantseed shovel-dig
consume interact pickup-table swim-idle swim-2 swim-fwd overhandthrow throw-ball crouch-idle fighting-idle jump-start jump-air jump-land guitar-playing driving drumming`.split(/\s+/);
const restDoc = await io.read(`${M2M}/model.glb`), rest = {}; { const sk = restDoc.getRoot().listSkins()[0], ibm = sk.getInverseBindMatrices(); sk.listJoints().forEach((j, i) => { const m = ibm.getElement(i, []); // rotation of the inverse bind, transposed = bind rotation
  const s = Math.hypot(m[0], m[1], m[2]), r = m.map(x => x / s), M = [[r[0], r[1], r[2]], [r[4], r[5], r[6]], [r[8], r[9], r[10]]]; rest[j.getName().toLowerCase()] = { q: m2q(M), }; }); restDoc.getRoot().listNodes().forEach(n => { const r = rest[n.getName().toLowerCase()]; if (r) r.p = n.getWorldTranslation(); }); }
function m2q(M) { // M rows = rows of the bind rotation
  const t = M[0][0] + M[1][1] + M[2][2]; let q;
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [(M[2][1] - M[1][2]) / s, (M[0][2] - M[2][0]) / s, (M[1][0] - M[0][1]) / s, s / 4]; }
  else if (M[0][0] > M[1][1] && M[0][0] > M[2][2]) { const s = Math.sqrt(1 + M[0][0] - M[1][1] - M[2][2]) * 2; q = [s / 4, (M[0][1] + M[1][0]) / s, (M[0][2] + M[2][0]) / s, (M[2][1] - M[1][2]) / s]; }
  else if (M[1][1] > M[2][2]) { const s = Math.sqrt(1 + M[1][1] - M[0][0] - M[2][2]) * 2; q = [(M[0][1] + M[1][0]) / s, s / 4, (M[1][2] + M[2][1]) / s, (M[0][2] - M[2][0]) / s]; }
  else { const s = Math.sqrt(1 + M[2][2] - M[0][0] - M[1][1]) * 2; q = [(M[0][2] + M[2][0]) / s, (M[1][2] + M[2][1]) / s, s / 4, (M[1][0] - M[0][1]) / s]; } return qn(q); }
const FPS = 24, clips = [];
for (const c of CLIPS) {
  const doc = await io.read(`${M2M}/animations/${c}.glb`), root = doc.getRoot(), an = root.listAnimations()[0], T = {}, R = {};
  for (const ch of an.listChannels()) { const s = ch.getSampler(), o = { t: s.getInput().getArray(), v: s.getOutput(), step: s.getInterpolation() === 'STEP' }; const n = ch.getTargetNode().getName().toLowerCase(); if (ch.getTargetPath() === 'rotation') R[n] = o; if (ch.getTargetPath() === 'translation') T[n] = o; }
  const dur = Math.max(...an.listSamplers().map(s => s.getInput().getMax([])[0])), F = Math.max(2, Math.round(dur * FPS) + 1), nodes = {}; root.listNodes().forEach(n => (nodes[n.getName().toLowerCase()] = n));
  const at = (o, t, rot) => { const k = o.t; let i = 0; while (i < k.length - 2 && k[i + 1] <= t) i++; if (k.length === 1) return o.v.getElement(0, []); const f = Math.max(0, Math.min(1, (t - k[i]) / (k[i + 1] - k[i] || 1))), a = o.v.getElement(i, []), b = o.v.getElement(i + 1, []); return rot ? slerp(a, b, f) : a.map((x, j) => x + (b[j] - x) * f); };
  const q = new Int16Array(F * BONES.length * 4), p = new Int16Array(F * 3);
  for (let f = 0; f < F; f++) {
    const t = f / (F - 1) * dur, cache = {}, global = n => { const nm = n.getName().toLowerCase(); if (cache[nm]) return cache[nm]; const par = n.getParentNode?.(), g = par ? global(par) : { q: [0, 0, 0, 1], p: [0, 0, 0] }; const lr = R[nm] ? at(R[nm], t, true) : n.getRotation(), lt = T[nm] ? at(T[nm], t) : n.getTranslation(); return (cache[nm] = { q: qmul(g.q, lr), p: add(g.p, qrot(g.q, lt)) }); };
    BONES.forEach((b, i) => { const g = global(nodes[b]), d = qn(qmul(g.q, qinv(rest[b].q))); const prev = f ? [...q.subarray(((f - 1) * BONES.length + i) * 4, ((f - 1) * BONES.length + i) * 4 + 4)] : [0, 0, 0, 1]; const sg = d[0] * prev[0] + d[1] * prev[1] + d[2] * prev[2] + d[3] * prev[3] < 0 ? -1 : 1; q.set(d.map(x => Math.round(x * sg * 32767)), (f * BONES.length + i) * 4); });
    const pp = sub(global(nodes.pelvis).p, rest.pelvis.p); p.set(pp.map(x => Math.round(Math.max(-3.9, Math.min(3.9, x)) * 8000)), f * 3);
  }
  clips.push({ name: c, dur: +dur.toFixed(3), frames: F, q, p });
}
console.log(clips.map(c => `${c.name} ${c.dur}`).join(', '));

// ---- write it all out
const chunks = []; let off = 0; const put = a => { const pad = (4 - off % 4) % 4; if (pad) { chunks.push(Buffer.alloc(pad)); off += pad; } const o = off, b = Buffer.from(a.buffer, a.byteOffset, a.byteLength); chunks.push(b); off += b.length; return o; };
const head = { bones: BONES, parent: PARENT, joints: { m: bodies.m.J.map(j => j.map(x => +x.toFixed(5))), f: bodies.f.J.map(j => j.map(x => +x.toFixed(5))) }, fps: FPS, meshes: [], clips: [] };
for (const m of meshes) {
  const n = m.v.length, pos = new Int16Array(n * 4), nor = new Int8Array(n * 4), uv = new Uint16Array(n * 2), sj = new Uint8Array(n * 4), sw = new Uint8Array(n * 4);
  m.v.forEach((x, i) => {
    pos.set([...x.p.map(c => Math.round(c * 15000)), x.part], i * 4); nor.set(x.n.map(c => Math.round(Math.max(-1, Math.min(1, c)) * 127)), i * 4); uv.set(x.uv.map(c => Math.round(((c % 1) + 1) % 1 * 65535)), i * 2);
    const e = Object.entries(x.w).sort((a, b) => b[1] - a[1]).slice(0, 4), t = e.reduce((s, y) => s + y[1], 0); let left = 255; e.forEach(([b, w], k) => { const q = k === e.length - 1 ? left : Math.min(left, Math.round(w / t * 255)); sj[i * 4 + k] = +b; sw[i * 4 + k] = q; left -= q; });
  });
  head.meshes.push({ name: m.name, sex: m.sex, n, pos: put(pos), nor: put(nor), uv: put(uv), sj: put(sj), sw: put(sw), lods: m.lods.map(l => ({ o: put(Uint16Array.from(l)), n: l.length })) });
}
for (const c of clips) head.clips.push({ name: c.name, dur: c.dur, frames: c.frames, q: put(c.q), p: put(c.p) });
const hj = Buffer.from(JSON.stringify(head)), hl = Buffer.alloc(8), padH = Buffer.alloc((8 - (8 + hj.length) % 8) % 8, 32); hl.writeUInt32LE(hj.length + padH.length, 0);
writeFileSync(`${OUT}/people.bin`, Buffer.concat([hl, hj, padH, ...chunks])); console.log('people.bin', ((8 + hj.length + off) / 1e6).toFixed(2), 'MB');

// ---- textures. Skin: colour relative to the average skin tone (rgb) and a swimwear mask (alpha)
for (const [s, f, mask] of [['m', 'T_Superhero_Male_Ligh.png', 'dark'], ['f', 'T_Superhero_Female_Light_BaseColor.png', 'grey']]) {
  const { data, info } = await sharp(`${UBC}/Base Characters/Textures/${f}`).resize(1024, 1024).removeAlpha().raw().toBuffer({ resolveWithObject: true }), N = info.width * info.height, out = Buffer.alloc(N * 4); let sum = [0, 0, 0], c = 0; const M = new Float32Array(N);
  for (let i = 0; i < N; i++) { const [r, g, b] = data.subarray(i * 3), mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = (mx - mn) / (mx || 1); const y = Math.floor(i / 1024), x = i % 1024, scalp = x < 540 && y < 520 && !(y > 330 && x < 260); M[i] = scalp ? 0 : 1 - smooth(.08, .2, sat); if (M[i] < .1) { sum[0] += r; sum[1] += g; sum[2] += b; c++; } }
  sum = sum.map(x => x / c); console.log('skin', s, sum.map(Math.round), 'mask', (M.reduce((a, b) => a + b) / N).toFixed(3));
  for (let i = 0; i < N; i++) { const k = M[i]; for (let j = 0; j < 3; j++) { const v = k > .5 ? (data[i * 3 + j] / (mask === 'dark' ? 60 : 170)) : data[i * 3 + j] / sum[j]; out[i * 4 + j] = Math.max(0, Math.min(255, v * 127)); } out[i * 4 + 3] = Math.round((1 - k) * 200) + 55; }
  await sharp(out, { raw: { width: 1024, height: 1024, channels: 4 } }).webp({ quality: 86, alphaQuality: 90 }).toFile(`${OUT}/tex/skin_${s}.webp`);
  await sharp(`${UBC}/Base Characters/Textures/Normals Unity - Godot/T_Superhero_${s === 'm' ? 'Male' : 'Female'}_Normal.png`).resize(1024, 1024).webp({ quality: 88 }).toFile(`${OUT}/tex/skin_${s}_n.webp`);
}
for (const k of [1, 2]) await sharp(`${UBC}/Base Characters/Textures/T_Hair_${k}_BaseColor.png`).resize(512, 512).removeAlpha().greyscale().webp({ quality: 85 }).toFile(`${OUT}/tex/hair_${k}.webp`);
await sharp(`${UBC}/Base Characters/Textures/T_Eye_Brown.png`).removeAlpha().webp({ quality: 90 }).toFile(`${OUT}/tex/eye.webp`);
