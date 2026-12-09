// Mehrab Bay, the 3D room view.
// The room photos are path-traced 360 pictures taken from 30 standpoints. Here each one is projected from its own standpoint
// onto the flat's real geometry (exported from the same Blender scene), so the camera can move through the rooms with true
// depth instead of fading from one picture to the next. Standing on a standpoint the picture is exactly that photo; between
// standpoints every surface takes its colour from the photos that can see it (a visibility map per photo), the ones looking
// along the same line as the camera first.
// Coordinates are the page's: x east, y north, z up, the flat's floor at z = 0, standpoints 1.55 m above it.
import * as THREE from './three.module.min.js';

const EYE = 1.55, CS = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) || (navigator.deviceMemory || 8) <= 4 ? 512 : 1024;   // visibility map: six faces of CS px per photo
const R3 = window.R3 = { scale: 1, ready: false, err: null, stats: {} };
let renderer, canvas, scene, camera, mesh, geom, mat, distMat, distScene, faceCam, BASE = '', NODES = {}, IDS = [];
const PANO = new Map();                            // id -> { c, lo, hi, m, dist, used }
// graphics memory: a phone or a small machine keeps fewer photos at once
const SMALL = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) || (navigator.deviceMemory || 8) <= 4;
const LIVE_HI = SMALL ? 3 : 6, LIVE_LO = SMALL ? 8 : 10, LIVE_DIST = SMALL ? 6 : 10;
// Work for the graphics card waits in a queue and goes one small piece a frame: a full-size photo goes up in strips of 256 rows,
// a visibility map is one piece, a small picture is one piece. No frame waits for a whole photo, so walking never stalls.
const JOBS = []; let HINT = [], FOCUS = null;
const FACES = [[[1, 0, 0], [0, 0, 1]], [[-1, 0, 0], [0, 0, 1]], [[0, 1, 0], [0, 0, 1]], [[0, -1, 0], [0, 0, 1]], [[0, 0, 1], [0, 1, 0]], [[0, 0, -1], [0, -1, 0]]];
// The two inner openings get real doors: oak leaves 2.42 m high in the 2.45 m openings, swinging into the room as the camera comes near.
// hinge: the jamb the leaf turns on; dir: along the closed leaf; out: the side it opens to; wall: the wall's thickness along out
const DOORS = [
  // bedroom: hung on the bedroom face, so it folds right back against the bedroom wall and leaves the way clear
  { id: 'bed', hinge: [8.70, 4.307], dir: [0, 1], out: [1, 0], w: 1.086, wall: [8.44, 8.70], side: 1, max: 3.08, open: 0, v: 0 },
  // bathroom: hung in the middle of the wall, opens square into the bathroom
  { id: 'bath', hinge: [9.307, 3.20], dir: [1, 0], out: [0, -1], w: 0.986, wall: [3.10, 3.30], side: 0, max: 1.66, open: 0, v: 0 }
];
let lastT = 0, pmrem = null, oakTex = null, oakRough = null;
const loader = new THREE.ImageBitmapLoader(); loader.setOptions({ imageOrientation: 'none', premultiplyAlpha: 'none' });
const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); blank.needsUpdate = true;
const far = new THREE.DataTexture(new Uint16Array([0x7bff, 0, 0, 0x3c00]), 1, 1, THREE.RGBAFormat, THREE.HalfFloatType); far.needsUpdate = true;

