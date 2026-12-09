import * as THREE from 'three';

/* =====================================================================
   TBH Energy: one fixed three.js stage, driven by scroll.
   The story: you start outside a vending machine, pick a can, follow it in
   through the delivery flap, and come back out at the end.
   Order of this file: data, helpers, assets (light, label art, droplets,
   can, line, fruit, machine, phone), scene, scroll timeline, per-frame, input.
   ===================================================================== */

/* ---------- flavours ---------- */
const FL = [
  { key:'team', word:'TEAM', name:'TEAM SHOCK', sub:'Lime + ginger', svc:'Your engineering team', title:'We are your engineering team.', txt:'Web, mobile, UI/UX and DevOps on a monthly retainer. Made for agencies with more work than hands.', tags:['Web', 'Mobile', 'UI/UX', 'DevOps'], who:'For agencies in the UK and Australia that need more capacity.',
    hi:'#d9ff45', mid:'#a4ea00', lo:'#4f8f00', ink:'#0a1400', glow:'#c6ff2e', bg0:'#2b5209', bg1:'#060b02',
    fruit:[['lime',.62],['lemon',.8],['lime',.56],['ginger',1.0],['lemon',.72],['lime',.66],['lime',.5],['lemon',.7],['lime',.6],['lime',.58]] },
  { key:'ai', word:'AI', name:'AI RUSH', sub:'Pomegranate', svc:'AI inside your product', title:'We put AI inside your product.', txt:'Agents, MCP servers and fine-tuning, added to the product you already have.', tags:['Agents', 'MCP servers', 'Fine-tuning'], who:'For companies that already have a product.',
    hi:'#ff6b7c', mid:'#f0142f', lo:'#8f0018', ink:'#1a0005', glow:'#ff2d4a', bg0:'#5f0818', bg1:'#0b0103',
    fruit:[['pomegranate',.8],['pomegranate',.74],['pomegranate',.7],['pomegranate',.62],['pomegranate',.66],['pomegranate',.7],['pomegranate',.6],['pomegranate',.7],['pomegranate',.62],['pomegranate',.52]] },
  { key:'factory', word:'FACTORY', name:'FACTORY HAZE', sub:'Lychee + rose', svc:'Systems factories run on', title:'We build the systems factories run on.', txt:'Manufacturing ERP for the factory floor. Our nine-stage factory system is running in production today.', tags:['Manufacturing ERP', 'Nine stages', 'In production'], who:'For manufacturers in the UAE and India.',
    hi:'#ffb1e0', mid:'#ff4fae', lo:'#a8145f', ink:'#1c0010', glow:'#ff6ec4', bg0:'#5b1149', bg1:'#0b0209',
    fruit:[['lychee',.5],['lychee',.44],['lychee',.56],['lychee',.42],['lychee',.48],['lychee',.52],['lychee',.4],['lychee',.46],['lychee',.5],['lychee',.44]] },
];
// where the fruit hangs in the hero: x, y, z, size multiplier. Kept clear of the headline, the flavour name and the nav.
const SLOTS = [[-1.72,.74,-.5,1.0],[1.34,.89,-.9,1.05],[-2.99,.55,-2.6,1.2],[1.67,-.12,-1.2,.9],[.05,-.99,1.0,.78],[.6,-1.12,.6,.7],[2.36,.19,-1.6,1.1],[2.52,1.65,-3.0,1.15],[-1.32,1.38,-2.2,.75],[-1.3,.16,-1.8,.62]];

/* ---------- helpers ---------- */
const q = new URLSearchParams(location.search);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a)*t;
const smooth = t => { t = clamp(t); return t*t*(3 - 2*t); };
const ease = t => { t = clamp(t); return t < .5 ? 4*t*t*t : 1 - Math.pow(-2*t + 2, 3)/2; };
const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mixHex = (a, b, t) => { const A = hex(a), B = hex(b); return [0, 1, 2].map(i => Math.round(lerp(A[i], B[i], t))); };
const css = c => `rgb(${c[0]},${c[1]},${c[2]})`;
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const PI = Math.PI, mixA = (a, b, t) => a.map((v, i) => Math.round(lerp(v, b[i], t)));
const css2hex = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
const cvs = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const ctex = c => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };

let loadDone = 0; const LOAD_STEPS = 10;
function tick(msg){ loadDone++; const p = Math.round(loadDone/LOAD_STEPS*100) + '%'; $('#loader').style.setProperty('--p', p); $('#loadPct').textContent = p; if (msg) $('#loadMsg').textContent = msg; }

/* ---------- renderer ---------- */
const canvas = $('#gl');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias:true, alpha:true, powerPreference:'high-performance' }); }
catch (e) { $('#loadMsg').textContent = '3D graphics are switched off in this browser, so the machine cannot be drawn'; $('#loadPct').textContent = 'WebGL needed'; throw e; }
let dpr = Math.min(window.devicePixelRatio || 1, 2);
renderer.setPixelRatio(dpr); renderer.setClearColor(0x000000, 0);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(28, 1, .1, 100);

/* ---------- studio light, from a real studio photograph (stored as a compressed PNG) ---------- */
async function loadEnv(url){
  const img = await createImageBitmap(await (await fetch(url)).blob(), { colorSpaceConversion:'none', premultiplyAlpha:'none' });
  const w = img.width, h = img.height, c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently:true }); x.drawImage(img, 0, 0);
  const d = x.getImageData(0, 0, w, h).data, out = new Uint16Array(w*h*4), toHalf = THREE.DataUtils.toHalfFloat;
  for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) {
    const s = (y*w + i)*4, t = ((h - 1 - y)*w + i)*4;
    for (let k = 0; k < 3; k++) { const v = Math.min(d[s + k]/255, .9975); out[t + k] = toHalf(Math.min(v*v/(1 - v*v), 180)); }
    out[t + 3] = toHalf(1);
  }
  const tex = new THREE.DataTexture(out, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.mapping = THREE.EquirectangularReflectionMapping; tex.colorSpace = THREE.LinearSRGBColorSpace;
  tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
  const pm = new THREE.PMREMGenerator(renderer), env = pm.fromEquirectangular(tex).texture; tex.dispose(); pm.dispose();
  return env;
}

/* ---------- label artwork, drawn in code ---------- */
function bolt(x, cx, cy, s, rot){
  x.save(); x.translate(cx, cy); x.rotate(rot); x.scale(s, s);
  x.beginPath(); x.moveTo(18, -100); x.lineTo(-46, 12); x.lineTo(-6, 12); x.lineTo(-24, 100); x.lineTo(50, -22); x.lineTo(8, -22); x.closePath(); x.restore();
}
function drawLabel(f){
  const W = 2048, H = 1536, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, f.hi); g.addColorStop(.5, f.mid); g.addColorStop(1, f.lo);
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.fillStyle = f.ink; // halftone, heavier towards the base
  for (let yy = 0, r = 0; yy < H; yy += 24, r++) for (let xx = 0; xx < W + 24; xx += 24) { const rad = .6 + 9.5*Math.pow(yy/H, 2.2); x.globalAlpha = .22; x.beginPath(); x.arc(xx + (r % 2)*12, yy, rad, 0, 6.2832); x.fill(); }
  x.globalAlpha = .16; x.fillStyle = '#ffffff'; // speed stripes
  for (let i = -4; i < 16; i++) { const bx = i*190; x.beginPath(); x.moveTo(bx, H); x.lineTo(bx + 60, H); x.lineTo(bx + 580, 0); x.lineTo(bx + 520, 0); x.closePath(); x.fill(); }
  x.globalAlpha = 1;
  const cx = W*.5, pw = 300, sl = 46; // front panel
  x.fillStyle = '#070707'; x.beginPath(); x.moveTo(cx - pw + sl, 0); x.lineTo(cx + pw + sl, 0); x.lineTo(cx + pw - sl, H); x.lineTo(cx - pw - sl, H); x.closePath(); x.fill();
  x.strokeStyle = f.hi; x.lineWidth = 6; x.beginPath(); x.moveTo(cx - pw + sl - 16, 0); x.lineTo(cx - pw - sl - 16, H); x.moveTo(cx + pw + sl + 16, 0); x.lineTo(cx + pw - sl + 16, H); x.stroke();
  x.save(); x.translate(cx + 6, H*.545); x.rotate(-Math.PI/2); x.transform(1, 0, -.14, 1, 0, 0); // wordmark, running up the can
  x.font = '400 610px Anton'; x.textAlign = 'center'; x.textBaseline = 'middle';
  const sc = Math.min(1, (H*.64)/x.measureText('TBH').width); x.scale(sc, sc);
  x.fillStyle = f.mid; x.globalAlpha = .5; x.fillText('TBH', 10, 34); x.globalAlpha = 1;
  const wg = x.createLinearGradient(0, -260, 0, 260); wg.addColorStop(0, '#ffffff'); wg.addColorStop(.45, f.hi); wg.addColorStop(1, f.mid);
  x.fillStyle = wg; x.fillText('TBH', 0, 22); x.restore();
  x.fillStyle = '#ffffff'; x.textAlign = 'center'; x.textBaseline = 'middle'; // horizon mark and name
  x.strokeStyle = '#ffffff'; x.lineWidth = 7; x.lineCap = 'round'; x.beginPath(); x.arc(cx + 34, 118, 30, Math.PI, 0); x.stroke(); x.beginPath(); x.moveTo(cx - 36, 118); x.lineTo(cx + 104, 118); x.stroke();
  x.font = 'italic 800 46px "Barlow Condensed"'; x.fillText('THE BEYOND HORIZON', cx + 28, 172);
  x.font = 'italic 800 36px "Barlow Condensed"'; x.fillStyle = f.hi; x.fillText('ENERGY FOR PRODUCTS', cx + 22, 226);
  const bw = 430, bh = 92, bx = cx - bw/2 - 26, by = H - 232; // flavour capsule
  x.beginPath(); x.roundRect(bx, by, bw, bh, 46); x.fill();
  x.fillStyle = '#070707'; x.font = 'italic 800 66px "Barlow Condensed"'; const nw = x.measureText(f.name).width, ns = Math.min(1, (bw - 60)/nw); x.save(); x.translate(cx - 26, by + bh/2 + 4); x.scale(ns, ns); x.fillText(f.name, 0, 0); x.restore();
  x.fillStyle = '#ffffff'; x.font = '700 30px "Barlow Condensed"'; x.fillText(f.sub.toUpperCase() + '  ·  250 ML', cx - 34, H - 96);
  x.fillStyle = f.ink; for (const [px, py, s] of [[cx - 560, 420, 2.3], [cx + 590, 1030, 2.6], [cx - 640, 1180, 1.2], [cx + 520, 300, 1.1]]) { bolt(x, px, py, s, .2); x.globalAlpha = .88; x.fill(); x.globalAlpha = 1; }
  x.textAlign = 'left'; x.font = 'italic 800 60px "Barlow Condensed"'; x.fillText('TO BE HONEST.', 96, 360); // back of can
  x.font = '500 27px Barlow';
  ['Ingredients: Go, Gin, GORM, Next.js,', 'Tailwind, shadcn, Flutter, PostgreSQL,', 'Redis, NATS JetStream. Hosted on Hetzner.', '', 'No slide decks. No taurine.', 'Not a real drink. A real studio.'].forEach((t, i) => x.fillText(t, 96, 430 + i*40));
  x.font = '700 24px "Barlow Condensed"'; x.fillText('BOTTLED IN AJMER, RAJASTHAN · THEBEYONDHORIZON.COM', 96, 720);
  for (let i = 0, px = 96; i < 46; i++) { const wb = [3, 6, 2, 8, 4][(i*7) % 5]; x.fillRect(px, 780, wb, 120); px += wb + [4, 3, 6][(i*5) % 3]; }
  x.textAlign = 'right'; x.font = 'italic 800 46px "Barlow Condensed"'; x.fillText('BUILT,', W - 96, 380); x.fillText('NOT PITCHED.', W - 96, 436);
  x.fillStyle = '#070707'; x.fillRect(0, 0, W, 58); x.fillRect(0, H - 54, W, 54); // collar and foot bands
  x.fillStyle = f.hi; x.fillRect(0, 58, W, 7); x.fillRect(0, H - 61, W, 7);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; t.wrapS = THREE.RepeatWrapping; return t;
}

/* ---------- condensation: a height field of water drops, turned into bump and gloss maps ---------- */
function makeDrops(){
  const W = 2048, H = 1536, hgt = new Float32Array(W*H); let seed = 7; const rnd = () => (seed = (seed*16807) % 2147483647)/2147483647;
  const stamp = (cx, cy, rx, ry, amp) => { const x0 = Math.max(0, Math.floor(cx - rx)), x1 = Math.min(W - 1, Math.ceil(cx + rx)), y0 = Math.max(0, Math.floor(cy - ry)), y1 = Math.min(H - 1, Math.ceil(cy + ry));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const dx = (x - cx)/rx, dy = (y - cy)/ry, d = dx*dx + dy*dy; if (d < 1) { const v = Math.sqrt(1 - d)*amp, i = y*W + x; if (v > hgt[i]) hgt[i] = v; } } };
  for (let i = 0; i < 5200; i++) { const r = 1.6 + Math.pow(rnd(), 3.2)*11; stamp(rnd()*W, rnd()*H, r, r*(1 + rnd()*.25), r*.9); }
  for (let i = 0; i < 46; i++) { const cx = rnd()*W, cy = 120 + rnd()*(H - 420), r = 9 + rnd()*7, len = 90 + rnd()*260; // drops that have run
    for (let s = 0; s < len; s += 3) stamp(cx + Math.sin(s*.035 + i)*3, cy + s, 2.4 + rnd()*1.2, 4, 2.2); stamp(cx + Math.sin(len*.035 + i)*3, cy + len + r*.8, r, r*1.35, r); }
  const n = document.createElement('canvas'); n.width = W; n.height = H; const nx = n.getContext('2d'), nd = nx.createImageData(W, H);
  const rc = document.createElement('canvas'); rc.width = W; rc.height = H; const rx2 = rc.getContext('2d'), rd = rx2.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y*W + x, l = hgt[y*W + (x + W - 1) % W], r = hgt[y*W + (x + 1) % W], u = hgt[Math.max(0, y - 1)*W + x], d = hgt[Math.min(H - 1, y + 1)*W + x];
    let vx = -(r - l)*.55, vy = (d - u)*.55, vz = 1; const m = 1/Math.hypot(vx, vy, vz); vx *= m; vy *= m; vz *= m;
    const o = i*4; nd.data[o] = (vx*.5 + .5)*255; nd.data[o + 1] = (vy*.5 + .5)*255; nd.data[o + 2] = (vz*.5 + .5)*255; nd.data[o + 3] = 255;
    const rough = hgt[i] > .05 ? 14 : 92; rd.data[o] = rd.data[o + 1] = rd.data[o + 2] = rough; rd.data[o + 3] = 255;
  }
  nx.putImageData(nd, 0, 0); rx2.putImageData(rd, 0, 0);
  const nt = new THREE.CanvasTexture(n), rt = new THREE.CanvasTexture(rc);
  for (const t of [nt, rt]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; }
  return { normal:nt, rough:rt };
}


