// Mehrab Bay Residences: real-time walk-through of the living area, built the way games are built.
// Light is baked once in Cycles (light maps); surfaces use their real tiling pictures at full sharpness;
// reflections come from a probe rendered on load. Everything is drawn fresh every frame, so nothing can tear or swim.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/EffectComposer.js';
import { RenderPass } from 'three/addons/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/ShaderPass.js';
import { GLTFLoader } from 'three/addons/GLTFLoader.js';

const VER = '?v=1';
const Q = new URLSearchParams(location.search);
const $ = (s) => document.querySelector(s);
const EYE = 1.55;
const RT = (window.RT = { ready: false, frames: 0 });

// ---------- loading with progress
const prog = { want: 0, got: 0 };
function bar() { const p = prog.want ? prog.got / prog.want : 0; $('#bar i').style.width = (100 * Math.min(1, p)).toFixed(1) + '%'; }
let PIECES = {};   // big files travel as 3 MB pieces (the GitHub upload limit) and are joined here
async function fetchBytes(url, approx) {
  if (PIECES[url]) {
    const parts = await Promise.all(Array.from({ length: PIECES[url] }, (_, i) => fetchRaw(url + '.' + i, approx / PIECES[url])));
    const n = parts.reduce((a, p) => a + p.length, 0), out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
    return url.endsWith('.gz') ? gunzip(out) : out;
  }
  const out = await fetchRaw(url, approx);
  return url.endsWith('.gz') ? gunzip(out) : out;
}
async function gunzip(b) { return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); }
async function fetchRaw(url, approx) {
  prog.want += approx; bar();
  const r = await fetch(url + VER);
  if (!r.ok) throw new Error(url + ' ' + r.status);
  const reader = r.body.getReader(); const parts = []; let n = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); n += value.length; prog.got += value.length; bar(); }
  prog.got += Math.max(0, approx - n); prog.want += 0; bar();
  const out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
const texLoader = new THREE.TextureLoader();
function loadTex(url, srgb, approx = 400e3) {
  prog.want += approx; bar();
  return new Promise((res, rej) => texLoader.load(url + VER, (t) => { prog.got += approx; bar(); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; res(t); }, undefined, rej));
}

