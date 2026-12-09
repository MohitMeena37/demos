// Beyond Horizon tee: a CLO-simulated garment with
//  - the real BH logo as a woven chest patch, a back print and three front prints that glow after dark,
//  - a jersey material,
//  - living-cloth vertex motion (breeze, gust swing, cursor dent),
//  - a sewing morph: every vertex knows where it sits on the flat 2D pattern (from its UVs), so the
//    garment can be laid out as cut pieces and "sewn" back together,
//  - a dye front: colour changes rise from the hem like the tee is dipped in a dye bath.
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
let geoms=null, knit=null, logo=null, back=null, front=null;
// the real Beyond Horizon logo: lime BH, a magenta edge to the right, cyan under (thebeyondhorizon.com)
export const LIME='#b0ff57',MAG='#ff0080',CYAN='#00ffff',GLOW={value:0};
const SANS='"Inter Variable",Inter,system-ui,sans-serif';
export function bhMark(g,cx,cy,size,o={}){g.save();g.textAlign='center';g.textBaseline='middle';g.font=`900 ${size}px ${SANS}`;try{g.letterSpacing=(-size*.045).toFixed(1)+'px'}catch(e){}
  const x=cx-size*.022;
  if(o.glitch!==false){g.fillStyle=o.cyan||CYAN;g.fillText('BH',x-size*.02,cy+size*.012);g.fillStyle=o.mag||MAG;g.fillText('BH',x+size*.028,cy)}
  g.fillStyle=o.main||LIME;g.fillText('BH',x,cy);g.restore()}
export const PRINTS=[{id:0,name:'Plain'},{id:1,name:'Glitch'},{id:2,name:'Stack'},{id:3,name:'Drop 04'}];
export const PIECES=[]; // {name,label,cx,cy} flat layout centres in tee-local metres