/* ---------- the can, turned on a lathe. The sleeve can refill itself with a second label from the bottom up. ---------- */
const alu = new THREE.MeshPhysicalMaterial({ color:0xd4d8dd, metalness:1, roughness:.2, envMapIntensity:1.25 });
const CAN = { yB:.05, yT:1.258, off:-.652, R:.265,
  base:[[0,.036],[.1,.033],[.16,.016],[.186,.002],[.196,0],[.21,.004],[.232,.022],[.248,.05]],
  sleeve:[[.248,.05],[.259,.082],[.265,.118],[.265,1.13],[.2625,1.158],[.253,1.193],[.238,1.227],[.2265,1.258]],
  top:[[.2265,1.258],[.2255,1.27],[.2315,1.279],[.2365,1.288],[.2355,1.299],[.2285,1.305],[.2205,1.302],[.214,1.292],[.207,1.276],[.198,1.268],[.12,1.2675],[0,1.2675]] };
function latheGeo(pts, seg, v0, v1){
  const g = new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg);
  if (v0 !== undefined) { const pos = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < pos.count; i++) uv.setY(i, (pos.getY(i) - v0)/(v1 - v0)); uv.needsUpdate = true; }
  return g;
}
// one set of can shapes per level of detail, shared by every can that uses it (128 sides up close, 40 on the machine's shelves)
const GEO = {}, canGeo = seg => GEO[seg] ||= { base:latheGeo(CAN.base, seg), sleeve:latheGeo(CAN.sleeve, seg, CAN.yB, CAN.yT), top:latheGeo(CAN.top, seg) };
function sleeveMaterial(label, drops){
  const m = new THREE.MeshPhysicalMaterial({ map:label, metalness:.62, roughness:1, roughnessMap:drops.rough, normalMap:drops.normal, normalScale:new THREE.Vector2(1.5, 1.5), clearcoat:.5, clearcoatRoughness:.22, envMapIntensity:1.25 });
  const u = m.userData.u = { map2:{ value:label }, uWipe:{ value:0 }, uTime:{ value:0 }, uGlow:{ value:new THREE.Color('#ffffff') } };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = 'uniform sampler2D map2; uniform float uWipe; uniform float uTime; uniform vec3 uGlow;\n' + sh.fragmentShader
      .replace('#include <map_fragment>', `
        float wv = vMapUv.y + 0.010*sin(vMapUv.x*50.0 + uTime*4.0) + 0.006*sin(vMapUv.x*23.0 - uTime*2.7);
        float wl = mix(-0.03, 1.03, uWipe);
        diffuseColor *= mix(texture2D(map2, vMapUv), texture2D(map, vMapUv), smoothstep(wl - 0.004, wl + 0.004, wv));`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += uGlow * (1.0 - smoothstep(0.0, 0.03, abs(wv - wl))) * step(0.002, uWipe) * step(uWipe, 0.998) * 2.6;`);
  };
  return m;
}
let tabGeo, rivetGeo;
function buildCan(label, drops, full){
  const can = new THREE.Group(), body = sleeveMaterial(label, drops), G = canGeo(128), off = CAN.off, b = .058;
  if (!tabGeo) {
    const a = .034, s = new THREE.Shape(); s.moveTo(-a, -(b - a)); s.lineTo(-a, b - a); s.absarc(0, b - a, a, PI, 0, true); s.lineTo(a, -(b - a)); s.absarc(0, -(b - a), a, 0, PI, true);
    const hole = new THREE.Path(); hole.absarc(0, .022, .017, 0, PI*2, false); s.holes.push(hole);
    tabGeo = new THREE.ExtrudeGeometry(s, { depth:.005, bevelEnabled:true, bevelSize:.002, bevelThickness:.002, bevelSegments:2, curveSegments:24 });
    tabGeo.translate(0, b, 0); // hinge at the rivet end
    rivetGeo = new THREE.CylinderGeometry(.013, .015, .009, 24);
  }
  const base = new THREE.Mesh(G.base, alu), sleeve = new THREE.Mesh(G.sleeve, body), top = new THREE.Group(); top.add(new THREE.Mesh(G.top, alu));
  const tab = new THREE.Mesh(tabGeo, alu); tab.rotation.x = -PI/2; tab.position.set(0, 1.273, .028 + b); top.add(tab);
  const rivet = new THREE.Mesh(rivetGeo, alu); rivet.position.set(0, 1.277, .058); top.add(rivet);
  for (const p of [base, sleeve, top]) { p.position.y = off; can.add(p); }
  can.userData = { body, base, sleeve, top, tab, off };
  if (full) { // the drink itself, bubbles in it, and the fizz when the tab pops
    const liq = new THREE.Mesh(new THREE.CylinderGeometry(.236, .236, 1.06, 64), new THREE.MeshPhysicalMaterial({ color:0xffffff, roughness:.06, metalness:0, transparent:true, opacity:.62, emissive:0xffffff, emissiveIntensity:.3, clearcoat:1, depthWrite:false }));
    liq.position.y = .624 + off; liq.visible = false; liq.renderOrder = 1; can.add(liq);
    const bub = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color:0xffffff, transparent:true, opacity:.7 }), 60); bub.frustumCulled = false; bub.renderOrder = 2; liq.add(bub);
    const fizz = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color:0xffffff, transparent:true, opacity:.9, blending:THREE.AdditiveBlending, depthWrite:false }), 150); fizz.frustumCulled = false; fizz.position.y = 1.29 + off; fizz.visible = false; can.add(fizz);
    Object.assign(can.userData, { liq, bub, fizz });
  }
  return can;
}

/* ---------- the filling line: bare cans ride a belt through four stations and get printed and chilled ---------- */
const GX = [-3.2, -1.6, 0, 1.6], NL = 10, SPAN = 11, FLC = FL.map(f => new THREE.Color(f.hi));
function buildLine(drops){
  const g = new THREE.Group(), dark = new THREE.MeshBasicMaterial({ color:0x0a0b0d });
  const bc = document.createElement('canvas'); bc.width = 256; bc.height = 128; const bx = bc.getContext('2d'); bx.fillStyle = '#0c0d0f'; bx.fillRect(0, 0, 256, 128); bx.strokeStyle = '#2b2e35'; bx.lineWidth = 10;
  for (let i = -1; i < 3; i++) { bx.beginPath(); bx.moveTo(i*128 + 20, 128); bx.lineTo(i*128 + 84, 64); bx.lineTo(i*128 + 20, 0); bx.stroke(); }
  const bt = new THREE.CanvasTexture(bc); bt.wrapS = bt.wrapT = THREE.RepeatWrapping; bt.repeat.set(20, 1); bt.colorSpace = THREE.SRGBColorSpace;
  const belt = new THREE.Mesh(new THREE.BoxGeometry(18, .08, .96), [dark, dark, new THREE.MeshBasicMaterial({ map:bt, color:0xb8b8b8 }), dark, dark, dark]); belt.position.y = -.04; g.add(belt);
  for (const z of [-.54, .54]) { const r = new THREE.Mesh(new THREE.BoxGeometry(18, .07, .05), alu); r.position.set(0, .06, z); g.add(r); }
  const bars = [];
  for (const x of GX) {
    for (const z of [-.66, .66]) { const p = new THREE.Mesh(new THREE.BoxGeometry(.07, 1.5, .07), alu); p.position.set(x, .75, z); g.add(p); }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(.1, .1, 1.42), alu); beam.position.set(x, 1.5, 0); g.add(beam);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(.05, .04, 1.1), new THREE.MeshBasicMaterial({ color:0x222222 })); bar.position.set(x, 1.43, 0); g.add(bar); bars.push(bar);
  }
  const c2 = document.createElement('canvas'); c2.width = c2.height = 256; const x2 = c2.getContext('2d'), gr = x2.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#cfd4da'); gr.addColorStop(.5, '#aeb4bc'); gr.addColorStop(1, '#8e949c'); x2.fillStyle = gr; x2.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 220; i++) { x2.fillStyle = i % 2 ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.07)'; x2.fillRect(0, (i*37) % 256, 256, 1); }
  const blank = new THREE.CanvasTexture(c2); blank.colorSpace = THREE.SRGBColorSpace; blank.wrapS = THREE.RepeatWrapping;
  const cans = []; for (let i = 0; i < NL; i++) { const c = buildCan(blank, drops); c.scale.setScalar(.62); c.userData.f = i % 3; g.add(c); cans.push(c); }
  g.userData = { bt, bars, cans }; g.visible = false; return g;
}

/* ---------- fruit: real scans. Mesh numbers come from a .json, textures from .webp ---------- */
const texL = new THREE.TextureLoader(), fruitCache = {};
const b64 = (s, T) => { const bin = atob(s), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return new T(u8.buffer); };
function fruitModel(id){
  return fruitCache[id] ||= (async () => {
    const [j, map, nor, rough] = await Promise.all([fetch(`assets/${id}.json`).then(r => r.json()), texL.loadAsync(`assets/${id}_diff.webp`), texL.loadAsync(`assets/${id}_nor.webp`), texL.loadAsync(`assets/${id}_rough.webp`)]);
    for (const t of [map, nor, rough]) { t.flipY = false; t.anisotropy = 4; } map.colorSpace = THREE.SRGBColorSpace;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(b64(j.pos, Float32Array), 3)); g.setAttribute('normal', new THREE.BufferAttribute(b64(j.nor, Float32Array), 3)); g.setAttribute('uv', new THREE.BufferAttribute(b64(j.uv, Float32Array), 2));
    g.setIndex(new THREE.BufferAttribute(b64(j.idx, j.idx32 ? Uint32Array : Uint16Array), 1));
    g.computeBoundingBox(); const size = g.boundingBox.getSize(new THREE.Vector3()), ctr = g.boundingBox.getCenter(new THREE.Vector3()); g.translate(-ctr.x, -ctr.y, -ctr.z);
    const holder = new THREE.Group(); holder.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map, normalMap:nor, roughnessMap:rough, roughness:1, metalness:0, envMapIntensity:1.05 })));
    holder.userData.unit = 1/Math.max(size.x, size.y, size.z); tick(); return holder;
  })();
}

/* ---------- the vending machine: the outside of the site ----------
   Units are the machine's own: 2 wide, 3.7 tall, 1.3 deep, standing on y = 0 with its front at z = +.65.
   Window with three shelves on the left, controls on the right, delivery hatch under the window. */
const VM = { D:1.3, hx:-.21, hy:.52, hw:1.06, hh:.44, shelfY:[2.62, 1.84, 1.06], colX:[-.76, -.485, -.21, .065, .34], rowZ:[.18, -.1, -.38], cs:.5, pickCol:[1, 2, 3], tag:['MONTHLY RETAINER', 'FOR LIVE PRODUCTS', 'IN PRODUCTION'] };
let vmG, phG, flash;
function buildMachine(drops){
  const g = new THREE.Group(), body = new THREE.Group(), cav = new THREE.Group(), amb = new THREE.Group(); g.add(amb, body, cav);
  const shell = new THREE.MeshPhysicalMaterial({ color:0x0c0d10, metalness:.6, roughness:.3, clearcoat:.8, clearcoatRoughness:.18, envMapIntensity:1.15 });
  const inner = new THREE.MeshStandardMaterial({ color:0x0b0c0e, metalness:0, roughness:.95, envMapIntensity:.2 }), black = new THREE.MeshBasicMaterial({ color:0x020202 });
  const lit = (map, o) => new THREE.MeshBasicMaterial({ map, toneMapped:false, ...o }), ADD = { transparent:true, blending:THREE.AdditiveBlending, depthWrite:false };
  const box = (w, h, d, x, y, z, m, p = body) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); p.add(o); return o; };
  const plane = (w, h, x, y, z, m, p = body) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); o.position.set(x, y, z); p.add(o); return o; };
  const disc = (r, d, x, y, z, m, seg = 40) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d, seg), m); o.rotation.x = PI/2; o.position.set(x, y, z); body.add(o); return o; };
  const { hx, hy, hw, hh } = VM;
  // shell: back, sides, top, bottom, then the front as a frame around the window and the hatch
  box(2, 3.6, .06, 0, 1.9, -.62, shell); box(.06, 3.6, 1.3, -.97, 1.9, 0, shell); box(.06, 3.6, 1.3, .97, 1.9, 0, shell); box(2, .06, 1.3, 0, 3.67, 0, shell); box(2, .06, 1.3, 0, .13, 0, shell);
  box(2, .4, .06, 0, 3.5, .62, shell); box(.08, 2.34, .06, -.96, 2.13, .62, shell); box(.5, 2.34, .1, .75, 2.13, .63, shell); box(2, .22, .06, 0, .85, .62, shell);
  box(.26, hh, .06, -.87, hy, .62, shell); box(.68, hh, .06, .66, hy, .62, shell); box(2, .2, .06, 0, .2, .62, shell);
  for (const sx of [-.85, .85]) for (const sz of [-.5, .5]) { const f = new THREE.Mesh(new THREE.CylinderGeometry(.05, .06, .1, 16), alu); f.position.set(sx, .05, sz); body.add(f); }
  for (const sx of [-.992, .992]) box(.018, 3.56, .018, sx, 1.9, .652, alu); // bright edge trims
  box(.012, 3.44, 1.16, -.934, 1.9, 0, inner); box(.012, 3.44, 1.16, .934, 1.9, 0, inner); box(1.86, .012, 1.16, 0, 3.634, 0, inner); box(1.86, .012, 1.16, 0, .166, 0, inner); // matte lining inside, so the glossy shell does not mirror the studio from within
  // the lit cabinet behind the glass
  const [bc, bx] = cvs(128, 256), bgr = bx.createRadialGradient(64, 118, 8, 64, 118, 190); bgr.addColorStop(0, '#454c56'); bgr.addColorStop(.55, '#1b1f25'); bgr.addColorStop(1, '#0a0b0d'); bx.fillStyle = bgr; bx.fillRect(0, 0, 128, 256);
  const back = plane(1.9, 3.5, 0, 1.9, -.585, lit(ctex(bc)));
  const led = new THREE.MeshBasicMaterial({ color:0xffffff, toneMapped:false }); box(.022, 2.3, .022, -.9, 2.13, .56, led); box(.022, 2.3, .022, .48, 2.13, .56, led); box(1.36, .022, .022, -.21, 3.275, .56, led);
  const lips = [], strips = [];
  VM.shelfY.forEach(y => { box(1.44, .03, .92, -.21, y - .015, -.12, inner); const [c, x] = cvs(1136, 64), t = ctex(c); strips.push([c, x, t]); lips.push(plane(1.42, .08, -.21, y - .02, .345, lit(t))); });
  // the stock: three flavours, one shelf each, fifteen cans a shelf, drawn as instances
  const G = canGeo(40), sleeves = FL.map((f, k) => { const m = sleeveMaterial(labels[k], drops); m.normalScale.set(.7, .7); const im = new THREE.InstancedMesh(G.sleeve, m, 15); im.frustumCulled = false; body.add(im); return im; });
  const topM = alu.clone(), tops = new THREE.InstancedMesh(G.top, topM, 45); tops.frustumCulled = false; body.add(tops);
  const glass = plane(1.42, 2.34, -.21, 2.13, .64, new THREE.MeshStandardMaterial({ color:0xffffff, metalness:1, roughness:.05, envMapIntensity:.6, opacity:.28, ...ADD }));
  for (const [w, h, x, y] of [[1.46, .022, -.21, 3.311], [1.46, .022, -.21, .949], [.022, 2.384, -.931, 2.13]]) box(w, h, .02, x, y, .655, alu);
  const [gc, gx] = cvs(256, 420); for (const [x0, wd, al] of [[20, 70, .5], [118, 26, .32], [176, 120, .2]]) { const gg = gx.createLinearGradient(x0, 0, x0 + wd, 0); gg.addColorStop(0, 'rgba(255,255,255,0)'); gg.addColorStop(.5, `rgba(255,255,255,${al})`); gg.addColorStop(1, 'rgba(255,255,255,0)'); gx.fillStyle = gg; gx.save(); gx.transform(1, 0, -.5, 1, 150, 0); gx.fillRect(x0, 0, wd, 420); gx.restore(); }
  plane(1.42, 2.34, -.21, 2.13, .642, lit(ctex(gc), { ...ADD, opacity:.16 })); // streaks of light across the glass
  // sign on the crown, and the instruction above the hatch
  const [sc, sx] = cvs(1024, 280), st = ctex(sc), sign = plane(2.1, .574, 0, 3.5, .66, lit(st, ADD));
  const [hc, hx2] = cvs(1020, 130); hx2.font = 'italic 800 56px "Barlow Condensed"'; hx2.textAlign = 'center'; hx2.textBaseline = 'middle'; hx2.shadowColor = '#ffffff'; hx2.shadowBlur = 20; hx2.fillStyle = '#ffffff'; hx2.fillText('SCROLL TO GO INSIDE', 510, 68);
  for (const tx of [150, 870]) { hx2.beginPath(); hx2.moveTo(tx - 22, 48); hx2.lineTo(tx + 22, 48); hx2.lineTo(tx, 88); hx2.closePath(); hx2.fill(); }
  const hint = plane(1.02, .13, hx, .85, .656, lit(ctex(hc), ADD));
  // the delivery hatch: a lit box behind a smoked flap that swings in. This is the way inside.
  const lining = new THREE.Mesh(new THREE.BoxGeometry(hw, hh, .47), new THREE.MeshStandardMaterial({ color:0x1b1e23, metalness:.1, roughness:.85, envMapIntensity:.25, side:THREE.BackSide, transparent:true })); lining.position.set(hx, hy, .385); cav.add(lining);
  const hled = box(.92, .014, .02, hx, hy + hh/2 - .012, .56, new THREE.MeshBasicMaterial({ color:0xffffff, toneMapped:false, transparent:true }), cav);
  const [fc, fx] = cvs(512, 212), fgr = fx.createLinearGradient(0, 0, 0, 212); fgr.addColorStop(0, '#3a3f48'); fgr.addColorStop(.1, '#16181c'); fgr.addColorStop(1, '#0b0c0e'); fx.fillStyle = fgr; fx.fillRect(0, 0, 512, 212);
  fx.fillStyle = 'rgba(255,255,255,.55)'; fx.font = '700 38px "Barlow Condensed"'; fx.textAlign = 'center'; fx.textBaseline = 'middle'; fx.fillText('P U S H', 256, 110); fx.fillRect(196, 140, 120, 3);
  const flapM = new THREE.MeshStandardMaterial({ map:ctex(fc), metalness:.3, roughness:.16, transparent:true, opacity:.6, side:THREE.DoubleSide, depthWrite:false });
  const flap = new THREE.Group(), fg = new THREE.PlaneGeometry(hw - .02, hh - .012); fg.translate(0, -(hh - .012)/2, 0); flap.add(new THREE.Mesh(fg, flapM)); flap.position.set(hx, hy + hh/2 - .004, .605); cav.add(flap);
  for (const [w, h, x, y] of [[hw + .05, .02, hx, hy + hh/2 + .01], [hw + .05, .02, hx, hy - hh/2 - .01], [.02, hh + .04, hx - hw/2 - .01, hy], [.02, hh + .04, hx + hw/2 + .01, hy]]) box(w, h, .02, x, y, .655, alu);
  const light = new THREE.PointLight(0xffffff, 0, 2, 2); // lives in the scene, not in the machine, so hiding the machine never changes the number of lights
  // controls: display, three flavour buttons, keypad, a slot for briefs, card reader, lock
  const [dc, dx] = cvs(256, 192), dt = ctex(dc); box(.44, .36, .02, .75, 3.05, .69, inner); plane(.4, .3, .75, 3.05, .7015, lit(dt));
  const btns = FL.map((f, k) => { const y = 2.66 - k*.24; disc(.092, .03, .62, y, .692, alu); const b = disc(.074, .05, .62, y, .705, new THREE.MeshBasicMaterial({ color:f.mid, toneMapped:false })); b.userData.k = k;
    const [c, x] = cvs(256, 112), w = f.name.split(' '); x.font = 'italic 800 48px "Barlow Condensed"'; x.textBaseline = 'middle'; x.fillStyle = '#f4f6ee'; x.fillText(w[0], 4, 32); x.fillStyle = f.hi; x.fillText(w[1], 4, 82);
    plane(.23, .1, .845, y, .6815, lit(ctex(c), { transparent:true })); return b; });
  const [kc, kx2] = cvs(220, 300); kx2.fillStyle = '#0a0b0d'; kx2.fillRect(0, 0, 220, 300); kx2.font = '700 30px "Barlow Condensed"'; kx2.textAlign = 'center'; kx2.textBaseline = 'middle';
  '123456789*0#'.split('').forEach((ch, i) => { const cx = 40 + (i % 3)*70, cy = 42 + Math.floor(i/3)*72; kx2.fillStyle = '#1d2026'; kx2.beginPath(); kx2.roundRect(cx - 28, cy - 28, 56, 56, 10); kx2.fill(); kx2.fillStyle = '#aeb4bc'; kx2.fillText(ch, cx, cy + 2); });
  plane(.22, .3, .75, 1.85, .6815, lit(ctex(kc)));
  const [lc, lx] = cvs(340, 60); lx.font = '700 30px "Barlow Condensed"'; lx.textAlign = 'center'; lx.textBaseline = 'middle'; lx.fillStyle = 'rgba(244,246,238,.75)'; lx.fillText('INSERT BRIEF HERE', 170, 32);
  plane(.34, .06, .75, 1.6, .6815, lit(ctex(lc), { transparent:true })); box(.26, .05, .01, .75, 1.53, .684, alu); box(.2, .014, .012, .75, 1.53, .687, black);
  box(.2, .14, .05, .75, 1.3, .705, inner); box(.14, .01, .004, .75, 1.275, .7315, black); box(.03, .012, .004, .75, 1.345, .7315, new THREE.MeshBasicMaterial({ color:0x39d98a, toneMapped:false }));
  disc(.022, .014, .9, 1.06, .687, alu, 20);
  const [qc, qx] = cvs(180, 120); qx.fillStyle = '#f4f6ee'; qx.fillRect(0, 0, 180, 120); qx.fillStyle = '#0a0a0a'; qx.font = 'italic 800 34px "Barlow Condensed"'; qx.textBaseline = 'middle'; qx.fillText('BRIEF', 14, 26); qx.fillRect(14, 46, 152, 4);
  qx.fillStyle = '#8b9096'; for (let i = 0; i < 4; i++) qx.fillRect(14, 62 + i*13, i === 3 ? 90 : 152, 5);
  const brief = plane(.17, .113, .75, 1.8, .74, lit(ctex(qc), { side:THREE.DoubleSide })); brief.visible = false; // the brief the visitor "inserts": it goes in the slot, a can comes out
  // maker's plate and vents
  const [pc, px] = cvs(560, 300), pg = px.createLinearGradient(0, 0, 0, 300); pg.addColorStop(0, '#cfd4da'); pg.addColorStop(1, '#8f959d'); px.fillStyle = pg; px.fillRect(0, 0, 560, 300);
  for (let i = 0; i < 150; i++) { px.fillStyle = i % 2 ? 'rgba(255,255,255,.08)' : 'rgba(0,0,0,.08)'; px.fillRect(0, (i*37) % 300, 560, 1); }
  px.strokeStyle = px.fillStyle = '#14161a'; px.lineWidth = 6; px.lineCap = 'round'; px.beginPath(); px.arc(74, 86, 26, PI, 0); px.stroke(); px.beginPath(); px.moveTo(34, 86); px.lineTo(114, 86); px.stroke();
  px.textBaseline = 'middle'; px.font = 'italic 800 50px "Barlow Condensed"'; px.fillText('THE BEYOND HORIZON', 136, 74); px.font = '700 27px "Barlow Condensed"';
  ['SOFTWARE STUDIO · AJMER, RAJASTHAN', 'MODEL TBH-01 · CONTAINS NO SLIDE DECKS', 'GO · NEXT.JS · FLUTTER · POSTGRESQL'].forEach((s, i) => px.fillText(s, 36, 150 + i*44));
  for (const [cx, cy] of [[18, 18], [542, 18], [18, 282], [542, 282]]) { px.beginPath(); px.arc(cx, cy, 6, 0, 6.2832); px.fill(); }
  plane(.56, .3, .66, hy, .6515, new THREE.MeshStandardMaterial({ map:ctex(pc), metalness:.85, roughness:.42 }));
  const [vc, vx] = cvs(512, 64); vx.fillStyle = '#0b0c0e'; vx.fillRect(0, 0, 512, 64); for (let i = 0; i < 5; i++) { vx.fillStyle = '#020202'; vx.fillRect(0, 6 + i*12, 512, 6); vx.fillStyle = '#23262c'; vx.fillRect(0, 12 + i*12, 512, 1.5); }
  plane(1.86, .13, 0, .2, .6515, lit(ctex(vc)));
  // painted side panels
  const [dc2, dx2] = cvs(512, 1536), sideT = ctex(dc2), sideM = new THREE.MeshStandardMaterial({ map:sideT, metalness:0, roughness:.9, envMapIntensity:.3 }); // matte paint: a glossy side panel mirrors the studio lamps and goes white
  for (const sg of [1, -1]) plane(1.18, 3.54, sg*1.0015, 1.9, 0, sideM).rotation.y = sg*PI/2;
  // the light the machine throws on the wall behind it and on the floor
  const [rc, rx] = cvs(256, 256), rg = rx.createRadialGradient(128, 128, 0, 128, 128, 128); rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(.35, 'rgba(255,255,255,.36)'); rg.addColorStop(1, 'rgba(255,255,255,0)'); rx.fillStyle = rg; rx.fillRect(0, 0, 256, 256); VM.rad = ctex(rc);
  const halo = plane(8, 7, 0, 1.95, -1.1, lit(VM.rad, { ...ADD, opacity:.34 }), amb), pool = plane(9, 6.4, 0, .004, .9, lit(VM.rad, { ...ADD, opacity:.5 }), amb); pool.rotation.x = -PI/2; halo.renderOrder = pool.renderOrder = -1;
  g.userData = { body, cav, amb, back, led, lips, strips, sleeves, tops, topM, glass, sideM, brief, sign, signC:[sc, sx, st], hint, lining, hled, flap, flapM, light, disp:[dc, dx, dt], btns, side:[dc2, dx2, sideT], halo, pool };
  return g;
}
const DUM = new THREE.Object3D();
function vmSlot(k, r, c, show){ // put a can on its shelf, or take it off
  const D = vmG.userData; DUM.position.set(VM.colX[c], VM.shelfY[k] - .02, VM.rowZ[r]); DUM.rotation.set(0, PI + (seedf(k*31 + r*7 + c)*2 - 1)*.35, 0); DUM.scale.setScalar(show ? VM.cs : 0); DUM.updateMatrix();
  D.sleeves[k].setMatrixAt(r*5 + c, DUM.matrix); D.tops.setMatrixAt(k*15 + r*5 + c, DUM.matrix); D.sleeves[k].instanceMatrix.needsUpdate = D.tops.instanceMatrix.needsUpdate = true;
}
function paintSign(D, text){
  const [c, x, t] = D.signC, W = c.width, H = c.height; x.clearRect(0, 0, W, H); x.save(); x.translate(W/2, H/2 + 8); x.transform(1, 0, -.14, 1, 0, 0);
  x.font = '400 150px Anton'; x.textAlign = 'center'; x.textBaseline = 'middle'; const k = Math.min(1, (W - 200)/x.measureText(text).width); x.scale(k, k);
  x.shadowColor = '#ffffff'; x.shadowBlur = 48; x.fillStyle = 'rgba(255,255,255,.6)'; x.fillText(text, 0, 0); x.shadowBlur = 12; x.fillStyle = '#ffffff'; x.fillText(text, 0, 0); x.restore(); t.needsUpdate = true;
}
function paintStrips(D, custom){ // the price rail on each shelf names the service that flavour stands for
  D.strips.forEach(([c, x, t], j) => { const p = custom ? COLS[CF.col] : FL[j]; x.fillStyle = p.mid; x.fillRect(0, 0, 1136, 64); x.fillStyle = p.ink; x.textBaseline = 'middle'; x.font = 'italic 800 40px "Barlow Condensed"';
    const right = custom ? '$' + price().unit.toFixed(2) + ' A CAN' : VM.tag[j], left = custom ? `${'ABC'[j]}   ${CF.name}   ·   MADE TO ORDER   ·   ${CF.size} ML` : `${'ABC'[j]}   ${FL[j].name}   ·   ${FL[j].svc.toUpperCase()}`;
    x.textAlign = 'right'; x.fillText(right, 1114, 35); const room = 1114 - x.measureText(right).width - 62, k = Math.min(1, room/x.measureText(left).width);
    x.textAlign = 'left'; x.save(); x.translate(22, 35); x.scale(k, 1); x.fillText(left, 0, 0); x.restore(); t.needsUpdate = true; });
}
function paintSide(D, word){ // drawn in greys; the material tints it with whatever colour the machine is lit in
  const [c, x, t] = D.side, W = 512, H = 1536; x.fillStyle = '#0d0e10'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#ffffff'; x.globalAlpha = .32; for (let yy = 0, r = 0; yy < H; yy += 26, r++) for (let xx = 0; xx < W + 26; xx += 26) { x.beginPath(); x.arc(xx + (r % 2)*13, yy, .4 + 9*Math.pow(yy/H, 2.4), 0, 6.2832); x.fill(); } x.globalAlpha = 1;
  x.save(); x.translate(W/2 + 14, H*.5); x.rotate(-PI/2); x.transform(1, 0, -.14, 1, 0, 0); x.font = '400 400px Anton'; x.textAlign = 'center'; x.textBaseline = 'middle'; const k = Math.min(1, (H*.74)/x.measureText(word).width); x.scale(k, k);
  const wg = x.createLinearGradient(0, -200, 0, 200); wg.addColorStop(0, '#ffffff'); wg.addColorStop(1, '#b9b9b9'); x.fillStyle = wg; x.fillText(word, 0, 16); x.restore();
  x.fillStyle = '#ffffff'; bolt(x, 120, 170, .9, .2); x.fill(); bolt(x, 400, 1390, .7, .2); x.fill();
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = 'italic 800 40px "Barlow Condensed"'; x.fillText('THE BEYOND HORIZON', W/2, H - 70);
  x.fillRect(0, 0, W, 10); x.fillRect(0, H - 10, W, 10); t.needsUpdate = true;
}
function paintDisplay(D, l1, l2, col){
  const [c, x, t] = D.disp; x.fillStyle = '#04070a'; x.fillRect(0, 0, 256, 192);
  if (l1) { const fit = (s, y, font) => { x.font = font; const k = Math.min(1, 228/x.measureText(s).width); x.save(); x.translate(14, y); x.scale(k, k); x.fillText(s, 0, 0); x.restore(); };
    x.fillStyle = col; x.textAlign = 'left'; x.textBaseline = 'middle'; fit('THE BEYOND HORIZON', 24, '700 19px "Barlow Condensed"'); x.fillRect(14, 40, 228, 2); fit(l1, 92, 'italic 800 46px "Barlow Condensed"');
    x.fillStyle = '#f4f6ee'; fit(l2, 148, '700 22px "Barlow Condensed"'); x.fillStyle = 'rgba(0,0,0,.28)'; for (let y = 0; y < 192; y += 4) x.fillRect(0, y, 256, 1.5); }
  t.needsUpdate = true;
}
// what the machine is stocked with: TBH's three flavours, or (after the configurator) the visitor's own can, name and colour
function vmSkin(custom){
  const D = vmG.userData; S.skin = custom ? 'c' : 't'; S.skinDirty = false;
  D.sleeves.forEach((im, k) => { im.material.map = custom ? S.ctex : labels[k]; });
  paintSign(D, custom ? CF.name : 'TBH ENERGY'); paintStrips(D, custom); paintSide(D, custom ? CF.name : 'TBH');
}
function endTween(){ if (!S.tween) return; const i = S.tween.to; S.order = [i, ...[0, 1, 2].filter(v => v !== i)]; S.tween = null; fillCards();
  if (S.pick && S.pick.k !== i) { vmSlot(S.pick.k, 0, S.pick.col, true); S.pick = { k:i, col:VM.pickCol[i], t0:-1e9, tb:-1e9 }; vmSlot(i, 0, S.pick.col, false); $$('.pk').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.f === i))); } // flavour changed inside: the machine's empty slot follows
}
// the visitor picks a flavour: that can leaves its shelf, and it is the can the rest of the site is about
function vmPick(k, instant){
  const now = performance.now(); instant = instant || S.fast || reduced;
  if (S.pick) vmSlot(S.pick.k, 0, S.pick.col, true);
  S.pick = { k, col:VM.pickCol[k], t0:instant ? -1e9 : now + 420, tb:instant ? -1e9 : now }; vmSlot(k, 0, S.pick.col, false); S.press = { k, t0:now };
  endTween(); if (k !== S.order[0]) { S.tween = { from:S.order[0], to:k, t0:instant ? -1e9 : now, inst:true }; $('#flName').textContent = FL[k].name; $('#flSub').textContent = FL[k].svc; }
  $$('.pk').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.f === k)));
  if (!instant) { sfx('whoosh'); setTimeout(() => sfx('pop'), 1350); }
}
// where the picked can is, in the machine's own space: it slides off its shelf, falls behind the glass and lands on its side in the tray, name facing out
const QA = new THREE.Quaternion(), QB = new THREE.Quaternion(), QC = new THREE.Quaternion(), YA = new THREE.Vector3(0, 1, 0), ZA = new THREE.Vector3(0, 0, 1);
function dropPose(now, p, qo){
  const pk = S.pick, tt = S.dropFix ?? (pk ? clamp((now - pk.t0)/1250) : 1), k = pk ? pk.k : 0, c = pk ? pk.col : 2;
  const a = ease(tt/.22), b = clamp((tt - .22)/.5), e = clamp((tt - .72)/.28);
  const y0 = VM.shelfY[k] - .02 + .652*VM.cs, yT = VM.hy - VM.hh/2 + CAN.R*VM.cs + .004, bounce = e > 0 && e < 1 ? Math.abs(Math.sin(e*PI*2))*.05*(1 - e) : 0;
  p.set(lerp(VM.colX[c], VM.hx, smooth(b)), lerp(y0, yT, b*b) + bounce, lerp(VM.rowZ[0], .47, a) - .07*smooth((b - .85)/.15)); // stays in the gap behind the glass until it is under the last shelf
  QA.setFromAxisAngle(YA, PI + (seedf(k*31 + c)*2 - 1)*.35 + b*2.2);
  QB.setFromAxisAngle(ZA, -PI/2); QC.setFromAxisAngle(YA, PI + (1 - e)*Math.sin(e*PI*2)*.3); QB.multiply(QC);
  qo.slerpQuaternions(QA, QB, ease(b*1.1));
  return tt;
}
const vmBase = () => S.mobile ? { x:-.03, y:-.7, s:.55, ry:-.16 } : { x:.9*S.kx, y:-.97, s:.51, ry:-.38 };
const phBase = () => S.mobile ? { x:0, y:-.5, s:.5, ry:-.14 } : { x:.95*S.kx, y:-.99, s:.535, ry:-.3 };

/* ---------- the phone the machine turns into at the end. Its screen is drawn in code and shows the visitor's own order. ---------- */
function rrect(w, h, r){ const s = new THREE.Shape(), x = -w/2, y = -h/2; s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -PI/2, 0, false); s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, PI/2, false); s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, PI/2, PI, false); s.lineTo(x, y + r); s.absarc(x + r, y + r, r, PI, PI*1.5, false); return s; }
function buildPhone(){
  const g = new THREE.Group(), W = 1.84, H = 3.7, sw = W - .12, sh = H - .12;
  const bg = new THREE.ExtrudeGeometry(rrect(W, H, .27), { depth:.07, bevelEnabled:true, bevelSize:.025, bevelThickness:.025, bevelSegments:4, curveSegments:28 }); bg.translate(0, H/2, -.035);
  g.add(new THREE.Mesh(bg, new THREE.MeshPhysicalMaterial({ color:0x1a1c21, metalness:1, roughness:.26, envMapIntensity:1.2 })));
  const sg = new THREE.ShapeGeometry(rrect(sw, sh, .215), 28), pos = sg.attributes.position, uv = sg.attributes.uv; for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i)/sw + .5, pos.getY(i)/sh + .5); sg.translate(0, H/2, .0612);
  const [c, x] = cvs(720, 1499), t = ctex(c), screen = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ map:t, toneMapped:false })); g.add(screen);
  const gl = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ color:0xffffff, metalness:1, roughness:.04, envMapIntensity:.5, opacity:.2, transparent:true, blending:THREE.AdditiveBlending, depthWrite:false })); gl.position.z = .001; g.add(gl);
  const isl = new THREE.Mesh(new THREE.ShapeGeometry(rrect(.44, .1, .05), 12), new THREE.MeshBasicMaterial({ color:0x000000 })); isl.position.set(0, H - .2, .0628); g.add(isl);
  const edge = new THREE.MeshPhysicalMaterial({ color:0x2a2d33, metalness:1, roughness:.3 }); for (const [x0, y0, h0] of [[W/2 + .03, 2.55, .36], [-W/2 - .03, 2.75, .2], [-W/2 - .03, 2.45, .2]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(.03, h0, .05), edge); b.position.set(x0, y0, 0); g.add(b); }
  g.userData = { c, x, t, screen }; g.visible = false; return g;
}
function paintPhone(stage){
  const d = phG.userData, x = d.x, W = 720, H = 1499, p = S.focus >= 0 ? FL[S.focus] : COLS[CF.col], pr = price(), ink = '#f4f6ee', mute = 'rgba(244,246,238,.62)', L = 44;
  const rr = (X, Y, w, h, r, fill, stroke) => { x.beginPath(); x.roundRect(X, Y, w, h, r); if (fill) { x.fillStyle = fill; x.fill(); } if (stroke) { x.strokeStyle = stroke; x.lineWidth = 2; x.stroke(); } };
  const tx = (s, X, Y, font, col, al = 'left', maxW = 0) => { x.font = font; x.fillStyle = col; x.textAlign = al; const k = maxW ? Math.min(1, maxW/x.measureText(s).width) : 1; x.save(); x.translate(X, Y); x.scale(k, k); x.fillText(s, 0, 0); x.restore(); };
  x.fillStyle = '#0a0b0e'; x.fillRect(0, 0, W, H); const gr = x.createRadialGradient(W/2, 240, 10, W/2, 240, 640); gr.addColorStop(0, p.bg0); gr.addColorStop(1, 'rgba(10,11,14,0)'); x.fillStyle = gr; x.fillRect(0, 0, W, 800);
  x.textBaseline = 'middle'; tx('11:07', 60, 64, '600 28px Barlow', ink);
  x.strokeStyle = ink; x.lineWidth = 2.5; x.strokeRect(W - 112, 52, 44, 22); x.fillStyle = ink; x.fillRect(W - 108, 56, 30, 14); x.fillRect(W - 65, 58, 4, 10); for (let i = 0; i < 4; i++) x.fillRect(W - 172 + i*11, 74 - (8 + i*5), 7, 8 + i*5);
  x.strokeStyle = p.hi; x.lineWidth = 5; x.lineCap = 'round'; x.beginPath(); x.arc(L + 24, 160, 18, PI, 0); x.stroke(); x.beginPath(); x.moveTo(L, 160); x.lineTo(L + 62, 160); x.stroke();
  tx('BUILT BY THE BEYOND HORIZON', L + 80, 152, '700 26px "Barlow Condensed"', mute);
  x.save(); x.translate(L, 262); x.transform(1, 0, -.14, 1, 0, 0); tx(CF.name, 0, 0, '400 116px Anton', p.hi, 'left', W - 2*L - 20); x.restore();
  x.fillStyle = '#39d98a'; x.beginPath(); x.arc(L + 9, 350, 8, 0, 6.2832); x.fill(); tx('ORDER SYSTEM  ·  LIVE', L + 30, 351, '700 26px "Barlow Condensed"', mute);
  // the order the visitor built in the configurator
  rr(30, 392, W - 60, 440, 28, '#14161b', 'rgba(244,246,238,.14)');
  x.save(); x.beginPath(); x.roundRect(54, 416, 150, 360, 20); x.clip(); if (S.ctex) x.drawImage(S.ctex.image, 704, 0, 640, 1536, 54, 416, 150, 360); x.restore();
  tx('NEW ORDER', 232, 440, '700 28px "Barlow Condensed"', p.hi); tx(orderId(), W - 54, 440, '700 24px "Barlow Condensed"', mute, 'right');
  const cell = (k, v, Y) => { tx(k, 232, Y, '700 21px "Barlow Condensed"', mute); tx(v, 232, Y + 36, 'italic 800 38px "Barlow Condensed"', ink, 'left', 430); };
  cell('CAN', `${CF.size} ML  ·  ${CF.cold ? 'ICE COLD' : 'DRY'}`, 496); cell('LOOK', `${COLS[CF.col].id.toUpperCase()}  ·  ${FRUITN[CF.fruit].toUpperCase()}`, 588); cell('QUANTITY', `${CF.qty.toLocaleString('en-US')} CANS  ·  $${pr.unit.toFixed(2)} EACH`, 680);
  tx('ORDER TOTAL  ·  SAMPLE PRICE', 54, 803, '700 21px "Barlow Condensed"', mute); x.save(); x.translate(W - 58, 798); x.transform(1, 0, -.14, 1, 0, 0); tx('$' + Math.round(pr.total).toLocaleString('en-US'), 0, 0, '400 52px Anton', p.hi, 'right'); x.restore();
  // nine stages, the same count as the factory system we run in production
  tx(stage < 9 ? `STAGE ${stage} OF 9` : 'ALL 9 STAGES DONE', L, 892, 'italic 800 40px "Barlow Condensed"', ink); tx(stage < 9 ? 'IN THE FACTORY' : 'SHIPPED', W - L, 894, '700 24px "Barlow Condensed"', stage < 9 ? mute : '#39d98a', 'right');
  for (let i = 0; i < 9; i++) rr(L + i*71, 926, 63, 16, 8, i < stage ? (i === stage - 1 ? p.hi : p.mid) : 'rgba(244,246,238,.13)');
  tx('WHAT WE PUT INSIDE', L, 1000, '700 24px "Barlow Condensed"', mute);
  FL.forEach((f, k) => { const Y = 1026 + k*104, on = S.focus === k; rr(30, Y, W - 60, 92, 22, on ? f.mid : 'rgba(244,246,238,.05)', on ? f.hi : 'rgba(244,246,238,.12)');
    x.fillStyle = on ? f.ink : f.mid; x.beginPath(); x.arc(72, Y + 46, 14, 0, 6.2832); x.fill();
    tx(f.svc.toUpperCase(), 108, Y + 33, 'italic 800 36px "Barlow Condensed"', on ? f.ink : ink, 'left', 556); tx(f.tags.join('  ·  ').toUpperCase(), 108, Y + 68, '700 22px "Barlow Condensed"', on ? f.ink : mute, 'left', 556); });
  rr(L, 1350, W - 2*L, 86, 43, p.mid); tx('TALK TO THE BEYOND HORIZON', W/2, 1395, '700 32px "Barlow Condensed"', p.ink, 'center');
  rr(W/2 - 120, 1464, 240, 8, 4, 'rgba(244,246,238,.5)'); d.t.needsUpdate = true;
}


/* ---------- scene ---------- */
const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(-2.2, 3, 4); scene.add(key);
const rimA = new THREE.SpotLight(0xffffff, 90, 20, .7, .8, 1.6); rimA.position.set(3.1, 1.3, -2.3); scene.add(rimA, rimA.target);
const rimB = new THREE.SpotLight(0xffffff, 70, 20, .7, .8, 1.6); rimB.position.set(-3.2, .4, -2.4); scene.add(rimB, rimB.target);
scene.add(new THREE.HemisphereLight(0xffffff, 0x0a0a0a, .28));
const pivot = new THREE.Group(); scene.add(pivot);
let can, lineG, bubbles, labels = [], fruits = [[], [], []];
const S = { order:[0, 1, 2], sm:0, tgt:0, t:0, px:0, py:0, cpx:0, cpy:0, userRot:0, userVel:0, drag:false, tween:null, focus:-1, mobile:false, kx:1, vh:1, ch:{}, list:[], col:'', word:'', dom:-1, pfz:0, pw:false, popT0:-1e9, introT0:1e15, auto:0, hold:0, mouse:false, ctex:null, ctw:null,
  pick:null, press:null, hov:-1, dv:0, late:false, skin:'', skinDirty:false, dk:'', phT0:0, phKey:'', amb:'', hint:'', fast:false };
const start = +(q.get('f') || 0); if (start === 1) S.order = [1, 2, 0]; if (start === 2) S.order = [2, 0, 1];

async function boot(){
  const fontsReady = Promise.all([document.fonts.load('400 100px Anton'), document.fonts.load('italic 800 60px "Barlow Condensed"'), document.fonts.load('700 30px "Barlow Condensed"'), document.fonts.load('500 27px Barlow'), document.fonts.load('600 28px Barlow')]).then(() => tick('Printing the labels'));
  const envReady = loadEnv('assets/env.png').then(e => { tick(); return e; });
  const ids = ['lime', 'lemon', 'ginger', 'pomegranate', 'lychee'].map(fruitModel);
  const [env] = await Promise.all([envReady, fontsReady]);
  scene.environment = env; scene.environmentRotation.y = 2.2;
  labels = FL.map(drawLabel); tick('Adding condensation');
  await new Promise(r => setTimeout(r, 20));
  const drops = makeDrops(); tick('Slicing fruit'); S.drops = drops;
  S.flat = new THREE.DataTexture(new Uint8Array([92, 92, 92, 255]), 1, 1); S.flat.needsUpdate = true; redrawCustom(false);
  can = buildCan(labels[S.order[0]], drops, true); pivot.add(can); pivot.visible = false;
  lineG = buildLine(drops); scene.add(lineG);
  vmG = buildMachine(drops); scene.add(vmG, vmG.userData.light); for (let k = 0; k < 3; k++) for (let r = 0; r < 3; r++) for (let c = 0; c < 5; c++) vmSlot(k, r, c, true);
  phG = buildPhone(); scene.add(phG);
  flash = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map:VM.rad, transparent:true, blending:THREE.AdditiveBlending, depthWrite:false, toneMapped:false })); flash.visible = false; flash.renderOrder = 5; scene.add(flash);
  tick('Stocking the machine');
  bubbles = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), new THREE.ShaderMaterial({ transparent:true, depthWrite:false, uniforms:{ uCol:{ value:new THREE.Color('#ffffff') } },
    vertexShader:`varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * mat3(instanceMatrix) * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader:`uniform vec3 uCol; varying vec3 vN; varying vec3 vV; void main(){ vec3 N = normalize(vN); float f = pow(1.0 - max(dot(N, normalize(vV)), 0.0), 2.4); float sp = pow(max(dot(N, normalize(vec3(-0.45, 0.7, 0.55))), 0.0), 60.0) + 0.35*pow(max(dot(N, normalize(vec3(0.5, -0.6, 0.6))), 0.0), 30.0); gl_FragColor = vec4(uCol*f*1.25 + vec3(sp), clamp(f*0.8 + sp, 0.0, 1.0)); }` }), 110); bubbles.frustumCulled = false; bubbles.renderOrder = 3; bubbles.visible = false; scene.add(bubbles);
  await Promise.all(ids);
  for (let k = 0; k < FL.length; k++) for (let i = 0; i < FL[k].fruit.length; i++) {
    const [id, size] = FL[k].fruit[i], o = (await fruitModel(id)).clone(true), s = SLOTS[i];
    o.userData = { unit:o.userData.unit, size:size*s[3], base:new THREE.Vector3(s[0], s[1], s[2]), ph:i*1.37 + k, ax:new THREE.Vector3(Math.sin(i*2.1 + k), Math.cos(i*1.3), Math.sin(i*.7)).normalize(), i };
    o.rotation.set(i*1.7 + k, i*2.3, i*.9); scene.add(o); fruits[k].push(o);
  }
  fillCards(); cfgUI(); resize(); addEventListener('resize', resize); new ResizeObserver(() => resize()).observe(document.body); buildDots();
  vmSkin(false); paintPhone(1); if (S.dropFix !== undefined) vmPick(+(q.get('pk') || 0), true);
  S.sm = S.tgt = scrollY/S.vh;
  pivot.visible = phG.visible = true; renderer.compile(scene, camera); phG.visible = false;
  requestAnimationFrame(loop);
  setTimeout(() => { $('#loader').classList.add('done'); document.body.classList.add('ready'); if (S.introT0 > 1e14) S.introT0 = reduced ? -1e9 : performance.now() + 350; }, 150);
}
/* ---------- configurator: the visitor's own can ---------- */
const pal = f => ({ hi:f.hi, mid:f.mid, lo:f.lo, ink:f.ink, glow:f.glow, bg0:f.bg0, bg1:f.bg1 });
const COLS = [
  { id:'Electric blue', hi:'#8fdcff', mid:'#1e9bff', lo:'#0a4fb0', ink:'#00101f', glow:'#3db4ff', bg0:'#0a3a6b', bg1:'#02070d' },
  { id:'Lime', ...pal(FL[0]) }, { id:'Crimson', ...pal(FL[1]) }, { id:'Pink', ...pal(FL[2]) },
  { id:'Orange', hi:'#ffc978', mid:'#ff8a00', lo:'#b34d00', ink:'#1a0b00', glow:'#ff9d2e', bg0:'#6b3407', bg1:'#0d0602' },
  { id:'Ice', hi:'#ffffff', mid:'#dbe3ec', lo:'#8794a5', ink:'#0b0d10', glow:'#dfeaff', bg0:'#2c3644', bg1:'#06080b' },
];
const CF = { name:'YOUR BRAND', col:0, fruit:0, size:250, cold:true, qty:5000 }, SIZE = { 250:1, 330:1.16, 500:1.4 }, FRUITN = ['Lime', 'Pomegranate', 'Lychee'];
if (q.get('cfg')) { try { Object.assign(CF, JSON.parse(q.get('cfg'))); } catch (e) { /* test hook only */ } }
function redrawCustom(animated){
  const tex = drawLabel({ ...COLS[CF.col], name:CF.name, sub:'Made to order' });
  if (S.ctex) { if (S.ctw) S.ctw.from.dispose(); if (animated) S.ctw = { from:S.ctex, to:tex, t0:performance.now() }; else { S.ctex.dispose(); S.ctw = null; } }
  S.ctex = tex; S.skinDirty = true;
}
function price(){ const base = .36 + ({ 250:0, 330:.05, 500:.12 })[CF.size] + (CF.col === 5 ? .02 : 0), disc = CF.qty >= 50000 ? .18 : CF.qty >= 25000 ? .12 : CF.qty >= 10000 ? .06 : 0, unit = base*(1 - disc); return { unit, total:unit*CF.qty, disc }; }
function cfgUI(){
  const p = price(); $('#cfgUnit').textContent = '$' + p.unit.toFixed(2); $('#cfgTotal').textContent = '$' + Math.round(p.total).toLocaleString('en-US'); $('#cfgQtyOut').textContent = CF.qty.toLocaleString('en-US') + ' cans';
  $('#cfgRule').textContent = p.disc ? `Sample price rule: volume discount of ${Math.round(p.disc*100)}% applied.` : 'Sample price rule: size, colour and volume change the price.';
  $$('#cfgCols button').forEach((b, i) => b.setAttribute('aria-pressed', String(i === CF.col)));
  $$('#cfgFruit button').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.v === CF.fruit))); $$('#cfgSize button').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.v === CF.size))); $$('#cfgFin button').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.v === '1') === CF.cold)));
}
const orderId = () => { let h = 0; for (const ch of spec()) h = (h*31 + ch.charCodeAt(0)) % 9000; return 'TBH-' + (h + 1000); };
const spec = () => { const p = price(); return `TBH can spec. Name: ${CF.name}. Colour: ${COLS[CF.col].id}. Fruit: ${FRUITN[CF.fruit]}. Size: ${CF.size} ml. Finish: ${CF.cold ? 'Ice cold' : 'Dry'}. Quantity: ${CF.qty.toLocaleString('en-US')}. Per can: $${p.unit.toFixed(2)}. Total: $${Math.round(p.total).toLocaleString('en-US')}. (Sample prices.)`; };