// ---------- renderer
const canvas = $('#c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, Q.has('dpr') ? +Q.get('dpr') : 1.5));
renderer.toneMapping = THREE.NoToneMapping;   // Blender's own AgX (Medium High Contrast) is applied at the end from a table
const EXPOSURE = Q.has('exp') ? +Q.get('exp') : 1.0;   // the photo renders: exposure 0
const ANISO = renderer.capabilities.getMaxAnisotropy();
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(Q.has('fov') ? +Q.get('fov') : 62, 1, 0.05, 400);
camera.rotation.order = 'YXZ';

// flat-local (x, y, height) -> three.js
const W3 = (x, y, z = 0) => new THREE.Vector3(x, z, -y);

// ---------- shared shader pieces
// reflection probes: [standpoint x, y, height], room box min [x, y, z], max [x, y, z] (flat-local). A surface inside a box reflects that probe,
// corrected for the box (so the floor reflects the walls where they really are); anything outside uses the first probe as distant light.
let PROBES = [{ p: [4.2, 5.4, 1.5], min: [-1.45, -2.45, 0.0], max: [8.55, 8.15, 3.2] }];
const box3 = (mn, mx) => [new THREE.Vector3(mn[0], mn[2], -mx[1]), new THREE.Vector3(mx[0], mx[2], -mn[1])];
const ENVU = {
  uProbe: { value: [0, 1, 2].map(() => new THREE.Vector3()) },
  uBoxMin: { value: [0, 1, 2].map(() => new THREE.Vector3()) },
  uBoxMax: { value: [0, 1, 2].map(() => new THREE.Vector3()) },
  uNProbe: { value: 1 },
  envMap1: { value: null }, envMap2: { value: null },
  uDetail: { value: 0.55 },
  uSO: { value: 1.6 },
  uLmGain: { value: new THREE.Vector3(...(Q.has('lmgain') ? Q.get('lmgain').split(',').map(Number) : [0.685, 0.528, 0.403])) },
};
const VPARS = /* glsl */`
attribute vec3 ob; attribute vec3 obn; attribute vec4 obq;
varying vec3 vOb; varying vec3 vObN; varying vec4 vQ; varying vec3 vWPos;`;
const VMAIN = /* glsl */`
vOb = ob; vObN = obn; vQ = obq; vWPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;`;
const FPARS = /* glsl */`
varying vec3 vOb; varying vec3 vObN; varying vec4 vQ; varying vec3 vWPos;
uniform float uScale; uniform vec3 uHSV; uniform vec2 uRMA; uniform float uNStr; uniform float uDetail; uniform float uSO; uniform vec3 uLmGain;
uniform sampler2D tAlb; uniform sampler2D tRgh; uniform sampler2D tNrm;
vec3 rtQrot( vec4 q, vec3 v ) { return v + 2.0 * cross( q.xyz, cross( q.xyz, v ) + q.w * v ); }
vec3 rtThree( vec3 v ) { return vec3( v.x, v.z, - v.y ); }
// Blender's box projection, blend 0.2 (svm_image.h)
vec3 rtBoxW( vec3 n ) {
  n = abs( n ); n /= max( n.x + n.y + n.z, 1e-6 );
  const float blend = 0.2; const float limit = 0.5 * ( 1.0 + blend );
  vec3 w = vec3( 0.0 );
  if ( n.x > limit * ( n.x + n.y ) && n.x > limit * ( n.x + n.z ) ) w.x = 1.0;
  else if ( n.y > limit * ( n.x + n.y ) && n.y > limit * ( n.y + n.z ) ) w.y = 1.0;
  else if ( n.z > limit * ( n.x + n.z ) && n.z > limit * ( n.y + n.z ) ) w.z = 1.0;
  else if ( n.z < ( 1.0 - limit ) * ( n.y + n.x ) ) { w.x = clamp( ( n.x / ( n.x + n.y ) - 0.5 * ( 1.0 - blend ) ) / blend, 0.0, 1.0 ); w.y = 1.0 - w.x; }
  else if ( n.x < ( 1.0 - limit ) * ( n.y + n.z ) ) { w.y = clamp( ( n.y / ( n.y + n.z ) - 0.5 * ( 1.0 - blend ) ) / blend, 0.0, 1.0 ); w.z = 1.0 - w.y; }
  else if ( n.y < ( 1.0 - limit ) * ( n.x + n.z ) ) { w.x = clamp( ( n.x / ( n.x + n.z ) - 0.5 * ( 1.0 - blend ) ) / blend, 0.0, 1.0 ); w.z = 1.0 - w.x; }
  else w = ( ( 2.0 - limit ) * n + ( limit - 1.0 ) ) / ( 2.0 * limit - 1.0 );
  return w;
}
vec3 rtSN() { return normalize( vObN ) * ( gl_FrontFacing ? 1.0 : - 1.0 ); }
void rtUV( out vec2 ux, out vec2 uy, out vec2 uz ) {
  vec3 c = vOb * uScale; vec3 s = rtSN();
  ux = vec2( s.x < 0.0 ? 1.0 - c.y : c.y, c.z );
  uy = vec2( s.y > 0.0 ? 1.0 - c.x : c.x, c.z );
  uz = vec2( s.z > 0.0 ? 1.0 - c.y : c.y, c.x );
}
vec4 rtBoxTex( sampler2D t ) {
  vec2 ux, uy, uz; rtUV( ux, uy, uz ); vec3 w = rtBoxW( rtSN() );
  vec4 a = texture2D( t, ux ), b = texture2D( t, uy ), c = texture2D( t, uz );
  return a * w.x + b * w.y + c * w.z;
}
vec3 rtNormalDelta() {   // perturbed minus plain normal, object space
  vec2 ux, uy, uz; rtUV( ux, uy, uz ); vec3 s = rtSN(); vec3 w = rtBoxW( s );
  vec3 nx = texture2D( tNrm, ux ).xyz * 2.0 - 1.0, ny = texture2D( tNrm, uy ).xyz * 2.0 - 1.0, nz = texture2D( tNrm, uz ).xyz * 2.0 - 1.0;
  nx.xy *= uNStr; ny.xy *= uNStr; nz.xy *= uNStr;
  float sx = s.x < 0.0 ? - 1.0 : 1.0, sy = s.y < 0.0 ? - 1.0 : 1.0, sz = s.z < 0.0 ? - 1.0 : 1.0;
  vec3 dx = normalize( vec3( nx.z * sx, nx.x * sx, nx.y ) ) - vec3( sx, 0.0, 0.0 );
  vec3 dy = normalize( vec3( - sy * ny.x, ny.z * sy, ny.y ) ) - vec3( 0.0, sy, 0.0 );
  vec3 dz = normalize( vec3( nz.y, - sz * nz.x, nz.z * sz ) ) - vec3( 0.0, 0.0, sz );
  return w.x * dx + w.y * dy + w.z * dz;
}
vec3 rtRgb2Hsv( vec3 c ) {
  vec4 K = vec4( 0.0, - 1.0 / 3.0, 2.0 / 3.0, - 1.0 );
  vec4 p = mix( vec4( c.bg, K.wz ), vec4( c.gb, K.xy ), step( c.b, c.g ) );
  vec4 q = mix( vec4( p.xyw, c.r ), vec4( c.r, p.yzx ), step( p.x, c.r ) );
  float d = q.x - min( q.w, q.y ); float e = 1.0e-10;
  return vec3( abs( q.z + ( q.w - q.y ) / ( 6.0 * d + e ) ), d / ( q.x + e ), q.x );
}
vec3 rtHsv2Rgb( vec3 c ) {
  vec3 p = abs( fract( c.xxx + vec3( 1.0, 2.0 / 3.0, 1.0 / 3.0 ) ) * 6.0 - 3.0 );
  return c.z * mix( vec3( 1.0 ), clamp( p - 1.0, 0.0, 1.0 ), c.y );
}`;
const MAPF = /* glsl */`
#ifdef DBG_LM
  diffuseColor.rgb = vec3( 1.0 );
#endif
#ifdef BOX_MAP
  {
    vec3 c = rtBoxTex( tAlb ).rgb;
    vec3 h = rtRgb2Hsv( max( c, 0.0 ) );
    c = rtHsv2Rgb( vec3( fract( h.x + uHSV.x + 0.5 ), clamp( h.y * uHSV.y, 0.0, 1.0 ), h.z * uHSV.z ) );
    diffuseColor.rgb *= c;
  }
#endif
#ifdef DBG_LM
  diffuseColor.rgb = vec3( 1.0 );
#endif`;
const RGHF = /* glsl */`
#ifdef BOX_RMAP
  roughnessFactor = clamp( rtBoxTex( tRgh ).r * uRMA.x + uRMA.y, 0.04, 1.0 );
#endif`;
const NRMF = /* glsl */`
#ifdef BOX_NMAP
  {
    vec3 d = rtQrot( vQ, rtThree( rtNormalDelta() ) );
    normal = normalize( normal + ( viewMatrix * vec4( d, 0.0 ) ).xyz );
  }
#endif
  {   // no glitter: where the normal changes faster than a pixel can show, the surface reads as rougher (specular anti-aliasing)
    vec3 rtFw = fwidth( normal );
    roughnessFactor = sqrt( roughnessFactor * roughnessFactor + min( 2.0 * dot( rtFw, rtFw ), 0.3 ) );
  }`;
const LFM = /* glsl */`
float rtSO = 1.0;
#if defined( RE_IndirectDiffuse )
  #ifdef USE_LIGHTMAP
    vec4 rtLm = texture2D( lightMap, vLightMapUv );
    vec3 lightMapIrradiance = rtLm.rgb * rtLm.rgb * ( rtLm.a * 64.0 ) * lightMapIntensity * uLmGain;
    #ifdef DBG_ALB
      lightMapIrradiance = vec3( PI );
    #endif
    vec3 rtUp = normalize( viewMatrix[ 1 ].xyz );
    float rtD = max( 1.0 + uDetail * ( dot( normal, rtUp ) - dot( geometryNormal, rtUp ) ), 0.0 );
    irradiance += lightMapIrradiance * rtD;
    rtSO = metalnessFactor > 0.5 ? 1.0 : clamp( dot( lightMapIrradiance, vec3( 0.2126, 0.7152, 0.0722 ) ) * uSO, 0.12, 1.0 );
  #elif defined( USE_ENVMAP ) && defined( STANDARD ) && defined( ENVMAP_TYPE_CUBE_UV )
    iblIrradiance += getIBLIrradiance( geometryNormal );
  #endif
#endif
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
  radiance += getIBLRadiance( geometryViewDir, normal, material.roughness ) * rtSO;
#endif`;
const ENVPARS = /* glsl */`
#ifdef USE_ENVMAP
  uniform vec3 uProbe[ 3 ]; uniform vec3 uBoxMin[ 3 ]; uniform vec3 uBoxMax[ 3 ]; uniform int uNProbe;
  uniform sampler2D envMap1; uniform sampler2D envMap2;
  vec3 rtBox( vec3 d, float rough, vec3 P, vec3 mn, vec3 mx ) {
    vec3 a = ( mx - vWPos ) / d, b = ( mn - vWPos ) / d; vec3 t = max( a, b );
    float s = min( min( t.x, t.y ), t.z );
    if ( s <= 0.0 ) return d;
    return normalize( mix( vWPos + d * s - P, d, rough * rough ) );
  }
  vec3 rtEnv( vec3 dir, float rough ) {
    int k = - 1;
    for ( int i = 0; i < 3; i ++ ) {
      if ( i >= uNProbe ) break;
      if ( all( greaterThan( vWPos, uBoxMin[ i ] - 0.03 ) ) && all( lessThan( vWPos, uBoxMax[ i ] + 0.03 ) ) ) { k = i; break; }
    }
    if ( k == 1 ) return textureCubeUV( envMap1, envMapRotation * rtBox( dir, rough, uProbe[ 1 ], uBoxMin[ 1 ], uBoxMax[ 1 ] ), rough ).rgb;
    if ( k == 2 ) return textureCubeUV( envMap2, envMapRotation * rtBox( dir, rough, uProbe[ 2 ], uBoxMin[ 2 ], uBoxMax[ 2 ] ), rough ).rgb;
    vec3 d = k == 0 ? rtBox( dir, rough, uProbe[ 0 ], uBoxMin[ 0 ], uBoxMax[ 0 ] ) : dir;
    return textureCubeUV( envMap, envMapRotation * d, rough ).rgb;
  }
  vec3 getIBLIrradiance( const in vec3 normal ) {
    #ifdef ENVMAP_TYPE_CUBE_UV
      vec3 worldNormal = inverseTransformDirection( normal, viewMatrix );
      return PI * rtEnv( worldNormal, 1.0 ) * envMapIntensity;
    #else
      return vec3( 0.0 );
    #endif
  }
  vec3 getIBLRadiance( const in vec3 viewDir, const in vec3 normal, const in float roughness ) {
    #ifdef ENVMAP_TYPE_CUBE_UV
      vec3 reflectVec = reflect( - viewDir, normal );
      reflectVec = normalize( mix( reflectVec, normal, roughness * roughness ) );
      reflectVec = inverseTransformDirection( reflectVec, viewMatrix );
      return rtEnv( reflectVec, roughness ) * envMapIntensity;
    #else
      return vec3( 0.0 );
    #endif
  }
#endif`;
function patch(mat, uniforms, defines, key) {
  mat.defines = Object.assign(mat.defines || {}, defines);
  if (Q.get('dbg') === 'alb') { mat.defines.DBG_ALB = 1; mat.envMapIntensity = 0; key += 'dbgA'; }
  if (Q.get('dbg') === 'lm') { mat.defines.DBG_LM = 1; key += 'dbgL'; if (mat.map) mat.map = null; }
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, ENVU, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + VPARS)
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n' + VMAIN);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FPARS)
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + MAPF)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + RGHF)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + NRMF)
      .replace('#include <lights_fragment_maps>', LFM)
      .replace('#include <envmap_physical_pars_fragment>', ENVPARS);
  };
  mat.customProgramCacheKey = () => 'rt1-' + key;
}

