/* BH kit: shared three.js plumbing for The Beyond Horizon concepts. Each page brings its own world, look and interaction. */
(function(){
const BH=window.BH={SC:'a',t:0,mob:innerWidth<760};
BH.glow=(()=>{const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d');const r=g.createRadialGradient(32,32,0,32,32,32);r.addColorStop(0,'rgba(255,255,255,1)');r.addColorStop(.35,'rgba(255,255,255,.55)');r.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=r;g.fillRect(0,0,64,64);return new THREE.CanvasTexture(c)})();
BH.init=function(o){
  const cv=document.getElementById('gl');let R;try{R=new THREE.WebGLRenderer({canvas:cv,antialias:true,alpha:!!o.alpha})}catch(e){return null}
  R.setPixelRatio(Math.min(devicePixelRatio,1.5));R.outputColorSpace=THREE.SRGBColorSpace;R.toneMapping=THREE.ACESFilmicToneMapping;R.toneMappingExposure=o.exposure||1;
  const S=new THREE.Scene();if(!o.alpha)S.background=new THREE.Color(o.bg);if(o.fog)S.fog=new THREE.Fog(o.bg,o.fog[0],o.fog[1]);
  if(o.env){const c=document.createElement('canvas');c.width=512;c.height=256;const g=c.getContext('2d');const gr=g.createLinearGradient(0,0,0,256);o.env.forEach((x,i)=>gr.addColorStop(i/(o.env.length-1),x));g.fillStyle=gr;g.fillRect(0,0,512,256);
    const tx=new THREE.CanvasTexture(c);tx.mapping=THREE.EquirectangularReflectionMapping;tx.colorSpace=THREE.SRGBColorSpace;S.environment=new THREE.PMREMGenerator(R).fromEquirectangular(tx).texture}
  S.add(new THREE.HemisphereLight(o.sky||0xffffff,o.ground||0x222222,o.hemi||1.1));const d=new THREE.DirectionalLight(0xffffff,o.sun||1.2);d.position.set(8,16,10);S.add(d);
  const cam=new THREE.PerspectiveCamera(o.fov||38,1,.1,500);
  const size=()=>{BH.mob=innerWidth<760;R.setSize(innerWidth,innerHeight,false);cam.aspect=innerWidth/innerHeight;cam.fov=BH.mob?(o.fov||38)+14:(o.fov||38);cam.updateProjectionMatrix()};size();addEventListener('resize',size);
  BH.R=R;BH.S=S;BH.cam=cam;BH.cp=new THREE.Vector3(...(o.start||[20,14,30]));BH.ct=new THREE.Vector3(0,2,0);BH.cams=o.cams||{};
  return BH};
BH.loop=function(fn){let last=performance.now();
  function f(now){const dt=Math.min(.05,(now-last)/1000);last=now;BH.t+=dt;
    let c=BH.cams[BH.SC];if(typeof c==='function')c=c(BH.t);
    if(c){const p=new THREE.Vector3(...c[0]),q=new THREE.Vector3(...c[1]);if(BH.mob)p.sub(q).multiplyScalar(1.3).add(q);BH.cp.lerp(p,.03);BH.ct.lerp(q,.045)}
    BH.cam.position.copy(BH.cp);BH.cam.lookAt(BH.ct);fn(dt,BH.t,BH.SC);BH.R.render(BH.S,BH.cam);requestAnimationFrame(f)}
  requestAnimationFrame(f)};
BH.pick=function(e,objs){const r=new THREE.Raycaster(),n=new THREE.Vector2(e.clientX/innerWidth*2-1,-(e.clientY/innerHeight)*2+1);r.setFromCamera(n,BH.cam);const h=r.intersectObjects(objs,true);return h.length?h[0].object:null};
BH.sprite=function(col,s){const m=new THREE.Sprite(new THREE.SpriteMaterial({map:BH.glow,color:col,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}));m.scale.setScalar(s||2);return m};
BH.ease=(a,b,k)=>a+(b-a)*k;
document.addEventListener('DOMContentLoaded',()=>{
  const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting)BH.SC=e.target.dataset.scene}),{rootMargin:'-45% 0px -45% 0px'});
  document.querySelectorAll('[data-scene]').forEach(s=>io.observe(s));
  const rv=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('on');rv.unobserve(e.target)}}),{threshold:.15});
  document.querySelectorAll('.rv').forEach(e=>rv.observe(e));
  setTimeout(()=>document.body.classList.add('ready'),300)});
})();