/* ---------- sound, made in code. It only starts after the visitor switches it on. ---------- */
const SND = { on:false, ctx:null, noise:null };
function sndInit(){
  if (!SND.ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false; SND.ctx = new AC(); const n = SND.ctx.sampleRate*2, b = SND.ctx.createBuffer(1, n, SND.ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random()*2 - 1; SND.noise = b; }
  if (SND.ctx.state === 'suspended') SND.ctx.resume().catch(() => {}); return true;
}
function sfx(kind){
  if (!SND.on || !SND.ctx) return;
  try {
    const c = SND.ctx, t = c.currentTime, src = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter(); src.buffer = SND.noise; src.loop = true; let end = .7;
    if (kind === 'fizz') { f.type = 'highpass'; f.frequency.value = 5200; g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.14, t + .03); g.gain.exponentialRampToValueAtTime(.0008, t + 1.5); end = 1.6; }
    else if (kind === 'pop') { f.type = 'bandpass'; f.frequency.value = 1900; f.Q.value = .8; g.gain.setValueAtTime(.45, t); g.gain.exponentialRampToValueAtTime(.0008, t + .09); end = .12;
      const o = c.createOscillator(), og = c.createGain(); o.frequency.setValueAtTime(230, t); o.frequency.exponentialRampToValueAtTime(70, t + .1); og.gain.setValueAtTime(.3, t); og.gain.exponentialRampToValueAtTime(.0008, t + .14); o.connect(og).connect(c.destination); o.start(t); o.stop(t + .16); }
    else { f.type = 'bandpass'; f.Q.value = .7; f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(2600, t + .45); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.16, t + .12); g.gain.exponentialRampToValueAtTime(.0008, t + .6); end = .65; }
    src.connect(f).connect(g).connect(c.destination); src.start(t, Math.random()); src.stop(t + end);
  } catch (e) { /* sound is optional */ }
}