// glass and water: reflection of the room (box-corrected) over whatever is behind, by Fresnel
const CUBE = Q.has('cube') ? +Q.get('cube') : 512;
const cubeRTs = [0, 1, 2].map(() => new THREE.WebGLCubeRenderTarget(CUBE, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }));
function glassMaterial(f0, tint) {
  return new THREE.ShaderMaterial({
    uniforms: { tCube0: { value: cubeRTs[0].texture }, tCube1: { value: cubeRTs[1].texture }, tCube2: { value: cubeRTs[2].texture },
      uProbe: ENVU.uProbe, uBoxMin: ENVU.uBoxMin, uBoxMax: ENVU.uBoxMax, uNProbe: ENVU.uNProbe, uF0: { value: f0 }, uTint: { value: new THREE.Color(...tint) } },
    vertexShader: /* glsl */`varying vec3 vW; varying vec3 vN;
      void main() { vec4 w = modelMatrix * vec4( position, 1.0 ); vW = w.xyz; vN = normalize( mat3( modelMatrix ) * normal ); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */`uniform samplerCube tCube0, tCube1, tCube2; uniform vec3 uProbe[ 3 ], uBoxMin[ 3 ], uBoxMax[ 3 ]; uniform int uNProbe; uniform vec3 uTint; uniform float uF0;
      varying vec3 vW; varying vec3 vN;
      void main() {
        vec3 V = normalize( vW - cameraPosition ); vec3 N = normalize( vN ); if ( dot( N, V ) > 0.0 ) N = - N;
        vec3 R = reflect( V, N );
        // a pane belongs to the room the camera stands in: that is the room it mirrors
        int k = 0;
        for ( int i = 0; i < 3; i ++ ) { if ( i >= uNProbe ) break; if ( all( greaterThan( cameraPosition, uBoxMin[ i ] - 0.3 ) ) && all( lessThan( cameraPosition, uBoxMax[ i ] + 0.3 ) ) ) { k = i; break; } }
        vec3 mn = uBoxMin[ k ], mx = uBoxMax[ k ], P = uProbe[ k ];
        vec3 a = ( mx - vW ) / R, b = ( mn - vW ) / R; vec3 t = max( a, b ); float s = min( min( t.x, t.y ), t.z );
        bool inside = all( greaterThan( vW, mn - 0.06 ) ) && all( lessThan( vW, mx + 0.06 ) );
        vec3 d = ( s > 0.0 && inside ) ? normalize( vW + R * s - P ) : R;
        vec3 refl = k == 1 ? textureCube( tCube1, d ).rgb : ( k == 2 ? textureCube( tCube2, d ).rgb : textureCube( tCube0, d ).rgb );
        refl *= uTint;
        float F = uF0 + ( 1.0 - uF0 ) * pow( 1.0 - clamp( dot( - V, N ), 0.0, 1.0 ), 5.0 );
        gl_FragColor = vec4( refl * F, F );
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
}

// ---------- light maps: RGBM (sqrt), range 64, rows bottom first; decoded in the shader, so they stay 4 bytes a texel on the card
async function lightMap(url, size, approx) {
  const b = await fetchBytes(url, approx);
  const t = new THREE.DataTexture(b, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false;
  t.colorSpace = THREE.NoColorSpace; t.channel = 1; t.flipY = false; t.unpackAlignment = 4; t.needsUpdate = true;
  return t;
}

// ---------- scene
let meta, meshes = [], glassMeshes = [], navGrid;
const texCache = {};
function tiling(name, srgb) {
  if (!name) return null;
  if (!texCache[name]) {
    texCache[name] = loadTex('tex/' + name, srgb, srgb ? 900e3 : 300e3).then((t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = ANISO; return t; });
  }
  return texCache[name];
}
async function build() {
  $('#status').textContent = 'Loading the rooms…';
  const geoP = fetchBytes('geo.bin.gz', 2.2e6);
  const lmA = lightMap('lm_A.rgbm.gz', meta.lm.A, 6e6), lmB = lightMap('lm_B.rgbm.gz', meta.lm.B, 2e6);
  const albA = loadTex('alb_A.jpg', true, 1.5e6), albB = loadTex('alb_B.jpg', true, 0.6e6);
  const navP = loadNav();
  const buf = (await geoP).buffer;
  const LM = { RT_A: await lmA, RT_B: await lmB }, ALB = { RT_A: await albA, RT_B: await albB };
  for (const t of Object.values(ALB)) { t.channel = 1; t.anisotropy = ANISO; }
  const matJobs = [];
  for (const m of meta.meshes) {
    const ib = new THREE.InterleavedBuffer(new Float32Array(buf, m.vofs, m.verts * meta.stride), meta.stride);
    const L = meta.layout, g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(ib, 3, L.pos));
    g.setAttribute('normal', new THREE.InterleavedBufferAttribute(ib, 3, L.nrm));
    g.setAttribute('uv1', new THREE.InterleavedBufferAttribute(ib, 2, L.lm));
    g.setAttribute('uv', new THREE.InterleavedBufferAttribute(ib, 2, L.uv0));
    g.setAttribute('ob', new THREE.InterleavedBufferAttribute(ib, 3, L.ob));
    g.setAttribute('obn', new THREE.InterleavedBufferAttribute(ib, 3, L.obn));
    g.setAttribute('obq', new THREE.InterleavedBufferAttribute(ib, 4, L.q));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(buf, m.iofs, m.idx), 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    const mats = [];
    m.groups.forEach((gr, k) => { g.addGroup(gr.start, gr.count, k); mats.push(null); matJobs.push(material(meta.mats[gr.mat] || { kind: 'const', color: [0.5, 0.5, 0.5], rough: 0.6, metal: 0 }, m.name, LM[m.name], ALB[m.name]).then((x) => (mats[k] = x))); });
    const mesh = new THREE.Mesh(g, mats); mesh.name = m.name; mesh.matrixAutoUpdate = false;
    (m.name === 'RT_G' ? glassMeshes : meshes).push(mesh);
  }
  await Promise.all(matJobs);
  for (const x of [...meshes, ...glassMeshes]) scene.add(x);
  // water and glass that sit in the big meshes become separate draws with the glass shader
  for (const mesh of meshes) mesh.material.forEach((mt, k) => { if (mt.userData.glass) { mesh.material[k] = mt; } });
  navGrid = await navP;
  scene.background = await sky();
  if (meta.xmax) {   // preview of one part of the flat: the doorways to the rest open onto a dark hall, not onto the sky
    NAV.xmax = meta.xmax - 0.27;
    const p = new THREE.Mesh(new THREE.PlaneGeometry(10.8, 3.3).rotateY(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.010, 0.008, 0.007, THREE.LinearSRGBColorSpace) }));
    p.position.copy(W3(meta.xmax - 0.02, 2.75, 1.6)); scene.add(p);
  }
}
async function material(d, meshName, lm, alb) {
  if (d.kind === 'glass') { const m = glassMaterial(Q.has('f0') ? +Q.get('f0') : 0.015, [1, 1, 1]); m.userData.glass = true; return m; }   // panes are boxes (two faces each); the photos show a faint reflection
  if (d.transmission) {
    const m = new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(0.01, 0.03, 0.03, THREE.LinearSRGBColorSpace), roughness: 0.04, metalness: 0, emissive: new THREE.Color().setRGB(...(Q.has('pool') ? Q.get('pool').split(',').map(Number) : [0.03, 0.42, 0.42]), THREE.LinearSRGBColorSpace), side: THREE.DoubleSide });
    m.name = d.name; m.userData.water = true; patch(m, {}, {}, 'water'); return m;
  }
  const p = { color: new THREE.Color().setRGB(...(d.color || [0.8, 0.8, 0.8]), THREE.LinearSRGBColorSpace), roughness: d.rough ?? 0.5, metalness: d.metal ?? 0, side: THREE.DoubleSide };
  if (lm) { p.lightMap = lm; p.lightMapIntensity = Math.PI; }
  if (d.emit) p.emissive = new THREE.Color().setRGB(...d.emit, THREE.LinearSRGBColorSpace);
  const defines = {}, uniforms = {}; let key = d.kind;
  if (d.kind === 'tex' && d.proj === 'box') {
    uniforms.uScale = { value: d.scale || 1 }; uniforms.uHSV = { value: new THREE.Vector3(...(d.hsv || [0.5, 1, 1])) };
    uniforms.uRMA = { value: new THREE.Vector2(d.rmul ?? 1, d.radd ?? 0) }; uniforms.uNStr = { value: d.nstr ?? 1 };
    uniforms.uDetail = { value: 0.45 * Math.min(d.nstr ?? 1, 3) };
    const [a, r, n] = await Promise.all([tiling(d.map_web, true), tiling(d.rmap_web, false), tiling(d.nmap_web, false)]);
    if (a) { defines.BOX_MAP = 1; uniforms.tAlb = { value: a }; p.color.setRGB(1, 1, 1); key += 'M'; }
    if (r) { defines.BOX_RMAP = 1; uniforms.tRgh = { value: r }; key += 'R'; }
    if (n) { defines.BOX_NMAP = 1; uniforms.tNrm = { value: n }; key += 'N'; }
  } else if (d.kind === 'tex') {   // the chairs: their own UV map, metal/rough packed G/B like glTF
    const [a, r, n] = await Promise.all([tiling(d.map_web, true), tiling(d.rmap_web, false), tiling(d.nmap_web, false)]);
    for (const t of [a, r, n]) if (t) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (a) { p.map = a; p.color.setRGB(1, 1, 1); }
    if (r) { p.roughnessMap = r; p.roughness = 1; if (d.metal_map) { p.metalnessMap = r; p.metalness = 1; } }
    if (n) { p.normalMap = n; p.normalScale = new THREE.Vector2(d.nstr ?? 1, d.nstr ?? 1); }
    key += 'uv';
  } else if (d.kind === 'atlas' && alb) { p.map = alb; p.color.setRGB(1, 1, 1); key += 'A'; }
  const m = new THREE.MeshStandardMaterial(p);
  m.name = d.name || ''; patch(m, uniforms, defines, key + (lm ? 'L' : ''));
  if (/^(fire|fire2|flamelet)$/.test(m.name)) FLAMES.push(m);
  return m;
}
async function sky() {
  try {
    const t = await loadTex('sky.jpg', true, 1.2e6);
    t.mapping = THREE.EquirectangularReflectionMapping; return t;
  } catch (e) {
    const c = document.createElement('canvas'); c.width = 8; c.height = 256; const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#0b1220'); g.addColorStop(0.47, '#4d5a72'); g.addColorStop(0.5, '#1d2a3a'); g.addColorStop(1, '#05080d');
    x.fillStyle = g; x.fillRect(0, 0, 8, 256);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.mapping = THREE.EquirectangularReflectionMapping; return t;
  }
}