const VS = `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`;
const DIST_FS = `uniform vec3 uC; varying vec3 vP; void main(){ gl_FragColor = vec4(length(vP - uC), 0., 0., 1.); }`;
const FS = `
precision highp float; precision highp int;
#define CS ${CS}.
uniform sampler2D uT0, uT1, uT2, uT3, uM0, uM1, uM2, uM3, uD0, uD1, uD2, uD3;
uniform vec3 uC0, uC1, uC2, uC3, uCam; uniform vec4 uW, uHasM;
uniform vec4 uCur, uDst; uniform float uTime, uAnim, uDbg;
varying vec3 vP;
vec2 equi(vec3 d){ d = normalize(d); return vec2(atan(d.x, d.y) * .15915494 + .5, acos(clamp(d.z, -1., 1.)) * .31830989); }
float seen(sampler2D A, vec3 d){                       // distance to the first surface the photo sees in direction d
  vec3 a = abs(d), F, U; int f;
  if (a.x >= a.y && a.x >= a.z) f = d.x > 0. ? 0 : 1; else if (a.y >= a.z) f = d.y > 0. ? 2 : 3; else f = d.z > 0. ? 4 : 5;
  if (f == 0) { F = vec3(1., 0., 0.); U = vec3(0., 0., 1.); } else if (f == 1) { F = vec3(-1., 0., 0.); U = vec3(0., 0., 1.); }
  else if (f == 2) { F = vec3(0., 1., 0.); U = vec3(0., 0., 1.); } else if (f == 3) { F = vec3(0., -1., 0.); U = vec3(0., 0., 1.); }
  else if (f == 4) { F = vec3(0., 0., 1.); U = vec3(0., 1., 0.); } else { F = vec3(0., 0., -1.); U = vec3(0., -1., 0.); }
  vec3 R = cross(F, U); float z = dot(d, F);
  vec2 q = clamp(.5 + .5 * vec2(dot(d, R), dot(d, U)) / z, .5 / CS, 1. - .5 / CS);
  return textureLod(A, vec2((float(f - (f / 3) * 3) + q.x) / 3., (float(f / 3) + q.y) / 2.), 0.).r;
}
void slope(vec3 d, out vec2 uv, out vec4 g){             // where a direction falls in a photo, and how fast that changes across the screen
  uv = equi(d); vec2 uvB = vec2(fract(uv.x + .5), uv.y);
  vec2 dx = dFdx(uv), dy = dFdy(uv), dxB = dFdx(uvB), dyB = dFdy(uvB);
  if (abs(dxB.x) < abs(dx.x)) dx.x = dxB.x; if (abs(dyB.x) < abs(dy.x)) dy.x = dyB.x;    // the photo's left and right ends meet: take the continuous slope
  g = vec4(dx, dy);
}
vec3 grab(sampler2D T, sampler2D M, float hasM, vec2 uv, vec4 g){
  float gain = 1.;
  if (hasM > .5 && uAnim > 0.) {                     // moving water and flames, fixed to their place in the room
    float m = textureLod(M, uv, 0.).b; vec2 wp = vP.xy;
    if (m > .75) {
      vec2 n = vec2(sin(wp.x * 17. + uTime * 1.9) + .6 * sin(wp.y * 9.3 - uTime * 1.3 + wp.x * 4.), cos(wp.y * 15. + uTime * 1.6) + .6 * sin(wp.x * 8.1 + uTime * 1.1));
      float cau = sin(wp.x * 23. + uTime * 1.3 + 2. * sin(wp.y * 11. + uTime * .7)) * sin(wp.y * 19. - uTime * 1.1 + 2. * sin(wp.x * 13. - uTime * .9));
      uv += n * .0003 * uAnim; gain = 1. + (.045 * cau + .018 * n.x * n.y) * uAnim;
    } else if (m > .25) {
      uv.y += .0007 * sin(uTime * 9. + wp.x * 40. + wp.y * 27.) * uAnim;
      gain = 1. + .17 * uAnim * sin(uTime * 13.1 + wp.x * 31.) * sin(uTime * 7.7 + wp.y * 23.);
    }
  }
  return textureGrad(T, uv, g.xy, g.zw).rgb * gain;
}
vec2 vis(sampler2D D, vec3 d, float al){                // x: does the photo see this point (al: how closely the camera looks along the photo's line)
  float dist = length(d);
  if (dist > 400. || al > .99998) return vec2(1.);         // the far sphere, or the camera on the photo's own line: the photo saw exactly this
  float t1s = .015 + .006 * dist, t2s = .05 + .012 * dist;
  // The exact line decides. (A five-point minimum used to decide, and it threw out the ring of pixels round every outline: those
  // pixels then took other photos' colours, which drew sparkling black outlines whenever the view moved.)
  float vc = 1. - smoothstep(t1s, t2s, dist - seen(D, d));
  if (vc <= 0.) return vec2(0., 1.);
  vec3 t1 = normalize(cross(d, abs(d.z) < .9 * dist ? vec3(0., 0., 1.) : vec3(1., 0., 0.))), t2 = normalize(cross(d, t1));
  float e = dist * 1.2 / CS;                               // about one texel of the visibility map at this distance
  float occ = smoothstep(t1s, t2s, dist - seen(D, d + t1 * e)) + smoothstep(t1s, t2s, dist - seen(D, d - t1 * e))
            + smoothstep(t1s, t2s, dist - seen(D, d + t2 * e)) + smoothstep(t1s, t2s, dist - seen(D, d - t2 * e));
  return vec2(vc * (1. - .12 * occ), 1.);                  // right beside an outline a photo keeps at least half its say
}
vec3 fill(sampler2D T, sampler2D D, vec3 d){             // a point no photo saw (it hid behind something in all of them):
  float dist = length(d); vec3 n = d / dist;               // an average of the same surface just around it in the nearest photo
  vec3 t1 = normalize(cross(n, abs(n.z) < .9 ? vec3(0., 0., 1.) : vec3(1., 0., 0.))), t2 = cross(n, t1);
  vec3 acc = vec3(0.), fd = n; float ws = 0., far = -1.;
  for (int r = 1; r <= 4; r++) {
    float rad = .015 * float(r * r);
    for (int k = 0; k < 6; k++) {
      float a = float(k) * 1.0471976 + float(r) * .52;
      vec3 q = normalize(n + (t1 * cos(a) + t2 * sin(a)) * rad);
      float sq = seen(D, q), dq = sq / max(dot(q, n), .2);   // the surface seen there, measured along the hidden point's line
      if (sq > dist * .9) { float w = exp(-abs(dq - dist) / (.05 * dist)) / float(r); acc += textureLod(T, equi(q), .5).rgb * w; ws += w; }
      if (sq > far) { far = sq; fd = q; }
    }
    if (ws > 1.) break;
  }
  return ws > 1e-4 ? acc / ws : textureLod(T, equi(fd), .5).rgb;
}
float ring(vec4 r){ if (r.w <= 0. || vP.z > .08) return 0.; float q = length(vP.xy - r.xy); return r.w * smoothstep(r.z - .035, r.z - .014, q) * (1. - smoothstep(r.z + .014, r.z + .035, q)); }
void main(){
  vec3 vd = normalize(vP - uCam), d0 = vP - uC0, d1 = vP - uC1, d2 = vP - uC2, d3 = vP - uC3;
  vec2 u0, u1, u2, u3; vec4 g0, g1, g2, g3;
  slope(d0, u0, g0); slope(d1, u1, g1); slope(d2, u2, g2); slope(d3, u3, g3);
  // a photo that looks at this point along nearly the camera's own line shows it as the camera would: it gets most weight
  vec4 al = vec4(dot(normalize(d0), vd), dot(normalize(d1), vd), dot(normalize(d2), vd), dot(normalize(d3), vd)), a = pow(max(al, 0.), vec4(24.));
  vec4 r = uW * (.02 + a); float R = .97 * (r.x + r.y + r.z + r.w);
  // Photos are read in order of weight and the reading stops once those read see what the camera sees. Standing near a photo
  // that is the first one alone; between photos, or where something hides the floor, two to four.
  vec3 acc = vec3(0.); float s = 0., cover = 0., conf = 0.; vec2 v;
  if (r.x > 0.) { v = vis(uD0, d0, al.x); conf = max(conf, v.x); cover += r.x * v.x; float q = r.x * v.x * v.y; if (q > 0.) { acc += grab(uT0, uM0, uHasM.x, u0, g0) * q; s += q; } }
  if (cover < R && r.y > 0.) { v = vis(uD1, d1, al.y); conf = max(conf, v.x); cover += r.y * v.x; float q = r.y * v.x * v.y; if (q > 0.) { acc += grab(uT1, uM1, uHasM.y, u1, g1) * q; s += q; } }
  if (cover < R && r.z > 0.) { v = vis(uD2, d2, al.z); conf = max(conf, v.x); cover += r.z * v.x; float q = r.z * v.x * v.y; if (q > 0.) { acc += grab(uT2, uM2, uHasM.z, u2, g2) * q; s += q; } }
  if (cover < R && r.w > 0.) { v = vis(uD3, d3, al.w); conf = max(conf, v.x); cover += r.w * v.x; float q = r.w * v.x * v.y; if (q > 0.) { acc += grab(uT3, uM3, uHasM.w, u3, g3) * q; s += q; } }
  vec3 col = s > 1e-6 ? acc / s : vec3(0.);
  conf = min(1., conf * 1.9);                        // a point a photo sees, even right beside an outline, is seen
  if (conf < 1.) {                                   // a photo that really sees the point beats any guess: the guess only fills where none does
    vec3 f = r.x >= r.y && r.x >= r.z && r.x >= r.w ? fill(uT0, uD0, d0) : r.y >= r.z && r.y >= r.w ? fill(uT1, uD1, d1) : r.z >= r.w ? fill(uT2, uD2, d2) : fill(uT3, uD3, d3);
    col = s > 1e-6 ? mix(f, col, conf) : f;
  }
  col = mix(col, vec3(1.), .75 * max(ring(uCur), ring(uDst)));
  if (uDbg > .5) { vec3 n = normalize(cross(dFdx(vP), dFdy(vP))); col = (n * .5 + .5) * (.35 + .65 * clamp(dot(n, normalize(uCam - vP)) * (gl_FrontFacing ? 1. : -1.), 0., 1.)); col = pow(col, vec3(2.2)); }
  gl_FragColor = vec4(col, 1.);
  #include <colorspace_fragment>
}`;