/* ---------- scroll timeline ---------- */
function resize(){
  const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w/h; S.vh = h;
  S.mobile = w/h < .8; S.kx = clamp((w/h)/1.78, .6, 1.12);
  camera.position.z = S.mobile ? 6.6 : 4.9; camera.updateProjectionMatrix();
  S.list = $$('[data-ch]').map(el => { const s = el.offsetTop/h, e = Math.max(s + .001, (el.offsetTop + el.offsetHeight - h)/h); return { id:el.dataset.ch, name:el.dataset.name, el, s, e }; });
  S.ch = Object.fromEntries(S.list.map(c => [c.id, c])); S.max = Math.max(.001, (document.documentElement.scrollHeight - h)/h);
}
// one pose per chapter: where the can sits, how big, how it is turned, and what the fruit and the stage are doing
const POSE = {
  hero: p => ({ x:0, y:S.mobile ? .3 : 0, sc:S.mobile ? .95 : 1.24, ry:PI + p*.9, tz:-.17, tx:.06, idle:.3, spread:p*.3, clear:0, word:1 - p*.4, ex:0, fz:0, dim:0, ln:0, lp:0 }),
  cold: p => ({ x:S.mobile ? 0 : 1.0, y:S.mobile ? .55 : .02, sc:S.mobile ? 1.45 : 2.2, ry:PI + .8 - p*1.4, tz:-.1, tx:.04, idle:.05, spread:1, clear:1, word:0, ex:0, fz:0, dim:0, ln:0, lp:0 }),
  flv:  p => ({ x:0, y:S.mobile ? .32 : .04, sc:S.mobile ? .98 : 1.32, ry:PI + .1*Math.sin(p*9), tz:-.14, tx:.06, idle:.14, spread:0, clear:1, word:.9, ex:0, fz:0, dim:0, ln:0, lp:0 }),
  line: p => ({ x:0, y:0, sc:1.1, ry:PI, tz:-.1, tx:.05, idle:.05, spread:1, clear:1, word:0, ex:0, fz:0, dim:0, ln:1, lp:p }),
  ins:  p => { const E = ease((p - .16)/.34); return { x:S.mobile ? 0 : -.55, y:S.mobile ? lerp(.3, .28, E) : lerp(0, -.17, E), sc:S.mobile ? lerp(1.0, .6, E) : lerp(1.25, .72, E), ry:PI + .5 + p*1.1, tz:lerp(-.14, 0, E), tx:lerp(.06, .14, E), idle:.04, spread:1, clear:1, word:0, ex:E, fz:clamp((p - .02)/.3), dim:0, ln:0, lp:1 }; },
  facts: () => ({ x:S.mobile ? 0 : 1.25, y:S.mobile ? .2 : 0, sc:S.mobile ? 1.0 : 1.7, ry:PI - .6, tz:-.2, tx:.05, idle:.08, spread:1, clear:1, word:0, ex:0, fz:0, dim:S.mobile ? .72 : .22, ln:0, lp:1, bub:1 }),
  cfg:  () => ({ x:S.mobile ? 0 : .95, y:S.mobile ? .82 : 0, sc:S.mobile ? .82 : 1.28, ry:PI + .25, tz:-.08, tx:.05, idle:.1, spread:0, clear:1, word:0, ex:0, fz:0, dim:0, ln:0, lp:1, cz:1 }),
};
POSE.vm = () => POSE.hero(0); // outside, the can lies in the machine's tray; this is where it stands once we are in
POSE.out = () => POSE.cfg();  // and on the way back out it leaves from where the configurator had it
function poseAt(u){
  const L = S.list;
  for (let i = 0; i < L.length; i++) {
    const c = L[i];
    if (u <= c.e || i === L.length - 1) {
      if (u >= c.s || i === 0) return POSE[c.id](clamp((u - c.s)/(c.e - c.s)));
      const a = POSE[L[i - 1].id](1), b = POSE[c.id](0), g = smooth((u - L[i - 1].e)/(c.s - L[i - 1].e)), o = {};
      for (const k in { ...a, ...b }) o[k] = lerp(a[k] ?? 0, b[k] ?? 0, g); return o;
    }
  }
}