// ---------- plants: their own meshes and pictures, lit by the probe (they are not in the light maps)
let plantRoot = null;
async function plants() {
  try {
    const gl = new GLTFLoader();
    const bytes = await fetchBytes('plants.glb.gz', 5e6);
    const g = await gl.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '');
    const root = g.scene; root.position.set(-0.35, -31.8, -3.4); root.updateMatrixWorld(true);
    const box = new THREE.Box3();
    root.traverse((o) => {
      if (!o.isMesh) return;
      box.setFromObject(o); const c = box.getCenter(new THREE.Vector3());
      o.userData.outside = -c.z > 8.2;   // on the terrace
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (m.map) m.map.anisotropy = ANISO;
        if (m.transparent || m.alphaTest > 0 || m.alphaMap) { m.alphaTest = 0.5; m.transparent = false; m.depthWrite = true; }
        m.side = THREE.DoubleSide; m.userData.plant = true;
      }
    });
    scene.add(root); plantRoot = root;
  } catch (e) { console.warn('plants not loaded', e); }
}

// ---------- reflections: one probe in the middle of the living area
const envRTs = [];
function setProbes(list) {
  PROBES = list.slice(0, 3); ENVU.uNProbe.value = PROBES.length;
  PROBES.forEach((pr, i) => { ENVU.uProbe.value[i].copy(W3(...pr.p)); const [a, b] = box3(pr.min, pr.max); ENVU.uBoxMin.value[i].copy(a); ENVU.uBoxMax.value[i].copy(b); });
}
function regionOf(v) { for (let i = 0; i < PROBES.length; i++) { const a = ENVU.uBoxMin.value[i], b = ENVU.uBoxMax.value[i]; if (v.x > a.x - 0.3 && v.y > a.y - 0.3 && v.z > a.z - 0.3 && v.x < b.x + 0.3 && v.y < b.y + 0.3 && v.z < b.z + 0.3) return i; } return -1; }
function captureProbe() {
  for (const g of glassMeshes) g.visible = false;
  if (plantRoot) plantRoot.visible = false;
  const hidden = [];
  for (const mesh of meshes) mesh.material.forEach((m) => { if (m.userData.glass) { hidden.push([m, m.visible]); m.visible = false; } });
  const pm = new THREE.PMREMGenerator(renderer);
  PROBES.forEach((pr, i) => {
    const cam = new THREE.CubeCamera(0.05, 300, cubeRTs[i]); cam.position.copy(ENVU.uProbe.value[i]);
    cam.update(renderer, scene); envRTs[i] = pm.fromCubemap(cubeRTs[i].texture);
  });
  pm.dispose();
  for (const g of glassMeshes) g.visible = true;
  for (const [m, v] of hidden) m.visible = v;
  ENVU.envMap1.value = (envRTs[1] || envRTs[0]).texture; ENVU.envMap2.value = (envRTs[2] || envRTs[0]).texture;
  for (const mesh of meshes) for (const m of mesh.material) if (m.isMeshStandardMaterial) { m.envMap = envRTs[0].texture; m.envMapIntensity = Q.has('env') ? +Q.get('env') : 1; m.needsUpdate = true; }
  if (plantRoot) {
    plantRoot.visible = true;
    plantRoot.traverse((o) => {
      if (!o.isMesh) return;
      const c = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()), k = regionOf(c);
      o.material = (Array.isArray(o.material) ? o.material : [o.material]).map((m) => { const n = m.clone(); n.envMap = envRTs[Math.max(0, k)].texture; n.envMapIntensity = k < 0 ? (Q.has('pout') ? +Q.get('pout') : 1.3) : (Q.has('pin') ? +Q.get('pin') : 1.5); n.needsUpdate = true; return n; });
      if (o.material.length === 1) o.material = o.material[0];
    });
  }
}