R3.init = async function (opt) {
  try {
    BASE = opt.base || ''; NODES = opt.nodes; IDS = Object.keys(NODES);
    canvas = document.createElement('canvas'); canvas.id = 'r3';
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;display:none';
    opt.after.insertAdjacentElement('afterend', canvas);
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!opt.keep });
    renderer.setPixelRatio(1); renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.autoClear = true;
    if (!renderer.extensions.has('EXT_color_buffer_float') && !renderer.extensions.has('EXT_color_buffer_half_float')) throw new Error('no float render targets');
    scene = new THREE.Scene(); distScene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(70, 1, .04, 3000);
    faceCam = new THREE.PerspectiveCamera(90, 1, .02, 120);
    const meta = await (await fetch(BASE + 'room/flat.json')).json();
    // the model is stored as base64 text in a few .json pieces (the hosts serve no plain binary files, and an upload takes under 3.8 MB)
    const parts = await Promise.all(Array.from({ length: meta.parts }, (_, i) => fetch(BASE + 'room/flat' + i + '.json').then(r => { if (!r.ok) throw new Error('model ' + r.status); return r.json(); })
      .then(j => { const s = atob(j.d), a = new Uint8Array(s.length); for (let k = 0; k < s.length; k++) a[k] = s.charCodeAt(k); return a; })));
    const buf = await new Blob(parts).arrayBuffer();
    const Q = new Uint16Array(buf, 0, meta.nv * 3), I = new Uint32Array(buf.slice(meta.nv * 6, meta.nv * 6 + meta.nt * 12));
    const pos = new Float32Array(meta.nv * 3);
    for (let i = 0; i < meta.nv; i++) for (let j = 0; j < 3; j++) pos[i * 3 + j] = meta.lo[j] + Q[i * 3 + j] / 65535 * (meta.hi[j] - meta.lo[j]);
    geom = new THREE.BufferGeometry(); geom.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geom.setIndex(new THREE.BufferAttribute(I, 1));
    geom.computeBoundingSphere();
    const u = { uCam: { value: new THREE.Vector3() }, uW: { value: new THREE.Vector4() }, uHasM: { value: new THREE.Vector4() }, uCur: { value: new THREE.Vector4() }, uDst: { value: new THREE.Vector4() }, uTime: { value: 0 }, uAnim: { value: 1 }, uDbg: { value: 0 } };
    for (let i = 0; i < 4; i++) { u['uT' + i] = { value: blank }; u['uM' + i] = { value: blank }; u['uD' + i] = { value: far }; u['uC' + i] = { value: new THREE.Vector3() }; }
    mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: FS, side: THREE.DoubleSide });
    mesh = new THREE.Mesh(geom, mat); mesh.frustumCulled = false; scene.add(mesh);
    const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 24), mat); sky.position.set(7, 5, EYE); sky.frustumCulled = false; scene.add(sky);   // sky, sea and town: far enough that only the direction matters
    distMat = new THREE.ShaderMaterial({ uniforms: { uC: { value: new THREE.Vector3() } }, vertexShader: VS, fragmentShader: DIST_FS, side: THREE.DoubleSide,
      depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.MinEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });   // the nearest surface wins by MIN blending: no depth buffer per photo
    const dm = new THREE.Mesh(geom, distMat); dm.frustumCulled = false; distScene.add(dm);
    buildDoors();
    let SEE = null;
    try { const r = await fetch(BASE + 'room/see.json'); if (r.ok) SEE = await r.json(); } catch (e) {}
    const unb64 = b => { const t = atob(b), a = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) a[i] = t.charCodeAt(i); return new Uint16Array(a.buffer); };
    for (const id of IDS) PANO.set(id, { id, c: new THREE.Vector3(NODES[id][0], NODES[id][1], EYE), lo: null, hi: null, m: null, dist: null, used: 0, loading: {}, see: SEE && SEE[id] ? unb64(SEE[id]) : null });
    const warm = () => { try { renderer.compile(scene, camera); renderer.compile(distScene, faceCam); } catch (e) {} };
    if (renderer.compileAsync) await Promise.race([renderer.compileAsync(scene, camera).catch(warm), new Promise(r => setTimeout(r, 4000))]); else warm();
    R3.ready = true; R3.tris = meta.nt;
  } catch (e) { R3.err = String(e && e.stack || e); console.warn('R3 off:', e); }
};

