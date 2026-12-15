/*
  Otter POV — ASCII tracking background  (v2)
  Auto-inits on every element with [data-otter-ascii]. Give that element a size
  (e.g. position:absolute; inset:0 inside the section).

  Attributes (all optional):
    data-theme="dark|light"   dark: #0D0D0D ground, light: #F4F2EF ground with orange lock accent
    data-bg / data-ink / data-accent   hex overrides for the theme colours
    data-avoid="[data-ascii-avoid]"    CSS selector for elements the art must stay clear of
    data-pad="28"             clear margin around avoided elements, px
    data-fit="auto"           place + size the satellite in the largest free space
    data-fit-region="0.5,0,1,1"  with fit: only place the satellite centre inside this box (x0,y0,x1,y1 as 0..1)
    data-min-size="90"        with fit: hide the satellite if the free space is narrower than this (px half-width)
    data-target-x / data-target-y  manual placement (-1..1) when not using fit
    data-hud="full|minimal|false"  full: corner telemetry; minimal: reticle + label only
    data-earth="true|false"   Earth limb (default on for dark, off for light)
    data-earth-pos="0.45,0.56,2.2"  Earth centre x (0..1 of width), top of limb y (0..1 of height), radius (half-heights)
    data-orient="vertical"    stand the satellite upright (arrays vertical) to fit tall, narrow spaces
    data-font="12"            cell size, px (scene: satellite, Earth, particles)
    data-hud-font="9"         HUD text size, px (defaults to data-font)
    data-block="[data-ascii-block]"  elements the frame/satellite avoid for layout, while the art still fills behind them
    data-fps="30"
    data-loop="24"            make every motion repeat exactly every N seconds (for video export)
  Respects prefers-reduced-motion (one still frame) and pauses offscreen.
*/
(function(){
  var THEMES={
    dark:{bg:"#0D0D0D",ink:"#ECECE6",accent:"#ECECE6",hud:"full",earth:true,star:1,vig:true,gain:1,gamma:1,floor:0,edge:0,earthK:1,hudK:[.3,.52,.85]},
    light:{bg:"#F4F2EF",ink:"#161616",accent:"#E8772E",hud:"minimal",earth:false,star:1.15,vig:false,gain:1.6,gamma:.62,floor:.3,earthK:.72,weight:"600",edge:.62,hudK:[.5,.72,.95]}
  };
  var RAMP=" .:-=+*#%@",LEVELS=16;

  function rgb(h){h=h.replace("#","");if(h.length===3)h=h.replace(/./g,"$&$&");var n=parseInt(h,16);return [n>>16&255,n>>8&255,n&255];}
  function hash(x,y){var h=Math.imul(x|0,374761393)^Math.imul(y|0,668265263);h=Math.imul(h^(h>>>13),1274126177);h^=h>>>16;return (h>>>0)/4294967296;}
  function vnoise(x,y){var xi=Math.floor(x),yi=Math.floor(y),xf=x-xi,yf=y-yi,u=xf*xf*(3-2*xf),v=yf*yf*(3-2*yf);
    var a=hash(xi,yi),b=hash(xi+1,yi),c=hash(xi,yi+1),d=hash(xi+1,yi+1);return a+(b-a)*u+(c-a)*v+(a-b-c+d)*u*v;}
  function fbm(x,y){var s=0,a=.5;for(var i=0;i<4;i++){s+=a*vnoise(x,y);x*=2.03;y*=2.03;a*=.5;}return s;}
  function clamp(v,a,b){return v<a?a:v>b?b:v;}
  function smooth(a,b,x){x=clamp((x-a)/(b-a),0,1);return x*x*(3-2*x);}
  function pad(n,w,d){var s=Math.abs(n).toFixed(d);while(s.length<w)s="0"+s;return (n<0?"-":"+")+s;}

  // Target satellite (object space, y up, +z = docking face)
  var BOXES=[
    {c:[0,0,0],h:[.62,.62,.85],m:0},
    {c:[0,0,.93],h:[.36,.36,.08],m:3},
    {c:[0,0,-.98],h:[.18,.18,.13],m:2},
    {c:[0,.7,.2],h:[.06,.12,.06],m:2},
    {c:[.97,0,0],h:[.35,.035,.035],m:2},
    {c:[-.97,0,0],h:[.35,.035,.035],m:2},
    {c:[2.38,0,0],h:[1.06,.52,.02],m:1},
    {c:[-2.38,0,0],h:[1.06,.52,.02],m:1}
  ];
  var DISH={c:[0,.86,.32],n:[0,.93,.37],r:.5};
  (function(){var n=DISH.n,l=Math.hypot(n[0],n[1],n[2]);DISH.n=[n[0]/l,n[1]/l,n[2]/l];})();
  var BOUND_R=3.5;
  var L=(function(){var v=[.5,.48,-.72],l=Math.hypot(v[0],v[1],v[2]);return [v[0]/l,v[1]/l,v[2]/l];})();

  function Scene(el){
    var ds=el.dataset,self=this;
    this.el=el;
    var T=THEMES[ds.theme]||THEMES.dark;this.T=T;
    this.bg=rgb(ds.bg||T.bg);this.ink=rgb(ds.ink||T.ink);this.acc=rgb(ds.accent||T.accent);
    this.bgHex=ds.bg||T.bg;
    this.font=+ds.font||12;
    this.hud=ds.hud==="false"?"off":(ds.hud||T.hud);
    this.earth=ds.earth?ds.earth!=="false":T.earth;
    this.fit=ds.fit==="auto";
    this.tx=ds.targetX!=null?+ds.targetX:.35;
    this.ty=ds.targetY!=null?+ds.targetY:.08;
    this.avoidSel=ds.avoid||"[data-ascii-avoid]";
    this.pad=ds.pad!=null?+ds.pad:28;
    this.minSize=ds.minSize!=null?+ds.minSize:90;
    this.vertical=ds.orient==="vertical";this.AX=this.vertical?1/2.2:2.2;
    this.earthPos=ds.earthPos?ds.earthPos.split(",").map(Number):null;
    this.weight=T.weight||"";
    this.region=(ds.fitRegion||"0,0,1,1").split(",").map(Number);
    this.fps=+ds.fps||30;
    this.hudFont=+ds.hudFont||this.font;
    this.blockSel=ds.block||"[data-ascii-block]";
    this.loopT=+ds.loop||0;
    this.reduced=window.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.canvas=document.createElement("canvas");
    this.canvas.style.cssText="display:block;width:100%;height:100%";
    this.canvas.setAttribute("aria-hidden","true");
    el.appendChild(this.canvas);
    this.ctx=this.canvas.getContext("2d");
    this.visible=true;this.t0=performance.now();this.last=0;this.rects=[];

    var bg=this.bg,ink=this.ink,acc=this.acc;
    function mix(a,k){return "rgba("+[0,1,2].map(function(j){return Math.round(bg[j]+(a[j]-bg[j])*k);}).join(",")+",1)";}
    this.colors=[];for(var i=0;i<LEVELS;i++)this.colors.push(mix(ink,Math.pow(i/(LEVELS-1),.95)));
    var hk=T.hudK;this.hudColors=[mix(ink,hk[0]),mix(ink,hk[1]),mix(ink,hk[2]),mix(acc,1)];

    this.stars=[];for(var s=0;s<650;s++){this.stars.push([hash(s,1),hash(s,2),Math.pow(hash(s,7),4.6),hash(s,3)*6.28,.5+hash(s,4)*2]);}

    var redo=function(){self.resize();if(self.reduced)self.frame(42);};
    if(window.ResizeObserver){
      var ro=new ResizeObserver(redo);ro.observe(el);
      document.querySelectorAll(this.avoidSel).forEach(function(n){ro.observe(n);});
    } else window.addEventListener("resize",redo);
    if(document.fonts&&document.fonts.ready)document.fonts.ready.then(redo);
    if(window.IntersectionObserver){new IntersectionObserver(function(e){self.visible=e[0].isIntersecting;}).observe(el);}
    this.resize();
    if(this.reduced)this.frame(42);
    else if(window.Dither&&Dither.ticker){  // shared page loop: runs only while on screen
      Dither.ticker(el,function(now){self.frame((now-self.t0)/1000);},this.fps);}
    else{var loop=function(now){requestAnimationFrame(loop);
      if(!self.visible||document.hidden)return;
      if(now-self.last<1000/self.fps-1)return;self.last=now;
      self.frame((now-self.t0)/1000);};requestAnimationFrame(loop);}
  }

  Scene.prototype.resize=function(){
    var r=this.el.getBoundingClientRect(),dpr=Math.min(window.devicePixelRatio||1,2);
    this.w=Math.max(1,r.width);this.h=Math.max(1,r.height);
    this.canvas.width=Math.round(this.w*dpr);this.canvas.height=Math.round(this.h*dpr);
    var c=this.ctx;c.setTransform(dpr,0,0,dpr,0,0);c.textBaseline="top";
    var fam='px ui-monospace,"SF Mono","JetBrains Mono",Menlo,Consolas,monospace',wt=this.weight?this.weight+' ':'';
    // scene grid (satellite, Earth, particles)
    this.sceneFont=wt+this.font+fam;c.font=this.sceneFont;
    this.cw=c.measureText("M").width;this.chh=Math.ceil(this.font*1.25);
    this.cols=Math.ceil(this.w/this.cw);this.rows=Math.ceil(this.h/this.chh);
    var n=this.cols*this.rows;
    this.ch=new Array(n);this.val=new Float32Array(n);this.hit=new Uint8Array(n);
    // HUD grid (telemetry text, reticle, ruler)
    this.hudFontStr=wt+this.hudFont+fam;c.font=this.hudFontStr;
    this.hcw=c.measureText("M").width;this.hchh=Math.ceil(this.hudFont*1.25);
    this.hcols=Math.ceil(this.w/this.hcw);this.hrows=Math.ceil(this.h/this.hchh);
    var hn=this.hcols*this.hrows;
    this.hc=new Array(hn);this.ha=new Uint8Array(hn);
    var self=this,p=this.pad;
    function collect(sel){var out=[];
      document.querySelectorAll(sel).forEach(function(nd){
        if(self.el.contains(nd))return;
        var b=nd.getBoundingClientRect();if(!b.width||!b.height)return;
        var cs=getComputedStyle(nd);
        if(nd.tagName!=="IMG"&&nd.tagName!=="VIDEO"&&nd.tagName!=="CANVAS"&&parseFloat(cs.borderTopWidth)===0&&
           (cs.backgroundColor==="rgba(0, 0, 0, 0)"||cs.backgroundColor==="transparent")&&cs.backgroundImage==="none"){
          var rg=document.createRange();rg.selectNodeContents(nd);var tb=rg.getBoundingClientRect();
          if(tb.width&&tb.height)b=tb;}
        var x0=b.left-r.left,y0=b.top-r.top,x1=x0+b.width,y1=y0+b.height;
        if(x1<-p||y1<-p||x0>self.w+p||y0>self.h+p)return;
        out.push([x0,y0,x1,y1]);});return out;}
    this.rects=collect(this.avoidSel);        // art is kept clear of these
    this.blocks=collect(this.blockSel);       // layout only: frame + satellite avoid them, art still fills behind
    function maskFor(cols,rows,cw,chh,R){var m=new Float32Array(cols*rows).fill(1);if(!R.length)return m;
      for(var row=0;row<rows;row++)for(var col=0;col<cols;col++){
        var x=(col+.5)*cw,y=(row+.5)*chh,v=1;
        for(var k=0;k<R.length;k++){var q=R[k];
          var dx=Math.max(q[0]-x,0,x-q[2]),dy=Math.max(q[1]-y,0,y-q[3]);
          v=Math.min(v,smooth(p*.35,p,Math.hypot(dx,dy)));}
        m[row*cols+col]=v;}return m;}
    this.mask=maskFor(this.cols,this.rows,this.cw,this.chh,this.rects);
    this.hmask=maskFor(this.hcols,this.hrows,this.hcw,this.hchh,this.rects.concat(this.blocks));
    this.box=null;
    if(this.fit){this.findBox();this.fitTarget();}
  };

  // largest empty rectangle inside the fit region: the "camera frame" for HUD + satellite
  Scene.prototype.findBox=function(){
    var w=this.w,h=this.h,p=this.pad,m=14,G=this.region,R=this.rects.concat(this.blocks);
    var gx0=G[0]*w+m,gy0=G[1]*h+m,gx1=G[2]*w-m,gy1=G[3]*h-m;
    var xs=[gx0,gx1],ys=[gy0,gy1];
    R.forEach(function(q){[q[0]-p,q[2]+p].forEach(function(v){if(v>gx0&&v<gx1)xs.push(v);});
      [q[1]-p,q[3]+p].forEach(function(v){if(v>gy0&&v<gy1)ys.push(v);});});
    var best=0,box=null;
    for(var a=0;a<xs.length;a++)for(var b=0;b<xs.length;b++){var x0=xs[a],x1=xs[b];if(x1-x0<120)continue;
      for(var c=0;c<ys.length;c++)for(var d=0;d<ys.length;d++){var y0=ys[c],y1=ys[d];if(y1-y0<100)continue;
        var ar=(x1-x0)*(y1-y0);if(ar<=best)continue;
        var ok=true;for(var k=0;k<R.length;k++){var q=R[k];
          if(q[0]-p<x1-1&&q[2]+p>x0+1&&q[1]-p<y1-1&&q[3]+p>y0+1){ok=false;break;}}
        if(ok){best=ar;box=[x0,y0,x1,y1];}}}
    this.box=box;
  };

  // largest free ellipse (this.AX:1 wide) clear of edges and avoided elements
  Scene.prototype.fitTarget=function(){
    var w=this.w,h=this.h,p=this.pad*.62,best=-1e9,bx=w/2,by=h/2,br=0,R=this.rects.concat(this.blocks),G=this.region;
    var gx0=G[0]*w,gy0=G[1]*h,gx1=G[2]*w,gy1=G[3]*h;
    var E=[30,30,w-30,h-30];
    if(this.box){var B=this.box,full=this.hud==="full";E=[B[0]+this.hcw*2,B[1]+this.hchh*(full?5:3),B[2]-this.hcw*(full?10:2),B[3]-this.hchh*(full?5:3)];gx0=E[0];gx1=E[2];gy0=E[1];gy1=E[3];}
    var step=Math.max(6,Math.round(Math.min(w,h)/90));
    for(var y=E[1];y<=E[3];y+=step)for(var x=E[0];x<=E[2];x+=step){
      var c=Math.min((x-E[0])/this.AX,(E[2]-x)/this.AX,y-E[1],E[3]-y);
      for(var k=0;k<R.length&&c>0;k++){var q=R[k];
        var dx=Math.max(q[0]-p-x,0,x-q[2]-p),dy=Math.max(q[1]-p-y,0,y-q[3]-p);
        c=Math.min(c,Math.hypot(dx/this.AX,dy));}
      if(x<gx0||x>gx1||y<gy0||y>gy1)continue;
      var sc=c-.002*Math.hypot(x-(gx0+gx1)/2,y-(gy0+gy1)/2);
      if(sc>best){best=sc;bx=x;by=y;br=c;}}
    this.fitC={x:bx,y:by,r:br};
  };

  Scene.prototype.put=function(i,ch,v){this.ch[i]=ch;this.val[i]=v;};
  Scene.prototype.text=function(c,r,s,a){
    if(r<0||r>=this.hrows)return;
    for(var k=-1;k<=s.length;k++){var cc=c+k;if(cc<0||cc>=this.hcols)continue;
      var i=r*this.hcols+cc;if(this.hmask[i]<.3)continue;
      var chr=(k<0||k===s.length)?" ":s[k];
      if(chr===" "){if(!this.hc[i])this.hc[i]=" ";continue;}
      this.hc[i]=chr;this.ha[i]=a;}
  };
  Scene.prototype.clear=function(c,r,len){
    if(r<0||r>=this.hrows||c<0||c+len>this.hcols)return false;
    for(var k=0;k<len;k++){var i=r*this.hcols+c+k;if(this.hmask[i]<.95||(this.hc[i]&&this.hc[i]!==" "))return false;}return true;
  };

  Scene.prototype.frame=function(t){
    var cols=this.cols,rows=this.rows,w=this.w,h=this.h,cw=this.cw,chh=this.chh,n=cols*rows;
    var ch=this.ch,val=this.val,hc=this.hc,ha=this.ha,mask=this.mask,T=this.T;
    for(var i=0;i<n;i++){ch[i]=" ";val[i]=0;}this.hit.fill(0);
    for(var i=0,hn=this.hcols*this.hrows;i<hn;i++){hc[i]=null;ha[i]=0;}
    var half=h/2,aspect=w/h,f=2.75,LT=this.loopT;
    function W(w){return LT?2*Math.PI*Math.max(1,Math.round(w*LT/(2*Math.PI)))/LT:w;}
    function NX(c){return ((c+.5)*cw-w/2)/half;}
    function NY(r){return -((r+.5)*chh-h/2)/half;}

    // ---- tracking state
    var tgx,tgy,D,range,rdot,portrait=aspect<1;
    if(this.fit&&this.fitC){
      var F=this.fitC,Rx=Math.max(F.r*Math.max(this.AX,1),1);
      var Dfit=3.45*f*half/(Rx*.98);
      var k=.5+.5*Math.sin(t*W(.03)+.6);
      D=Dfit*(1+.1*k);
      var amp=Math.min(.012,F.r*.08/half);
      tgx=(F.x-w/2)/half+amp*Math.sin(t*W(.09));
      tgy=-(F.y-h/2)/half+amp*.7*Math.sin(t*W(.11)+1);
      range=22+8*k;rdot=8*.5*.03*Math.cos(t*W(.03)+.6);
    }else{
      range=26+6*Math.sin(t*W(.02)+.6);rdot=6*.02*Math.cos(t*W(.02)+.6);
      tgx=(portrait?0:this.tx*aspect)+.035*Math.sin(t*W(.09));
      tgy=(portrait?.12:this.ty)+.025*Math.sin(t*W(.11)+1);
      D=range*.52;D=Math.max(D,BOUND_R*f/(.92*Math.min(aspect,1.25)));
    }
    var P=[tgx*D/f,tgy*D/f,D];
    var showSat=!(this.fit&&this.fitC&&this.fitC.r*this.AX<this.minSize);

    // ---- stars
    var ox=(LT?0:t*W(.0035))+.012*Math.sin(t*W(.09)),oy=.01*Math.sin(t*W(.11)+1);
    for(var s=0;s<this.stars.length;s++){var st=this.stars[s];
      if(st[2]<.05)continue;
      var x=((st[0]+ox)%1+1)%1,y=((st[1]+oy)%1+1)%1;
      var c=Math.floor(x*cols),r=Math.floor(y*rows),idx=r*cols+c;
      var b=st[2]*(.65+.35*Math.sin(t*W(st[4])+st[3]));
      var bc=b*(T.star>1?1.9:1),g=bc>.78?"*":bc>.5?"+":bc>.22?"'":".";
      this.put(idx,g,clamp((b*.75+.1)*T.star,0,1));}

    // ---- Earth limb
    if(this.earth){
      var ex=portrait?-.2:-.35*aspect,ey=portrait?-2.32:-2.42,ER=portrait?1.5:1.72,haze=.045,EP=this.earthPos;
      if(EP){ER=EP[2];ex=(EP[0]*w-w/2)/half;ey=-(EP[1]*h-h/2)/half-ER;}
      var rTop=Math.max(0,Math.floor((h/2-(ey+ER*(1+haze))*half)/chh)-1);
      for(var r=rTop;r<rows;r++){var ny=NY(r);
        for(var c=0;c<cols;c++){var nx=NX(c);
          var dx=(nx-ex)/ER,dy=(ny-ey)/ER,r2=dx*dx+dy*dy,idx=r*cols+c;
          if(r2<1){
            var z=Math.sqrt(1-r2),diff=dx*L[0]+dy*L[1]-z*L[2];
            var lon=Math.atan2(dx,z)*2.6+(LT?.35*Math.sin(t*W(.012)):t*.012),lat=Math.asin(clamp(dy,-1,1))*2.6;
            var land=smooth(.5,.6,fbm(lon+11.3,lat+4.1));
            var cloud=smooth(.52,.78,fbm(lon*1.7+(LT?.25*Math.sin(t*W(.006)+1):t*.006),lat*2.4+30));
            var v=(.16+.3*land+.62*cloud)*Math.pow(clamp(diff,0,1),.8)*1.05;
            v+=Math.pow(1-z,3.5)*.85*clamp(diff+.35,0,1);
            if(diff<-.08&&land>.6&&hash(c*3+1,r*7+2)>.965)v=Math.max(v,.22+.12*Math.sin(t*2+c));
            v=clamp(v*T.earthK,0,1);
            this.put(idx,v<.03?" ":RAMP[Math.min(9,Math.floor(v*9.99))],v);
          }else{
            var rr=Math.sqrt(r2);
            if(rr<1+haze){var a=1-(rr-1)/haze,ld=clamp((dx/rr)*L[0]+(dy/rr)*L[1]+.35,0,1);
              var v2=a*a*.5*ld;if(v2>.05)this.put(idx,a>.6?":":".",v2);}
          }}}
    }

    // ---- target satellite
    var ry=Math.PI+.2*Math.sin(t*W(.045))+.22,rx=.1+.05*Math.sin(t*W(.05)+1),rz=(this.vertical?Math.PI/2:0)+.1*Math.sin(t*W(.03)+.5);
    var cy=Math.cos(ry),sy=Math.sin(ry),cx=Math.cos(rx),sx=Math.sin(rx),cz=Math.cos(rz),sz=Math.sin(rz);
    var R=[
      [cz*cy-sz*sx*sy,-sz*cx,cz*sy+sz*sx*cy],
      [sz*cy+cz*sx*sy, cz*cx,sz*sy-cz*sx*cy],
      [-cx*sy,         sx,   cx*cy]
    ];
    function toObj(v){return [R[0][0]*v[0]+R[1][0]*v[1]+R[2][0]*v[2],R[0][1]*v[0]+R[1][1]*v[1]+R[2][1]*v[2],R[0][2]*v[0]+R[1][2]*v[1]+R[2][2]*v[2]];}
    function toWorld(v){return [R[0][0]*v[0]+R[0][1]*v[1]+R[0][2]*v[2],R[1][0]*v[0]+R[1][1]*v[1]+R[1][2]*v[2],R[2][0]*v[0]+R[2][1]*v[1]+R[2][2]*v[2]];}
    var O=toObj([0,0,-D]); // camera boresight on the target (no off-axis skew)
    var sr=showSat?BOUND_R*f/D*1.08:-9;
    var c0=Math.max(0,Math.floor(((tgx-sr)*half+w/2)/cw)),c1=Math.min(cols-1,Math.ceil(((tgx+sr)*half+w/2)/cw));
    var r0=Math.max(0,Math.floor((h/2-(tgy+sr)*half)/chh)),r1=Math.min(rows-1,Math.ceil((h/2-(tgy-sr)*half)/chh));
    for(var r=r0;r<=r1;r++){var ny=NY(r);
      for(var c=c0;c<=c1;c++){var nx=NX(c);
        var lx=nx-tgx,ly=ny-tgy,dl=Math.hypot(lx,ly,f),dw=[lx/dl,ly/dl,f/dl],d=toObj(dw);
        var bb=O[0]*d[0]+O[1]*d[1]+O[2]*d[2],cc=O[0]*O[0]+O[1]*O[1]+O[2]*O[2]-BOUND_R*BOUND_R;
        if(bb*bb-cc<0)continue;
        var best=1e9,bm=-1,bax=0,bsg=0;
        for(var k2=0;k2<BOXES.length;k2++){var B=BOXES[k2],tmin=-1e9,tmax=1e9,ax=-1,sg=0,miss=false;
          for(var a=0;a<3;a++){var o=O[a]-B.c[a],dd=d[a],hh=B.h[a];
            if(Math.abs(dd)<1e-9){if(Math.abs(o)>hh){miss=true;break;}continue;}
            var t1=(-hh-o)/dd,t2=(hh-o)/dd;if(t1>t2){var tmp=t1;t1=t2;t2=tmp;}
            if(t1>tmin){tmin=t1;ax=a;sg=dd>0?-1:1;}
            if(t2<tmax)tmax=t2;if(tmin>tmax){miss=true;break;}}
          if(!miss&&tmin>0&&tmin<best){best=tmin;bm=B.m;bax=ax;bsg=sg;}}
        var dn=DISH.n,den=d[0]*dn[0]+d[1]*dn[1]+d[2]*dn[2],dishHit=false,drr=0;
        if(Math.abs(den)>1e-6){var td=((DISH.c[0]-O[0])*dn[0]+(DISH.c[1]-O[1])*dn[1]+(DISH.c[2]-O[2])*dn[2])/den;
          if(td>0&&td<best){var px=O[0]+d[0]*td-DISH.c[0],py=O[1]+d[1]*td-DISH.c[1],pz=O[2]+d[2]*td-DISH.c[2];
            drr=Math.sqrt(px*px+py*py+pz*pz)/DISH.r;if(drr<1){best=td;bm=4;dishHit=true;}}}
        if(bm<0)continue;
        var hp=[O[0]+d[0]*best,O[1]+d[1]*best,O[2]+d[2]*best];
        var no;if(dishHit){no=den<0?dn:[-dn[0],-dn[1],-dn[2]];}else{no=[0,0,0];no[bax]=bsg;}
        var nw=toWorld(no);
        var diff=Math.max(0,nw[0]*L[0]+nw[1]*L[1]+nw[2]*L[2]);
        var eshine=.14*Math.max(0,-nw[1]);
        var v=0,g=null;
        if(bm===0){v=.04+eshine+diff*1.05*(.45+1.0*vnoise(hp[0]*7+hp[2]*5,hp[1]*7-hp[2]*3));}
        else if(bm===1){
          var nd=nw[0]*L[0]+nw[1]*L[1]+nw[2]*L[2];
          var rf=[2*nd*nw[0]-L[0],2*nd*nw[1]-L[1],2*nd*nw[2]-L[2]];
          var spec=Math.pow(Math.max(0,-(rf[0]*dw[0]+rf[1]*dw[1]+rf[2]*dw[2])),18);
          v=.18+eshine*.6+diff*.72+spec*.9;
          if(bax===2){var u=Math.abs(hp[0])-1.32,q=hp[1]+.52,gu=(u/.3)%1,gv=(q/.26)%1;
            var lu=gu<.16||gu>.92,lv=gv<.14;
            if(lu&&lv)g="+";else if(lu)g="|";else if(lv)g="-";
            if(g)v*=.85;}}
        else if(bm===2){v=.05+eshine+diff*.9;}
        else if(bm===3){v=.08+eshine+diff*.95;if(bax===2)g=v>.5?"O":"o";}
        else{v=.06+eshine+diff*(.45+.55*(1-drr));if(drr>.86)g="o";}
        v=clamp(Math.max(v,T.floor+v*.2),0,1);
        this.hit[r*cols+c]=1;
        this.put(r*cols+c,g&&v>.12?g:(v<.04?" ":RAMP[Math.min(9,Math.floor(v*9.99))]),Math.max(v,g?.18:0));
      }}

    // silhouette edge: cells on the outline get extra ink so the shape reads crisply
    if(T.edge){var hit=this.hit;
      for(var r=Math.max(1,r0);r<=Math.min(rows-2,r1);r++)for(var c=Math.max(1,c0);c<=Math.min(cols-2,c1);c++){
        var i=r*cols+c;if(!hit[i])continue;
        if(!hit[i-1]||!hit[i+1]||!hit[i-cols]||!hit[i+cols]){
          var ev=Math.max(val[i],T.edge);val[i]=ev;
          if(ch[i]===" "||ch[i]==="."||ch[i]===":")ch[i]=RAMP[Math.min(9,Math.floor(ev*9.99))];}}}

    var _sv=[cols,rows,cw,chh];cols=this.hcols;rows=this.hrows;cw=this.hcw;chh=this.hchh;
    // ---- HUD
    if(this.hud!=="off"&&(showSat||this.hud==="full")){
      var m=2,full=this.hud==="full",small=cols<70;
      var tcx=Math.round((tgx*half+w/2)/cw-.5),tcy=Math.round((h/2-tgy*half)/chh-.5);
      var lock=LT?1:clamp((t-.3)/2.2,0,1),e=1-Math.pow(1-lock,3),locked=lock>=1;
      var hwPx=BOUND_R*f/D*half*.98;
      var hhPx=hwPx*.56;
      if(this.fit&&this.fitC){hwPx=this.fitC.r*this.AX*(this.vertical?1.15:1.02);hhPx=this.fitC.r*(this.vertical?1.0:.95);}
      var hw=Math.round(hwPx/cw*(1+1.6*(1-e))),hh=Math.round(hhPx*(1+1.6*(1-e))/chh);
      var A=locked?3:(Math.floor(t*6)%2?3:1);
      var L0=tcx-hw,R0=tcx+hw,T0=tcy-hh,B0=tcy+hh;
      this.text(L0,T0,"+--",A);this.text(L0,T0+1,"|",A);
      this.text(R0-2,T0,"--+",A);this.text(R0,T0+1,"|",A);
      this.text(L0,B0,"+--",A);this.text(L0,B0-1,"|",A);
      this.text(R0-2,B0,"--+",A);this.text(R0,B0-1,"|",A);
      var jx,jy;if(LT){jx=Math.round(Math.sin(t*W(.6))*.9+Math.sin(t*W(1.3)+2)*.4);jy=Math.round(Math.sin(t*W(.5)+1)*.6);}
      else{jx=Math.round((vnoise(t*.6,3)-.5)*2.4);jy=Math.round((vnoise(t*.6,9)-.5)*1.4);}
      this.text(tcx-3+jx,tcy+jy,"-  +  -",2);
      this.text(tcx+jx,tcy+jy-1,"'",1);this.text(tcx+jx,tcy+jy+1,".",1);

      if(full){
        var hc0=m,hr0=1,hc1=cols-m,hr1=rows-2;
        if(this.box){hc0=Math.ceil(this.box[0]/cw);hr0=Math.ceil(this.box[1]/chh);hc1=Math.floor(this.box[2]/cw);hr1=Math.floor(this.box[3]/chh)-1;}
        this.text(hc0,hr0,"OTTER // RPO CAM-02",2);
        this.text(hc0,hr0+1,"MODE  PROX-OPS  TRACK",1);
        this.text(hc0,hr0+2,"SENS  VIS + LIDAR",1);
        var tc=LT?((t%LT)+LT)%LT:t,met=154823+Math.floor(tc),H=Math.floor(met/3600),mm=Math.floor(met/60)%60,ss=met%60;
        var metS="MET "+String(Math.floor(H/24)).padStart(3,"0")+":"+String(H%24).padStart(2,"0")+":"+String(mm).padStart(2,"0")+":"+String(ss).padStart(2,"0");
        var utc=LT?"UTC 20:15:"+String(14+Math.floor(tc)).padStart(2,"0"):"UTC "+new Date().toISOString().slice(11,19);
        this.text(hc1-metS.length,hr0,metS,2);
        this.text(hc1-utc.length,hr0+1,utc,1);
        this.text(hc0,hr1-2,"RANGE  "+range.toFixed(2).padStart(6," ")+" m",2);
        this.text(hc0,hr1-1,"R-DOT "+pad(rdot,5,3)+" m/s",1);
        this.text(hc0,hr1,"BRG "+pad(tgx*20.5,5,1)+"  ELV "+pad(tgy*20.5,4,1),1);
        var att="ATT  "+(locked?"HOLD":"SLEW")+"   ROLL "+pad(rz*57.3%360,3,0)+" DEG";
        this.text(hc1-att.length,hr1,att,1);
        var st2=locked?"[ TRACK LOCK ]":"[ ACQUIRING  ]";
        if(locked&&Math.floor(t*1.25)%6===0)st2="[            ]";
        this.text(hc1-st2.length,hr1-1,st2,3);
        if(hr1-hr0>16){var lc=hc1-1,top=hr0+4,bot=hr1-4;
          for(var r=top;r<=bot;r++){var rv=40-(r-top)/(bot-top)*30,major=(r-top)%5===0;
            this.text(lc,r,major?"=":"-",0);if(major)this.text(lc-4,r,rv.toFixed(0).padStart(3," "),0);}
          this.text(lc-1,Math.round(top+(40-range)/30*(bot-top)),"<",3);}
        // frame corner ticks
        if(this.box){var fc=[[hc0-1,hr0-1,"+"],[hc1,hr0-1,"+"],[hc0-1,hr1+1,"+"],[hc1,hr1+1,"+"]];
          for(var q2=0;q2<4;q2++)this.text(fc[q2][0],fc[q2][1],fc[q2][2],1);
          for(var gx=hc0+8;gx<hc1-8;gx+=12){this.text(gx,hr0-1,"'",0);this.text(gx,hr1+1,".",0);}}
      }
      var l1=full?"CLIENT-01":(locked?"CLIENT-01  TRACK LOCK":"CLIENT-01  ACQUIRING");
      var l2=full?"TGT "+range.toFixed(1)+" m":"RANGE "+range.toFixed(1)+" m   R-DOT "+pad(rdot,5,3)+" m/s";
      var spots=full?[[L0+4,T0],[R0-l2.length-3,T0]]:[[L0,B0+2],[R0+3,T0],[L0,T0-3],[R0-l2.length,B0+2],[R0-l2.length,T0-3],[L0-l2.length-3,T0],[L0-l2.length-3,B0-1]];
      for(var q=0;q<spots.length;q++){var sx2=spots[q][0],sy2=spots[q][1];
        if(this.clear(sx2,sy2,l2.length)&&this.clear(sx2,sy2+1,l2.length)){
          this.text(sx2,sy2,l1,locked?3:2);this.text(sx2,sy2+1,l2,1);break;}}

    }

    cols=_sv[0];rows=_sv[1];cw=_sv[2];chh=_sv[3];

    // ---- composite: scene grid first (knocked out under HUD text), then HUD grid
    var ctx=this.ctx;ctx.fillStyle=this.bgHex;ctx.fillRect(0,0,w,h);
    var lines=new Array(LEVELS),vigOn=T.vig,gain=T.gain,gam=T.gamma;
    var hcols=this.hcols,hcw=this.hcw,hchh=this.hchh;
    ctx.font=this.sceneFont;
    for(var r=0;r<rows;r++){
      for(var k=0;k<LEVELS;k++)lines[k]=null;
      var vy=(r/rows-.5)*2,hy=Math.floor((r+.5)*chh/hchh)*hcols;
      for(var c=0;c<cols;c++){var idx=r*cols+c;
        var g=ch[idx];if(g===" ")continue;
        if(hc[hy+Math.floor((c+.5)*cw/hcw)])continue;
        var vig=1;if(vigOn){var vx=(c/cols-.5)*2;vig=1-.28*(vx*vx*.6+vy*vy);}
        var lv=Math.round(clamp(Math.pow(val[idx],gam)*vig*gain*mask[idx],0,1)*(LEVELS-1));if(lv<1)continue;
        if(!lines[lv])lines[lv]=new Array(cols).fill(" ");lines[lv][c]=g;}
      var y=r*chh;
      for(var k=1;k<LEVELS;k++)if(lines[k]){ctx.fillStyle=this.colors[k];ctx.fillText(lines[k].join(""),0,y);}
    }
    ctx.font=this.hudFontStr;var hl=[null,null,null,null];
    for(var r=0;r<this.hrows;r++){hl[0]=hl[1]=hl[2]=hl[3]=null;
      for(var c=0;c<hcols;c++){var g=hc[r*hcols+c];if(!g||g===" ")continue;var a=ha[r*hcols+c];
        if(!hl[a])hl[a]=new Array(hcols).fill(" ");hl[a][c]=g;}
      for(var k=0;k<4;k++)if(hl[k]){ctx.fillStyle=this.hudColors[k];ctx.fillText(hl[k].join(""),0,r*hchh);}
    }
  };

  function init(){document.querySelectorAll("[data-otter-ascii]").forEach(function(el){if(!el.__otter)el.__otter=new Scene(el);});}
  window.OtterAscii={init:init};
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();