// ---------- post: MSAA HDR target, bloom on lamps and flames, filmic tone, the photos' grade
let composer, bloom, grade, lut3d = null;
async function loadLut() {
  let b; try { b = await fetchBytes('agx.bin', 700e3); } catch (e) { console.warn('no colour table, plain curve', e); grade.uniforms.uN.value = 0; return; }
  const N = 49, u = new Uint16Array(b.buffer, b.byteOffset, N * N * N * 3), f = new Float32Array(N * N * N * 4);
  for (let i = 0; i < N * N * N; i++) { f[i * 4] = u[i * 3] / 65535; f[i * 4 + 1] = u[i * 3 + 1] / 65535; f[i * 4 + 2] = u[i * 3 + 2] / 65535; f[i * 4 + 3] = 1; }
  const t = new THREE.Data3DTexture(f, N, N, N); t.format = THREE.RGBAFormat; t.type = THREE.FloatType; t.internalFormat = 'RGBA16F';
  t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping; t.unpackAlignment = 1; t.needsUpdate = true;
  lut3d = t; grade.uniforms.tLut.value = t; grade.uniforms.uN.value = N;
}
function post() {
  const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: Q.has('msaa') ? +Q.get('msaa') : 4 });
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), Q.has('bloom') ? +Q.get('bloom') : 0.22, 0.35, 2.5);
  composer.addPass(bloom);
  const gdefs = Q.get('dbg') === 'log' || Q.has('log') ? { DBG_LOG: 1 } : {};
  grade = new ShaderPass({   // linear light -> Blender AgX + Medium High Contrast -> display, with a little dither against banding
    defines: gdefs,
    uniforms: { tDiffuse: { value: null }, tLut: { value: null }, uN: { value: 49 }, uExp: { value: EXPOSURE }, uGain: { value: new THREE.Vector3(...(Q.has('gain') ? Q.get('gain').split(',').map(Number) : [1, 1, 1])) } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
    fragmentShader: /* glsl */`precision highp sampler3D;
      #ifdef DBG_LOG
        #define DBGL 1
      #else
        #define DBGL 0
      #endif
      uniform sampler2D tDiffuse; uniform sampler3D tLut; uniform float uN, uExp; uniform vec3 uGain; varying vec2 vUv;
      void main() {
        vec3 c = max( texture2D( tDiffuse, vUv ).rgb * uExp * uGain, vec3( 0.0 ) );
        vec3 s = clamp( ( log2( max( c, vec3( 6.2e-5 ) ) ) + 14.0 ) / 20.0, 0.0, 1.0 );
        vec3 o = uN > 0.5 ? texture( tLut, s * ( ( uN - 1.0 ) / uN ) + 0.5 / uN ).rgb : pow( c / ( 1.0 + c ), vec3( 1.0 / 2.2 ) );
        #ifdef DBG_LOG
          o = s;
        #endif
        float n = fract( sin( dot( gl_FragCoord.xy, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
        gl_FragColor = vec4( o + ( n - 0.5 ) / 255.0 * ( 1.0 - float( DBGL ) ), 1.0 );
      }`,
  });
  composer.addPass(grade);
}
function resize() {
  const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); bloom.resolution.set(w / 2, h / 2); }
  dirty = 2;
}

