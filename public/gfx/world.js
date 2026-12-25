// The place itself: photographed skies, sun and lighting for each kind of weather, the shape of the land, the sand and the sea.
import * as THREE from 'three';

export const SHORE = -31;                        // roughly where sand meets sea at the middle of the beach
const DEG = Math.PI / 180;
export const SEA = -.95;                         // sea level

// ---------------------------------------------------------------- the weather looks
// sky: which photograph; sun: colour x strength; dir: azimuth (0 = out to sea, + = right) and height of the light in degrees
export const LOOKS = {
  sunny:    { sky: 'sunny', skyGain: [.86, 1.04, 1.24], sun: ['#fff1da', 5.2], dir: [-58, 47], env: .9, exposure: 1.06, fog: ['#b4d6ee', .0009], sea: ['#046a9c', '#16d3cf'], wave: 1, chop: .9, foam: .28, wind: .5, sat: 1.24, contrast: 1.09, warm: [1.02, 1, .97], rays: .25, glow: .5, rain: 0, people: 1, crowd: 1 },
  scorcher: { sky: 'golden', skyGain: [1.22, 1.0, .74], sun: ['#ffbd72', 5.6], dir: [34, 27], env: .92, exposure: 1.14, fog: ['#f0cfa2', .0013], sea: ['#0b5a7c', '#25bdbb'], wave: .8, chop: .7, foam: .2, wind: .3, sat: 1.2, contrast: 1.08, warm: [1.09, 1, .86], rays: .9, glow: .85, rain: 0, people: 1.2, crowd: 1 },
  cloud:    { sky: 'cloud', skyGain: [.86, .9, .94], sun: ['#fff3e2', 2.4], dir: [30, 52], env: 1.15, exposure: 1.42, fog: ['#c3cad2', .0014], sea: ['#1c4f63', '#4d9ea6'], wave: 1.1, chop: 1, foam: .4, wind: .6, sat: 1.12, contrast: 1.04, warm: [1.01, 1, .99], rays: 0, glow: .3, rain: 0, people: .45, crowd: .8 },
  cool:     { sky: 'cool', skyGain: [.78, .88, 1.0], sun: ['#dfe9f5', 2.5], dir: [-34, 40], env: 1.1, exposure: 1.38, fog: ['#b4c6d6', .0015], sea: ['#1a4a60', '#458f9e'], wave: 1.45, chop: 1.35, foam: .85, wind: 1.15, sat: 1.08, contrast: 1.07, warm: [.95, .995, 1.05], rays: .1, glow: .3, rain: 0, people: .2, crowd: .7 },
  storm:    { sky: 'storm', skyGain: [.30, .37, .46], sun: ['#a9bbd0', 1.1], dir: [14, 48], env: 1.0, exposure: 1.75, fog: ['#4a5866', .0040], sea: ['#122c39', '#2d5b64'], wave: 2.1, chop: 1.8, foam: 1.25, wind: 2.2, sat: .95, contrast: 1.1, warm: [.9, .99, 1.08], rays: 0, glow: .55, rain: 1, people: 0, crowd: .25 },
  party:    { sky: 'dusk', skyGain: [.55, .40, .74], sun: ['#ff8f86', .85], dir: [16, 15], env: .62, exposure: 1.12, fog: ['#6d5f96', .0016], sea: ['#1b2f57', '#5a5f96'], wave: .8, chop: .7, foam: .2, wind: .35, sat: 1.22, contrast: 1.1, warm: [1.0, .97, 1.1], rays: .24, glow: .95, rain: 0, people: 1, crowd: 1 },
};
const SKIES = ['sunny', 'golden', 'cloud', 'cool', 'storm', 'dusk'];