function buildDoors() {
  const tl = new THREE.TextureLoader();
  oakTex = tl.load(BASE + 'room/oak.jpg', () => { R3.ver = (R3.ver || 0) + 1; }); oakTex.colorSpace = THREE.SRGBColorSpace; oakTex.wrapS = oakTex.wrapT = THREE.RepeatWrapping; oakTex.anisotropy = 8;
  oakRough = tl.load(BASE + 'room/oak_r.jpg'); oakRough.wrapS = oakRough.wrapT = THREE.RepeatWrapping;
  pmrem = new THREE.PMREMGenerator(renderer); pmrem.compileCubemapShader();
  // until the real light from the doorway is ready the doors take a plain warm light of the same kind, so the door shader is
  // compiled once, at the start, and swapping the light in later costs nothing
  const rt0 = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType }), s0 = new THREE.Scene(); s0.background = new THREE.Color(0x5e4a38);
  new THREE.CubeCamera(.05, 10, rt0).update(renderer, s0); const env0 = pmrem.fromCubemap(rt0.texture); rt0.dispose();
  for (const D of DOORS) {
    const oak = new THREE.MeshStandardMaterial({ map: oakTex, roughnessMap: oakRough, roughness: .62, metalness: 0, envMapIntensity: 1, envMap: env0.texture });
    const brass = new THREE.MeshStandardMaterial({ color: 0xc9a36a, metalness: 1, roughness: .32, envMap: env0.texture });
    const g = new THREE.Group(), leaf = new THREE.Group(); D.sg0 = -(Math.sign(D.dir[0] * D.out[1] - D.dir[1] * D.out[0]) || 1);   // the side of the pivot line the leaf sits on, closed
    const H = 2.42, T = .045, z0 = .006;
    // leaf: the box's long side lies along the group's +x from the hinge
    const yo = D.side ? D.sg0 * T / 2 : 0; const lg = new THREE.BoxGeometry(D.w, T, H); lg.translate(D.w / 2, yo, z0 + H / 2);
    const uv = lg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * D.w / 1.2, uv.getY(i) * H / 1.2);    // oak at about 1.2 m a repeat
    const lm = new THREE.Mesh(lg, oak); leaf.add(lm);
    // a slim shadow line where the leaf meets its face panels, and a brass lever each side
    for (const sd of [-1, 1]) {
      const rose = new THREE.Mesh(new THREE.CylinderGeometry(.026, .026, .012, 24), brass); rose.rotation.x = Math.PI / 2; rose.position.set(D.w - .075, yo + sd * (T / 2 + .006), 1.02); leaf.add(rose);
      const lever = new THREE.Mesh(new THREE.BoxGeometry(.13, .016, .016), brass); lever.position.set(D.w - .075 - .055, yo + sd * (T / 2 + .045), 1.02); leaf.add(lever);
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(.008, .008, .04, 12), brass); neck.rotation.x = Math.PI / 2; neck.position.set(D.w - .075, yo + sd * (T / 2 + .026), 1.02); leaf.add(neck);
    }
    leaf.position.set(D.hinge[0], D.hinge[1], 0); D.a0 = Math.atan2(D.dir[1], D.dir[0]); D.sg = Math.sign(D.dir[0] * D.out[1] - D.dir[1] * D.out[0]) || 1;
    leaf.rotation.z = D.a0; g.add(leaf);
    // oak linings on the jambs and the head, flush with both wall faces, and a thin trim round the opening on each side
    const depth = D.wall[1] - D.wall[0], mid = (D.wall[0] + D.wall[1]) / 2, along = D.dir[0] !== 0 ? 0 : 1, across = 1 - along;
    const a0 = D.hinge[along] - .007, a1 = a0 + D.w + .014;
    const box = (cA, cX, cz, sA, sX, sz) => { const sz3 = [0, 0, sz], c = [0, 0, cz]; sz3[along] = sA; sz3[across] = sX; c[along] = cA; c[across] = cX;
      const m = new THREE.Mesh(new THREE.BoxGeometry(sz3[0], sz3[1], sz3[2]), oak); m.position.set(c[0], c[1], c[2]); g.add(m); };
    box(a0 - .009, mid, 1.225, .018, depth + .004, 2.45); box(a1 + .009, mid, 1.225, .018, depth + .004, 2.45); box((a0 + a1) / 2, mid, 2.441, a1 - a0 + .036, depth + .004, .018);
    for (const face of [D.wall[0] - .007, D.wall[1] + .007]) { box(a0 - .045, face, 1.24, .07, .014, 2.48); box(a1 + .045, face, 1.24, .07, .014, 2.48); box((a0 + a1) / 2, face, 2.48, a1 - a0 + .16, .014, .07); }
    D.g = g; D.leaf = leaf; D.mats = [oak, brass]; D.env = null; D.c = new THREE.Vector3(D.hinge[0] + D.dir[0] * D.w / 2, D.hinge[1] + D.dir[1] * D.w / 2, 1.2);
    scene.add(g);
  }
}
function clearAt(p, x, y) {                        // can this photo see the point (x, y) at eye height: 1 or 0
  if (!p.see) return 1;
  const dx = x - p.c.x, dy = y - p.c.y, L = Math.hypot(dx, dy);
  if (L < .35) return 1;
  return p.see[((Math.floor((Math.atan2(dx, dy) / (2 * Math.PI) + .5) * 720)) % 720 + 720) % 720] >= L * 100 - 25 ? 1 : 0;
}
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function nearestPano(v) { let b = null, bd = 1e9; for (const p of PANO.values()) { const d = p.c.distanceTo(v); if (d < bd) { bd = d; b = p; } } return b; }
function setPanos(pos, now, load) {                // the three nearest photos that are ready, weighted by nearness, into the projection material
  // Which photos: the nearest always; the others by how much of the space around the camera they can see. Sixteen points on a
  // 1.5 m ring (those the nearest photo sees, so not behind a wall): a photo in the same room sees nearly all of them, one looking
  // in through a doorway about half. Photos through doorways only paint smears; photos in the room fill what the nearest cannot see.
  const all = [...PANO.values()].map(p => ({ p, d: p.c.distanceTo(pos), f: 1 })).sort((a, b) => a.d - b.d), n0 = all[0].p, ring = [];
  for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8, x = pos.x + 1.5 * Math.sin(a), y = pos.y + 1.5 * Math.cos(a); if (clearAt(n0, x, y)) ring.push([x, y]); }
  for (const n of all) {
    if (n.p === n0 || !ring.length) continue;
    let c = 0; for (const q of ring) c += clearAt(n.p, q[0], q[1]);
    n.f = sstep(.55, .95, c / ring.length);
  }
  const near = all.filter(n => n.f > 0).map(n => (n.s = n.f / Math.pow(n.d * n.d + .04, 2), n)).sort((a, b) => b.s - a.s);
  if (load) {
    if (load !== 'lo') for (const n of near.slice(0, 2)) { want(n.p.id, 'hi'); want(n.p.id, 'm'); n.p.used = now; }
    for (const n of near.slice(0, 5)) { want(n.p.id, 'lo'); n.p.used = Math.max(n.p.used, now - 1); }
    // the places the visitor is about to reach (the next and previous stops, a clicked destination): their photos load ahead
    if (load !== 'lo') for (const h of HINT) { const q = nearestPano(h); if (q) { want(q.id, 'lo'); want(q.id, 'hi'); want(q.id, 'm'); q.used = Math.max(q.used, now - 2); } }
  }
  let use = near.filter(n => (n.p.hi || n.p.lo) && n.p.dist).slice(0, 4);
  // nothing ready in this room yet (a fast walk through a doorway): the nearest ready photos from anywhere, rather than no picture
  if (!use.length) use = all.filter(n => (n.p.hi || n.p.lo) && n.p.dist).slice(0, 2).map(n => (n.s = 1 / Math.pow(n.d * n.d + .04, 2), n));
  if (!use.length) return null;
  const U = mat.uniforms, w = [0, 0, 0, 0], hm = [0, 0, 0, 0];
  use.forEach((n, i) => {
    if (!n.p.since) n.p.since = now;               // a photo that has just become ready fades in over a third of a second
    n.p.used = now; U['uT' + i].value = n.p.hi || n.p.lo; U['uM' + i].value = n.p.m || blank; hm[i] = n.p.m ? 1 : 0;
    U['uD' + i].value = n.p.dist.texture; U['uC' + i].value.copy(n.p.c);
    w[i] = Math.min(1, .002 + (now - n.p.since) / 350) * n.s;
  });
  for (let i = use.length; i < 4; i++) { U['uT' + i].value = blank; U['uM' + i].value = blank; U['uD' + i].value = far; }
  const sw = w[0] + w[1] + w[2] + w[3]; U.uW.value.set(w[0] / sw, w[1] / sw, w[2] / sw, w[3] / sw); U.uHasM.value.set(hm[0], hm[1], hm[2], hm[3]); U.uCam.value.copy(pos);
  return use;
}
function doorEnv(D, now) {                         // light the door with the room around it: a small cube view of the projected photos from the doorway
  if (D.env) return false;
  const use = setPanos(D.c, now, 'lo'); if (!use) return false;
  for (const E of DOORS) E.g.visible = false;
  mat.uniforms.uCur.value.set(0, 0, 0, 0); mat.uniforms.uDst.value.set(0, 0, 0, 0);
  const rt = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType }); const cc = new THREE.CubeCamera(.05, 2000, rt); cc.position.copy(D.c); cc.update(renderer, scene);
  const env = pmrem.fromCubemap(rt.texture); rt.dispose();
  for (const m of D.mats) m.envMap = env.texture;
  for (const E of DOORS) E.g.visible = true; D.env = env; return true;
}
function tex(img, srgb) {
  const t = new THREE.Texture(img); t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (srgb) { t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); }
  else { t.generateMipmaps = false; t.minFilter = THREE.NearestFilter; t.magFilter = THREE.NearestFilter; }
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true; return t;
}
function want(id, kind) {
  const p = PANO.get(id); if (!p || p[kind] || p.loading[kind]) return;
  const url = BASE + (kind === 'hi' ? 'e/' : kind === 'lo' ? 'l/' : 'z/') + id + (kind === 'm' ? '.png' : '.jpg');
  p.loading[kind] = true;                          // stays set until the picture is on the graphics card
  loader.load(url, img => { JOBS.push(kind === 'hi' ? bigJob(p, img) : smallJob(p, kind, img)); R3.dirty = true; }, undefined, () => { p.loading[kind] = false; });
}
function done(p, kind, t) { p[kind] = t; p.loading[kind] = false; p.used = Math.max(p.used, performance.now()); R3.dirty = true; R3.ver = (R3.ver || 0) + 1; }
function smallJob(p, kind, img) {                  // a small picture (the half-size photo, the water and flame mask) goes up in one piece
  return { p, kind, ok: () => true, step() { const t = tex(img, kind !== 'm'); renderer.initTexture(t); done(p, kind, t); return true; } };
}
function bigJob(p, img) {                          // a full-size photo goes up in strips, one strip a frame, then its smaller copies are made
  const W = img.width, H = img.height, TH = 256, n = Math.ceil(H / TH), tiles = [];
  const J = { p, kind: 'hi', cut: false, bad: false, i: 0, gt: null };
  J.ok = () => J.cut || J.bad;
  Promise.all(Array.from({ length: n }, (_, k) => createImageBitmap(img, 0, k * TH, W, Math.min(TH, H - k * TH), { premultiplyAlpha: 'none' }).then(b => { tiles[k] = b; })))
    .then(() => { J.cut = true; if (img.close) img.close(); }, () => { J.bad = true; });
  J.step = function () {
    const gl = renderer.getContext();
    if (J.bad) {                                   // a browser that cannot cut the picture: one piece, as before
      for (const b of tiles) if (b && b.close) b.close();
      if (J.gt) gl.deleteTexture(J.gt);
      const t = tex(img, true); renderer.initTexture(t); done(p, 'hi', t); return true;
    }
    if (!J.gt) { J.gt = gl.createTexture(); renderer.state.bindTexture(gl.TEXTURE_2D, J.gt); gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(W, H))) + 1, gl.SRGB8_ALPHA8, W, H); }
    else renderer.state.bindTexture(gl.TEXTURE_2D, J.gt);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0); gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
    const b = tiles[J.i]; gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, J.i * TH, gl.RGBA, gl.UNSIGNED_BYTE, b); b.close(); tiles[J.i] = null; J.i++;
    if (J.i < n) return false;
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const an = renderer.extensions.get('EXT_texture_filter_anisotropic');
    if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, renderer.capabilities.getMaxAnisotropy()));
    // hand the finished texture to three.js: version 0, so it is bound as it is and never uploaded again
    const t = new THREE.Texture(); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.image = { width: W, height: H }; t.userData.gl = J.gt;
    const pr = renderer.properties.get(t); pr.__webglTexture = J.gt; pr.__webglInit = true;
    done(p, 'hi', t); return true;
  };
  return J;
}
function runJob(cam) {                             // one piece of work this frame: the one for the photo nearest the camera
  let best = null, bd = 1e9;
  for (const j of JOBS) { if (!j.ok()) continue; const d = j.p.c.distanceTo(cam) + (j.kind === 'hi' ? .6 : 0); if (d < bd) { bd = d; best = j; } }
  let dp = null, dd = 1e9;                         // a photo with a picture but no visibility map yet, among those trim() will keep
  const pics = [...PANO.values()].filter(p => p.hi || p.lo).sort((a, b) => b.used - a.used).slice(0, LIVE_DIST);
  for (const p of pics) if (!p.dist) { const d = p.c.distanceTo(cam) - (p.distRT ? 100 : 0); if (d < dd) { dd = d; dp = p; } }   // a map already begun goes first
  if (dp && (!best || dd <= bd)) { if (distStep(dp)) trim(); return true; }
  if (best) { if (best.step()) { JOBS.splice(JOBS.indexOf(best), 1); trim(); } return true; }
  return false;
}
function free(t) { if (t.userData && t.userData.gl) renderer.getContext().deleteTexture(t.userData.gl); else t.dispose(); }
function trim() {                                  // keep the graphics memory bounded: the photos used last stay, the rest are let go
  for (const p of PANO.values()) if ((p.dist || p.distRT) && !p.hi && !p.lo && !p.loading.hi && !p.loading.lo) { if (p.dist) p.dist.dispose(); if (p.distRT) p.distRT.dispose(); p.dist = p.distRT = null; }   // a map without its photo is no use
  for (const [kind, n] of [['hi', LIVE_HI], ['lo', LIVE_LO], ['m', LIVE_LO], ['dist', LIVE_DIST]]) {
    const have = [...PANO.values()].filter(p => p[kind]).sort((a, b) => b.used - a.used);
    for (const p of have.slice(n)) { if (kind === 'dist') p.dist.dispose(); else free(p[kind]); p[kind] = null; }
  }
  for (const p of PANO.values()) if (!p.dist || !(p.hi || p.lo)) p.since = 0;
}
function distStep(p) {                              // what this photo can see: distance to the first surface in every direction,
  if (p.dist) return true;                         // six faces, one face a frame; true when the map is whole
  if (!p.distRT) { p.distRT = new THREE.WebGLRenderTarget(CS * 3, CS * 2, { type: THREE.HalfFloatType, format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, generateMipmaps: false }); p.distF = 0; }
  const rt = p.distRT, f = p.distF, old = renderer.getClearColor(new THREE.Color()), oa = renderer.getClearAlpha();
  renderer.setClearColor(new THREE.Color(5000, 0, 0), 1);
  distMat.uniforms.uC.value.copy(p.c);
  const [F, U] = FACES[f], col = f % 3, row = Math.floor(f / 3);
  faceCam.position.copy(p.c); faceCam.up.set(U[0], U[1], U[2]); faceCam.lookAt(p.c.x + F[0], p.c.y + F[1], p.c.z + F[2]); faceCam.updateMatrixWorld();
  rt.viewport.set(col * CS, row * CS, CS, CS); rt.scissor.set(col * CS, row * CS, CS, CS); rt.scissorTest = true;
  renderer.setRenderTarget(rt); renderer.clear(); renderer.render(distScene, faceCam);
  renderer.setRenderTarget(null); renderer.setClearColor(old, oa);
  if (++p.distF < 6) return false;
  p.dist = rt; p.distRT = null; return true;
}
function distMap(p) { while (!distStep(p)); return p.dist.texture; }