// ---------- walking: the floor plan (white = walkable), 5 cm cells
const NAV = { x0: -0.4, y1: 12.6, cs: 0.05, xmax: 99 };
async function loadNav() {
  if (meta.nav) Object.assign(NAV, meta.nav);   // made from the geometry (tools/nav2.py)
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = 'nav.png' + VER; });
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const x = c.getContext('2d'); x.drawImage(img, 0, 0);
  const d = x.getImageData(0, 0, img.width, img.height).data, w = img.width, h = img.height, a = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) a[i] = d[i * 4] > 0 ? 1 : 0;
  return { w, h, a };
}
function cellOf(X, Z) { return [Math.floor((X - NAV.x0) / NAV.cs), Math.floor((NAV.y1 + Z) / NAV.cs)]; }
function walkable(X, Z) {
  if (!navGrid || X > NAV.xmax) return false;
  const [i, j] = cellOf(X, Z);
  return i >= 0 && j >= 0 && i < navGrid.w && j < navGrid.h && navGrid.a[j * navGrid.w + i] === 1;
}
function clear(X, Z, r = NAV.r ?? 0.12) {   // the geometry plan already leaves a body's width from walls (nav2.py)
  if (!walkable(X, Z)) return false;
  for (let k = 0; k < 8; k++) { const t = (k / 8) * Math.PI * 2; if (!walkable(X + Math.cos(t) * r, Z + Math.sin(t) * r)) return false; }
  return true;
}
function lineClear(ax, az, bx, bz) {
  const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 0.04));
  for (let k = 0; k <= n; k++) { const t = k / n; if (!clear(ax + (bx - ax) * t, az + (bz - az) * t)) return false; }
  return true;
}
function findPath(ax, az, bx, bz) {   // A* on 10 cm cells, then pulled straight
  if (lineClear(ax, az, bx, bz)) return [[ax, az], [bx, bz]];
  const S = 1, w = Math.ceil(navGrid.w / S), h = Math.ceil(navGrid.h / S), cs = NAV.cs * S;
  const ok = (i, j) => i >= 0 && j >= 0 && i < w && j < h && clear(NAV.x0 + (i + 0.5) * cs, -NAV.y1 + (j + 0.5) * cs);
  const ci = (X) => Math.floor((X - NAV.x0) / cs), cj = (Z) => Math.floor((NAV.y1 + Z) / cs);
  const si = ci(ax), sj = cj(az), ti = ci(bx), tj = cj(bz);
  const G = new Float32Array(w * h).fill(Infinity), P = new Int32Array(w * h).fill(-1), closed = new Uint8Array(w * h);
  const heap = []; const push = (f, k) => { heap.push([f, k]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  const s = sj * w + si, goal = tj * w + ti; G[s] = 0; push(0, s); let found = false;
  while (heap.length) {
    const [, k] = pop(); if (closed[k]) continue; closed[k] = 1; if (k === goal) { found = true; break; }
    const i = k % w, j = (k / w) | 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue; const ni = i + di, nj = j + dj; const nk = nj * w + ni;
      if (nk !== goal && !ok(ni, nj)) continue;
      const g = G[k] + (di && dj ? 1.4142 : 1);
      if (g < G[nk]) { G[nk] = g; P[nk] = k; push(g + Math.hypot(ti - ni, tj - nj), nk); }
    }
  }
  if (!found) return null;
  const pts = []; for (let k = goal; k !== -1; k = P[k]) pts.push([NAV.x0 + ((k % w) + 0.5) * cs, -NAV.y1 + (((k / w) | 0) + 0.5) * cs]);
  pts.reverse(); pts[0] = [ax, az]; pts[pts.length - 1] = [bx, bz];
  const out = [pts[0]]; let i = 0;
  while (i < pts.length - 1) { let j = pts.length - 1; while (j > i + 1 && !lineClear(pts[i][0], pts[i][1], pts[j][0], pts[j][1])) j--; out.push(pts[j]); i = j; }
  return out;
}

// ---------- camera state
const cam = { x: 0, z: 0, yaw: 0, pitch: -0.05, ty: 0, tp: -0.05, vx: 0, vz: 0, fov: camera.fov, tfov: camera.fov };
let path = null, pathT = 0, pathLen = 0, pathSpeed = 1.35, dirty = 2;
const keys = new Set();
function place(x, y, yaw = 0, pitch = -0.05) { const p = W3(x, y); cam.x = p.x; cam.z = p.z; cam.yaw = cam.ty = yaw; cam.pitch = cam.tp = pitch; cam.vx = cam.vz = 0; path = null; dirty = 2; }
function nearestClear(X, Z) {   // a room button may name a spot next to furniture: walk to the closest free floor
  if (clear(X, Z)) return [X, Z];
  for (let r = NAV.cs; r < 1.6; r += NAV.cs) for (let k = 0; k < 24; k++) { const t = (k / 24) * Math.PI * 2, x = X + Math.cos(t) * r, z = Z + Math.sin(t) * r; if (clear(x, z)) return [x, z]; }
  return null;
}
function walkTo(X, Z, faceAfter) {
  const q = nearestClear(X, Z); if (!q) return false; [X, Z] = q;
  const p = findPath(cam.x, cam.z, X, Z); if (!p) return false;
  let L = 0; for (let i = 1; i < p.length; i++) L += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
  path = p; pathT = 0; pathLen = L; pathSpeed = Math.min(1.6, 0.9 + L * 0.12); path.face = faceAfter; dirty = 2; return true;
}
function pathPoint(s) {
  let acc = 0;
  for (let i = 1; i < path.length; i++) { const a = path[i - 1], b = path[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (acc + l >= s || i === path.length - 1) { const t = l ? Math.min(1, (s - acc) / l) : 1; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; } acc += l; }
  return path[path.length - 1];
}
function step(dt) {
  let moving = false;
  if (path) {   // ease in, glide, ease out
    const T = pathLen / pathSpeed + 0.6; pathT = Math.min(T, pathT + dt);
    const u = pathT / T, e = u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u);
    const [x, z] = pathPoint(e * pathLen); cam.x = x; cam.z = z; moving = true;
    if (path.face !== undefined) { let d = path.face - cam.ty; d = Math.atan2(Math.sin(d), Math.cos(d)); cam.ty += d * Math.min(1, dt * 2.2); }
    if (pathT >= T) { if (path.face !== undefined) cam.ty = cam.ty; path = null; }
  }
  let fx = 0, fz = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) fz -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) fz += 1;
  if (keys.has('KeyA')) fx -= 1;
  if (keys.has('KeyD')) fx += 1;
  if (keys.has('ArrowLeft')) cam.ty += dt * 1.4;
  if (keys.has('ArrowRight')) cam.ty -= dt * 1.4;
  if (fx || fz) path = null;
  const sp = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 2.6 : 1.4, n = Math.hypot(fx, fz) || 1;
  const s = Math.sin(cam.yaw), c = Math.cos(cam.yaw);
  const tx = ((fx * c + fz * s) / n) * sp * (fx || fz ? 1 : 0), tz = ((-fx * s + fz * c) / n) * sp * (fx || fz ? 1 : 0);
  const k = 1 - Math.exp(-dt * 9); cam.vx += (tx - cam.vx) * k; cam.vz += (tz - cam.vz) * k;
  if (Math.hypot(cam.vx, cam.vz) > 1e-3) {
    const nx = cam.x + cam.vx * dt, nz = cam.z + cam.vz * dt;
    if (clear(nx, nz)) { cam.x = nx; cam.z = nz; }
    else if (clear(nx, cam.z)) { cam.x = nx; cam.vz *= 0.5; }
    else if (clear(cam.x, nz)) { cam.z = nz; cam.vx *= 0.5; }
    else { cam.vx = cam.vz = 0; }
    moving = true;
  }
  const kl = 1 - Math.exp(-dt * 16);
  const dy = cam.ty - cam.yaw, dp = cam.tp - cam.pitch, df = cam.tfov - cam.fov;
  cam.yaw += dy * kl; cam.pitch += dp * kl; cam.fov += df * kl;
  if (Math.abs(dy) > 1e-5 || Math.abs(dp) > 1e-5 || Math.abs(df) > 1e-3) moving = true;
  camera.position.set(cam.x, EYE, cam.z); camera.rotation.set(cam.pitch, cam.yaw, 0);
  if (Math.abs(camera.fov - cam.fov) > 1e-4) { camera.fov = cam.fov; camera.updateProjectionMatrix(); }
  return moving;
}