/* ---------- content that follows the flavour order ---------- */
function fillCards(){
  $$('.flv .card').forEach(c => { const f = FL[S.order[+c.dataset.fl]]; c.querySelector('h3').textContent = f.name; c.querySelector('.sub').textContent = f.sub; c.querySelector('.svc').textContent = f.title; c.querySelector('.lead').textContent = f.txt; });
  const f = FL[S.order[0]]; $('#flName').textContent = f.name; $('#flSub').textContent = f.svc;
  $$('.chip').forEach(c => c.setAttribute('aria-pressed', String(+c.dataset.f === S.order[0])));
}
function chooseFlavour(i){
  if (S.tween || i === S.order[0]) return;
  S.tween = { from:S.order[0], to:i, t0:performance.now() };
  $$('.chip').forEach(c => c.setAttribute('aria-pressed', String(+c.dataset.f === i))); $('#flName').textContent = FL[i].name; $('#flSub').textContent = FL[i].svc;
}

/* ---------- per-frame ---------- */
const V = new THREE.Vector3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), SC = new THREE.Vector3(), seedf = i => { const s = Math.sin(i*127.1 + 3.7)*43758.5453; return s - Math.floor(s); };
const HP = new THREE.Vector3(), HQ = new THREE.Quaternion(), HE = new THREE.Euler(), FV = new THREE.Vector3(), TP = new THREE.Vector3(), TQ = new THREE.Quaternion(), LP = new THREE.Vector3(), LQ = new THREE.Quaternion();
const WORD = $('#word'), DIM = $('#dim'), BG = $('#bg'), VML = $('#vmL'), LEDS = $('#leds');
let last = performance.now(), ema = 16, slow = 0, frames = 0;
function loop(now){
  const dt = Math.min(.05, (now - last)/1000); last = now; S.t += reduced ? 0 : dt;
  ema = lerp(ema, dt*1000, .05); if (ema > 34 && dpr > 1 && ++slow > 90) { dpr = Math.max(1, dpr - .25); renderer.setPixelRatio(dpr); renderer.setSize(innerWidth, innerHeight, false); slow = 0; }
  S.tgt = scrollY/S.vh; S.sm = reduced ? S.tgt : lerp(S.sm, S.tgt, 1 - Math.exp(-dt*7)); if (Math.abs(S.sm - S.tgt) < .0004) S.sm = S.tgt;
  update(S.sm, S.t, dt, now);
  renderer.render(scene, camera);
  if (++frames > 3) window.__ready = true;
  requestAnimationFrame(loop);
}
function update(u, t, dt, now){
  const P = poseAt(u), C = S.ch, o = S.order, m = S.mobile, kx = S.kx, cz = ease(P.cz ?? 0);
  // the journey. dv: 0 outside the machine, 1 inside it. mf: 0 machine, 1 phone (only at the very end).
  const late = u > C.flv.s, uA = lerp(C.vm.s, C.vm.e, .45), uD = lerp(C.out.s, C.out.e, .3);
  const dv = late ? 1 - clamp((u - C.cfg.e)/(uD - C.cfg.e)) : clamp((u - uA)/(C.hero.s - uA));
  const po = clamp((u - C.out.s)/(C.out.e - C.out.s)), mf = late ? ease((po - .44)/.3) : 0, fo = late ? ease((po - .62)/.18) : 0, kin = ease((dv - .6)/.4), wk = ease((dv - .55)/.45);
  S.dv = dv; S.late = late;
  if (dv < 1) { P.spread = Math.max(P.spread, 1 - ease((dv - .68)/.32)); P.word *= kin; } // fruit and the big word only exist inside
  if (!S.pick && u > lerp(C.vm.s, C.vm.e, .28)) vmPick(o[0], dv > .3); // nobody picked: the machine vends the first flavour itself
  // flavour timeline: two refills inside the flavour chapter
  const pf = clamp((u - C.flv.s)/(C.flv.e - C.flv.s)), E1 = ease((pf - .27)/.13), E2 = ease((pf - .6)/.14);
  let A = E1 < 1 ? o[0] : o[1], B = E1 < 1 ? o[1] : o[2], w = E1 < 1 ? E1 : E2, pres = [0, 0, 0], inst = false;
  pres[o[0]] = 1 - E1; pres[o[1]] = E1*(1 - E2); pres[o[2]] = E2;
  if (S.tween) { const k = ease((now - S.tween.t0)/800); A = S.tween.from; B = S.tween.to; w = k; inst = !!S.tween.inst; pres = [0, 0, 0]; pres[A] = 1 - k; pres[B] = k; if (k >= 1) endTween(); }
  if (cz > .001) { for (let k = 0; k < 3; k++) pres[k] *= 1 - cz; pres[CF.fruit] = Math.max(pres[CF.fruit], cz); }
  const dom = w > .5 ? B : A, fa = FL[A], fb = FL[B];
  // colours: the flavour's, then the visitor's own in the configurator, then the service picked at the end; darker while we are outside
  let glow = mixHex(fa.glow, fb.glow, w), hi = mixHex(fa.hi, fb.hi, w), bg0 = mixHex(fa.bg0, fb.bg0, w), bg1 = mixHex(fa.bg1, fb.bg1, w), mid = mixHex(fa.mid, fb.mid, w);
  if (cz > .001) { const c = COLS[CF.col]; glow = mixA(glow, hex(c.glow), cz); hi = mixA(hi, hex(c.hi), cz); bg0 = mixA(bg0, hex(c.bg0), cz); bg1 = mixA(bg1, hex(c.bg1), cz); mid = mixA(mid, hex(c.mid), cz); }
  if (S.focus >= 0 && fo > .01) { const f = FL[S.focus]; glow = mixA(glow, hex(f.glow), fo); hi = mixA(hi, hex(f.hi), fo); bg0 = mixA(bg0, hex(f.bg0), fo); bg1 = mixA(bg1, hex(f.bg1), fo); }
  if (wk < 1) { bg0 = mixA(mixA(bg0, [13, 15, 19], .82 - .34*mf), bg0, wk); bg1 = mixA([4, 4, 5], bg1, wk); }
  const col = glow.join() + bg0.join() + bg1.join();
  if (col !== S.col) { S.col = col; const rs = document.documentElement.style; rs.setProperty('--glow', css(glow)); rs.setProperty('--hi', css(hi)); rs.setProperty('--bg0', css(bg0)); rs.setProperty('--bg1', css(bg1)); rimA.color.setRGB(glow[0]/255, glow[1]/255, glow[2]/255, THREE.SRGBColorSpace); rimB.color.copy(rimA.color); }
  const rk = lerp(.07, 1, ease((dv - .5)/.4)); rimA.intensity = 90*rk; rimB.intensity = 70*rk; // the coloured rim lights belong to the inside; outside they would wash the machine out
  const amb = Math.max(wk, mf*.75).toFixed(2); if (amb !== S.amb) { S.amb = amb; BG.style.setProperty('--amb', amb); LEDS.style.opacity = (wk*.6).toFixed(2); }
  if (SND.on) { const z = dv > .22 && dv < .9; if (z !== S.zs) { S.zs = z; if (z) sfx('whoosh'); } }
  // main can: label, finish, size
  const U = can.userData, bu = U.body.userData.u;
  let mapA = labels[A], mapB = labels[B], wipe = inst ? 1 : w;
  if (cz > .001 && S.ctex) { mapA = labels[B]; mapB = S.ctex; wipe = cz;
    if (S.ctw) { const k = ease((now - S.ctw.t0)/650); if (cz > .98 && k < 1) { mapA = S.ctw.from; mapB = S.ctw.to; wipe = k; } else { S.ctw.from.dispose(); S.ctw = null; } } }
  if (U.body.map !== mapA) U.body.map = mapA;
  bu.map2.value = mapB; bu.uWipe.value = wipe; bu.uTime.value = t;
  const wet = !(cz > .5 && !CF.cold), nsc = lerp(U.body.normalScale.x, wet ? 1.5 : 0, .12), rm = wet ? S.drops.rough : S.flat; U.body.normalScale.set(nsc, nsc); if (U.body.roughnessMap !== rm) U.body.roughnessMap = rm;
  can.scale.y = lerp(can.scale.y, cz > .5 ? SIZE[CF.size] : 1, .12);
  if (cz > .5 && !S.drag && dv >= 1) { if (now < S.hold) { S.auto = lerp(S.auto, Math.round(S.auto/(2*PI))*2*PI, .12); S.userRot = lerp(S.userRot, 0, .12); S.userVel = 0; } else S.auto += dt*.22; }
  const pk = S.popFix ?? clamp((now - S.popT0)/1500), popOn = pk < 1 && (P.fz <= 0 || P.fz >= 1) && dv >= 1;
  if (SND.on) { if (S.pfz < .04 && P.fz >= .04 && P.fz < .5) { sfx('pop'); sfx('fizz'); } const half = w > .5; if (half !== S.pw && pf > .01 && pf < .99 && !S.tween) sfx('whoosh'); S.pw = half; } S.pfz = P.fz; bu.uGlow.value.setRGB(hi[0]/255, hi[1]/255, hi[2]/255, THREE.SRGBColorSpace);
  if (!S.drag) { S.userRot += S.userVel*dt*60; S.userVel *= Math.exp(-dt*3.7); S.userRot *= Math.exp(-dt*.9); } // by the clock, so a slow machine settles as fast as a quick one
  S.cpx = lerp(S.cpx, S.px, .06); S.cpy = lerp(S.cpy, S.py, .06);
  // where the can stands inside (its pose for this chapter) ...
  const spin = 2*PI*(E1 + E2), sway = Math.sin(t*.5)*P.idle, vel = clamp(S.tgt - S.sm, -.6, .6);
  HP.set(P.x*kx, P.y + Math.sin(t*.9)*.03*(P.idle > .1 ? 1 : .3), 0);
  HQ.setFromEuler(HE.set(P.tx + vel*.5, P.ry + spin + sway + S.userRot*kin + (S.auto % (2*PI))*cz, P.tz - vel*.12));
  const hs = P.sc*(popOn ? 1 + .06*Math.sin(PI*clamp(pk*4)) : 1)/(1 + (can.scale.y - 1)*.75);
  // ... and where it lies in the machine's tray outside. Between the two it stands up as we come in through the flap.
  const ts = vmUpdate(t, now, dv, mf, late, glow, hi);
  if (dv >= 1) { pivot.position.copy(HP); pivot.quaternion.copy(HQ); pivot.scale.setScalar(hs); pivot.visible = true; }
  else { pivot.position.lerpVectors(TP, HP, kin); pivot.quaternion.slerpQuaternions(TQ, HQ, kin); pivot.scale.setScalar(ts*Math.pow(hs/ts, kin)); pivot.visible = !!S.pick && mf < .03; }
  const ko = ease((mf - .78)/.22); // the phone is up: the visitor's own can comes back and stands at its shoulder
  if (ko > 0) { const pb = phBase(), sc = m ? .75 : 1.2*Math.min(1, kx); pivot.visible = true; pivot.scale.setScalar(sc*(.6 + .4*ko)/(1 + (can.scale.y - 1)*.75));
    pivot.position.set(m ? .47 : pb.x - .49 - CAN.R*sc + .09, pb.y + .652*sc + Math.sin(t*.9)*.012 - (1 - ko)*1.5, -.5); pivot.quaternion.setFromEuler(HE.set(.03, PI + .45 + Math.sin(t*.4)*.15 + clamp(S.userRot, -.9, .9)*.6 + (1 - ko)*2.4, .04)); }
  pivot.position.y += P.ln*3.8; if (P.ln >= .985) pivot.visible = false;
  lineUpdate(P, t, hi, kx, m);
  const bb = P.bub ?? 0; bubbles.visible = bb > .01;
  if (bubbles.visible) { bubbles.material.uniforms.uCol.value.setRGB(lerp(1, hi[0]/255, .55), lerp(1, hi[1]/255, .55), lerp(1, hi[2]/255, .55), THREE.SRGBColorSpace);
    for (let i = 0; i < 110; i++) { const sp = .25 + seedf(i + 5)*.5, y = ((seedf(i + 31) + t*sp*.1 + u*sp*.3) % 1)*5.2 - 2.6, sz = (.025 + Math.pow(seedf(i + 7), 2)*.11)*bb; M.compose(V.set((seedf(i)*2 - 1)*3.6*kx + Math.sin(t*1.3 + i)*.05, y, -2.6 + seedf(i + 11)*3.6), Q.identity(), SC.setScalar(sz)); bubbles.setMatrixAt(i, M); } bubbles.instanceMatrix.needsUpdate = true; }
  key.position.x = -2.2 + S.cpx*2.4; key.position.y = 3 - S.cpy*1.2; camera.position.x = S.cpx*.14; camera.position.y = .05 - S.cpy*.09; camera.lookAt(0, .02, 0);
  // exploded view
  const E = P.ex;
  U.base.position.y = U.off - .3*E; U.sleeve.position.y = U.off + .48*E; U.top.position.y = U.off + .8*E;
  U.tab.rotation.x = -PI/2 + .6*Math.max(smooth(P.fz*5), popOn ? Math.sin(PI*pk) : 0);
  U.liq.visible = E > .01; if (U.liq.visible) { U.liq.position.y = .624 + U.off - .05*E; U.liq.material.color.setRGB(mid[0]/255, mid[1]/255, mid[2]/255, THREE.SRGBColorSpace); U.liq.material.emissive.copy(U.liq.material.color);
    for (let i = 0; i < 60; i++) { const a = seedf(i)*6.283, r = .03 + seedf(i + 50)*.19, y = ((seedf(i + 9) + t*(.12 + seedf(i + 3)*.2)) % 1 - .5)*1.0, s = .008 + seedf(i + 70)*.016; M.compose(V.set(Math.cos(a)*r, y, Math.sin(a)*r), Q.identity(), SC.setScalar(s)); U.bub.setMatrixAt(i, M); } U.bub.instanceMatrix.needsUpdate = true; }
  const fz = popOn ? pk : P.fz; U.fizz.visible = fz > .001 && fz < .999;
  if (U.fizz.visible) { const wm = popOn ? .6 : 0; U.fizz.material.color.setRGB(lerp(hi[0]/255, 1, wm), lerp(hi[1]/255, 1, wm), lerp(hi[2]/255, 1, wm), THREE.SRGBColorSpace);
    for (let i = 0; i < 150; i++) { const tt = clamp((fz - seedf(i)*.35)/.65), a = seedf(i + 20)*6.283, sp = popOn ? .35 + seedf(i + 40)*.95 : .15 + seedf(i + 40)*.55, up = popOn ? .5 + seedf(i + 60)*.9 : 1.3 + seedf(i + 60)*1.5, gv = popOn ? 2.9 : 1.5, s = (tt <= 0 || tt >= 1) ? 0 : (.006 + seedf(i + 80)*.016)*(1 - tt*tt)*(popOn ? 1.9 : 1);
      M.compose(V.set(Math.cos(a)*sp*tt, up*tt - gv*tt*tt, Math.sin(a)*sp*tt + .02), Q.identity(), SC.setScalar(s)); U.fizz.setMatrixAt(i, M); } U.fizz.instanceMatrix.needsUpdate = true; }
  // fruit, per-flavour presence
  for (let k = 0; k < 3; k++) for (const f of fruits[k]) {
    const d = f.userData, i = d.i, sp = 1 - pres[k]*(1 - P.spread); let s = smooth(clamp(sp*1.4 - i*.04));
    if (m && d.base.y < -.5) s = 1; else if (d.base.x < -.5) s = Math.max(s, smooth(P.clear)); // on a phone the words live at the bottom, so nothing hangs there
    if (s > .995) { f.visible = false; continue; }
    const tx = d.base.x*kx, ty = d.base.y*(m ? 1.25 : 1), tz = d.base.z, size = d.size*(m ? .7 : 1), dl = Math.hypot(tx, ty) || 1;
    f.visible = true; let ox = 0, oy = 0;
    if (S.mouse && !m && s < .5) { V.set(tx, ty, tz).project(camera); const ex = (V.x - S.px)*camera.aspect, ey = V.y + S.py, dd = Math.hypot(ex, ey) || 1, push = smooth(1 - dd/.5)*.42; ox = ex/dd*push; oy = ey/dd*push; }
    d.ox = lerp(d.ox || 0, ox, .1); d.oy = lerp(d.oy || 0, oy, .1);
    f.position.set(tx + tx/dl*s*7 + d.ox, ty + ty/dl*s*5 + Math.sin(t*.7 + d.ph)*.07 + d.oy, tz); f.scale.setScalar(d.unit*size*(1 - .25*s));
    if (!reduced) f.rotateOnAxis(d.ax, .004 + s*.05);
  }
  // stage furniture
  const inFl = u > C.flv.s - .55 && u < C.flv.e + .55, word = inFl ? FL[dom].word : 'TBH';
  if (word !== S.word) { S.word = word; WORD.firstChild.nodeValue = word; WORD.lastChild.textContent = word; WORD.classList.toggle('small', word !== 'TBH'); }
  WORD.style.opacity = P.word.toFixed(3); DIM.style.opacity = P.dim.toFixed(3);
  overlays(u, P, dom, E1, E2, dv, late, mf);
}
// the machine and the phone, every frame. Leaves the tray pose of the can in TP/TQ and returns its size there.
function vmUpdate(t, now, dv, mf, late, glow, hi){
  const D = vmG.userData, showM = dv < 1 && mf < .5, showP = mf >= .5, b = vmBase(), pb = phBase();
  const hop = Math.sin(mf*PI)*.1, cx = lerp(b.x, pb.x, mf), cy = lerp(b.y, pb.y, mf) + hop, cs = lerp(b.s, pb.s, mf), fk = clamp(1 - Math.abs(mf - .5)/.16), h3 = hi.map(v => v/255), g3 = glow.map(v => v/255);
  vmG.visible = showM; phG.visible = showP; flash.visible = fk > .01;
  if (flash.visible) { flash.position.set(cx, cy + 1.85*cs, .7); flash.scale.set(cs*(1 + 2.4*fk), cs*4.8, 1); flash.material.opacity = fk; flash.material.color.setRGB(h3[0], h3[1], h3[2], THREE.SRGBColorSpace); }
  if (showP) { // the phone swings round to face us, screen lighting up; its order moves through nine stages
    const bb = (mf - .5)*2, sw = clamp(S.userRot, -.9, .9) + S.cpx*.2;
    phG.position.set(cx, cy + Math.sin(t*.8)*.012*bb, 0); phG.rotation.set(-S.cpy*.05*bb, lerp(-PI/2, pb.ry + sw, bb), 0); phG.scale.setScalar(cs);
    phG.userData.screen.material.color.setScalar(smooth((bb - .08)/.6));
    if (!S.phT0) S.phT0 = now; const stage = Math.min(9, 1 + Math.floor((now - S.phT0)/1500)), key = stage + '|' + S.focus + '|' + JSON.stringify(CF); if (key !== S.phKey) { S.phKey = key; paintPhone(stage); }
  } else S.phT0 = 0;
  if (!showM) { D.light.intensity = 0; return 1; }
  const want = late ? 'c' : 't'; if (want !== S.skin || (S.skinDirty && want === 'c')) vmSkin(want === 'c');
  // power-on: sign flickers, then the cabinet, then shelf by shelf, then the controls
  const ip = S.ipFix ?? clamp((now - S.introT0)/2600), fl = x => x <= 0 ? 0 : x >= 1 ? 1 : (seedf(Math.floor(x*13) + 2) > .42 ? 1 : .1), pSign = fl((ip - .1)/.3), pCab = fl((ip - .36)/.16), pUi = ip > .82 ? 1 : 0;
  // placement. Diving in: the machine grows around the mouth of the hatch until the hatch is bigger than the screen.
  const visH = 2*camera.position.z*Math.tan(14*PI/180), visW = visH*camera.aspect, sCov = 1.12*Math.max(visW/VM.hw, visH/VM.hh), sEnd = sCov*1.9, gam = Math.log(sCov/b.s)/Math.log(sEnd/b.s), xx = dv/.6;
  const G = dv <= .6 ? gam*(2.625*xx*xx - 1.625*xx*xx*xx) : gam + (1 - gam)*(dv - .6)/.4, g2 = ease(dv/.5), a = mf*2, sway = clamp(S.userRot, -.7, .7) + S.cpx*.1, ry = lerp(b.ry, 0, g2);
  let s = b.s*Math.pow(sEnd/b.s, G);
  if (a > 0) { s = cs; vmG.position.set(cx, cy, 0); vmG.rotation.set(0, lerp(b.ry + sway, PI/2, a), 0); } // turning into the phone: half a turn, going flat
  else {
    FV.set(VM.hx, VM.hy, VM.D/2).multiplyScalar(b.s).applyAxisAngle(YA, b.ry); const fx = lerp(b.x + FV.x, 0, g2), fy = lerp(b.y + FV.y, .02, g2), fz = lerp(FV.z, 0, g2);
    FV.set(VM.hx, VM.hy, VM.D/2).multiplyScalar(s).applyAxisAngle(YA, ry); vmG.position.set(fx - FV.x, fy - FV.y, fz - FV.z); vmG.rotation.set(0, ry + sway*(1 - g2), 0);
  }
  vmG.scale.set(s*lerp(1, .92, a), s, s*lerp(1, .075, a));
  // hatch: the flap swings in, and once the hatch fills the screen the rest of the machine goes and the tray walls melt away
  const tt = dropPose(now, LP, LQ), open = ease((dv - .12)/.3), lo = 1 - ease((dv - .62)/.38), kick = S.pick && tt < 1 ? Math.sin(PI*clamp((tt - .66)/.34))*.3 : 0;
  D.flap.rotation.x = open*1.42 + kick; D.body.visible = D.amb.visible = dv < .6; D.lining.material.opacity = lo; D.flapM.opacity = .6*(1 - ease((dv - .3)/.25)); D.hled.material.opacity = lo;
  D.hled.material.color.setRGB(h3[0], h3[1], h3[2], THREE.SRGBColorSpace).multiplyScalar(pUi);
  D.light.color.setRGB(g3[0], g3[1], g3[2], THREE.SRGBColorSpace); D.light.intensity = .9*s*s*lo*pUi; D.light.distance = 1.2*s;
  // lights
  D.sign.material.color.setRGB(h3[0], h3[1], h3[2], THREE.SRGBColorSpace).multiplyScalar(pSign*(.95 + .05*Math.sin(t*31))); D.sideM.color.setRGB(h3[0], h3[1], h3[2], THREE.SRGBColorSpace);
  D.hint.material.color.setRGB(g3[0], g3[1], g3[2], THREE.SRGBColorSpace).multiplyScalar(pUi*(S.pick && !late ? .45 + .55*Math.pow(Math.sin(t*2.6), 2) : .3));
  D.led.color.setRGB(lerp(1, h3[0], .3), lerp(1, h3[1], .3), lerp(1, h3[2], .3), THREE.SRGBColorSpace).multiplyScalar(pCab); D.back.material.color.setScalar(pCab);
  for (let j = 0; j < 3; j++) { const pj = pCab*smooth((ip - .46 - j*.09)/.08), mt = D.sleeves[j].material; mt.color.setScalar(lerp(.05, 1, pj)); mt.envMapIntensity = lerp(.1, 1.25, pj); D.lips[j].material.color.setScalar(lerp(.04, 1, pj)); }
  D.topM.color.copy(alu.color).multiplyScalar(lerp(.08, 1, pCab)); D.topM.envMapIntensity = lerp(.1, 1.25, pCab);
  D.halo.material.color.setRGB(g3[0], g3[1], g3[2], THREE.SRGBColorSpace); D.halo.material.opacity = .34*pSign*(1 - .5*g2); D.pool.material.color.copy(D.halo.material.color); D.pool.material.opacity = .55*pCab*(1 - .75*g2);
  const bt = S.briefFix ?? (S.pick ? (now - S.pick.tb)/460 : 2), bo = bt > 0 && bt < 1; D.brief.visible = bo; // the brief tips flat and slides into the slot
  if (bo) { const e = ease(bt); D.brief.position.set(.75, lerp(1.82, 1.537, e), lerp(.8, .7, e)); D.brief.rotation.x = -1.5*e; D.brief.scale.y = bt > .72 ? 1 - (bt - .72)/.28 : 1; }
  D.btns.forEach((bn, k) => { const pr = S.press && S.press.k === k ? clamp(1 - (now - S.press.t0)/280) : 0, on = S.pick && S.pick.k === k && !late; bn.position.z = .705 - .022*pr; bn.material.color.set(FL[k].mid).multiplyScalar(pUi*(on ? 1.3 : S.hov === k ? 1.1 : .75) + .05); });
  const dk = !pUi ? 'off' : S.skin === 'c' ? 'c' + CF.name + CF.col : !S.pick ? 'idle' : (tt < 1 ? 'v' : 'r') + S.pick.k;
  if (dk !== S.dk) { S.dk = dk; const f = S.pick ? FL[S.pick.k] : FL[S.order[0]];
    if (dk === 'off') paintDisplay(D); else if (S.skin === 'c') paintDisplay(D, CF.name, 'IN STOCK  ·  ' + COLS[CF.col].id.toUpperCase(), COLS[CF.col].hi);
    else if (dk === 'idle') paintDisplay(D, 'PICK A FLAVOUR', 'INSERT BRIEF  ·  NO COINS', f.hi); else paintDisplay(D, f.name, tt < 1 ? 'VENDING' : 'SCROLL TO GO INSIDE', f.hi); }
  vmG.updateMatrixWorld(true);
  TP.copy(LP).applyMatrix4(vmG.matrixWorld); TQ.copy(vmG.quaternion).multiply(LQ); D.light.position.set(VM.hx, VM.hy + .12, .42).applyMatrix4(vmG.matrixWorld);
  return s*VM.cs;
}
const GATE = $$('.gate');
function lineUpdate(P, t, hi, kx, m){
  const on = P.ln > .002; lineG.visible = on; if (!on) return;
  const U = lineG.userData, ls = m ? .46 : .62*Math.min(1, kx*1.05), w = innerWidth, h = innerHeight;
  lineG.scale.setScalar(ls); lineG.rotation.set(m ? .34 : .3, m ? -1.0 : -.45, 0); lineG.position.set((m ? .2 : .75*kx) + (1 - ease(P.ln))*9, m ? -.55 : -1.0, 0);
  const travel = P.lp*7.5 + t*.05, glow = [0, 0, 0, 0]; U.bt.offset.x = -travel*20/18;
  for (let i = 0; i < NL; i++) {
    const c = U.cans[i], x = ((i*1.1 + travel) % SPAN + SPAN) % SPAN - 6.2, body = c.userData.body, u = body.userData.u, f = c.userData.f;
    const pr = smooth((x - GX[1] + .45)/.9), cold = smooth((x - GX[2] + .45)/.9), ship = smooth((x - GX[3])/1.3);
    if (u.map2.value !== labels[f]) u.map2.value = labels[f]; u.uWipe.value = pr; u.uTime.value = t; u.uGlow.value.copy(FLC[f]); body.normalScale.setScalar(1.5*cold);
    c.position.set(x + ship*ship*1.6, .652*.62 + Math.sin(ship*PI)*.24, 0); c.rotation.set(0, PI + (m ? 1.0 : .45) + x*.22, -ship*.3);
    for (let k = 0; k < 4; k++) glow[k] = Math.max(glow[k], 1 - Math.abs(x - GX[k])/.7);
  }
  U.bars.forEach((b, k) => { const v = clamp(glow[k]); b.material.color.setRGB(lerp(.1, hi[0]/255, v), lerp(.1, hi[1]/255, v), lerp(.1, hi[2]/255, v), THREE.SRGBColorSpace); b.scale.y = 1 + v*2; });
  lineG.updateMatrixWorld(true);
  GATE.forEach((el, k) => { V.set(GX[k], 1.72, 0); lineG.localToWorld(V); V.project(camera); el.style.transform = `translate(${clamp((V.x*.5 + .5)*w, 60, w - 92).toFixed(1)}px,${((-V.y*.5 + .5)*h).toFixed(1)}px)`; });
}

