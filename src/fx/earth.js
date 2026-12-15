/*
  Starfish FX — ASCII earth with accumulating orbits (from the "ASCII earth" study)
  Usage:
    <div data-fx="ascii-earth" data-counter="#orbit-hours" data-font="7"></div>
  - Starts when scrolled into view; orbits accumulate up to 200 (= 2,000 hours),
    then the globe keeps turning and the last orbits keep fading.
  - data-counter: optional selector of an element whose text counts up to "2,000+".
  - Respects prefers-reduced-motion (draws the finished state) and pauses offscreen.
*/
(function(){
const P=[
[[-168,66],[-162,70],[-156,71],[-140,70],[-128,70],[-120,72],[-108,68],[-95,72],[-88,68],[-80,74],[-75,70],[-65,62],[-60,56],[-56,52],[-60,47],[-66,45],[-70,42],[-74,40],[-76,35],[-81,31],[-80,25],[-82,26],[-83,29],[-90,30],[-94,29],[-97,27],[-97,22],[-95,19],[-92,18],[-90,21],[-87,21],[-88,16],[-84,15],[-83,10],[-78,8],[-80,7],[-86,12],[-92,15],[-98,16],[-105,20],[-106,23],[-110,24],[-112,29],[-114,31],[-110,23],[-115,30],[-117,33],[-121,35],[-124,40],[-124,48],[-128,51],[-132,55],[-138,59],[-142,60],[-148,61],[-152,58],[-158,56],[-165,55],[-160,59],[-164,60],[-166,62],[-164,65]],
[[-55,60],[-48,61],[-44,60],[-38,66],[-26,69],[-20,70],[-22,75],[-18,80],[-30,83],[-45,83],[-60,82],[-72,78],[-66,76],[-58,75],[-54,70],[-52,68],[-50,64]],
[[-80,8],[-76,11],[-72,12],[-66,11],[-62,10],[-56,6],[-50,0],[-44,-2],[-35,-5],[-35,-9],[-38,-13],[-40,-20],[-42,-23],[-48,-25],[-52,-32],[-58,-35],[-57,-38],[-62,-39],[-65,-42],[-66,-47],[-68,-52],[-70,-55],[-75,-52],[-74,-46],[-73,-40],[-71,-30],[-70,-20],[-71,-18],[-76,-14],[-81,-5],[-80,-1],[-79,2],[-78,5]],
[[-10,36],[-9,43],[-2,44],[-1,46],[-5,48],[0,49],[2,51],[5,53],[8,54],[9,57],[10,58],[6,58],[5,62],[10,64],[15,69],[22,70],[28,71],[34,69],[40,67],[44,68],[50,68],[60,69],[66,70],[70,73],[80,73],[90,75],[100,77],[112,74],[120,73],[130,72],[140,72],[150,71],[160,70],[170,70],[180,68],[180,64],[176,62],[170,60],[164,60],[160,58],[162,56],[156,51],[155,57],[150,59],[142,59],[136,54],[142,54],[140,48],[140,46],[134,43],[130,42],[129,36],[126,35],[126,38],[122,40],[118,39],[120,37],[122,37],[120,32],[122,29],[118,24],[110,20],[108,16],[109,12],[106,10],[104,9],[100,13],[99,9],[100,3],[104,1],[101,3],[98,8],[98,16],[94,18],[92,22],[87,21],[80,15],[80,10],[78,8],[76,10],[73,17],[72,20],[69,23],[66,25],[62,25],[57,25],[56,26],[59,22],[58,19],[52,16],[44,12],[42,16],[38,20],[35,28],[34,31],[36,36],[32,36],[28,36],[26,40],[24,38],[22,37],[21,40],[19,42],[14,45],[12,44],[16,41],[18,40],[16,38],[12,42],[10,44],[8,44],[5,43],[3,42],[0,40],[0,38],[-2,37],[-6,36]],
[[-17,21],[-16,24],[-13,28],[-10,30],[-9,33],[-6,36],[0,36],[10,37],[11,33],[15,32],[20,31],[25,32],[32,31],[35,28],[37,22],[39,16],[43,12],[51,12],[50,9],[47,4],[42,-1],[40,-2],[40,-10],[40,-15],[36,-20],[35,-25],[32,-29],[28,-33],[20,-35],[18,-30],[15,-24],[12,-17],[12,-15],[13,-9],[13,-5],[9,-1],[9,4],[5,5],[-2,5],[-8,4],[-12,7],[-15,11],[-17,14]],
[[114,-22],[118,-20],[122,-18],[126,-14],[130,-12],[133,-11],[137,-12],[136,-15],[140,-17],[142,-11],[144,-14],[146,-19],[149,-21],[153,-25],[153,-29],[150,-37],[146,-39],[140,-38],[137,-35],[132,-32],[124,-33],[115,-34],[115,-30],[113,-26]],
[[-5,50],[1,51],[2,52],[0,54],[-2,56],[-3,58],[-5,58],[-6,56],[-3,54],[-5,52]],
[[-10,52],[-6,52],[-6,55],[-8,55]],
[[130,31],[132,34],[136,34],[140,35],[141,36],[142,40],[142,43],[145,44],[141,45],[140,41],[136,37],[132,35]],
[[109,1],[111,2],[117,7],[119,5],[118,1],[116,-4],[110,-3]],
[[95,5],[98,4],[104,-2],[106,-6],[101,-4]],
[[105,-6],[114,-7],[114,-8],[106,-7]],
[[119,-5],[121,1],[125,1],[121,-1],[123,-5]],
[[44,-25],[47,-25],[50,-15],[49,-12],[44,-17]],
[[172,-35],[178,-38],[174,-41],[172,-40]],
[[168,-46],[174,-41],[171,-44]],
[[-24,64],[-18,66],[-14,66],[-14,64],[-20,63]],
[[131,-1],[138,-2],[141,-3],[150,-10],[146,-8],[141,-9],[137,-5],[132,-3]],
[[-85,22],[-80,23],[-74,20],[-78,20]],
[[-74,20],[-68,19],[-72,18]],
[[80,7],[82,8],[81,6]],
[[120,18],[122,18],[125,12],[126,7],[124,7],[122,12],[120,15]],
[[120,22],[121,25],[122,24]],
[[46,80],[60,81],[58,80]],
[[10,79],[25,80],[20,77],[14,77]],
[[-125,50],[-123,49],[-128,51]],
[[140,74],[150,75],[142,73]],
[[-100,74],[-80,76],[-70,80],[-90,82],[-110,78],[-120,76]],
[[-90,62],[-78,63],[-75,68],[-85,70]]
];
const inPoly=(x,y,p)=>{let c=false;for(let i=0,j=p.length-1;i<p.length;j=i++){const[xi,yi]=p[i],[xj,yj]=p[j];if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi)c=!c}return c};
const RES=0.5,MW=360/RES,MH=180/RES;let M=null;
function buildMap(){if(M)return;M=new Uint8Array(MW*MH);
  for(let j=0;j<MH;j++){const lat=90-(j+.5)*RES;for(let i=0;i<MW;i++){const lon=-180+(i+.5)*RES;let l=lat<-70?1:0;if(!l)for(const p of P)if(inPoly(lon,lat,p)){l=1;break}M[j*MW+i]=l}}}
const LAND="#%&@$8BWM";
const landChar=(lat,lon)=>{let i=Math.floor((lon+180)/RES)%MW;if(i<0)i+=MW;let j=Math.floor((90-lat)/RES);if(j<0)j=0;if(j>=MH)j=MH-1;const k=j*MW+i;if(!M[k])return null;return LAND[(((i*73856093)^(j*19349663))>>>0)%LAND.length]};
const OR="#ff7900",tilt=23.4*Math.PI/180,ct=Math.cos(tilt),st=Math.sin(tilt);
const ORB_R=1.32,D=Math.PI/180,TARGET_H=2000,TARGET_N=200,PERIOD_H=TARGET_H/TARGET_N,KEEP=24,S=360;
const hash=k=>{let x=Math.imul(k+1,2654435761)>>>0;x^=x>>>15;x=Math.imul(x,2246822519)>>>0;x^=x>>>13;return (x>>>0)/4294967296*2-1};
const REDUCED=window.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches;

function Globe(root){
  buildMap();
  const self=this;
  root.style.position=root.style.position||"relative";
  const pre=document.createElement("pre"),cv=document.createElement("canvas");
  pre.setAttribute("aria-hidden","true");cv.setAttribute("aria-hidden","true");
  pre.style.cssText='position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);margin:0;white-space:pre;font-family:"Geist Mono",ui-monospace,Menlo,monospace;color:var(--earth-ink,#8c8c8c)';
  cv.style.cssText="position:absolute;inset:0;width:100%;height:100%;pointer-events:none";
  root.appendChild(pre);root.appendChild(cv);
  const ctx=cv.getContext("2d"),hist=document.createElement("canvas"),hctx=hist.getContext("2d");
  const counter=root.dataset.counter?document.querySelector(root.dataset.counter):null;
  let fsz=+root.dataset.font||7,H,W,R,RX,cx,cy,CW=0,CH=0,CX=0,CY=0,Rp=0,dpr=1,haloDone=0;
  const tmp=[0,0,0];
  function orbitPoint(k,u,out){
    const kk=Math.min(k,TARGET_N)/TARGET_N,ph=(Math.pow(kk,.6)*3)%2,sw=ph>1?2-ph:ph;
    const O=(4+226*sw+(k<6?2:7)*hash(k))*D,I=(51.6+5*hash(k+7919))*D,ci=Math.cos(I),si=Math.sin(I);
    const cO=Math.cos(O),sO=Math.sin(O),cu=Math.cos(u),su=Math.sin(u);
    const xe=cO*cu-sO*su*ci,ze=sO*cu+cO*su*ci,ye=su*si;
    out[0]=xe*ORB_R;out[1]=(ye*ct+ze*st)*ORB_R;out[2]=(-ye*st+ze*ct)*ORB_R;
  }
  function orbitPaths(k,uMax){
    const front=new Path2D(),back=new Path2D(),n=Math.max(2,Math.ceil(S*uMax/(2*Math.PI)));
    let prev=null,px=0,py=0;
    for(let s=0;s<=n;s++){orbitPoint(k,Math.min(uMax,s/S*2*Math.PI),tmp);
      const x=CX+tmp[0]*Rp,y=CY-tmp[1]*Rp,hid=tmp[2]<0&&tmp[0]*tmp[0]+tmp[1]*tmp[1]<1,p=hid?back:front;
      if(hid!==prev){if(prev!==null)p.moveTo(px,py);else p.moveTo(x,y)}
      p.lineTo(x,y);prev=hid;px=x;py=y;}
    return[front,back];
  }
  function addToHistory(k){const[f,b]=orbitPaths(k,2*Math.PI);
    hctx.strokeStyle=OR;hctx.globalCompositeOperation="lighter";
    hctx.lineWidth=4;hctx.globalAlpha=.018;hctx.stroke(f);
    hctx.lineWidth=.8;hctx.globalAlpha=.13;hctx.stroke(f);
    hctx.lineWidth=.8;hctx.globalAlpha=.045;hctx.stroke(b);
    hctx.globalAlpha=1;hctx.globalCompositeOperation="source-over";}
  function layout(){
    pre.style.fontSize=fsz+"px";pre.style.lineHeight=fsz+"px";pre.textContent="M".repeat(200);
    const cw=pre.getBoundingClientRect().width/200||fsz*.6;
    CW=root.clientWidth;CH=root.clientHeight;CX=CW/2;CY=CH/2;
    Rp=Math.max(40,Math.min(CH/2,CW/2)/(ORB_R*1.1));R=Rp/fsz;RX=Rp/cw;
    H=2*Math.ceil(R)+1;W=2*Math.ceil(RX)+1;cy=(H-1)/2;cx=(W-1)/2;
    dpr=Math.min(2,window.devicePixelRatio||1);
    for(const c of[cv,hist]){c.width=Math.round(CW*dpr);c.height=Math.round(CH*dpr)}
    ctx.setTransform(dpr,0,0,dpr,0,0);hctx.setTransform(dpr,0,0,dpr,0,0);
    hctx.lineCap=ctx.lineCap="round";hctx.lineJoin=ctx.lineJoin="round";
    for(let k=0;k<haloDone;k++)addToHistory(k);
  }
  let rot=0,orbits=0,elapsed=0,last=0,visible=false,started=false,running=false;
  function drawEarth(){const lines=new Array(H);
    for(let y=0;y<H;y++){let row="";const ny=-(y-cy)/R;
      for(let x=0;x<W;x++){const nx=(x-cx)/RX,r2=nx*nx+ny*ny;if(r2>1){row+=" ";continue}
        const nz=Math.sqrt(1-r2),y2=ny*ct-nz*st,z2=ny*st+nz*ct;
        const lat=Math.asin(y2<-1?-1:y2>1?1:y2)*57.29578;
        let lon=(Math.atan2(nx,z2)-rot)*57.29578;lon=((lon+180)%360+360)%360-180;
        const c=landChar(lat,lon);row+=c?c:(r2>.955?".":" ");}
      lines[y]=row.replace(/\s+$/,"");}
    pre.textContent=lines.join("\n");}
  function drawOrbits(){
    ctx.clearRect(0,0,CW,CH);ctx.drawImage(hist,0,0,CW,CH);
    const cur=Math.floor(orbits),u=(orbits-cur)*2*Math.PI;
    ctx.strokeStyle=OR;ctx.shadowColor=OR;
    for(let a=KEEP;a>=1;a--){const k=cur-a;if(k<0)continue;
      const fade=Math.pow(1-(a-1)/KEEP,1.3),[f,b]=orbitPaths(k,2*Math.PI);
      ctx.shadowBlur=a<=8?10:5;ctx.lineWidth=a<=8?1.4:1.1;
      ctx.globalAlpha=.08+.8*fade;ctx.stroke(f);ctx.globalAlpha=.03+.25*fade;ctx.stroke(b);}
    if(u>.01){const[f,b]=orbitPaths(cur,u);ctx.shadowBlur=14;ctx.lineWidth=1.8;
      ctx.globalAlpha=1;ctx.stroke(f);ctx.globalAlpha=.3;ctx.stroke(b);}
    orbitPoint(cur,u,tmp);
    const hid=tmp[2]<0&&tmp[0]*tmp[0]+tmp[1]*tmp[1]<1,sx=CX+tmp[0]*Rp,sy=CY-tmp[1]*Rp;
    ctx.globalAlpha=hid?.35:1;ctx.shadowBlur=18;ctx.fillStyle="#ffd2a8";
    ctx.beginPath();ctx.arc(sx,sy,3,0,2*Math.PI);ctx.fill();ctx.globalAlpha=1;ctx.shadowBlur=0;}
  function setCounter(){if(!counter)return;const hours=orbits*PERIOD_H;
    counter.textContent=hours>=TARGET_H?"2,000+":Math.floor(hours).toLocaleString("en-US");}
  function frame(t){
    if(!visible||document.hidden){running=false;return}
    const dt=Math.min(.1,(t-(last||t))/1000);last=t;
    rot+=dt*.48;elapsed+=dt;
    const rate=orbits<TARGET_N?Math.min(15,5*Math.exp(elapsed/8)):.25;
    orbits+=rate*dt;
    const done=Math.min(Math.floor(orbits),TARGET_N);while(haloDone<done){addToHistory(haloDone);haloDone++}
    drawEarth();drawOrbits();setCounter();
    requestAnimationFrame(frame);
  }
  var task=null;
  function tick(t){if(!started)return;const dt=Math.min(.1,(t-(last||t))/1000);last=t;
    rot+=dt*.48;elapsed+=dt;
    const rate=orbits<TARGET_N?Math.min(15,5*Math.exp(elapsed/8)):.25;orbits+=rate*dt;
    const done=Math.min(Math.floor(orbits),TARGET_N);while(haloDone<done){addToHistory(haloDone);haloDone++}
    drawEarth();drawOrbits();setCounter();}
  function go(){if(window.Dither&&Dither.ticker){if(!task){last=0;task=Dither.ticker(root,tick,30)}running=true;return}
    if(running)return;running=true;last=0;requestAnimationFrame(frame)}
  if(window.ResizeObserver)new ResizeObserver(()=>{layout();if(REDUCED||!running||!visible){drawEarth();drawOrbits()}}).observe(root);
  layout();
  if(REDUCED){orbits=TARGET_N+.4;while(haloDone<TARGET_N){addToHistory(haloDone);haloDone++}drawEarth();drawOrbits();setCounter();return}
  drawEarth();
  new IntersectionObserver(e=>{visible=e[0].isIntersecting;if(visible){const s=()=>{started=true;go()};window.Dither&&Dither.whenFramed?Dither.whenFramed(root,s):s()}},{threshold:.2}).observe(root);
}
function init(){document.querySelectorAll('[data-fx="ascii-earth"]').forEach(el=>{if(!el.__globe)el.__globe=new Globe(el)})}
window.StarfishEarth={init};
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();