// ---------- input
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
const ring = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.2, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.0, depthWrite: false, toneMapped: false }));
ring.renderOrder = 10;
function pick(e) {
  const r = canvas.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera); const hit = ray.intersectObjects(meshes, false)[0];
  if (!hit) return null;
  const n = hit.face ? hit.face.normal.clone() : new THREE.Vector3(0, 1, 0);
  return { p: hit.point, floor: n.y > 0.8 && hit.point.y < 0.25 && clear(hit.point.x, hit.point.z) };
}
let down = null;
canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); down = { x: e.clientX, y: e.clientY, t: performance.now(), yaw: cam.ty, pitch: cam.tp, moved: false }; canvas.classList.add('drag'); hideHelp(); });
canvas.addEventListener('pointermove', (e) => {
  if (down) {
    const dx = e.clientX - down.x, dy = e.clientY - down.y; if (Math.hypot(dx, dy) > 4) down.moved = true;
    const k = (camera.fov * Math.PI) / 180 / canvas.clientHeight;
    cam.ty = down.yaw + dx * k * 1.1; cam.tp = Math.max(-1.2, Math.min(1.2, down.pitch + dy * k * 1.1)); dirty = 2;
  } else if (e.pointerType === 'mouse' && meta) {
    const h = pick(e); const show = !!(h && h.floor); ring.material.opacity = show ? 0.55 : 0;
    if (show) ring.position.set(h.p.x, 0.012, h.p.z); dirty = 2;
  }
});
function endDrag(e) {
  if (!down) return; const d = down; down = null; canvas.classList.remove('drag');
  if (!d.moved && performance.now() - d.t < 500 && meta) {
    const h = pick(e);
    if (h && h.floor) { walkTo(h.p.x, h.p.z); }
    else if (h) { const dx = h.p.x - cam.x, dz = h.p.z - cam.z; cam.ty = Math.atan2(-dx, -dz); dirty = 2; }
  }
}
canvas.addEventListener('pointerup', endDrag); canvas.addEventListener('pointercancel', () => { down = null; canvas.classList.remove('drag'); });
canvas.addEventListener('wheel', (e) => { e.preventDefault(); cam.tfov = Math.max(40, Math.min(75, cam.tfov + e.deltaY * 0.02)); dirty = 2; }, { passive: false });
addEventListener('keydown', (e) => { if (e.target.tagName === 'BUTTON' && (e.code === 'Space' || e.code === 'Enter')) return; keys.add(e.code); if (/^(Key[WASD]|Arrow)/.test(e.code)) { e.preventDefault(); hideHelp(); } dirty = 2; });
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
let helpHidden = false; function hideHelp() { if (helpHidden) return; helpHidden = true; setTimeout(() => $('#help').classList.add('hide'), 2500); }

