/*
  Otter ASCII worker: owns the OffscreenCanvas and renders every frame off the main thread.
  Messages in:  init {opts, canvas} · layout {g, t?} · frame {t} · capture {id, t, iso}
  Messages out: done (after each frame, so the host never queues more than one) · capture {id, data} · error
*/
import { Renderer } from "./otter-render.js";

var R = null;
self.onmessage = function (e) {
  var m = e.data;
  try {
    if (m.type === "init") R = new Renderer(m.opts, m.canvas.getContext("2d"));
    else if (m.type === "layout") { R.layout(m.g); if (m.t != null) R.frame(m.t); }
    else if (m.type === "frame") { R.frame(m.t); self.postMessage({ type: "done" }); }
    else if (m.type === "capture") {
      var keep = R.clock; R.clock = function () { return m.iso; };
      R.frame(m.t); R.clock = keep;
      var c = R.ctx.canvas, d = R.ctx.getImageData(0, 0, c.width, c.height);
      self.postMessage({ type: "capture", id: m.id, data: d }, [d.data.buffer]);
    }
  } catch (err) { self.postMessage({ type: "error", message: String(err && err.message || err) }); }
};