/* ---------- type that reacts to the scroll ---------- */
const RV = $$('.rv').map(el => ({ el, ch:el.closest('[data-ch]').dataset.ch, a:+el.dataset.a, b:+el.dataset.b, on:false }));
const COUNT = $$('[data-count]').map(el => ({ el, n:+el.dataset.count, v:-1 }));
const CALL = $$('.call').map(el => ({ el, part:el.dataset.part }));
const ANCH = { top:[.2, .64, 0, .8], body:[.265, .1, 0, .48], liquid:[.236, -.31, 0, -.05], base:[.22, -.63, 0, -.3] }; // x, y, z in the can, and how far that part travels
const RAILN = { vm:1, hero:2, cold:3, flv:4, line:5, ins:6, facts:6, cfg:7, out:8 }, NAVTO = { top:'vm', flavours:'flv', line:'line', inside:'ins', make:'cfg', find:'out' };
let lastRail = '';
function overlays(u, P, dom, E1, E2, dv, late, mf){
  const C = S.ch;
  for (const r of RV) { const c = C[r.ch], pp = (u - c.s)/(c.e - c.s), on = pp >= (r.a <= 0 ? -.14 : r.a) && pp <= (r.b >= 1 ? 1.14 : r.b); if (on !== r.on) { r.on = on; r.el.classList.toggle('on', on); } }
  const pv = clamp((u - C.vm.s)/(C.vm.e - C.vm.s)), ho = clamp(1 - (pv - .3)/.2); VML.style.opacity = ho.toFixed(3); VML.style.transform = `translateY(${((1 - ho)*-18).toFixed(1)}px)`; VML.style.visibility = ho < .02 ? 'hidden' : 'visible';
  const pc = clamp((u - C.cold.s)/(C.cold.e - C.cold.s)), ck = ease((pc - .3)/.25); for (const c of COUNT) { const v = Math.round(c.n*ck); if (v !== c.v) { c.v = v; c.el.textContent = v; } }
  if (dom !== S.dom) { S.dom = dom; const f = FL[dom]; $('#tagList').replaceChildren(...f.tags.map(tx => { const li = document.createElement('li'); li.textContent = tx; return li; })); $('#tagFor').textContent = f.who; }
  const step = E2 > .5 ? 2 : E1 > .5 ? 1 : 0; $$('.pips i').forEach((el, i) => el.classList.toggle('on', i <= step)); $('#pipTxt').textContent = `${step + 1} of 3`;
  // callouts follow their part of the can
  if (!S.mobile && P.ex > .02) { const w = innerWidth, h = innerHeight; for (const c of CALL) { const a = ANCH[c.part]; V.set(a[0], a[1] + a[3]*P.ex, a[2]); pivot.localToWorld(V); V.project(camera);
    const ax = (V.x*.5 + .5)*w, ay = Math.min((-V.y*.5 + .5)*h, h - 96), left = Math.max(ax + 70, w*.52); c.el.style.transform = `translate(${left.toFixed(1)}px,${(ay - 11).toFixed(1)}px)`; c.el.style.setProperty('--w', Math.max(0, left - ax - 6).toFixed(1) + 'px'); } }
  // progress rail, nav, dots, and the hint that says what you can do right now
  $('#railFill').style.transform = `scaleX(${clamp(u/S.max).toFixed(4)})`;
  let cur = S.list[0]; for (const c of S.list) if (u >= c.s - .5) cur = c;
  if (cur.id !== lastRail) { lastRail = cur.id; $('#railNum').textContent = `0${RAILN[cur.id]} / 08`; $('#railName').textContent = cur.name;
    $$('.nav a.l').forEach(a => a.classList.toggle('cur', NAVTO[a.dataset.go] === cur.id || (a.dataset.go === 'inside' && cur.id === 'facts')));
    const did = cur.id === 'facts' ? 'ins' : cur.id; $$('#dots button').forEach(b => b.classList.toggle('cur', b.dataset.id === did)); }
  const hint = dv >= .6 ? 'Drag to spin · Click the can to open it' : !late ? 'Pick a flavour · Scroll to go inside' : mf > .5 ? 'Drag to turn it' : 'Stocked with your can';
  if (hint !== S.hint) { S.hint = hint; $('#railHint').textContent = hint; }
}

