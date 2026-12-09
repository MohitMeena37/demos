// plan.js — Store 01. One description of the shop, read by the light baker (Node) and by the page.
// Units are metres. x runs across the shop, y is up, z runs from the street (+) into the shop (-).
// The glass front is the plane z = 0, the floor is y = 0.
export const W=12,D=20,H=4.4;          // inside: x -6..6, z 0..-20, ceiling at 4.4
export const GH=3.3,DH=2.5,DW=1.3;     // top of the glazing, top of the doors, half the door opening
export const FRONT={top:6.17,band0:3.46,band:1.05,bandD:.75,lint:3.05,s1:7.59,s1w:3.78,sx:.05,pier:.76,dpier:.64,base:.4,px:81.15,pcx:672.5,pgy:616,crop:[60,0,1284,640]};   // the shop front: top of the pink wall, the sign band (height, how far it stands out), the stepped centre
export const UPY=3.42;                  // the rail of the face-out row high on the walls
// what each wall bay sells, from the door to the back: left wall, right wall
export const DEPT=[['tee','tee','hood','hood','jk','jk'],['tee','sh','pt','st','shoe','shoe']];
export const BM=2.3,NB=6,PZ0=-1.6,PW=.3,PD=.36;   // bay module (pier + 2 m clear), bays per wall, front face of the first pier, pier width and depth
export const RAILY=1.88,SHELFY=2.1,LOWH=.42;       // hang rail, oak shelf, top of the low plinth under the rails
export const TRX=3.9,TRY=4.12;         // the two track rails: x = ±3.9, y = 4.12
const S0=[-0.47,0.30,0.83],SL=Math.hypot(...S0);
export const SUN=S0.map(v=>v/SL);      // toward the sun: low, from the front left
// palms across the street. Each is a flat cut-out facing the sun, used by the baker for shadows and drawn by the page:
// crown centre x, crown centre height, z, crown radius, seed. Placed by where the shadow lands:
// 1 the left neighbour's wall and the corner pier, 2 the floor inside the door, 3 the floor of the right aisle.
export const PALMS=[[-15.8,7.6,14.0,2.7,11],[-11.4,6.3,15.0,2.4,23],[-10.4,8.9,17.5,2.8,37]];
export const MAT={ // c = colour of the surface (sRGB), tx = texture, tile = metres per repeat, g = wood grain follows the long edge
  floor:{c:'#8a8782',tx:'conc',tile:3.4}, plaster:{c:'#e8e4db',tx:'plaster',tile:2.2}, slat:{c:'#ebe8e1',tx:'slat',tile:1},
  ceil:{c:'#19191b'}, oak:{c:'#b98f5e',tx:'oak',tile:1.3,g:1}, oakslat:{c:'#a9794a',tx:'oakslat',tile:1}, black:{c:'#141416'},
  white:{c:'#f0ede7',tx:'plaster',tile:1.6}, lime:{c:'#b0ff57'}, stucco:{c:'#e2d8c8',tx:'plaster',tile:2.6}, pink:{c:'#b9675f',tx:'plaster',tile:2.6,front:1}, base:{c:'#141416',front:1}, terra:{c:'#b9643f',tx:'plaster',tile:1.4}, fascia:{c:'#0d0d0f',front:1},
  pave:{c:'#9a948b',tx:'pave',tile:1.2}, asphalt:{c:'#2a2a2d',tx:'asphalt',tile:3}, kerb:{c:'#a3483b'}, dark:{c:'#2b2622',tx:'oak',tile:1.3,g:1},
  shut:{c:'#3a3d42',tx:'shut',tile:1}, cloth:{c:'#6f6a62'}};
export const bayZ=i=>PZ0-PW-1.0-i*BM;                                        // centre of wall bay i: -2.9, -5.2 ... -14.4
export const BACKZ=PZ0-NB*BM-PW+.15;                                         // where the bays end: -15.55
export const CUB={z0:BACKZ-.2,cols:7,rows:5,cw:.58,ch:.46,y0:.3,dp:.4};      // cubby wall of folded stock, left, at the back
export const FIT={z0:BACKZ-.2,n:3,w:1.37,dp:1.6};                            // fitting rooms, right, at the back
export const ISL={ // the floor fixtures. Left row x=-2.5, right row x=+2.5, a 3.5 m aisle down the middle
  hero:[1.5,-2.2], tables:[[-2.5,-4.4],[-2.5,-8.6],[-2.5,-12.4]], racks:[[-2.5,-15.6],[2.5,-11.6]],
  plinth:[2.5,-6.2,1.0,5.4,5], gond:[[2.5,-15.4,2.4]], bench:[3.5,-17.7], till:[0,-17.9,5.0], winp:[[-3.45,-.75],[3.45,-.75]], isle:[0,-5.5,2.7],
  pend:[-2.6,-5.6,-8.6,-11.6,-14.6]};