// st: { p:[x,y,z], yaw, pit, fov (vertical, radians), w, h, cur:[x,y,r,a], dst:[x,y,r,a], time, anim }
R3.draw = function (st) {
  if (!R3.ready) return false;
  const t0 = performance.now();
  if (canvas.style.display === 'none') canvas.style.display = '';
  if (st.op != null && canvas.style.opacity !== String(st.op)) canvas.style.opacity = st.op;
  // Resolution follows the frame rate. Frames slower than 24 ms on average (under about 42 a second) lower the drawing size
  // in steps down to half; quick frames raise it back. A strong graphics card stays at full size.
  const tn = performance.now(), fd = tn - (R3.lastT || tn); R3.lastT = tn;
  if (fd > 0 && fd < 250) { R3.ema = R3.ema == null ? fd : R3.ema * .92 + fd * .08; R3.n = (R3.n || 0) + 1; }
  if (R3.n > 40) { R3.n = 0; const sc0 = R3.scale; if (R3.ema > 24 && R3.scale > .5) R3.scale = Math.max(.5, R3.scale * .85); else if (R3.ema < 13 && R3.scale < 1) R3.scale = Math.min(1, R3.scale / .9); if (sc0 !== R3.scale) R3.ema = null; }
  const pw = Math.round(st.w * R3.scale), ph = Math.round(st.h * R3.scale);
  if (canvas.width !== pw || canvas.height !== ph) renderer.setSize(pw, ph, false);
  const cy = Math.cos(st.yaw), sy = Math.sin(st.yaw), cp = Math.cos(st.pit), sp = Math.sin(st.pit);
  camera.position.set(st.p[0], st.p[1], st.p[2]); camera.up.set(-sy * sp, -cy * sp, cp);
  camera.lookAt(st.p[0] + sy * cp, st.p[1] + cy * cp, st.p[2] + sp);
  camera.fov = st.fov * 180 / Math.PI; camera.aspect = st.w / st.h; camera.updateProjectionMatrix();
  // the three nearest photos that are loaded; weight falls off fast with distance, so on a standpoint only its own photo shows
  const cam = camera.position.clone(), now = performance.now(), dt = Math.min(.1, (now - (lastT || now)) / 1000); lastT = now;
  // doors: open when the camera is within reach of the doorway, close again once it has gone (a damped swing)
  let moving = false;
  // During a dissolve the view is covered by a still copy, so frames may be slow: the far spot's work all goes up at once
  let busy = false; for (let k = 0; k < (FOCUS ? 24 : 1); k++) { if (runJob(FOCUS || cam)) busy = true; else break; }
  let lit = false;
  for (const D of DOORS) {
    if (!D.env && !busy && !lit && !JOBS.length) lit = doorEnv(D, now);
    const d = Math.hypot(cam.x - D.c.x, cam.y - D.c.y), want = d < 2.3 ? 1 : d > 2.8 ? 0 : D.target == null ? 0 : D.target; D.target = want;
    const k = 22, c = 2 * Math.sqrt(k) * .92; D.v += (k * (want - D.open) - c * D.v) * dt; D.open += D.v * dt;
    if (Math.abs(want - D.open) > .002 || Math.abs(D.v) > .002) moving = true; else { D.open = want; D.v = 0; }
    D.leaf.rotation.z = D.a0 + D.sg * D.max * Math.max(-.02, Math.min(1.02, D.open));
  }
  R3.anim = moving;
  const use = setPanos(cam, now, true);
  if (!use) return false;
  const U = mat.uniforms;
  U.uDbg.value = st.dbg ? 1 : 0; U.uTime.value = st.time || 0; U.uAnim.value = st.anim == null ? 1 : st.anim;
  if (st.cur) U.uCur.value.set(...st.cur); else U.uCur.value.set(0, 0, 0, 0);
  if (st.dst) U.uDst.value.set(...st.dst); else U.uDst.value.set(0, 0, 0, 0);
  renderer.render(scene, camera);
  if (R3.snapTo) { try { const c = R3.snapTo; c.width = canvas.width; c.height = canvas.height; c.getContext('2d').drawImage(canvas, 0, 0); } catch (e) {} R3.snapTo = null; R3.snapped = true; }
  R3.stats = { doors: DOORS.map(D => D.id + ':' + D.open.toFixed(2)).join(' '), ms: +(performance.now() - t0).toFixed(1), photos: use.map(n => n.p.id + (n.p.hi ? '' : '(lo)')).join(' '), w: [...U.uW.value.toArray()].map(v => +v.toFixed(3)) };
  R3.dirty = false;
  return true;
};
R3.show = on => { if (canvas) canvas.style.display = on ? '' : 'none'; };
R3.pending = () => JOBS.length > 0 || [...PANO.values()].some(p => Object.values(p.loading).some(Boolean) || ((p.hi || p.lo) && !p.dist));
// where the visitor is about to be, in the page's coordinates: [[x, y], ...]; their photos load and go up ahead of arrival
// is the photo nearest this point ready to draw (picture and visibility map)?
R3.readyNear = (x, y, sharp) => { const q = nearestPano(new THREE.Vector3(x, y, EYE)); return !!(q && (sharp ? q.hi : q.hi || q.lo) && q.dist); };
// work for the photos nearest this point goes first, many pieces a frame (a dissolve to a far spot); null ends it
R3.focusOn = (x, y) => { FOCUS = x == null ? null : new THREE.Vector3(x, y, EYE); if (FOCUS) R3.ahead([[x, y]]); };
R3.ahead = pts => { HINT = (pts || []).filter(q => q && isFinite(q[0]) && isFinite(q[1])).slice(0, 4).map(q => new THREE.Vector3(q[0], q[1], EYE)); };