// ---------- places
const PLACES = [
  ['Living room', 2.6, 6.2, 0.55],
  ['Kitchen', 5.2, 4.6, -2.6],
  ['Dining', 2.2, 3.6, 2.3],
  ['Terrace', 3.9, 9.5, 0.0],
];
function buttons() {
  const fs = $('#fs');
  if (fs) {
    if (!document.documentElement.requestFullscreen) fs.remove();
    else {
      fs.onclick = () => { (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {}); canvas.focus(); };
      document.addEventListener('fullscreenchange', () => { fs.textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen'; });
    }
  }
  const nav = $('#rooms');
  for (const [name, x, y, yaw] of meta.rooms || PLACES) {
    const b = document.createElement('button'); b.textContent = name;
    b.onclick = () => { const p = W3(x, y); if (!walkTo(p.x, p.z, yaw)) place(x, y, yaw); };
    nav.appendChild(b);
  }
}

// ---------- loop
const FLAMES = [];   // the fireplace and the fire bowls breathe a little, so the room never looks frozen
function flicker(t) {
  FLAMES.forEach((m, i) => { const s = t * 1.7 + i * 1.3; m.emissiveIntensity = 0.9 + 0.07 * Math.sin(s * 3.1) + 0.05 * Math.sin(s * 7.3 + 1.1) + 0.03 * Math.sin(s * 13.7 + 2.3); });
}
let last = performance.now(), fpsN = 0, fpsT = 0;
let ema = 0.016, slowFor = 0, baseDpr = 0;
function adapt(rawDt) {   // a slower card gets fewer pixels instead of a stutter
  ema += (rawDt - ema) * 0.05;
  if (ema > 0.026) slowFor += rawDt; else slowFor = 0;
  if (slowFor > 1.0) {
    const pr = renderer.getPixelRatio();
    if (!baseDpr) baseDpr = pr;
    if (pr > Math.max(0.55, baseDpr * 0.5)) { renderer.setPixelRatio(pr * 0.85); resize(); }
    slowFor = 0; ema = 0.02;
  }
}
function frame(now) {
  requestAnimationFrame(frame);
  const raw = (now - last) / 1000, dt = Math.min(0.05, raw); last = now;
  if (raw < 0.5) adapt(raw);
  const moving = step(dt);
  if (FLAMES.length && !Q.has('still')) { flicker(now / 1000); dirty = Math.max(dirty, 1); }
  if (moving || dirty > 0 || Q.has('always')) { composer.render(dt); RT.frames++; dirty = Math.max(0, dirty - 1); }
  if (Q.has('fps')) { fpsN++; fpsT += dt; if (fpsT > 0.5) { $('#fps').textContent = (fpsN / fpsT).toFixed(0) + ' fps'; fpsN = 0; fpsT = 0; } }
}
async function main() {
  if (Q.has('fps')) $('#fps').style.display = 'block';
  post(); resize(); addEventListener('resize', resize);
  meta = await (await fetch('geo.json' + VER)).json(); PIECES = meta.pieces || {};
  await Promise.all([build(), loadLut(), plants()]);
  scene.add(ring);
  $('#status').textContent = 'Lighting the rooms…';
  setProbes(meta.probes || PROBES);
  const st = Q.get('at'); const s = st ? st.split(',').map(Number) : (meta.start || [4.4, 7.05, 0, -0.06]);
  place(s[0], s[1], s[2] || 0, s[3] ?? -0.06);
  captureProbe();
  renderer.compile(scene, camera);
  buttons();
  step(0); composer.render(0);
  RT.ready = true; RT.place = place; RT.walkTo = (x, y, yaw) => { const p = W3(x, y); return walkTo(p.x, p.z, yaw); };
  RT.render = () => { step(0); composer.render(0); return true; };
  RT.hide = (names) => { for (const mesh of meshes) mesh.material.forEach((m) => { if (names.includes(m.name)) m.visible = false; }); return true; };
  RT.renderAt = (x, y, h, yaw, pitch, fov) => { const p = W3(x, y, h); camera.position.copy(p); camera.rotation.set(pitch, yaw, 0); camera.fov = fov; camera.updateProjectionMatrix(); composer.render(0); return true; };
  RT.cam = cam; RT.camera = camera; RT.renderer = renderer; RT.scene = scene; RT.ENVU = ENVU; RT.setProbes = setProbes; RT.captureProbe = captureProbe; RT.grade = grade; RT.bloom = bloom;
  $('#load').classList.add('done');
  requestAnimationFrame(frame);
}
main().catch((e) => { console.error(e); $('#status').textContent = 'Could not load: ' + e.message; RT.error = String(e && e.stack || e); });