// ---------------------------------------------------------------- the shape of the beach (the same sums in JS and GLSL)
const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Where the water's edge is at x: gently wavy, with a headland each side to frame the bay. */
export const shoreAt = x => SHORE + Math.sin(x * .031 + 1) * 1.5 + Math.sin(x * .083) * .7 - sm(-92, -200, x) * 120 - sm(128, 250, x) * 82;
export const flatAt = (x, z) => sm(0, 10, Math.abs(z) - 13) + (1 - sm(0, 10, Math.abs(z) - 13)) * sm(0, 12, Math.abs(x) - 21);   // 0 on the court
/** Ground height at a point. */
export function groundAt(x, z) {
  const d = z - shoreAt(x);                      // + inland, - out to sea
  let y = d < 0 ? Math.max(-16, SEA + d * .085) : SEA - SEA * sm(0, 15, d);
  if (d > 0) {
    const far = sm(58, 130, Math.abs(x)) + sm(46, 90, z) * .8;
    y += ((Math.sin(x * .21) * Math.cos(z * .17) + Math.sin(x * .07 + z * .11)) * .16 * flatAt(x, z) + far * (1.6 + Math.sin(x * .05 + z * .03) * 1.5 + Math.sin(z * .09 - x * .02)) * 1.3) * sm(2, 16, d);
  }
  return y;
}
export const GLSL_LAND = /* glsl */`
  float shoreAt(float x){ return ${SHORE.toFixed(1)} + sin(x * .031 + 1.) * 1.5 + sin(x * .083) * .7 - (1. - smoothstep(-200., -92., x)) * 120. - smoothstep(128., 250., x) * 82.; }
  float swashLine(float x, float t){                       // how far up the sand the water has run, in units inland of the shoreline
    float p = t * .52 + sin(x * .043) * .9 + sin(x * .017 + 2.) * 1.3, a = sin(p), b = sin(p * .5 + x * .02);
    return 1.3 + 2.1 * (a * .5 + .5) * (a * .5 + .5) + 1.1 * b + sin(x * .31 + t * .2) * .35 + sin(x * .74) * .18; }`;

// ---------------------------------------------------------------- sky
export const GLSL_SKY = /* glsl */`
  uniform sampler2D skyA, skyB, skyAL, skyBL; uniform float skyMix; uniform vec3 skyGainA, skyGainB; uniform float skyT; uniform vec3 skyFlash;
  vec3 skyDecode(vec3 c){ c = pow(c, vec3(2.2)); return c / max(1. - c, vec3(.012)); }
  vec3 skyOne(sampler2D H, sampler2D L, vec3 d, float lod){
    float az = atan(d.x, -d.z) / ${DEG.toFixed(8)}, el = asin(clamp(d.y, -1., 1.)) / ${DEG.toFixed(8)};
    vec3 lo = skyDecode(textureLod(L, vec2(az / 360. + .5, clamp(el / 90., .004, .996)), max(0., lod - 2.)).rgb);
    float k = (1. - smoothstep(86., 96., abs(az))) * (1. - smoothstep(43., 49., el)); if (k <= 0.) return lo;
    // clouds drift: two copies slide and cross-fade, so nothing ever jumps
    float s = .55 * smoothstep(1., 14., el), a = fract(skyT), b = fract(skyT + .5); vec2 uv = vec2((az + 100.) / 200., (clamp(el, 0., 50.) + 1.) / 51.);
    vec3 ha = textureLod(H, uv + vec2((a - .5) * .02 * s, 0.), lod).rgb, hb = textureLod(H, uv + vec2((b - .5) * .02 * s, 0.), lod).rgb;
    return mix(lo, skyDecode(mix(ha, hb, abs(a * 2. - 1.))), k); }
  vec3 skyColor(vec3 d, float lod){ vec3 c = vec3(0.); if (skyMix < .999) c += skyOne(skyA, skyAL, d, lod) * skyGainA * (1. - skyMix); if (skyMix > .001) c += skyOne(skyB, skyBL, d, lod) * skyGainB * skyMix; return c + skyFlash * (.35 + .65 * smoothstep(.0, .5, d.y)); }`;