/* ---------- input ---------- */
$$('.pk').forEach(b => b.addEventListener('click', () => vmPick(+b.dataset.f)));
$$('.chip').forEach(c => c.addEventListener('click', () => { chooseFlavour(+c.dataset.f); sfx('whoosh'); }));
$$('.fbtn').forEach(b => b.addEventListener('click', () => { S.focus = +b.dataset.f; $$('.fbtn').forEach(x => x.setAttribute('aria-pressed', String(x === b))); const f = FL[S.focus]; $('#ctaMsg').textContent = `${f.title} ${f.who} thebeyondhorizon.com`; sfx('whoosh'); }));
function go(id){ const c = S.ch[id]; scrollTo({ top:(id === 'vm' ? 0 : id === 'out' ? c.e : c.s + .03)*S.vh, behavior:reduced ? 'auto' : 'smooth' }); }
$$('[data-go]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); go(NAVTO[a.dataset.go]); }));
function buildDots(){ const box = $('#dots'); box.replaceChildren(...S.list.filter(c => c.id !== 'facts').map(c => { const b = document.createElement('button'); b.type = 'button'; b.dataset.id = c.id; b.setAttribute('aria-label', c.name); b.addEventListener('click', () => go(c.id)); return b; })); lastRail = ''; }
// headings rise word by word
function split(el){ let i = 0; const walk = n => { for (const c of [...n.childNodes]) { if (c.nodeType === 3) { const fr = document.createDocumentFragment(); c.nodeValue.split(/(\s+)/).forEach(tok => { if (!tok) return; if (/^\s+$/.test(tok)) { fr.append(' '); return; } const w = document.createElement('span'), wi = document.createElement('span'); w.className = 'w'; wi.className = 'wi'; wi.style.setProperty('--i', i++); wi.textContent = tok; w.append(wi); fr.append(w); }); c.replaceWith(fr); } else if (c.nodeType === 1) walk(c); } }; walk(el); }
$$('.rv h2.t, .rv.head h2.t, .vmc h1').forEach(split);
// configurator controls
const colBox = $('#cfgCols'); COLS.forEach((c, i) => { const b = document.createElement('button'); b.type = 'button'; b.style.setProperty('--c', c.mid); b.setAttribute('aria-label', c.id); b.setAttribute('aria-pressed', String(i === CF.col)); b.addEventListener('click', () => { CF.col = i; changed(true); }); colBox.append(b); });
let nameT = 0; function changed(redraw){ cfgUI(); $('#cfgMsg').textContent = ''; S.hold = performance.now() + 3800; S.skinDirty = true; if (redraw) { redrawCustom(true); sfx('whoosh'); } }
$('#cfgName').addEventListener('input', e => { CF.name = (e.target.value.trim().toUpperCase().slice(0, 14)) || 'YOUR BRAND'; clearTimeout(nameT); nameT = setTimeout(() => changed(true), 260); });
$$('#cfgFruit button').forEach(b => b.addEventListener('click', () => { CF.fruit = +b.dataset.v; changed(false); sfx('whoosh'); }));
$$('#cfgSize button').forEach(b => b.addEventListener('click', () => { CF.size = +b.dataset.v; changed(false); }));
$$('#cfgFin button').forEach(b => b.addEventListener('click', () => { CF.cold = b.dataset.v === '1'; changed(false); }));
$('#cfgQty').addEventListener('input', e => { CF.qty = +e.target.value; S.skinDirty = true; cfgUI(); });
$('#cfgSend').addEventListener('click', () => { $('#cfgMsg').textContent = `Demo only, nothing was sent. In a real build this becomes order ${orderId()} in your factory system, at stage 1 of 9. Scroll on to see where it lands.`; sfx('pop'); });
$('#cfgCopy').addEventListener('click', async () => { try { await navigator.clipboard.writeText(spec()); $('#cfgMsg').textContent = 'Spec copied. Paste it anywhere.'; } catch (e) { $('#cfgMsg').textContent = spec(); } });
// sound switch
$('#snd').addEventListener('click', e => { SND.on = !SND.on && sndInit(); e.currentTarget.setAttribute('aria-pressed', String(SND.on)); e.currentTarget.textContent = SND.on ? 'Sound on' : 'Sound off'; if (SND.on) sfx('pop'); });
// pointer: drag turns the can (inside) or the machine and the phone (outside); a short press opens the can or presses a button on the machine
let lx = 0, downX = 0, downY = 0, downT = 0; const RC = new THREE.Raycaster(), NDC = new THREE.Vector2();
const outside = () => vmG && vmG.visible && S.dv < .3 && !S.late;
const ray = e => { NDC.set(e.clientX/innerWidth*2 - 1, -(e.clientY/innerHeight*2 - 1)); RC.setFromCamera(NDC, camera); return RC; };
addEventListener('pointerdown', e => { if (e.target.closest('a,button,.label,.panel,input')) return; S.drag = true; lx = downX = e.clientX; downY = e.clientY; downT = performance.now(); S.userVel = 0; document.body.classList.add('dragging'); });
const curEl = $('#cur'); let curTxt = 'Drag';
addEventListener('pointermove', e => { S.px = e.clientX/innerWidth*2 - 1; S.py = e.clientY/innerHeight*2 - 1;
  if (e.pointerType === 'mouse') { S.mouse = true; const ui = e.target.closest('a,button,.label,footer,.nav,.panel,#dots'); S.hov = outside() && !ui && !S.drag ? (ray(e).intersectObjects(vmG.userData.btns, false)[0]?.object.userData.k ?? -1) : -1;
    curEl.style.transform = `translate(${e.clientX + 14}px,${e.clientY + 18}px)`; curEl.classList.toggle('on', !ui);
    const tx = S.hov >= 0 ? 'Press' : S.dv < .6 ? (S.drag ? 'Turning' : 'Drag') : lineG && lineG.visible ? 'Scroll' : S.drag ? 'Spinning' : 'Drag'; if (tx !== curTxt) { curTxt = tx; curEl.textContent = tx; } }
  if (S.drag) { const dx = (e.clientX - lx)*.009; lx = e.clientX; S.userRot += dx; S.userVel = dx; } });
addEventListener('pointerup', e => {
  if (!(S.drag && performance.now() - downT < 450 && Math.hypot(e.clientX - downX, e.clientY - downY) < 7)) return;
  if (S.dv >= 1 && pivot.visible) { if (ray(e).intersectObjects([can.userData.base, can.userData.sleeve, can.userData.top], true).length) { S.popT0 = performance.now(); sfx('pop'); sfx('fizz'); } }
  else if (outside()) { const hit = ray(e).intersectObjects(vmG.userData.btns, false)[0]; if (hit) vmPick(hit.object.userData.k); } });
for (const ev of ['pointerup', 'pointercancel', 'blur']) addEventListener(ev, () => { S.drag = false; document.body.classList.remove('dragging'); });
document.addEventListener('pointerleave', () => curEl.classList.remove('on'));
const st = document.createElement('style'); st.textContent = 'main{cursor:grab}body.dragging,body.dragging main{cursor:grabbing;user-select:none}'; document.head.appendChild(st);

/* ---------- test hooks: jump to "chapter:progress" or to a 0..1 fraction of the page; freeze the drop or the click spray ---------- */
if (q.has('pop')) S.popFix = +q.get('pop');
if (q.has('drop')) S.dropFix = +q.get('drop');
if (q.has('ip')) S.ipFix = +q.get('ip');
if (q.has('brief')) S.briefFix = +q.get('brief');
window.__state = () => ({ popAge:Math.round(performance.now() - S.popT0), auto:+S.auto.toFixed(2), order:S.order.join(''), dv:+S.dv.toFixed(3), pick:S.pick ? S.pick.k : -1, skin:S.skin, late:S.late });
window.__seek = v => { S.introT0 = -1e9; S.fast = true; if (S.pick) S.pick.t0 = -1e9; if (S.tween) S.tween.t0 = -1e9; const s = String(v); let u; if (s.includes(':')) { const [id, p] = s.split(':'), c = S.ch[id]; u = lerp(c.s, c.e, +p); } else u = +s*S.max; scrollTo(0, u*S.vh); S.sm = S.tgt = u; };
window.__pick = (k, animated) => { S.fast = !animated; vmPick(k); };
window.__btn = k => { const v = new THREE.Vector3(); vmG.userData.btns[k].getWorldPosition(v); v.project(camera); return [(v.x*.5 + .5)*innerWidth, (-v.y*.5 + .5)*innerHeight]; };

boot().catch(e => { console.error('boot failed', e); $('#loadMsg').textContent = 'Could not load the 3D scene'; window.__ready = true; });