export async function loadTee(url='tee.json', knitUrl='knit_n.webp', onProgress){
  const loader=new GLTFLoader();
  const fl=new THREE.FileLoader(); fl.setResponseType('text');
  const txt=await new Promise((res,rej)=>fl.load(url,res,e=>onProgress&&onProgress(e.total?e.loaded/e.total:Math.min(.95,e.loaded/1.2e6)),rej));
  // glTF JSON with an inlined buffer, repacked into an in-memory GLB so nothing else is fetched
  const j=JSON.parse(txt); const b64=j.buffers[0].uri.split(',')[1]; delete j.buffers[0].uri;
  const bin=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
  const js=new TextEncoder().encode(JSON.stringify(j)); const jl=(js.length+3)&~3, bl=(bin.length+3)&~3;
  const glb=new ArrayBuffer(28+jl+bl), dv=new DataView(glb), u8=new Uint8Array(glb);
  dv.setUint32(0,0x46546C67,true); dv.setUint32(4,2,true); dv.setUint32(8,glb.byteLength,true);
  dv.setUint32(12,jl,true); dv.setUint32(16,0x4E4F534A,true); u8.fill(0x20,20,20+jl); u8.set(js,20);
  dv.setUint32(20+jl,bl,true); dv.setUint32(24+jl,0x004E4942,true); u8.set(bin,28+jl);
  const gltf=await new Promise((res,rej)=>loader.parse(glb,'',res,rej));
  knit=await new THREE.TextureLoader().loadAsync(knitUrl);
  knit.wrapS=knit.wrapT=THREE.RepeatWrapping; knit.repeat.set(.55,.55); knit.colorSpace=THREE.NoColorSpace; knit.anisotropy=8;
  // a woven chest patch, a back print and three front prints, all drawn from the real logo. Pure white in these means "ink":
  // the shader swaps it for a dark ink on a light tee and a cream ink on a dark one.
  { const cv=(w,h,draw)=>{const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d');draw(g,w,h);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.premultiplyAlpha=true;t.anisotropy=8;return t};
    const tr=(g,v)=>{try{g.letterSpacing=v}catch(e){}};
    const rr=(g,x,y,w,h,r)=>{g.beginPath();g.moveTo(x+r,y);g.arcTo(x+w,y,x+w,y+h,r);g.arcTo(x+w,y+h,x,y+h,r);g.arcTo(x,y+h,x,y,r);g.arcTo(x,y,x+w,y,r);g.closePath()};
    logo=cv(256,256,g=>{g.fillStyle='#0b0b0b';rr(g,8,8,240,240,22);g.fill();bhMark(g,128,128,134)});
    back=cv(512,560,g=>{g.fillStyle='#0b0b0b';rr(g,96,8,320,320,66);g.fill();bhMark(g,256,168,182);
      g.fillStyle='#fff';g.textAlign='center';g.font=`900 30px ${SANS}`;tr(g,'.16em');g.fillText('THE BEYOND HORIZON',262,394);g.font='500 15px monospace';tr(g,'.2em');g.fillText('26.45°N  74.64°E  ·  AJMER  ·  DROP 04',260,432);tr(g,'0px')});
    front=cv(1536,512,g=>{
      g.save();g.fillStyle='#0b0b0b';g.textAlign='center';g.textBaseline='middle';g.font=`900 300px ${SANS}`;tr(g,'-13.5px');g.fillText('BH',256-6.6+13,236+13);g.restore();bhMark(g,256,236,300);
      g.fillStyle='#fff';g.textAlign='center';g.font='500 17px monospace';tr(g,'.3em');g.fillText('THE BEYOND HORIZON',262,440);tr(g,'0px');
      g.textAlign='left';g.fillStyle='#fff';g.font=`900 92px ${SANS}`;tr(g,'-3px');['THE','BEYOND','HORIZON'].forEach((t,i)=>g.fillText(t,546,168+i*90));tr(g,'0px');
      g.fillStyle=LIME;g.fillRect(550,378,150,14);g.fillStyle='#fff';g.font='500 17px monospace';tr(g,'.24em');g.fillText('DROP 04  ·  AJMER, INDIA',550,436);tr(g,'0px');
      g.textAlign='center';g.font=`900 330px ${SANS}`;tr(g,'-10px');g.fillStyle=LIME;g.fillText('04',1024+256+16,356+12);g.lineJoin='round';g.lineWidth=9;g.strokeStyle='#fff';g.strokeText('04',1024+256+5,356);tr(g,'0px');
      g.fillStyle='#fff';g.font='500 17px monospace';tr(g,'.3em');g.fillText('DROP',1024+260,84);g.fillText('HEAVYWEIGHT  ·  26.45°N 74.64°E',1024+260,440);tr(g,'0px')}); }
  const box=new THREE.Box3().setFromObject(gltf.scene); const c=box.getCenter(new THREE.Vector3());
  gltf.scene.updateMatrixWorld(true);
  // group primitives by pattern piece (mesh name prefix before _n)
  const raw=[];
  gltf.scene.traverse(o=>{ if(!o.isMesh) return; const g=o.geometry.clone(); g.applyMatrix4(o.matrixWorld); g.translate(-c.x,-box.max.y,-c.z);
    raw.push({g,key:o.name.replace(/_\d+$/,''),rib:/^Pattern2D/.test(o.name)}); });
  const keys=[...new Set(raw.map(r=>r.key))];
  const stat=k=>{const g=raw.find(r=>r.key===k).g,p=g.attributes.position,uv=g.attributes.uv,n=p.count;let sx=0,sz=0,sy=0;
    const cor={ux:0,uy:0};let mux=0,muy=0,mx=0,my=0;for(let i=0;i<n;i++){mux+=uv.getX(i);muy+=uv.getY(i);mx+=p.getX(i);my+=p.getY(i);sz+=p.getZ(i)}mux/=n;muy/=n;mx/=n;my/=n;
    let umin=[1e9,1e9],umax=[-1e9,-1e9];
    for(let i=0;i<n;i++){const du=uv.getX(i)-mux,dv=uv.getY(i)-muy;cor.ux+=du*(p.getX(i)-mx);cor.uy+=dv*(p.getY(i)-my);
      umin[0]=Math.min(umin[0],uv.getX(i));umin[1]=Math.min(umin[1],uv.getY(i));umax[0]=Math.max(umax[0],uv.getX(i));umax[1]=Math.max(umax[1],uv.getY(i))}
    return {k,mx,my,mz:sz/n,cu:(umin[0]+umax[0])/2,cv:(umin[1]+umax[1])/2,w:(umax[0]-umin[0])*.02,h:(umax[1]-umin[1])*.02,fx:cor.ux<0?-1:1,fy:cor.uy<0?-1:1,n};};
  const S=keys.map(stat);
  const ribs=S.filter(s=>/^Pattern2D/.test(s.k)).sort((a,b)=>a.mx-b.mx);
  const rest=S.filter(s=>!/^Pattern2D/.test(s.k)).sort((a,b)=>b.n-a.n);
  const bodies=rest.slice(0,2).sort((a,b)=>b.mz-a.mz), sleeves=rest.slice(2).sort((a,b)=>a.mx-b.mx);
  // flat layout, true scale, as if on a cutting table
  const L={};
  if(bodies[0])L[bodies[0].k]={x:-.30,y:-.40,d:0,label:'01 · Front',sub:'Cut 1'};
  if(bodies[1])L[bodies[1].k]={x:.30,y:-.40,d:.1,label:'02 · Back',sub:'Cut 1',fl:-1}; // laid face up, so its print reads the right way round
  if(sleeves[0])L[sleeves[0].k]={x:-.31,y:.12,d:.3,label:'03 · Sleeve',sub:'Cut 2'};
  if(sleeves[1])L[sleeves[1].k]={x:.31,y:.12,d:.36,label:'',sub:''};
  ribs.forEach((r,i)=>L[r.k]={x:(i-1)*.36,y:-.9,d:.55+i*.05,label:i===1?'04 · Rib':'',sub:i===1?'1×1, cut 3':''});
  PIECES.length=0;
  for(const s2 of S){const l=L[s2.k];if(!l||!l.label)continue;
    const isRib=/^Pattern2D/.test(s2.k), right=l.x>0&&!isRib;
    const lx=isRib?ribs[0]&&L[ribs[0].k].x-ribs[0].w/2-.04:right?l.x+s2.w/2+.04:l.x-s2.w/2-.04;
    PIECES.push({label:l.label,sub:l.sub,cx:lx,cy:l.y,al:right?'l':'r'})}
  geoms=raw.map(r=>{const s=S.find(q=>q.k===r.key),l=L[r.key]||{x:0,y:0,d:0},g=r.g,uv=g.attributes.uv,n=g.attributes.position.count;
    const flat=new Float32Array(n*3),del=new Float32Array(n);
    for(let i=0;i<n;i++){flat[i*3]=l.x+(uv.getX(i)-s.cu)*.02*s.fx*(l.fl||1);flat[i*3+1]=l.y+(uv.getY(i)-s.cv)*.02*s.fy;flat[i*3+2]=0;del[i]=l.d}
    g.setAttribute('aFlat',new THREE.BufferAttribute(flat,3));g.setAttribute('aDelay',new THREE.BufferAttribute(del,1));
    g.computeBoundingSphere();g.boundingSphere.radius*=2.2; // flat layout is wider than the garment
    return {g,rib:r.rib};});
  // one mesh for the cloth and one for the rib, instead of one per pattern piece: far fewer draw calls
  const mergeG=list=>{const names=Object.keys(list[0].attributes).filter(n=>list.every(g=>g.attributes[n])),out=new THREE.BufferGeometry();let nv=0,ni=0;for(const g of list){nv+=g.attributes.position.count;ni+=g.index?g.index.count:g.attributes.position.count}
    for(const n of names){const is=list[0].attributes[n].itemSize,a=new Float32Array(nv*is);let o=0;for(const g of list){const s=g.attributes[n];for(let i=0;i<s.count;i++)for(let k=0;k<is;k++)a[o++]=s.getComponent(i,k)}out.setAttribute(n,new THREE.BufferAttribute(a,is))}
    const ix=new Uint32Array(ni);let o=0,b=0;for(const g of list){const c=g.attributes.position.count;if(g.index)for(let i=0;i<g.index.count;i++)ix[o++]=g.index.getX(i)+b;else for(let i=0;i<c;i++)ix[o++]=i+b;b+=c}
    out.setIndex(new THREE.BufferAttribute(ix,1));out.computeBoundingSphere();out.boundingSphere.radius*=2.2;return out};
  {const A=geoms.filter(q=>!q.rib).map(q=>q.g),B=geoms.filter(q=>q.rib).map(q=>q.g);geoms=[];if(A.length)geoms.push({g:mergeG(A),rib:false});if(B.length)geoms.push({g:mergeG(B),rib:true})}
  return {height:box.max.y-box.min.y,width:box.max.x-box.min.x};
}

export class Tee{
  constructor({color='#e9e4da',gsm=400,morph=1}={}){
    this.group=new THREE.Group();
    this.u={uTime:{value:0},uAmp:{value:0},uFreq:{value:1},uPush:{value:new THREE.Vector3(0,-.3,1)},uPushS:{value:0},uSwing:{value:0},uH:{value:.7},uWrk:{value:0},
      uMorph:{value:morph},uGrabP:{value:new THREE.Vector3(0,-.4,.1)},uGrabD:{value:new THREE.Vector3()},uGrabR:{value:.24},uCrumple:{value:0},uColA:{value:new THREE.Color(color)},uColB:{value:new THREE.Color(color)},uDye:{value:.2},uLogo:{value:logo},uBack:{value:back},uFront:{value:front},uPr:{value:0},uGlow:GLOW};this.pr=0;
    this.body=this.mat(false); this.rib=this.mat(true);
    for(const {g,rib} of geoms){ const m=new THREE.Mesh(g,rib?this.rib:this.body); this.group.add(m); }
    this.sw=0; this.sv=0; this.gust=0; this.dyeT=1; this.hex=color; this.setGsm(gsm); this.setColor(color,true);
  }
  mat(rib){
    const m=new THREE.MeshPhysicalMaterial({color:0xffffff,roughness:.86,metalness:0,sheen:1,sheenRoughness:.55,sheenColor:new THREE.Color(1,1,1),
      normalMap:knit,normalScale:new THREE.Vector2(.5,.5),side:THREE.DoubleSide,envMapIntensity:.9});
    const u=this.u, ribK=rib?.9:1;
    m.onBeforeCompile=sh=>{
      Object.assign(sh.uniforms,u);
      sh.vertexShader=sh.vertexShader.replace('#include <common>',`#include <common>
uniform float uTime,uAmp,uFreq,uPushS,uSwing,uH,uWrk,uMorph,uGrabR,uCrumple; uniform vec3 uPush,uGrabP,uGrabD;
attribute vec3 aFlat; attribute float aDelay; varying float vLy,vLx,vMt,vLz;
vec3 clothD(vec3 p){
  float w=smoothstep(0.03,uH,-p.y); w=w*(0.35+0.65*w);
  float t=uTime*uFreq;
  float a=sin(p.y*9.0-t*1.7+p.x*3.0)*0.6+sin(p.y*17.0+p.x*11.0-t*2.9)*0.25+sin(p.x*21.0-t*2.2+p.y*5.)*0.15;
  vec3 d=vec3(sin(t*.8+p.y*4.)*.35, 0.0, a)*uAmp*w;
  d.x+= sin(p.y*6.0-t*1.1)*uAmp*.4*w;
  float wb=smoothstep(0.12,0.3,-p.y); d.z+= (sin(p.y*58.0+p.x*9.0)*0.6+sin(p.y*31.0-p.x*17.0)*0.4)*uWrk*wb;
  d.z+= uSwing*w*0.9; d.y+= -abs(uSwing)*w*0.12;
  vec3 q=p-uPush; float r=length(q.xy); float f=exp(-r*r/0.012)*uPushS*w*1.2;
  d.z-=f*0.06; d.xy+=normalize(q.xy+1e-4)*f*0.012;
  return d;
}
float mt(){ float k=clamp(uMorph*1.75-aDelay,0.,1.); return k*k*(3.-2.*k); }`).replace('#include <beginnormal_vertex>',`#include <beginnormal_vertex>
  { vec3 p0=position; vec3 D=clothD(p0); float e=0.004;
    vec3 tA=normalize(abs(objectNormal.y)<.9?cross(objectNormal,vec3(0,1,0)):cross(objectNormal,vec3(1,0,0)));
    vec3 tB=normalize(cross(objectNormal,tA));
    vec3 pa=p0+tA*e+clothD(p0+tA*e)-(p0+D); vec3 pb=p0+tB*e+clothD(p0+tB*e)-(p0+D);
    vec3 nn=normalize(cross(pa,pb)); if(dot(nn,objectNormal)<0.) nn=-nn;
    float m=mt(); objectNormal=normalize(mix(vec3(0.,0.,1.),nn,m));
    if(uCrumple>0.){ vec3 dd=position-vec3(0.,-.36,0.); vec3 nb=normalize(dd+vec3(sin(position.y*11.),sin(position.x*9.),cos(position.y*8.+position.x*6.))*.35); objectNormal=normalize(mix(objectNormal,nb,uCrumple)); } }`)
      .replace('#include <begin_vertex>',`#include <begin_vertex>
  { float m=mt(); vec3 sewn=position+clothD(position);
    vec3 fl0=aFlat+vec3(0.,0.,sign(normal.z)*.0015+sin(aFlat.x*7.+uTime*1.3)*.004+sin(aFlat.y*9.-uTime)*.003);
    transformed=mix(fl0,sewn,m); transformed.z+=sin(m*3.14159)*.22; transformed.y+=sin(m*3.14159)*.04;
    { vec3 gp=position-uGrabP; float gf=exp(-dot(gp,gp)/(uGrabR*uGrabR)); float pin=smoothstep(0.0,0.14,-position.y); transformed+=uGrabD*gf*pin*m; }
    if(uCrumple>0.){ vec3 c=vec3(0.,-.36,0.); vec3 dir=position-c; float n=sin(position.x*13.+position.y*9.)*.5+sin(position.y*17.-position.x*8.)*.5;
      vec3 ball=c+normalize(dir+1e-4)*(.1+.04*n); transformed=mix(transformed,ball,uCrumple); }
    vLy=position.y; vLx=position.x; vLz=position.z; vMt=m; }`);
      sh.fragmentShader=sh.fragmentShader.replace('#include <common>',`#include <common>
uniform vec3 uColA,uColB; uniform float uDye,uTime,uPr,uGlow; uniform sampler2D uLogo,uBack,uFront; varying float vLy,vLx,vMt,vLz; vec3 bhGlow=vec3(0.);
vec4 bhPrint(sampler2D t,vec2 uv,vec2 q,float on,vec3 inkc){vec4 s=texture2D(t,uv);vec3 c=s.rgb/max(s.a,.004);float inr=step(0.,q.x)*step(q.x,1.)*step(0.,q.y)*step(q.y,1.)*on;float isInk=smoothstep(.8,.9,min(c.r,min(c.g,c.b)));return vec4(mix(c,inkc,isInk),s.a*inr);}
float bhSat(vec3 c){return smoothstep(.15,.5,max(c.r,max(c.g,c.b))-min(c.r,min(c.g,c.b)));}`)
        .replace('#include <color_fragment>',`#include <color_fragment>
  { float n=sin(vLx*38.+uTime*2.)*.006+sin(vLx*11.-uTime*1.3)*.012;
    float lvl=uDye+n; float f=1.-smoothstep(lvl-.006,lvl+.006,vLy);
    vec3 col=mix(uColA,uColB,f);
    float band=exp(-pow((vLy-lvl)/.03,2.))*step(uDye,.04)*step(-.78,uDye);
    col*=1.-.32*band; col=mix(col,col*vec3(.92,.94,1.),band*.5);
    ${rib?'':`{ float lum=dot(col,vec3(.3,.59,.11)); vec3 inkc=lum>.3?col*.14:mix(col,vec3(.93,.9,.84),.9); vec4 p; vec2 q; float fr=step(.02,vLz);
      q=(vec2(vLx,vLy)-vec2(.062,-.226))/vec2(.05,.05); p=bhPrint(uLogo,clamp(q,0.,1.),q,fr*(1.-step(.5,uPr)),inkc);
      col=mix(col,p.rgb*(.86+.14*sin(vLx*2600.)),p.a); bhGlow+=p.rgb*p.a*bhSat(p.rgb);
      q=(vec2(vLx,vLy)-vec2(-.14,-.39))/vec2(.28,.28); p=bhPrint(uFront,vec2((clamp(q.x,0.,1.)+max(uPr,1.)-1.)/3.,clamp(q.y,0.,1.)),q,fr*step(.5,uPr),inkc);
      col=mix(col,p.rgb,p.a*.96); bhGlow+=p.rgb*p.a*bhSat(p.rgb);
      q=vec2(1.-(vLx+.13)/.26,(vLy+.405)/.285); p=bhPrint(uBack,clamp(q,0.,1.),q,step(vLz,-.06),inkc);
      col=mix(col,p.rgb,p.a*.96); bhGlow+=p.rgb*p.a*bhSat(p.rgb); bhGlow*=uGlow; }`}
    diffuseColor.rgb=col*${ribK.toFixed(2)}; }`)
        .replace('#include <normal_fragment_maps>',THREE.ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;','{ vec2 fw=fwidth(vNormalMapUv); float pps=(1.0/16.0)/max(max(fw.x,fw.y),1e-5); mapN.xy *= normalScale*mix(0.18,1.0,smoothstep(3.0,8.0,pps)); }'))
        .replace('#include <lights_fragment_begin>','{ float fm=smoothstep(0.,.4,vMt); normal=normalize(mix(normalize(vec3(normal.xy*.35,abs(normal.z)+.7)),normal,fm)); }\n#include <lights_fragment_begin>')
        .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n totalEmissiveRadiance+=bhGlow;')
        .replace('#include <dithering_fragment>','#include <dithering_fragment>\n if(!gl_FrontFacing) gl_FragColor.rgb*=mix(1.,0.55,vMt);');
    };
    m.customProgramCacheKey=()=>'tee6'+(rib?1:0);
    return m;
  }
  setGsm(gsm){ this.gsm=gsm; const k=THREE.MathUtils.clamp((gsm-160)/260,0,1); this.k=k;
    this.baseAmp=.0025+(1-k)*.012; this.u.uAmp.value=this.baseAmp; this.u.uFreq.value=1.0+(1-k)*1.3;
    this.u.uWrk.value=Math.max(0,.3-k)/.3*.0035;
    for(const m of [this.body,this.rib]){ m.transparent=k<.3; m.opacity=k<.3?.86:1; m.normalScale.setScalar((m===this.rib?.9:.55)+k*.35); m.roughness=.8+k*.1; m.sheenRoughness=.45+k*.25; m.needsUpdate=true; }
  }
  // dye: the new colour rises from the hem
  setColor(hex,now){
    if(hex===this.hex&&!now) return;
    const U=this.u;
    if(now){U.uColA.value.set(hex);U.uColB.value.set(hex);U.uDye.value=.2;this.dyeT=1}
    else{U.uColA.value.copy(U.uColB.value);U.uColB.value.set(hex);this.dyeT=0;}
    this.hex=hex; const c=new THREE.Color(hex),lum=c.r*.3+c.g*.59+c.b*.11;
    const sc=c.clone().lerp(new THREE.Color(1,1,1),.5).multiplyScalar(.22+.12*(1-lum)); this.body.sheenColor.copy(sc); this.rib.sheenColor.copy(sc);
  }
  setPrint(p){ this.pr=p; this.u.uPr.value=p; }
  grab(localP){ this.u.uGrabP.value.copy(localP); this.held=new THREE.Vector3(); }
  pull(d){ if(this.held){ const L=.085; const n=d.length(); if(n>L)d.setLength(L+(1-Math.exp(-(n-L)*6))*.03); d.z=Math.max(d.z,0); this.held.copy(d);} }
  release(){ if(this.held){ this.held=null; this.blow(.5); } }
  ghost(a){ if(this._g===a)return; this._g=a; for(const m of [this.body,this.rib]){ const tr=a<1||this.k<.3; if(m.transparent!==tr){m.transparent=tr;m.needsUpdate=true} m.opacity=a<1?a:(this.k<.3?.86:1); m.depthWrite=a>=1; } }
  blow(f=1){ this.sv+=f*(.5+(1-this.k)*1.1); this.gust=Math.min(1.6,this.gust+f); }
  update(dt,t){ dt=Math.min(dt,.05);
    const ks=18+this.k*30, kd=1.6+this.k*7.5; this.sv+=(-ks*this.sw-kd*this.sv)*dt; this.sw+=this.sv*dt;
    this.gust*=Math.exp(-dt*(1.1+this.k*2.5));
    this.u.uSwing.value=this.sw*.06;
    this.u.uAmp.value=this.baseAmp*(1+this.gust*2.2);
    this.u.uTime.value=t; this.u.uPushS.value*=Math.exp(-dt*2.5);
    { const D=this.u.uGrabD.value; this.gv=this.gv||new THREE.Vector3();
      if(this.held){ D.lerp(this.held,1-Math.exp(-dt*18)); this.gv.set(0,0,0); }
      else if(D.lengthSq()>1e-8||this.gv.lengthSq()>1e-8){ const ks=90-this.k*30, kd=5+this.k*6; this.gv.addScaledVector(D,-ks*dt).multiplyScalar(Math.exp(-kd*dt)); D.addScaledVector(this.gv,dt); } }
    if(this.dyeT<1){ this.dyeT=Math.min(1,this.dyeT+dt/1.5); const e=this.dyeT; this.u.uDye.value=-.8+.95*(e<.5?2*e*e:1-Math.pow(-2*e+2,2)/2);
      if(this.dyeT>=1){this.u.uColA.value.copy(this.u.uColB.value);this.u.uDye.value=.2} }
  }
}
let shTex=null;
export const getKnit=()=>knit;
export const getPrints=()=>({logo,back,front});   // the chest patch, the back print and the three front prints, as drawn canvases
export function makeShadow(){
  if(!shTex){ const c=document.createElement('canvas'); c.width=256; c.height=64; const g=c.getContext('2d');
    const gr=g.createRadialGradient(128,32,2,128,32,124); gr.addColorStop(0,'rgba(0,0,0,.55)'); gr.addColorStop(.45,'rgba(0,0,0,.18)'); gr.addColorStop(1,'rgba(0,0,0,0)');
    g.setTransform(1,0,0,.25,0,24); g.fillStyle=gr; g.fillRect(0,0,256,256); shTex=new THREE.CanvasTexture(c); }
  const m=new THREE.Mesh(new THREE.PlaneGeometry(1,.25),new THREE.MeshBasicMaterial({map:shTex,transparent:true,depthWrite:false,opacity:.55,toneMapped:false}));
  m.renderOrder=-1; return m;
}
