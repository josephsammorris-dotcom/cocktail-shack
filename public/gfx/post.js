// The camera's lens and film: ambient occlusion, bloom, sun shafts, depth of field, colour grading, rain on the glass.
import * as THREE from 'three';
const VS = 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const HF = THREE.HalfFloatType;
export class Post {
  constructor(renderer) {
    this.r = renderer; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.scene = new THREE.Scene(); this.scene.add(this.quad); this.quad.frustumCulled = false;
    const mat = (fs, u, o = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false, ...o });
    const DEPTH = /* glsl */`uniform sampler2D tD; uniform vec4 cam; float viewZ(vec2 u){ float d = texture2D(tD, u).x; return cam.x * cam.y / ((cam.y - cam.x) * d - cam.y); }`;   // negative distance
    // ambient occlusion from the depth buffer, at half size
    this.ao = mat(/* glsl */`${DEPTH} varying vec2 v; uniform vec2 px, proj; uniform float rad; 
      vec3 pos(vec2 u){ float z = viewZ(u); return vec3((u * 2. - 1.) * proj * -z, z); }
      void main(){ float z0 = viewZ(v); if (z0 < -260.) { gl_FragColor = vec4(1., -z0, 0., 1.); return; } vec3 P = pos(v); vec3 dx = pos(v + vec2(px.x, 0.)) - P, dx2 = P - pos(v - vec2(px.x, 0.)), dy = pos(v + vec2(0., px.y)) - P, dy2 = P - pos(v - vec2(0., px.y)); if (abs(dx2.z) < abs(dx.z)) dx = dx2; if (abs(dy2.z) < abs(dy.z)) dy = dy2; vec3 N = normalize(cross(dx, dy));
        float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))), occ = 0., r = clamp(rad / (-z0) / proj.y * .5, 3. * px.y, .12);
        for (int i = 0; i < 12; i++) { float a = (float(i) + n) * 2.39996, q = sqrt((float(i) + .5) / 12.); vec2 o = vec2(cos(a), sin(a)) * q * r * vec2(px.x / px.y, 1.); vec3 D = pos(v + o) - P; float l = dot(D, D), k = max(0., dot(N, D) - .02 * -z0 * .02) / sqrt(l + .0001); occ += k * smoothstep(rad * rad * 1.6, 0., l); }
        gl_FragColor = vec4(clamp(1. - occ / 12. * 2.3, 0., 1.), -z0, 0., 1.); }`, { tD: { value: null }, cam: { value: new THREE.Vector4() }, px: { value: new THREE.Vector2() }, proj: { value: new THREE.Vector2() }, rad: { value: 2.4 } });
    this.blurAO = mat(/* glsl */`varying vec2 v; uniform sampler2D t; uniform vec2 d; void main(){ vec2 c = texture2D(t, v).xy; float s = c.x, w = 1.; for (int i = -3; i <= 3; i++) { if (i == 0) continue; vec2 q = texture2D(t, v + d * float(i)).xy; float k = exp(-abs(q.y - c.y) * 1.6) * (1. - abs(float(i)) * .2); s += q.x * k; w += k; } gl_FragColor = vec4(s / w, c.y, 0., 1.); }`, { t: { value: null }, d: { value: new THREE.Vector2() } });
    // bloom: shrink, then grow back
    this.down = mat(/* glsl */`varying vec2 v; uniform sampler2D t; uniform vec2 px; uniform float first; vec3 s(vec2 o){ vec3 c = min(texture2D(t, v + o * px).rgb, vec3(30.)); if (first > .5) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(.95, 2.4, l); c /= 1. + l * .05; } return c; }
      void main(){ vec3 c = s(vec2(0.)) * .125 + (s(vec2(-1, -1)) + s(vec2(1, -1)) + s(vec2(-1, 1)) + s(vec2(1, 1))) * .125 + (s(vec2(-2, 0)) + s(vec2(2, 0)) + s(vec2(0, -2)) + s(vec2(0, 2))) * .0625 + (s(vec2(-2, -2)) + s(vec2(2, -2)) + s(vec2(-2, 2)) + s(vec2(2, 2))) * .03125; gl_FragColor = vec4(c, 1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
    this.up = mat(/* glsl */`varying vec2 v; uniform sampler2D t; uniform vec2 px; uniform float k; vec3 s(vec2 o){ return texture2D(t, v + o * px).rgb; } void main(){ gl_FragColor = vec4((s(vec2(0.)) * 4. + (s(vec2(1, 0)) + s(vec2(-1, 0)) + s(vec2(0, 1)) + s(vec2(0, -1))) * 2. + s(vec2(1, 1)) + s(vec2(-1, 1)) + s(vec2(1, -1)) + s(vec2(-1, -1))) / 16. * k, 1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });
    // shafts of light: smear the bright sky away from the sun
    this.mask = mat(/* glsl */`${DEPTH} varying vec2 v; uniform sampler2D t; void main(){ vec3 c = texture2D(t, v).rgb; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(viewZ(v) < -1500. ? min(c, vec3(8.)) * smoothstep(.9, 3., l) : vec3(0.), 1.); }`, { t: { value: null }, tD: { value: null }, cam: { value: new THREE.Vector4() } });
    this.rays = mat(/* glsl */`varying vec2 v; uniform sampler2D t; uniform vec2 sun; uniform float len; void main(){ vec2 d = (sun - v) * len / 20.; float n = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)))); vec2 u = v + d * n; vec3 c = vec3(0.); float w = 1.; for (int i = 0; i < 20; i++) { c += texture2D(t, clamp(u, 0., 1.)).rgb * w; w *= .94; u += d; } gl_FragColor = vec4(c / 13., 1.); }`, { t: { value: null }, sun: { value: new THREE.Vector2() }, len: { value: .8 } });
    this.final = mat(/* glsl */`${DEPTH} varying vec2 v; uniform sampler2D t, tAO, tB, tR, tS; uniform vec2 px; uniform float uT, bloom, rays, sat, con, expo, aoK, vig, grain, drops, focus, blurK, fade, flash; uniform vec3 warm;
      vec3 tone(vec3 x){ x *= .8; const mat3 A = mat3(.59719, .07600, .02840, .35458, .90834, .13383, .04823, .01566, .83777), B = mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602); x = A * x; vec3 a = x * (x + .0245786) - .000090537, b = x * (.983729 * x + .4329510) + .238081; return clamp(B * (a / b), 0., 1.); }
      float hs(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      vec2 lens(vec2 u){ vec2 o = vec2(0.); for (int k = 0; k < 2; k++) { float s = k == 0 ? 9. : 17.; vec2 q = u * vec2(s * px.y / px.x, s); q.y += uT * (k == 0 ? .10 : .03); vec2 i = floor(q), f = fract(q) - .5; float r = hs(i + float(k) * 7.), life = fract(uT * .11 + r * 9.); vec2 c = (vec2(hs(i + 3.), hs(i + 5.)) - .5) * .55; vec2 d = f - c; float R = (.07 + .13 * r) * smoothstep(0., .06, life) * (1. - smoothstep(.6, 1., life)) * step(.55, r); float l = length(d * vec2(1., .8)); o += d * smoothstep(R, R * .3, l) * 1.6 * step(.001, R); } return o * .22; }
      void main(){
        vec2 u = v; float wet = 0.; if (drops > .01) { vec2 o = lens(v) * drops; u -= o; wet = length(o) * 8.; }
        vec3 c = texture2D(t, u).rgb; float z = -viewZ(u); 
        vec3 soft = texture2D(tS, u).rgb; float coc = blurK * smoothstep(.0, 1., abs(1. / max(focus, 1.) - 1. / z) * focus * 1.1) ; c = mix(c, soft, clamp(coc, 0., 1.));
        float ao = texture2D(tAO, u).x; ao = mix(1., ao, aoK * (1. - smoothstep(120., 240., z))); c *= mix(vec3(1.), vec3(ao, ao * .985 + .0, ao * .97), 1.); 
        c += texture2D(tB, u).rgb * bloom; c += texture2D(tR, u).rgb * rays * vec3(1., .86, .66); c *= 1. + flash;
        c *= expo * warm; vec2 q = v - .5; c *= 1. - vig * smoothstep(.18, .75, dot(q, q) * 1.9);
        c = tone(c); float l = dot(c, vec3(.2126, .7152, .0722)); c = mix(vec3(l), c, sat); c = mix(c, c * c * (3. - 2. * c), (con - 1.) * 2.2); c = pow(max(c, 0.), vec3(1. / 2.2)); c += (hs(v * 917. + fract(uT)) - .5) * grain * (1. - l * .6); gl_FragColor = vec4(mix(c, vec3(.01, .03, .05), fade), 1.); }`,
      { t: { value: null }, tD: { value: null }, tAO: { value: null }, tB: { value: null }, tR: { value: null }, tS: { value: null }, cam: { value: new THREE.Vector4() }, px: { value: new THREE.Vector2() }, uT: { value: 0 }, bloom: { value: .5 }, rays: { value: 0 }, sat: { value: 1 }, con: { value: 1 }, expo: { value: 1 }, warm: { value: new THREE.Vector3(1, 1, 1) }, aoK: { value: .9 }, vig: { value: .38 }, grain: { value: .022 }, drops: { value: 0 }, focus: { value: 90 }, blurK: { value: 0 }, fade: { value: 0 }, flash: { value: 0 } });
    this.useAO = true; this.samples = 4; this.levels = 6;
  }
  rt(w, h, o = {}) { return new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type: HF, depthBuffer: false, ...o }); }
  resize(w, h) {
    for (const t of this.targets || []) t.dispose(); this.targets = []; const mk = (...a) => { const t = this.rt(...a); this.targets.push(t); return t; }; this.w = w; this.h = h;
    this.main = mk(w, h, { depthBuffer: true, samples: this.samples }); this.main.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    this.aoA = mk(w / 2, h / 2); this.aoB = mk(w / 2, h / 2); this.mips = []; for (let i = 0, a = w / 2, b = h / 2; i < this.levels; i++, a /= 2, b /= 2) this.mips.push(mk(a, b)); this.softA = mk(w / 2, h / 2); this.softB = mk(w / 4, h / 4); this.rayA = mk(w / 4, h / 4); this.rayB = mk(w / 4, h / 4);
  }
  pass(m, to, clear = true) { this.quad.material = m; this.r.setRenderTarget(to); const ac = this.r.autoClear; this.r.autoClear = clear; this.r.render(this.scene, this.cam); this.r.autoClear = ac; }
  render(scene, cam, L, t, sunDir, o = {}) {
    const r = this.r, { w, h } = this; r.setRenderTarget(this.main); r.render(scene, cam); const D = this.main.depthTexture, C = this.main.texture, cv = [cam.near, cam.far, 0, 0], ty = Math.tan(cam.fov * Math.PI / 360), F = this.final.uniforms;
    if (this.useAO) { const u = this.ao.uniforms; u.tD.value = D; u.cam.value.set(...cv); u.px.value.set(2 / w, 2 / h); u.proj.value.set(ty * cam.aspect, ty); this.pass(this.ao, this.aoA); const b = this.blurAO.uniforms; b.t.value = this.aoA.texture; b.d.value.set(2 / w, 0); this.pass(this.blurAO, this.aoB); b.t.value = this.aoB.texture; b.d.value.set(0, 2 / h); this.pass(this.blurAO, this.aoA); }
    let src = C, sw = w, sh = h; this.mips.forEach((m, i) => { const u = this.down.uniforms; u.t.value = src; u.px.value.set(1 / sw, 1 / sh); u.first.value = i ? 0 : 1; this.pass(this.down, m); src = m.texture; sw = m.width; sh = m.height; });
    for (let i = this.mips.length - 1; i > 0; i--) { const u = this.up.uniforms, m = this.mips[i]; u.t.value = m.texture; u.px.value.set(1 / m.width, 1 / m.height); u.k.value = .82; this.pass(this.up, this.mips[i - 1], false); }
    const blurK = o.blur || 0; if (blurK > .01) { const u = this.down.uniforms; u.first.value = 0; u.t.value = C; u.px.value.set(1 / w, 1 / h); this.pass(this.down, this.softA); u.t.value = this.softA.texture; u.px.value.set(2 / w, 2 / h); this.pass(this.down, this.softB); }
    const s = _s.copy(sunDir).multiplyScalar(1000).add(cam.position).project(cam), on = L.rays > .02 && s.z < 1 && Math.abs(s.x) < 1.7 && s.y < 2.1 && s.y > -1.2; let rk = 0;
    if (on) { const m = this.mask.uniforms; m.t.value = C; m.tD.value = D; m.cam.value.set(...cv); this.pass(this.mask, this.rayA); const u = this.rays.uniforms; u.sun.value.set(s.x * .5 + .5, s.y * .5 + .5); u.t.value = this.rayA.texture; u.len.value = .85; this.pass(this.rays, this.rayB); u.t.value = this.rayB.texture; u.len.value = .22; this.pass(this.rays, this.rayA); rk = L.rays * .5; }
    F.t.value = C; F.tD.value = D; F.cam.value.set(...cv); F.tAO.value = this.aoA.texture; F.tB.value = this.mips[0].texture; F.tR.value = this.rayA.texture; F.tS.value = blurK > .01 ? this.softB.texture : C; F.px.value.set(1 / w, 1 / h); F.uT.value = t; F.bloom.value = L.glow * .16 + (o.bloom || 0); F.rays.value = rk; F.sat.value = L.sat; F.con.value = L.contrast; F.expo.value = L.exposure; F.warm.value.fromArray(L.warm); F.aoK.value = this.useAO ? .95 : 0; F.drops.value = L.rain * (o.drops ?? 1); F.focus.value = o.focus || 90; F.blurK.value = blurK; F.fade.value = o.fade || 0; F.flash.value = o.flash || 0;
    this.pass(this.final, null);
  }
}
const _s = new THREE.Vector3();
