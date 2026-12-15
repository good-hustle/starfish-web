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
    data-worker="false"       render on the main thread (default: a Web Worker with OffscreenCanvas where supported)
  Respects prefers-reduced-motion (one still frame) and pauses offscreen.

  Rendering runs in a Web Worker on an OffscreenCanvas, so the page's main thread only measures the layout and sends
  one message per frame. Browsers without OffscreenCanvas 2D (or where the worker can't start) render here instead,
  with the same renderer (otter-render.js).
*/
import { Renderer, probeStyle } from "./otter-render.js";
import WORKER_SRC from "otter-worker-source";

(function(){
  var workerURL=null;
  function canWorker(){
    try{
      if(typeof Worker==="undefined"||typeof OffscreenCanvas==="undefined"||!HTMLCanvasElement.prototype.transferControlToOffscreen)return false;
      if(!new OffscreenCanvas(1,1).getContext("2d"))return false;   // Safari < 16.4: OffscreenCanvas without 2D
      if(!workerURL)workerURL=URL.createObjectURL(new Blob([WORKER_SRC],{type:"text/javascript"}));
      return true;
    }catch(e){return false;}
  }

  /* Canvas text in the page follows the element's font smoothing (macOS Chrome: -webkit-font-smoothing), which an
     OffscreenCanvas in a worker can't see. Draw a probe string on a canvas inside the element and on OffscreenCanvases,
     and return the worker text setting that gives the same pixels ("" = default), or null if none does (then the
     effect renders on the main thread, so it never looks different). */
  var PROBE_SETTINGS=["","geometricPrecision"];
  function probeText(el,st){
    function draw(c,tr){c.fillStyle=st.bg;c.fillRect(0,0,160,24);if(tr)c.textRendering=tr;c.textBaseline="top";c.font=st.font;
      c.fillStyle=st.ink;c.fillText("@%#*+=-:. OTTER 0123",0,4);return c.getImageData(0,0,160,24).data;}
    try{
      var cv=document.createElement("canvas");cv.width=160;cv.height=24;cv.style.cssText="position:absolute;visibility:hidden;pointer-events:none";
      el.appendChild(cv);var want=draw(cv.getContext("2d"),"");cv.remove();
      for(var k=0;k<PROBE_SETTINGS.length;k++){
        var got=draw(new OffscreenCanvas(160,24).getContext("2d"),PROBE_SETTINGS[k]),same=got.length===want.length;
        for(var i=0;same&&i<got.length;i++)if(got[i]!==want[i])same=false;
        if(same)return PROBE_SETTINGS[k];}
    }catch(e){}
    return null;
  }

  function Scene(el){
    var ds=el.dataset,self=this;
    this.el=el;
    this.o={theme:ds.theme,bg:ds.bg,ink:ds.ink,accent:ds.accent,font:+ds.font||12,hud:ds.hud,earth:ds.earth,
      fit:ds.fit==="auto",tx:ds.targetX!=null?+ds.targetX:.35,ty:ds.targetY!=null?+ds.targetY:.08,
      pad:ds.pad!=null?+ds.pad:28,minSize:ds.minSize!=null?+ds.minSize:90,vertical:ds.orient==="vertical",
      earthPos:ds.earthPos?ds.earthPos.split(",").map(Number):null,region:(ds.fitRegion||"0,0,1,1").split(",").map(Number),
      hudFont:+ds.hudFont||(+ds.font||12),loopT:+ds.loop||0};
    this.pad=this.o.pad;
    this.avoidSel=ds.avoid||"[data-ascii-avoid]";
    this.blockSel=ds.block||"[data-ascii-block]";
    this.fps=+ds.fps||30;
    this.reduced=window.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.visible=true;this.t0=performance.now();this.last=0;
    this.worker=null;this.busy=false;this.queued=null;this.caps={};this.capN=0;
    this.mount();
    // reduced motion draws one still frame, so it stays on the main thread
    if(!this.reduced&&ds.worker!=="false"&&canWorker()){
      var tr=probeText(el,probeStyle(this.o));
      if(tr!=null){this.o.textRendering=tr;try{this.startWorker();}catch(e){this.worker=null;this.mount();}}
    }
    if(!this.worker)this.R=new Renderer(this.o,this.canvas.getContext("2d"));
    this.mode=this.worker?"worker":"main";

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

  Scene.prototype.mount=function(){
    if(this.canvas)this.canvas.remove();
    this.canvas=document.createElement("canvas");
    this.canvas.style.cssText="display:block;width:100%;height:100%";
    this.canvas.setAttribute("aria-hidden","true");
    this.el.appendChild(this.canvas);
  };

  Scene.prototype.startWorker=function(){
    var self=this,off=this.canvas.transferControlToOffscreen(),w=new Worker(workerURL);
    w.onmessage=function(e){var m=e.data;
      if(m.type==="done"){self.busy=false;if(self.queued!=null){var t=self.queued;self.queued=null;self.frame(t);}}
      else if(m.type==="capture"){var cb=self.caps[m.id];delete self.caps[m.id];cb&&cb(m.data);}
      else if(m.type==="error")self.fallback();};
    w.onerror=function(ev){if(ev&&ev.preventDefault)ev.preventDefault();self.fallback();};
    w.postMessage({type:"init",opts:this.o,canvas:off},[off]);
    this.worker=w;
  };

  // the worker failed: render on the main thread from here on (a transferred canvas can't come back, so swap it)
  Scene.prototype.fallback=function(){
    if(!this.worker)return;
    this.worker.terminate();this.worker=null;this.busy=false;this.queued=null;this.mode="main";
    this.mount();this.R=new Renderer(this.o,this.canvas.getContext("2d"));
    this.resize();
  };

  // measure the element and the elements the art avoids / lays out around (needs the DOM, so it stays here)
  Scene.prototype.resize=function(){
    var r=this.el.getBoundingClientRect(),dpr=Math.min(window.devicePixelRatio||1,2);
    var w=Math.max(1,r.width),h=Math.max(1,r.height),el=this.el,p=this.pad;
    function collect(sel){var out=[];
      document.querySelectorAll(sel).forEach(function(nd){
        if(el.contains(nd))return;
        var b=nd.getBoundingClientRect();if(!b.width||!b.height)return;
        var cs=getComputedStyle(nd);
        if(nd.tagName!=="IMG"&&nd.tagName!=="VIDEO"&&nd.tagName!=="CANVAS"&&parseFloat(cs.borderTopWidth)===0&&
           (cs.backgroundColor==="rgba(0, 0, 0, 0)"||cs.backgroundColor==="transparent")&&cs.backgroundImage==="none"){
          var rg=document.createRange();rg.selectNodeContents(nd);var tb=rg.getBoundingClientRect();
          if(tb.width&&tb.height)b=tb;}
        var x0=b.left-r.left,y0=b.top-r.top,x1=x0+b.width,y1=y0+b.height;
        if(x1<-p||y1<-p||x0>w+p||y0>h+p)return;
        out.push([x0,y0,x1,y1]);});return out;}
    var g={w:r.width,h:r.height,dpr:dpr,rects:collect(this.avoidSel),blocks:collect(this.blockSel)};
    if(this.worker)this.worker.postMessage({type:"layout",g:g});
    else this.R.layout(g);
  };

  Scene.prototype.frame=function(t){
    if(!this.worker){this.R.frame(t);return;}
    if(this.busy){this.queued=t;return;}       // at most one frame in flight; the newest waiting one goes next
    this.busy=true;this.worker.postMessage({type:"frame",t:t});
  };

  // test / export helper: the frame at time t (UTC readout pinned to iso), as ImageData
  Scene.prototype.capture=function(t,iso){
    var self=this;
    return new Promise(function(res){
      if(!self.worker){var keep=self.R.clock;self.R.clock=function(){return iso;};self.R.frame(t);self.R.clock=keep;
        var c=self.canvas;res(self.R.ctx.getImageData(0,0,c.width,c.height));return;}
      var id=++self.capN;self.caps[id]=res;self.worker.postMessage({type:"capture",id:id,t:t,iso:iso});
    });
  };

  function init(){document.querySelectorAll("[data-otter-ascii]").forEach(function(el){if(!el.__otter)el.__otter=new Scene(el);});}
  window.OtterAscii={init:init};
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();