export const PROBE={x0:-5.5,nx:12,dx:1,y0:.5,ny:3,dy:1,z0:-19.5,nz:25,dz:1};   // where the light is sampled for the things that are not baked (z -19.5 .. 4.5)
let seed=11;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647};

export function buildPlan(){
  seed=11;
  const B=[],O=[],L=[],FX=[];
  // a box: size w,h,d  centre x,z  base y0. f = faces to light ('U' up 'D' down 'F' +z 'K' -z 'R' +x 'L' -x); ld = light-map texel in metres (0 = one flat value)
  const bx=(w,h,d,x,y0,z,m,o={})=>{const b={w,h,d,x,y:y0+h/2,z,ry:o.ry||0,m,ld:o.ld===undefined?.028:o.ld,f:o.f||(y0<.005?'UFKRL':'UDFKRL')};B.push(b);return b};
  const oc=(w,h,d,x,y0,z,ry=0,m='cloth')=>O.push({w,h,d,x,y:y0+h/2,z,ry,m});     // casts shadow in the bake only (stock, forms, props)
  const WW=W/2,WARM=[1,.90,.76],NEUT=[1,.95,.86],STRIP=[1,.82,.58],LIME=[.5,1,.18],MAG=[1,.06,.5],CYA=[.05,.95,1];
  const spot=(p,t,I,col=WARM,ang=26,comp=2)=>{const d=[t[0]-p[0],t[1]-p[1],t[2]-p[2]],l=Math.hypot(...d);L.push({t:'spot',p,d:d.map(v=>v/l),tg:t,I:col.map(v=>v*I),c0:Math.cos(ang*.6*Math.PI/180),c1:Math.cos(ang*Math.PI/180),r:.035,comp})};
  const omni=(p,I,col,comp=3,r=.05,dn=0)=>L.push({t:'omni',p,I:col.map(v=>v*I),r,comp,dn});   // dn=1: shines downward only (a strip or a bar)
  const tr=(s,z)=>[s*TRX,TRY-.12,z];                                                           // a spot head on a track

  // ---------------- the shell ----------------
  bx(W,.2,D,0,-.2,-D/2,'floor',{f:'U',ld:.025});
  bx(W,.2,D,0,H,-D/2,'ceil',{f:'D',ld:.09});
  bx(.2,H,D,-WW-.1,0,-D/2,'slat',{f:'R',ld:.034});
  bx(.2,H,D,WW+.1,0,-D/2,'slat',{f:'L',ld:.034});
  bx(W+.4,H,.2,0,0,-D-.1,'plaster',{f:'F',ld:.034});
  // front wall: corner piers and the beam over the glass. Outside they carry the stucco and the black fascia.
  for(const s of [-1,1])bx(.4,GH,.3,s*(WW-.2),0,-.15,'plaster',{f:s<0?'KR':'KL',ld:.04});
  bx(W,H-GH,.3,0,GH,-.15,'plaster',{f:'KD',ld:.04});
  for(let k=0;k<4;k++)bx(W,.26,.16,0,H-.26,-2.5-k*5.0,'black',{f:'DFK',ld:.1});            // steel beams under the roof
  // glazing frame (black steel): posts, the rail over the doors, the base rail
  for(const x of [-5.6,-3.5,-DW,DW,3.5,5.6])bx(.07,GH,.1,x,0,0,'black',{f:'FKRL',ld:.05});
  bx(2*DW,.08,.1,0,DH,0,'black',{f:'UDFK',ld:.05});
  for(const [a,b] of [[-5.6,-DW],[DW,5.6]])bx(b-a,.12,.1,(a+b)/2,0,0,'black',{f:'UFK',ld:.05});
  // ---------------- outside ----------------
  bx(30,.2,4.2,0,-.2,2.1,'pave',{f:'U',ld:.04});
  bx(30,.2,.26,0,-.2,4.33,'kerb',{f:'UF',ld:.1});
  bx(30,.2,11,0,-.34,9.96,'asphalt',{f:'U',ld:.09});
  // the front is a pink art deco block, taller than the shop inside: corner piers, a lintel over the glass, a black sign band that
  // stands out as a canopy, the wall over it and a tower in the middle. Its sizes are read off the picture of the shop at night,
  // which the page lays over every face that looks at the street.
  for(const s of [-1,1])bx(FRONT.pier,FRONT.top,.55,s*(WW+.5-FRONT.pier/2),0,.12,'pink',{f:'FRL',ld:.035});
  bx(W+1,FRONT.band0-FRONT.lint,.3,0,FRONT.lint,.15,'pink',{f:'FD',ld:.04});                                    // the lintel over the windows and the doors
  bx(W+1.9,FRONT.band,FRONT.bandD,0,FRONT.band0,FRONT.bandD/2,'fascia',{f:'FDURL',ld:.05});                     // the black sign band
  bx(W+1,FRONT.top-FRONT.band0-FRONT.band,.42,0,FRONT.band0+FRONT.band,.21,'pink',{f:'FU',ld:.04});            // the wall over the band
  bx(FRONT.s1w,FRONT.s1-FRONT.top,.5,FRONT.sx,FRONT.top,.25,'pink',{f:'FURL',ld:.04});                          // the tower
  for(const s of [-1,1]){
    bx(.3,FRONT.top-3.4,D,s*(WW+.35),3.4,-D/2-.155,'pink',{f:s<0?'LU':'RU',ld:.1});                             // the sides of the block, seen over the neighbours
    bx(FRONT.dpier,FRONT.lint,.3,s*(DW-.06+FRONT.dpier/2),0,.2,'pink',{f:'FKRL',ld:.035});                       // a pink pier each side of the doors
    {const x0=DW-.06+FRONT.dpier,x1=WW+.5-FRONT.pier;bx(x1-x0,FRONT.base,.16,s*(x0+x1)/2,0,.1,'base',{f:'UFK',ld:.05});   // a dark base course under each window
      // behind each window a closed back, the way a shop builds a window display: from the street you see the display, from inside a white wall
      bx(WW-x0+.02,H,.1,s*(x0+WW)/2,0,-1.25,'white',{f:'K',ld:.035});bx(.1,H,1.2,s*(x0+.05),0,-.65,'white',{f:s<0?'R':'L',ld:.04})}}
  for(const s of [-1,1]){                                                  // the neighbours: lower, shuttered
    bx(8.4,4.5,.4,s*(WW+.5+4.2),0,.0,'stucco',{f:'FU',ld:.045});
    bx(6.2,2.9,.06,s*(WW+.5+4.2),0,.22,'shut',{f:'F',ld:.045});
    bx(6.6,.5,.12,s*(WW+.5+4.2),3.0,.24,'fascia',{f:'FD',ld:.1});
    bx(.8,.62,.8,s*(DW+.95),0,.85,'terra',{f:'UFKRL',ld:.05})}             // terracotta planters by the door
  // (the palms across the street cast their shadows through PALMS, below)
  // ---------------- the side walls: white piers, and between them a bay with a low plinth, a chrome rail of tees and an oak shelf ----------------
  for(const s of [-1,1]){const xw=s*WW,inn=s<0?'R':'L';
    for(let k=0;k<=NB;k++)bx(PD,H,PW,xw-s*PD/2,0,PZ0-PW/2-k*BM,'white',{f:inn+'FK',ld:.034});
    for(let i=0;i<NB;i++){const zc=bayZ(i),dp=DEPT[s<0?0:1][i];
      bx(.6,LOWH-.04,2.0,xw-s*.3,0,zc,'white',{f:inn,ld:.03});bx(.64,.04,2.0,xw-s*.32,LOWH-.04,zc,'oak',{f:'U'+inn,ld:.03});
      bx(.42,.05,2.0,xw-s*.21,SHELFY,zc,'oak',{f:'UD'+inn,ld:.03});
      FX.push({t:'bay',s,i,z:zc,gsm:s<0?400:240});
      if(dp==='shoe'){for(let r=1;r<4;r++)bx(.34,.03,2.0,xw-s*.19,LOWH+r*.42-.03,zc,'oak',{f:'UD'+inn,ld:.03});                    // three more shelves
        for(let k=0;k<5;k++)oc(.2,.2,.33,xw-s*.2,SHELFY+.05,zc-.8+k*.4);                                                             // boxes on the top one
        for(let r=0;r<4;r++)omni([xw-s*.07,LOWH+r*.42+.37,zc],.5,STRIP,3,.02,1)}
      else{
        if(dp==='tee'){oc(.5,.82,.84,xw-s*.3,1.03,zc+.02);oc(.2,.82,.56,xw-s*.44,1.03,zc+.72,s*.45);oc(.05,.74,.6,xw-s*.47,RAILY-.88,zc-.68,-s*.42)}
        else{oc(.5,.82,.62,xw-s*.3,1.03,zc);for(const e of [-1,1])oc(.05,.78,.62,xw-s*.47,RAILY-.9,zc+e*.68,s*e*.42)}
        for(const dz of [-.72,-.24,.24,.72])oc(.3,.16,.36,xw-s*.22,SHELFY+.05,zc+dz);
        spot(tr(s,zc+.6),[xw-s*.45,1.45,zc+.7],22,WARM,25);spot(tr(s,zc-.45),[xw-s*.32,1.4,zc-.3],19,WARM,30)}
      if(s<0||i===1||i===3)for(const dz of [-.66,0,.66])oc(.05,.76,.6,xw-s*.11,UPY-.9,zc+dz)}}                                        // the face-out row high on the wall
  // ---------------- the centre island: a long oak table with a lower shelf, and a two-way stand at each end ----------------
  {const [x,z,len]=ISL.isle;
    bx(1.0,.05,len,x,.84,z,'oak',{f:'UDFKRL',ld:.03});bx(.86,.04,len-.24,x,.3,z,'oak',{f:'UDFKRL',ld:.035});
    for(const sx of [-1,1])for(const sz of [-1,1])bx(.05,.84,.05,x+sx*.44,0,z+sz*(len/2-.1),'black',{f:'FKRL',ld:.07});
    for(let k=0;k<5;k++)for(const sx of [-1,1])oc(.3,.14+((k+(sx>0?1:0))%3)*.05,.36,x+sx*.24,.89,z-len/2+.34+k*(len-.68)/4);      // stacks on the top
    for(let k=0;k<4;k++)oc(.6,.2,.4,x,.34,z-len/2+.5+k*(len-1)/3);                                                              // and on the shelf
    for(const e of [-1,1]){oc(.62,.9,.1,x,1.0,z+e*(len/2+.52));oc(.5,.03,.5,x,0,z+e*(len/2+.52))}                                  // the pieces on the stands
    for(const dz of [-.8,.8])spot([x,3.25,z+dz],[x,.9,z+dz],16,NEUT,36);
    FX.push({t:'isle',x,z,len})}
  // ---------------- cubby wall of folded stock (left, at the back) ----------------
  {const c=CUB,len=c.cols*c.cw,zc=c.z0-len/2,x0=-WW,top=c.y0+c.rows*c.ch;
    bx(c.dp,c.y0,len+.04,x0+c.dp/2,0,zc,'black',{f:'UR',ld:.05});
    bx(.03,top-c.y0,len,x0+.015,c.y0,zc,'dark',{f:'R',ld:.03});
    for(let r=0;r<=c.rows;r++)bx(c.dp,.03,len+.04,x0+c.dp/2,c.y0+r*c.ch-.015,zc,'oak',{f:'UDR',ld:.03});
    for(let k=0;k<=c.cols;k++)bx(c.dp,top-c.y0,.03,x0+c.dp/2,c.y0,c.z0-k*c.cw,'oak',{f:'FKR',ld:.03});
    for(let r=0;r<c.rows;r++)for(let k=0;k<c.cols;k++){const z=c.z0-(k+.5)*c.cw,y=c.y0+r*c.ch+.015;
      for(const dz of [-.14,.14])oc(.3,.2+((r*3+k)%3)*.045,.25,x0+.21,y,z+dz);
      omni([x0+.33,y+c.ch-.07,z],.34,STRIP,3,.02,1)}
    FX.push({t:'cubby'});
    for(let k=0;k<4;k++)spot(tr(-1,c.z0-.5-k*1.02),[x0+.3,1.5,c.z0-.5-k*1.02],15,WARM,30)}
  // ---------------- fitting rooms (right, at the back) ----------------
  {const f=FIT,x0=WW-f.dp,len=f.n*f.w;
    for(let k=0;k<=f.n;k++)bx(f.dp,2.45,.06,WW-f.dp/2,0,f.z0-k*f.w,'dark',{f:'FKL',ld:.035});
    bx(.08,.34,len+.06,x0+.04,2.45,f.z0-len/2,'dark',{f:'UDLR',ld:.04});
    for(let k=0;k<f.n;k++){const zc=f.z0-(k+.5)*f.w;bx(.36,.45,.36,WW-.42,0,zc-.3,'oak',{ld:.035});
      oc(.05,2.1,k===1?.5:f.w-.16,x0+.06,.3,zc+(k===1?.36:0));                                              // the curtain (the middle one is open)
      spot([WW-.8,TRY-.12,zc],[WW-.8,0,zc],9,NEUT,38)}
    FX.push({t:'fit'})}
  // ---------------- the floor ----------------
  {const [x,z]=ISL.hero;bx(.8,.14,.8,x,0,z,'lime',{ld:.03});oc(.56,.8,.14,x,1.12,z+.06);FX.push({t:'hero',x,z});spot([x+1.2,TRY-.12,z+1.3],[x,1.5,z],18,NEUT,20)}
  for(const [x,z] of ISL.tables){                 // oak table in two steps
    bx(1.5,.34,2.6,x,0,z,'oak',{ld:.028});bx(1.02,.46,2.2,x,.34,z,'oak',{f:'FKRL',ld:.028});bx(1.12,.05,2.3,x,.8,z,'oak',{ld:.028});
    for(let k=0;k<4;k++)for(const dx of [-.27,.27])oc(.3,.14+((k+(dx>0?1:0))%3)*.045,.36,x+dx,.85,z-.84+k*.56);
    FX.push({t:'table',x,z});
    const s=Math.sign(x);spot(tr(s,z+.6),[x,.85,z+.5],24,WARM,24);spot(tr(s,z-.6),[x,.85,z-.5],24,WARM,24)}
  for(const [x,z] of ISL.racks){                  // round chrome racks
    for(let k=0;k<12;k++){const a=k/12*Math.PI*2;oc(.07,.8,.5,x+Math.sin(a)*.6,RAILY-1.04,z+Math.cos(a)*.6,a+Math.PI/2)}
    oc(.3,.03,.3,x,0,z,0,'black');FX.push({t:'rack',x,z});
    const s=Math.sign(x);spot(tr(s,z+.5),[x,1.3,z],22,WARM,27);spot(tr(s,z-.5),[x,1.3,z],18,WARM,27)}
  {const [x,z,w,len,n]=ISL.plinth;bx(w,.3,len,x,0,z,'white',{ld:.028});bx(.02,.035,len,x-w/2+.01,.3,z,'lime',{f:'UL',ld:0});
    for(let k=0;k<n;k++){const fz=z+len/2-.5-k*(len-1)/(n-1);oc(.26,.8,.46,x,1.02,fz);oc(.05,.72,.05,x,.3,fz,0,'black');spot([x-1.9,TRY-.12,fz+.5],[x,1.5,fz],20,NEUT,19)}
    FX.push({t:'plinth',x,z,w,len,n})}
  for(const [x,z,len] of ISL.gond){oc(.56,.8,len-.1,x,.76,z);oc(.6,.03,len+.08,x,1.94,z,0,'oak');FX.push({t:'gond',x,z,len});spot(tr(1,z),[x,1.4,z],18,WARM,30)}
  {const [x,z]=ISL.bench;bx(.46,.44,1.7,x,0,z,'oak',{ld:.03});FX.push({t:'bench',x,z})}
  for(const z of ISL.pend)for(const dz of [-.5,0,.5])omni([0,3.26,z+dz],3.0,NEUT,2,.05,1);        // the line of light bars down the middle
  // ---------------- the till, under the sign ----------------
  {const [x,z,len]=ISL.till;
    bx(6.4,H,.07,0,0,-D+.035,'oakslat',{f:'FRL',ld:.034});                               // oak slat wall, floor to roof
    bx(len,1.02,.08,x,0,z,'white',{f:'FKU',ld:.028});for(const s of [-1,1])bx(.08,1.02,.76,x+s*(len/2-.04),0,z-.42,'white',{f:'FKRL',ld:.03});
    bx(len+.12,.05,.9,x,1.02,z-.38,'oak',{ld:.028});bx(len-.2,.03,.6,x,.55,z-.44,'black',{f:'U',ld:.06});
    bx(4.4,.92,.46,x,0,-D+.07+.23,'oak',{ld:.03});                                       // the cabinet behind the counter
    for(const dx of [-1.6,0,1.6]){spot([x+dx,TRY-.12,z+1.0],[x+dx,1.05,z-.3],17,WARM,26);omni([x+dx,2.5,z-.38],3.0,WARM,2,.06,1)}
    // the neon: lime, with a magenta and a cyan edge
    for(const dx of [-.62,-.2,.2,.62])omni([x+dx,3.02,-D+.62],.62,LIME,3,.1);omni([x+.8,3.0,-D+.62],.4,MAG,3,.1);omni([x-.8,2.96,-D+.62],.3,CYA,3,.1);
    bx(1.0,2.2,.05,-4.6,0,-D+.025,'dark',{f:'F',ld:.04});                                // staff door, far left
    FX.push({t:'till',x,z,len})}
  // light boxes high on the right wall
  for(const i of [0,2,4]){const z=bayZ(i);for(const dz of [-.5,.5])omni([WW-.5,3.5,z+dz],1.2,[1,.95,.88],3,.2);FX.push({t:'lbox',z})}
  // general light from the tracks
  for(const s of [-1,1])for(let k=0;k<6;k++)spot(tr(s,-2.0-k*3.2),[s*(TRX-.4),0,-2.0-k*3.2],10,NEUT,42);
  // night, outside: a street lamp, the lit letters, the downlights under the canopy
  omni([-7.5,6.2,5.2],30,[1,.88,.76],4,.25,1);
  for(let k=0;k<8;k++)omni([-4.6+k*1.3,FRONT.band0+FRONT.band/2,FRONT.bandD+.5],.8,[1,.97,.92],4,.2);
  omni([.14,FRONT.band0+.75,FRONT.bandD+.7],1.1,LIME,4,.2);
  for(const x of [-5.2,-3.1,-1.0,1.0,3.1,5.2])omni([x,FRONT.band0-.05,.46],1.3,WARM,4,.05,1);
  // a line of colour along the top of each side wall: magenta on the left, cyan on the right. Faint with the lights on, the whole mood with them off
  for(const s of [-1,1])for(let k=0;k<9;k++)omni([s*(WW-.3),H-.2,-1.4-k*2.25],1.5,s<0?MAG:CYA,3,.1,1);
  // the window displays shine on the pavement (with the shop's lights), and a magenta tube over the doors inside
  for(const s of [-1,1])for(const dx of [-1.1,1.1])omni([s*3.8+dx,1.7,.5],2.6,[1,.93,.84],2,.3);
  omni([0,2.75,-.35],1.6,MAG,3,.12);omni([0,2.75,.6],.9,MAG,3,.12);
  return{B,O,L,FX};
}
// the faces of a box as lit quads: origin o, edges u and v (u x v points out of the box), normal n
export function quadsOf(B){const Q=[];
  B.forEach((b,bi)=>{const c=Math.cos(b.ry),s=Math.sin(b.ry),ex=[c,0,-s],ez=[s,0,c],{w,h,d,x,y,z}=b;
    const P=(a,e,g)=>[x+ex[0]*a*w/2+ez[0]*g*d/2,y+e*h/2,z+ex[2]*a*w/2+ez[2]*g*d/2],m=(v,k)=>[v[0]*k,v[1]*k,v[2]*k],EY=[0,1,0];
    const F={U:[P(-1,1,1),m(ex,w),m(ez,-d),EY],D:[P(-1,-1,-1),m(ex,w),m(ez,d),[0,-1,0]],F:[P(-1,-1,1),m(ex,w),m(EY,h),ez],K:[P(1,-1,-1),m(ex,-w),m(EY,h),m(ez,-1)],
             R:[P(1,-1,1),m(ez,-d),m(EY,h),ex],L:[P(-1,-1,-1),m(ez,d),m(EY,h),m(ex,-1)]};
    for(const k of b.f){const [o,u,v,n]=F[k];Q.push({o,u,v,n,m:b.m,ld:b.ld,bi,k,lu:Math.hypot(...u),lv:Math.hypot(...v)})}});
  return Q}
// where each quad sits in the light map: shelf packing, one texel of gutter all round
export function packAtlas(Q,AW=2048,scale=1){const R=Q.map((q,i)=>{const nu=q.ld?Math.max(1,Math.min(1400,Math.round(q.lu/(q.ld*scale)))):1,nv=q.ld?Math.max(1,Math.min(1400,Math.round(q.lv/(q.ld*scale)))):1;return{i,nu,nv}});
  const ord=[...R].sort((a,b)=>b.nv-a.nv||b.nu-a.nu);let x=0,y=0,rowH=0;
  for(const r of ord){if(x+r.nu+2>AW){x=0;y+=rowH;rowH=0}r.x=x+1;r.y=y+1;x+=r.nu+2;rowH=Math.max(rowH,r.nv+2)}
  return{R,AH:y+rowH}}