export class World {
  static async load(base, manager) {
    const tl = new THREE.TextureLoader(manager), T = {}, get = (k, url, o = {}) => tl.loadAsync(base + url).then(t => { t.colorSpace = THREE.NoColorSpace; if (o.wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping; if (o.wrapS) t.wrapS = THREE.RepeatWrapping; t.anisotropy = o.aniso ?? 8; T[k] = t; });
    const jobs = []; for (const s of SKIES) jobs.push(get(s, `sky/${s}.webp`, { aniso: 1 }), get(s + 'L', `sky/${s}_low.webp`, { wrapS: 1, aniso: 1 }));
    for (const n of ['sand', 'sandfoot']) for (const k of 'cnr') jobs.push(get(n + k, `tex/${n}_${k}.webp`, { wrap: 1, aniso: 16 }));
    jobs.push(get('ripplen', 'tex/ripple_n.webp', { wrap: 1 }), get('waves', 'tex/waves_n.webp', { wrap: 1, aniso: 16 }), get('foam', 'tex/foam.webp', { wrap: 1, aniso: 16 }));
    await Promise.all(jobs); return T;
  }
  constructor(scene, renderer, T) {
    this.scene = scene; this.renderer = renderer; this.T = T;
    const L = LOOKS.sunny; this.cur = this.mixLook(L, L, 0); this.from = this.cur; this.to = L; this.k = 1; this.dur = 1;
    const u = this.u = { skyA: { value: T.sunny }, skyB: { value: T.sunny }, skyAL: { value: T.sunnyL }, skyBL: { value: T.sunnyL }, skyMix: { value: 1 }, skyGainA: { value: new THREE.Vector3(1, 1, 1) }, skyGainB: { value: new THREE.Vector3(1, 1, 1) }, skyT: { value: 0 }, skyFlash: { value: new THREE.Color(0, 0, 0) },
      uT: { value: 0 }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color(1, 1, 1) }, fogCol: { value: new THREE.Color() }, fogD: { value: .001 },
      seaDeep: { value: new THREE.Color() }, seaShallow: { value: new THREE.Color() }, uWave: { value: 1 }, uChop: { value: 1 }, uFoam: { value: .3 }, uWet: { value: 0 }, uAmb: { value: new THREE.Color(1, 1, 1) }, wavesT: { value: T.waves }, foamT: { value: T.foam }, uRain: { value: 0 }, uLights: { value: new THREE.Vector4(0, 0, 0, 0) } };
    scene.fog = new THREE.FogExp2('#bcd3e6', .0011);
    const sun = this.sun = new THREE.DirectionalLight('#fff', 4); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -.0004; sun.shadow.normalBias = .06; sun.shadow.radius = 2.2; Object.assign(sun.shadow.camera, { left: -92, right: 92, top: 62, bottom: -62, near: 20, far: 420 }); scene.add(sun, sun.target);
    // the sky itself
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({ uniforms: u, side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false,
      vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position * 100., 1.); gl_Position = p.xyww; }',
      fragmentShader: `${GLSL_SKY} varying vec3 d; uniform vec3 fogCol; void main(){ vec3 v = normalize(d); vec3 c = skyColor(v, 0.); gl_FragColor = vec4(min(c, vec3(60.)), 1.); }` }));
    this.dome.frustumCulled = false; this.dome.renderOrder = 5; scene.add(this.dome);
    // a small copy of the sky with sand below it, photographed to light everything
    this.pm = new THREE.PMREMGenerator(renderer); this.envScene = new THREE.Scene();
    this.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), new THREE.ShaderMaterial({ uniforms: { ...u, bounce: { value: new THREE.Color('#d8bd90') } }, side: THREE.BackSide,
      vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `${GLSL_SKY} varying vec3 d; uniform vec3 bounce, sunCol, sunDir; void main(){ vec3 v = normalize(d); vec3 s = skyColor(vec3(v.x, max(v.y, .01), v.z), 3.); vec3 up = skyColor(normalize(vec3(.3, .8, -.4)), 5.);
        vec3 g = bounce * (up * .55 + sunCol * max(sunDir.y, 0.) * .085); g = mix(g, vec3(.10, .32, .36) * up * 1.2, smoothstep(.15, .6, -v.z) * .7);
        gl_FragColor = vec4(min(mix(g, s, smoothstep(-.03, .03, v.y)), vec3(9.)), 1.); }` })));
    this.buildSand(); this.buildSea(); this.envAt = 0; this.apply(true);
  }

  // ---------------------------------------------------------------- weather changes
  mixLook(a, b, k) {
    const o = { ...b }; for (const key in a) { const x = a[key], y = b[key]; if (typeof x === 'number' && typeof y === 'number') o[key] = x + (y - x) * k; else if (Array.isArray(x) && Array.isArray(y)) o[key] = x.map((v, i) => (typeof v === 'number' ? v + (y[i] - v) * k : (typeof v === 'string' || v.isColor) ? new THREE.Color(v).lerp(new THREE.Color(y[i]), k) : v)); } return o;
  }
  setLook(name, seconds = 2.2) {
    const L = LOOKS[name]; if (this.to === L && this.k >= 1) return; this.name = name;
    this.from = this.cur; this.to = L; this.k = 0; this.dur = Math.max(.01, seconds);
    const u = this.u; if (u.skyMix.value > .5) { u.skyA.value = u.skyB.value; u.skyAL.value = u.skyBL.value; u.skyGainA.value.copy(u.skyGainB.value); } u.skyB.value = this.T[L.sky]; u.skyBL.value = this.T[L.sky + 'L']; u.skyGainB.value.fromArray(L.skyGain); u.skyMix.value = 0;
    if (seconds <= 0) { this.k = 1; this.cur = L; this.apply(true); }
  }
  update(dt) {
    const u = this.u; u.uT.value += dt; u.skyT.value = (u.skyT.value + dt * (.006 + .012 * this.cur.wind)) % 1;
    u.skyFlash.value.multiplyScalar(Math.exp(-dt * 7));
    if (this.k < 1) { this.k = Math.min(1, this.k + dt / this.dur); const e = sm(0, 1, this.k); this.cur = this.k >= 1 ? this.to : this.mixLook(this.from, this.to, e); u.skyMix.value = e; this.apply(this.k >= 1 || (this.envAt -= dt) < 0); }
  }
  apply(env) {
    const L = this.cur, u = this.u, a = L.dir[0] * DEG, h = L.dir[1] * DEG;
    u.sunDir.value.set(Math.sin(a) * Math.cos(h), Math.sin(h), -Math.cos(a) * Math.cos(h)); u.sunCol.value.set(L.sun[0]).multiplyScalar(L.sun[1]);
    this.sun.color.set(L.sun[0]); this.sun.intensity = L.sun[1]; this.sun.position.copy(u.sunDir.value).multiplyScalar(190).add(this.sun.target.position); 
    this.scene.fog.color.set(L.fog[0]); this.scene.fog.density = L.fog[1]; u.fogCol.value.set(L.fog[0]); u.fogD.value = L.fog[1]; if (this.k >= 1) { u.skyMix.value = 1; u.skyGainB.value.fromArray(L.skyGain); u.skyB.value = this.T[L.sky]; u.skyBL.value = this.T[L.sky + 'L']; }
    u.seaDeep.value.set(L.sea[0]); u.seaShallow.value.set(L.sea[1]); u.uWave.value = L.wave; u.uChop.value = L.chop; u.uFoam.value = L.foam; u.uRain.value = L.rain;
    this.scene.environmentIntensity = L.env; u.uAmb.value.set(L.fog[0]).multiplyScalar(L.env * .9);
    if (env) { this.envAt = .3; const rt = this.pm.fromScene(this.envScene, 0, .1, 100, { size: 128 }); this.scene.environment = rt.texture; this.envRT?.dispose(); this.envRT = rt; }
  }

  // ---------------------------------------------------------------- sand
  buildSand() {
    // finer near the action, coarser to the sides
    const X = [], Z = []; for (let i = 0; i <= 300; i++) { const s = (i / 300 - .5) * 2; X.push(Math.sign(s) * (Math.abs(s) * 120 + Math.pow(Math.abs(s), 4) * 260)); } for (let i = 0; i <= 230; i++) { const s = i / 230; Z.push(-175 + 285 * (s < .45 ? s / .45 * .42 : .42 + (s - .45) / .55 * .58)); }
    const nx = X.length, nz = Z.length, pos = new Float32Array(nx * nz * 3), idx = []; for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) pos.set([X[i], groundAt(X[i], Z[j]), Z[j]], (j * nx + i) * 3);
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i; idx.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const T = this.T, m = this.sandMat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, this.u, { sc: { value: T.sandc }, sn: { value: T.sandn }, sr: { value: T.sandr }, fc: { value: T.sandfootc }, fn: { value: T.sandfootn }, fr: { value: T.sandfootr }, rn: { value: T.ripplen } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */`#include <common>
        varying vec3 vW; uniform sampler2D sc, sn, sr, fc, fn, fr, rn, foamT, wavesT; uniform float uT, uRain, uFoam; uniform vec3 seaShallow; uniform vec4 uLights; ${GLSL_LAND}
        float wetK; float sRough; vec3 sN; float hash2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x), f.y); }`)
        .replace('#include <map_fragment>', /* glsl */`
        vec2 p = vW.xz; float d = p.y - shoreAt(p.x);
        float big = vnoise(p * .035) * .6 + vnoise(p * .11 + 7.) * .4, trod = smoothstep(.32, .6, big + .12) * smoothstep(9., 17., d);         // trodden sand inland, smooth near the sea
        vec2 u1 = p / 15., u2 = mat2(.8, .6, -.6, .8) * p / 11.;
        vec3 r1 = texture2D(sr, u1).rgb, r2 = texture2D(fr, u2).rgb;
        float l1 = dot(texture2D(sc, u1).rgb, vec3(.33)) / .49, l2 = dot(texture2D(fc, u2).rgb, vec3(.33)) / .39;
        float lum = mix(l1, l2, trod), ao = mix(r1.b, r2.b, trod);
        vec3 dry = mix(vec3(.74, .55, .32), vec3(.86, .685, .455), big * .7 + .3 * vnoise(p * .5)); dry *= pow(lum, 1.35) * mix(.82, 1., ao); dry += (hash2(floor(p * 42.)) - .5) * .035 * dry;
        // shells and pebbles, thicker along the tide line
        vec2 cp = floor(p * 2.6); float sh = hash2(cp), tide = (1. - smoothstep(6., 9., d)) * smoothstep(2.5, 5., d); vec2 cf = fract(p * 2.6) - .5 - (vec2(hash2(cp + 3.), hash2(cp + 9.)) - .5) * .6;
        float shell = step(1. - .006 - .07 * tide, sh) * (1. - smoothstep(.11, .16, length(cf * vec2(1., 1.5)))); dry = mix(dry, mix(vec3(.95, .88, .8), vec3(.5, .38, .3), step(.6, fract(sh * 91.))), shell);
        // wet sand: soaked up to the last wave's reach, drying slowly above it
        float sw = max(max(swashLine(p.x, uT), swashLine(p.x, uT - 2.2)), swashLine(p.x, uT - 4.4) - .3), hi = 5.6 + sin(p.x * .05) * .8 + vnoise(p * .3) * 1.3;
        wetK = max(smoothstep(sw + .25, sw - .5, d), smoothstep(hi + 1.2, hi - 2.5, d) * .72); wetK = max(wetK, uRain * (.55 + .4 * smoothstep(.45, .7, vnoise(p * .13))));
        vec3 wetc = dry * vec3(.46, .43, .41); diffuseColor.rgb = mix(dry, wetc, wetK);
        float under = max(0., ${SEA.toFixed(2)} - vW.y);                                  // below the water: tint and dancing light
        if (under > 0.) { diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.62, .58, .42) * (.8 + .3 * lum), .5) * exp(-under * vec3(.42, .10, .075)); vec2 cu = p * .055; float c1 = texture2D(foamT, cu + uT * vec2(.013, .009)).b, c2 = texture2D(foamT, cu * 1.31 - uT * vec2(.011, .015) + .4).b; diffuseColor.rgb *= 1. + min(c1, c2) * 5. * exp(-under * .28) * smoothstep(0., .5, under); }
        sRough = mix(mix(.97, .9, shell), .14 + .1 * vnoise(p * 1.7), smoothstep(.55, 1., wetK)); sRough = mix(sRough, .55, smoothstep(.2, .6, wetK) * (1. - smoothstep(.6, 1., wetK)));
        vec3 n1 = texture2D(sn, u1).xyz * 2. - 1., n2 = texture2D(fn, u2).xyz * 2. - 1., n3 = texture2D(rn, p / 24.).xyz * 2. - 1.; n2.xy = mat2(.8, -.6, .6, .8) * n2.xy;
        vec2 nn = mix(n1.xy * .8, n2.xy * 1.25, trod) + n3.xy * .55 * (1. - trod) * smoothstep(8., 14., d); nn *= mix(1., .12, wetK); nn += (texture2D(wavesT, p / 9.).xy * 2. - 1.) * .05 * wetK;
        if (uRain > .01) { vec2 rp = p * 1.3; vec2 rc = floor(rp); float rt = fract(uT * 1.7 + hash2(rc)); vec2 rf = fract(rp) - .5; float rr = length(rf); nn += normalize(rf + 1e-4) * sin((rr - rt * .5) * 40.) * (1. - smoothstep(0., .08, abs(rr - rt * .5))) * (1. - rt) * .5 * uRain * wetK; }
        sN = normalize(vec3(nn.x, 1., -nn.y));`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = sRough;')
        .replace('#include <normal_fragment_maps>', 'vec3 gN = inverseTransformDirection(normal, viewMatrix); normal = normalize((viewMatrix * vec4(normalize(vec3(gN.x + sN.x, gN.y * sN.y, gN.z + sN.z)), 0.)).xyz);');
    };
    const mesh = this.sand = new THREE.Mesh(g, m); mesh.receiveShadow = true; mesh.frustumCulled = false; this.scene.add(mesh);
  }

  // ---------------------------------------------------------------- sea
  buildSea() {
    // rows from the top of the swash out to the horizon, packed tightly where the waves break
    const nx = 380, Z = []; for (let i = 0; i <= 330; i++) { const s = i / 330; Z.push(s < .5 ? 12 - s / .5 * 82 : -70 - Math.pow((s - .5) / .5, 3.4) * 5200); }
    const nz = Z.length, pos = new Float32Array((nx + 1) * nz * 3), idx = [];
    for (let j = 0; j < nz; j++) for (let i = 0; i <= nx; i++) { const s = (i / nx - .5) * 2; pos.set([Math.sign(s) * (Math.abs(s) * .62 + Math.pow(Math.abs(s), 3) * .38) * (330 + Math.max(0, -Z[j] - 60) * 1.35), 0, Z[j]], (j * (nx + 1) + i) * 3); }
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + nx + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx);
    const m = this.seaMat = new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide,
      vertexShader: /* glsl */`
        uniform float uT, uWave, uChop; varying vec3 vP; varying vec3 vN; varying vec4 vS;      // vS: distance offshore, breaker foam, water depth, crest height
        ${GLSL_LAND}
        float h1(float n){ return fract(sin(n) * 43758.5453); } float n1(float x){ float i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(h1(i), h1(i + 1.), f); }
        float land(vec2 p, float d){ return d < 0. ? max(-16., ${SEA.toFixed(2)} + d * .085) : ${SEA.toFixed(2)} + ${(-SEA).toFixed(2)} * smoothstep(0., 15., d); }
        vec3 surf(vec2 p){                                                           // height, foam, crest
          float d = p.y - shoreAt(p.x), o = -d, dist = length(p), far = exp(-max(0., dist - 90.) * .0028);
          float h = 0.; vec2 q = p; vec2 w1 = normalize(vec2(.25, 1.)), w2 = normalize(vec2(-.35, 1.)), w3 = normalize(vec2(.8, 1.)), w4 = normalize(vec2(-.9, .6));
          h += sin(dot(q, w1) * .085 + uT * .85) * .42 + sin(dot(q, w2) * .13 + uT * 1.12) * .26 + sin(dot(q, w3) * .24 + uT * 1.5) * .13 + sin(dot(q, w4) * .41 + uT * 2.) * .07 * uChop;
          h *= uWave * far * smoothstep(0., 24., o);
          float foam = 0., crest = 0.;
          for (int k = 0; k < 4; k++) {                                             // rollers: rise, lean, break and race in
            float ph = uT * .085 + float(k) * .25 + sin(p.x * .012 + float(k) * 2.) * .05 + (n1(p.x * .035 + float(k) * 17.) - .5) * .07, cyc = floor(ph), f = fract(ph);
            float at = mix(64., -.5, f * (1.15 - .15 * f)), s = o - at, amp = (.55 + .75 * n1(p.x * .02 + cyc * 7.3 + float(k) * 3.)) * (.75 + .35 * uWave) * smoothstep(0., .28, f) * (1. - smoothstep(.82, 1., f));
            float br = smoothstep(.42, .66, f + (n1(p.x * .06 + cyc * 3.) - .5) * .25), wF = mix(3.4, 1.15, smoothstep(.2, .62, f)), wB = mix(5., 6.5, f);
            float e = s < 0. ? exp(-s * s / (wF * wF)) : exp(-s * s / (wB * wB)); float hh = amp * e * mix(1.55, .7, br); h += hh; crest = max(crest, hh * (1. - br * .6));
            foam = max(foam, br * (1. - smoothstep(.9, 1., f)) * (smoothstep(-wF * 1.5, -wF * .3, s) * exp(-max(0., s) * .16)) * smoothstep(.2, .8, amp)); }
          return vec3(h, foam, crest); }
        void main(){
          vec3 p = position; float d = p.z - shoreAt(p.x); vec3 a = surf(p.xz); float e = d > -60. ? .35 : 1.2; float hx = surf(p.xz + vec2(e, 0.)).x, hz = surf(p.xz + vec2(0., e)).x;
          vN = normalize(vec3(-(hx - a.x) / e, 1., -(hz - a.x) / e));
          float lh = land(p.xz, d), y = ${SEA.toFixed(2)} + a.x, run = swashLine(p.x, uT), film = lh + .035 + .16 * smoothstep(run + .1, run - 3.5, d);
          y = mix(y, max(film, y * .0 + film), smoothstep(-3.5, .6, d)); y = max(y, d > -3.5 ? film : y);
          vS = vec4(d - run, a.y, y - lh, a.z); p.y = y; vP = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
      fragmentShader: /* glsl */`
        uniform float uT, uFoam, uChop, uRain, uWave, fogD; uniform vec3 sunDir, sunCol, seaDeep, seaShallow, fogCol, uAmb; uniform sampler2D wavesT, foamT; varying vec3 vP; varying vec3 vN; varying vec4 vS; ${GLSL_SKY} ${GLSL_LAND}
        float hs(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hs(i), hs(i + vec2(1, 0)), f.x), mix(hs(i + vec2(0, 1)), hs(i + vec2(1, 1)), f.x), f.y); }
        void main(){
          vec3 V = cameraPosition - vP; float dist = length(V); V /= dist; vec2 p = vP.xz; float edge = vS.x; if (edge > .05) discard;
          float offs = -(p.y - shoreAt(p.x)), near = exp(-dist * .0045), calm = smoothstep(1., 14., offs);
          vec4 a = texture2D(wavesT, p / 21. + uT * vec2(.006, .021)), b = texture2D(wavesT, mat2(.82, .57, -.57, .82) * p / 9.5 + uT * vec2(-.017, .024)), c = texture2D(wavesT, mat2(.6, -.8, .8, .6) * p / 71. + uT * vec2(.004, .008)), e = texture2D(wavesT, p / 340. + uT * vec2(.0008, .0016));
          vec2 nn = (a.xy - .5) * 1.1 * near + (b.xy - .5) * .75 * near * near + (c.xy - .5) * .8 * (.25 + .75 * near) + (e.xy - .5) * .55; nn *= (.42 + .5 * uChop) * mix(.18, 1., calm);
          vec3 N = normalize(vec3(vN.x * 1.0 + nn.x, 1., vN.z * 1.0 - nn.y)); float back = dot(N, V); if (back < .02) N = normalize(N + V * (.03 - back));
          float nv = max(dot(N, V), .02), far01 = 1. - near, F = .02 + .98 * pow(1. - nv, 5.) * mix(1., .55, far01);
          vec3 R = reflect(-V, N); R.y = abs(R.y) + .015 + far01 * .05; vec3 refl = min(skyColor(normalize(R), 1.5 + far01 * 2.), vec3(12.));
          // the sun's glitter path
          vec3 H = normalize(sunDir + V); float nh = max(dot(N, H), 0.), rough = mix(.055, .16, far01), al = rough * rough, dd = nh * nh * (al * al - 1.) + 1.; float spec = al * al / (3.14 * dd * dd) * .25 / max(.1, nv); vec3 sun = sunCol * min(spec, 60.) * F * 2.4 * step(0., sunDir.y);
          float depth = max(vS.z, 0.), path = depth / max(.25, V.y * .8 + .2); float murk = 1. - exp(-path * .30); float shelf = exp(-max(0., offs - 6.) * .020) ; float patchy = vn(p * .012 + 3.) * .5 + vn(p * .031) * .3;
          vec3 body = mix(seaDeep, seaShallow, clamp(shelf * (.75 + .5 * patchy), 0., 1.)); float light = .30 + .75 * max(sunDir.y, .12);
          vec3 lit = (sunCol * .20 * light + uAmb * .62); vec3 scatter = body * lit; 
          float thru = pow(max(0., dot(normalize(vec3(-sunDir.x, -.15, -sunDir.z)), -V) * .5 + .5), 2.); scatter += seaShallow * vec3(.75, 1.15, 1.0) * lit * vS.w * (.22 + .55 * thru);        // light glowing through the crests
          float al2 = clamp(F + (1. - F) * murk, 0., 1.); vec3 col = (refl * F + sun) + scatter * (1. - F) * murk;
          // foam: broken rollers, the lacy edge of the swash, and white horses out at sea
          vec2 fp = p + nn * 1.2; vec3 f1 = texture2D(foamT, fp / 13. + vec2(0., uT * .02)).rgb, f2 = texture2D(foamT, fp / 5.3 - vec2(uT * .012, 0.)).rgb; float lace = f1.r * .7 + f2.r * .45, bub = f2.g * .6 + f1.g * .5;
          float brk = vS.y * (.75 + .4 * vn(p * .2)), rim = smoothstep(-1.1, -.12, edge) , trail = smoothstep(-9., -.4, edge) * (1. - smoothstep(1., 14., offs + 6.)) ;
          float foam = (1. - smoothstep(.12, .62, 1. - brk)) * (.62 + .5 * bub) ; foam = max(foam, smoothstep(1. - brk * 1.15, 1.25 - brk * 1.1, lace) * step(.02, brk));
          foam = max(foam, rim * (.72 + .35 * bub) ); foam = max(foam, trail * smoothstep(.52, .95, lace) * .85); float zone = (1. - smoothstep(4., 46., offs)) * step(0., offs); foam = max(foam, zone * smoothstep(.86 - .22 * uWave * .5, 1.25, lace + vn(p * .09 + uT * .05) * .35) * .55);
          float wc = smoothstep(1.18 - .30 * uFoam, 1.42 - .28 * uFoam, vn(p * vec2(.045, .10) + uT * vec2(.10, .22)) + vn(p * vec2(.16, .33) - uT * .12) * .55 + c.a * .18) * smoothstep(30., 70., offs) * near; foam = max(foam, wc * (.45 + .6 * lace)); foam = clamp(foam, 0., 1.);
          float nl = max(dot(normalize(N + vec3(0., .6, 0.)), sunDir), 0.); vec3 fc = vec3(.93, .97, 1.) * (sunCol * nl * .30 + uAmb * .95); col = mix(col, fc, foam); al2 = max(al2, foam);
          if (uRain > .01) { vec2 rc = floor(p * 1.1); float rt = fract(uT * 1.6 + hs(rc)), rr = length(fract(p * 1.1) - .5); col += (1. - smoothstep(0., .06, abs(rr - rt * .5))) * (1. - rt) * .16 * uRain * near * near; }
          float soft = (1. - smoothstep(-.12, .05, edge)); al2 *= soft; col *= soft;
          float hz = 1. - exp(-dist * fogD * .52); vec3 hor = skyColor(normalize(vec3(-V.x, .012, -V.z)), 3.); hz = max(hz, smoothstep(900., 4200., dist)); col = mix(col, hor, hz * al2); 
          gl_FragColor = vec4(min(col, vec3(40.)), al2); }` });
    const mesh = this.sea = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 10; this.scene.add(mesh);
  }
}
