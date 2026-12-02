/* TweenGS project page: synchronized multi-method players (free viewpoint, bullet time, slow motion, held-out frames), ring map
   of the camera rig, timeline of captured and held-out frames, and the training-time and compression charts from the paper's
   tables. No dependencies.
   MEDIA.scenes: the scored runs (held-out frames); MEDIA.full: runs fitted on every captured frame (sc.all), for the videos.
   Players fetch their poster and media only when they come near the viewport. */
(function () {
  "use strict";
  const MEDIA = window.TWEEN_MEDIA || { scenes: [] };
  const PAPER = window.TWEEN_PAPER || {};
  const SVGNS = (() => { const d = document.createElement("div"); d.innerHTML = "<svg></svg>"; return d.firstChild.namespaceURI; })();
  const C = { ours: "#1d6aa8", rt: "#c8592a", ink2: "#4a4a4a", muted: "#6a6a6a", line: "#e5e5e5", line2: "#d0d0d0", faint: "#b0b0b0" };
  const NAMES = { captured: "Training frames", rtgs: "RetimeGS†", tween: "TweenGS", ema: "EMA-VFI", film: "FILM",
                  deform: "Deform-GS", stgs: "STGS", fdgs: "4DGaussians", gt: "Ground truth" };
  const TAGCLS = { rtgs: "tag tag-rt", tween: "tag tag-ours", gt: "tag tag-gt" };
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const fmt = (x, d = 2) => Number(x).toFixed(d);
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  const narrow = () => window.matchMedia("(max-width: 640px)").matches;
  function svg(tag, attrs = {}, parent) {
    const e = document.createElementNS(SVGNS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (parent) parent.appendChild(e);
    return e;
  }
  function tag(key) {
    const s = document.createElement("span");
    s.className = TAGCLS[key] || "tag";
    s.textContent = NAMES[key] || key;
    return s;
  }
  function trainFps(sc) { return sc.cap_fps / 2; }
  function fpsText(x) { return (Math.round(x * 10) / 10).toString(); }
  function whenNear(el, fn) {                              // run fn once, when el comes within about one screen of the viewport
    if (!("IntersectionObserver" in window)) { fn(); return; }
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); fn(); } }, { rootMargin: "100% 0px" });
    io.observe(el);
  }
  // A touch moves a divider only once it moves sideways, so that a vertical swipe still scrolls the page (touch-action: pan-y);
  // a mouse or pen moves it at once. setX receives the pointer events.
  function dragX(el, ev, setX) {
    const end = () => { el.onpointermove = null; };
    if (ev.pointerType === "touch") {
      const x0 = ev.clientX, y0 = ev.clientY; let on = false;
      el.onpointermove = e => {
        if (!on) {
          const dx = Math.abs(e.clientX - x0), dy = Math.abs(e.clientY - y0);
          if (dx <= 4 || dx <= dy) return;
          on = true; el.setPointerCapture(e.pointerId);
        }
        setX(e);
      };
    } else {
      ev.preventDefault(); el.setPointerCapture(ev.pointerId); setX(ev); el.onpointermove = setX;
    }
    el.onpointerup = el.onpointercancel = end;
  }

  /* ---------------------------------------------------------------- ring map: the cameras of the rig seen from above */
  // Azimuths are about the vertical axis of the rig, 0 at the orbit camera and positive in the direction the orbit turns.
  // The orbit camera sits at the bottom, so the viewer looks "up" into the rig.
  function ringMap(host, sc, opts = {}) {
    host.innerHTML = "";
    const S = 120, R = 46, cx = S / 2, cy = S / 2 - (opts.legend === "" ? 0 : 4);
    const lg = opts.legend !== "";
    if (lg) { const t = document.createElement("p"); t.className = "map-title"; t.textContent = "Camera rig, top view"; host.appendChild(t); }
    const root = svg("svg", { viewBox: `0 0 ${S} ${S}`, role: "img", "aria-label": "Camera rig seen from above" }, host);
    svg("circle", { cx, cy, r: R, fill: "none", stroke: C.line2, "stroke-width": 1 }, root);
    const pos = (az, rr = 1) => {
      const a = (90 - az) * Math.PI / 180;               // 0 deg at the bottom; seen from above, positive is counterclockwise
      return [cx + R * rr * Math.cos(a), cy + R * rr * Math.sin(a)];
    };
    sc.cameras.forEach(([az, rr], i) => {
      const [x, y] = pos(az, 0.86 + 0.14 * rr);
      svg("circle", { cx: x, cy: y, r: i === opts.highlight ? 0 : 2.1, fill: C.ink2 }, root);
    });
    const wedge = svg("path", { d: "", fill: C.ours, "fill-opacity": 0.16 }, root);
    svg("circle", { cx, cy, r: 3.6, fill: C.faint }, root);                     // performer
    const ray = svg("line", { x1: cx, y1: cy, x2: cx, y2: cy, stroke: C.ours, "stroke-width": 1.2, "stroke-dasharray": "2 2" }, root);
    const mark = svg("circle", { cx, cy, r: 5.2, fill: "#fff", stroke: C.ours, "stroke-width": 2.2 }, root);
    if (lg) {
      const d = document.createElement("div"); d.className = "ring-legend";
      d.innerHTML = `<span><i></i>camera</span><span><i class="view"></i>${opts.legend || "view"}</span>`;
      host.appendChild(d);
    }
    function set(az, rr = 1) {
      const [x, y] = pos(az, 0.86 + 0.14 * rr);
      mark.setAttribute("cx", x); mark.setAttribute("cy", y);
      ray.setAttribute("x2", x); ray.setAttribute("y2", y);
      const dx = cx - x, dy = cy - y, n = Math.hypot(dx, dy) || 1, L = 0.62 * R, th = 0.24;
      const ux = dx / n, uy = dy / n, rot = a => [ux * Math.cos(a) - uy * Math.sin(a), ux * Math.sin(a) + uy * Math.cos(a)];
      const [ax, ay] = rot(th), [bx, by] = rot(-th);
      wedge.setAttribute("d", `M${x} ${y} L${x + L * ax} ${y + L * ay} L${x + L * bx} ${y + L * by} Z`);
    }
    function azFromEvent(ev) {
      const b = root.getBoundingClientRect(), k = S / b.width;
      const x = (ev.clientX - b.left) * k - cx, y = (ev.clientY - b.top) * k - cy;
      let az = 90 - Math.atan2(y, x) * 180 / Math.PI;
      return ((az % 360) + 360) % 360;
    }
    return { set, root, azFromEvent };
  }

  /* --------------------------------------------------- timeline: captured (training) frames and held-out midpoints */
  // Drawn at the width of its host in CSS pixels (rebuilt when that changes), so the markers keep their size on phones.
  function timeline(host, sc, opts = {}) {
    host.innerHTML = "";
    const title = document.createElement("p"); title.className = "map-title"; title.textContent = "Time"; host.appendChild(title);
    const T = sc.T, W = Math.max(300, Math.round(host.clientWidth || 640)), H = 40, x0 = 10, x1 = W - 10, y = 22;
    const q = clamp((x1 - x0) / (T - 1) / 10, 0.55, 1);
    const X = f => x0 + (x1 - x0) * f / (T - 1);
    const root = svg("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Timeline of the clip" }, host);
    svg("line", { x1: x0, y1: y, x2: x1, y2: y, stroke: C.line2, "stroke-width": 1 }, root);
    for (let f = 0; f < T; f++) {
      if (f % 2 === 0) svg("rect", { x: X(f) - 3.2 * q, y: y - 3.2 * q, width: 6.4 * q, height: 6.4 * q, fill: C.ink2 }, root);
      else svg("path", { d: `M${X(f)} ${y - 5 * q} L${X(f) + 5 * q} ${y} L${X(f)} ${y + 5 * q} L${X(f) - 5 * q} ${y} Z`,
                         fill: f === opts.frozen ? C.ours : "#fff", stroke: C.ours, "stroke-width": 1.4 * q }, root);
    }
    const cur = svg("g", {}, root);
    svg("line", { x1: 0, y1: y - 13, x2: 0, y2: y + 13, stroke: C.ours, "stroke-width": 2.2 }, cur);
    svg("path", { d: "M-6 -19 L6 -19 L0 -11 Z", transform: `translate(0 ${y})`, fill: C.ours }, cur);
    const lg = document.createElement("div"); lg.className = "tl-legend";
    lg.innerHTML = sc.all
      ? `<span><i class="sq"></i>captured frame (${sc.cap_fps} fps, fitted)</span>` +
        `<span><i class="dm"></i>midpoint between captured frames (no ground truth)</span>` +
        `<span class="tl-total">${(T + 1) / 2} captured frames, all fitted</span>`
      : `<span><i class="sq"></i>training frame (captured, ${fpsText(trainFps(sc))} fps)</span>` +
        `<span><i class="dm"></i>held-out frame (interval midpoint)</span>` +
        `<span class="tl-total">${T} frames at ${sc.cap_fps} fps</span>`;
    host.appendChild(lg);
    function set(f) { cur.setAttribute("transform", `translate(${X(f)} 0)`); }
    function frameFromEvent(ev) {
      const b = root.getBoundingClientRect(), k = W / b.width;
      return clamp(((ev.clientX - b.left) * k - x0) / (x1 - x0) * (T - 1), 0, T - 1);
    }
    return { set, root, frameFromEvent };
  }

  // The clip time of timeline slot f, exactly and without decimals. With sc.all every frame is fitted: even slots are the
  // captured frames and odd ones the midpoints between them. Otherwise every slot is a captured frame: even ones are trained
  // on and odd ones held out.
  function whenText(f, sc) {
    const r = Math.round(f * 1000) / 1000, o = sc.first || 0;
    if (sc.all) {
      const k = r / 2, a = Math.floor(k + 1e-9);
      if (Math.abs(k - a) < 1e-6) return `captured frame ${o + a}`;
      if (Math.abs(k - a - 0.5) < 1e-6) return `midpoint of captured frames ${o + a} and ${o + a + 1}`;
      return `between captured frames ${o + a} and ${o + a + 1}`;
    }
    const n = Math.round(r);
    if (Math.abs(r - n) < 1e-6) return n % 2 === 0 ? `training frame ${n}` : `held-out frame ${n}`;
    const a = 2 * Math.floor(r / 2);
    return `between training frames ${a} and ${a + 2}`;
  }

  /* ------------------------------------------------------------------ scene selector shared by the players */
  function sceneButtons(host, list, onPick) {
    host.innerHTML = "";
    host.hidden = list.length < 2;                        // one clip: no selector
    [...new Set(list.map(sc => sc.dataset))].forEach(ds => {   // clip names grouped by dataset, in order of first appearance
      const grp = document.createElement("span"); grp.className = "seg-group";
      const g = document.createElement("span"); g.className = "seg-label"; g.textContent = ds + ":"; grp.appendChild(g);
      list.forEach((sc, i) => {
        if (sc.dataset !== ds) return;
        const b = document.createElement("button");
        b.type = "button"; b.setAttribute("aria-pressed", i === 0 ? "true" : "false");
        b.textContent = sc.label;
        b.addEventListener("click", () => {
          $$("button", host).forEach(x => x.setAttribute("aria-pressed", x === b ? "true" : "false"));
          onPick(i);
        });
        grp.appendChild(b);
      });
      host.appendChild(grp);
    });
  }
  function pressed(group, btn) { $$("button", group).forEach(x => x.setAttribute("aria-pressed", x === btn ? "true" : "false")); }

  /* ------------------------------------------------- video players: one video holds all panels, drawn on a canvas */
  function VideoPlayer(root, kind) {
    const canvas = $(".stage-canvas", root), ctx = canvas.getContext("2d");
    const labels = $(".stage-labels", root), readout = $(".readout", root), playBtn = $(".play", root);
    const video = document.createElement("video");
    video.muted = true; video.loop = true; video.playsInline = true; video.preload = "auto";
    const poster = new Image();
    const LIST = (MEDIA.full || MEDIA.scenes).filter(x => x[kind]);
    const pressedSpeed = $(".speed-seg button[aria-pressed='true']", root);
    // phones open the two-method players in slider mode, which shows each method at the full width of the screen
    let sc = null, spec = null, mode = narrow() && kind !== "slowmo" ? "slider" : "side", split = 0.5;
    let rate = pressedSpeed ? parseFloat(pressedSpeed.dataset.speed) : 0.5;
    let ring = null, tl = null, visible = false, want = true, near = false, pendingT = null;
    const N = () => (kind === "bullet" ? spec.degrees.length : spec.instants.length);
    const idx = () => Math.min(N() - 1, Math.floor(video.currentTime * spec.fps + 1e-3));
    const hasVideo = () => video.readyState >= 2 && video.currentSrc;
    $$(".mode-seg button", root).forEach(b => b.setAttribute("aria-pressed", b.dataset.mode === mode ? "true" : "false"));

    // [panel keys, columns, rows] of the stage; on phones four panels form two rows, with the compared pair on top
    function cells() {
      if (mode !== "side") return [["rtgs", "tween"], 1, 1];
      const P = spec.panels;
      if (narrow() && P.length > 3) return [["rtgs", "tween", ...P.filter(k => k !== "rtgs" && k !== "tween")], 2, Math.ceil(P.length / 2)];
      return [P, P.length, 1];
    }
    function layout() {
      const [keys, cols, rows] = cells();
      const stageW = $(".stage", root).clientWidth || root.clientWidth, dpr = Math.min(window.devicePixelRatio || 1, 2);
      // wide screens: the stage leaves room for the bar and the controls, so the whole player fits in the window
      const around = $(".player-bar", root).offsetHeight + $(".player-foot", root).offsetHeight + 26;
      const maxH = Math.max(260, Math.round(narrow() || window.innerHeight < 500 ? window.innerHeight * 0.85 : window.innerHeight - around));
      let cssW = stageW, cssH = Math.round(cssW * spec.ph * rows / (spec.pw * cols));
      const capW = Math.round(maxH * spec.pw * cols / (spec.ph * rows));
      if (cssH > maxH && (narrow() || stageW - capW > 64)) { cssH = maxH; cssW = capW; }   // a small cut would only misalign the stage
      $(".stage-inner", root).style.width = cssW + "px";
      canvas.width = Math.round(cssW * dpr); canvas.height = Math.round(cssH * dpr);
      canvas.style.height = cssH + "px";
      labels.innerHTML = "";
      if (mode === "side") {
        keys.forEach((k, j) => {
          const t = tag(k);
          if (k === "captured") t.textContent = sc.all ? "Captured frames" : "Training frames";
          if (k === "gt" && !sc.all) t.textContent = "Captured frames";     // the most recent frame captured at 15 fps
          t.style.left = `calc(${(100 * (j % cols) / cols).toFixed(3)}% + 10px)`;
          t.style.top = `calc(${(100 * Math.floor(j / cols) / rows).toFixed(3)}% + 8px)`;
          labels.appendChild(t);
          if (t.offsetWidth > cssW / cols - 20) { t.style.whiteSpace = "normal"; t.style.width = "min-content"; }   // too wide for its panel: one word per line
        });
      } else {
        const a = tag("rtgs"); a.style.left = "10px"; labels.appendChild(a);
        const b = tag("tween"); b.style.right = "10px"; b.style.left = "auto"; labels.appendChild(b);
      }
      draw();
    }
    function draw() {
      if (!spec || video.seeking) return;                // mid-seek the video has no frame to show; "seeked" draws
      const live = hasVideo(), S = live ? video : poster;
      if (!live && !(poster.complete && poster.naturalWidth)) { overlay(); return; }
      const kx = live ? 1 : poster.naturalWidth / (spec.pw * spec.panels.length), ky = live ? 1 : poster.naturalHeight / spec.ph;
      const src = k => { const j = spec.panels.indexOf(k); return [j * spec.pw * kx, 0, spec.pw * kx, spec.ph * ky]; };
      const W = canvas.width, H = canvas.height, [keys, cols, rows] = cells();
      ctx.imageSmoothingQuality = "high";
      if (mode === "side") {
        const w = W / cols, h = H / rows;
        keys.forEach((k, j) => { const [sx, sy, sw, sh] = src(k); ctx.drawImage(S, sx, sy, sw, sh, (j % cols) * w, Math.floor(j / cols) * h, w, h); });
        ctx.fillStyle = "#ffffff";
        for (let j = 1; j < cols; j++) ctx.fillRect(Math.round(j * w) - 1, 0, 2, H);
        for (let j = 1; j < rows; j++) ctx.fillRect(0, Math.round(j * h) - 1, W, 2);
      } else {
        const [ax, ay, aw, ah] = src("rtgs"), [bx, by, bw, bh] = src("tween"), xs = Math.round(split * W);
        ctx.drawImage(S, bx, by, bw, bh, 0, 0, W, H);
        ctx.save(); ctx.beginPath(); ctx.rect(0, 0, xs, H); ctx.clip();
        ctx.drawImage(S, ax, ay, aw, ah, 0, 0, W, H); ctx.restore();
        const dpr = W / (canvas.clientWidth || W);
        ctx.fillStyle = "#fff"; ctx.fillRect(xs - dpr, 0, 2 * dpr, H);
        ctx.beginPath(); ctx.roundRect ? ctx.roundRect(xs - 8 * dpr, H / 2 - 17 * dpr, 16 * dpr, 34 * dpr, 8 * dpr)
                                       : ctx.rect(xs - 8 * dpr, H / 2 - 17 * dpr, 16 * dpr, 34 * dpr);
        ctx.shadowColor = "rgba(0,0,0,.35)"; ctx.shadowBlur = 4 * dpr; ctx.fill(); ctx.shadowBlur = 0;
      }
      overlay();
    }
    // Ring, time cursor and readout. While the video plays, the readout holds only what stays true during playback;
    // paused or scrubbed, it names the exact frame and view.
    function overlay() {
      const live = hasVideo(), i = live ? idx() : 0, playing = live && !video.paused;
      let s;
      if (kind === "bullet" || kind === "free") {
        const az = spec.degrees[i] % 360, f = kind === "bullet" ? sc.tf : spec.instants[i];
        ring.set(az, sc.cameras[sc.ocam][1]);
        tl.set(f);
        if (playing) s = kind === "bullet" ? `Frozen at ${sc.all ? "the " : ""}${whenText(sc.tf, sc)}` : "";
        else s = `${cap(whenText(f, sc))}, view ${Math.round(az)}° from camera ${sc.ocam}`;
      } else {
        const f = spec.instants[i];
        ring.set(sc.cameras[sc.cam][0], sc.cameras[sc.cam][1]);
        tl.set(f);
        s = playing ? `Camera ${sc.cam}` : `Camera ${sc.cam}, ${whenText(f, sc)}`;
      }
      if (readout.textContent !== s) readout.textContent = s;
    }
    function loop() {
      if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(() => { draw(); loop(); });
      else requestAnimationFrame(() => { draw(); loop(); });
    }
    function attach() {                                    // fetch the poster and the video of the current clip
      poster.src = spec.poster;
      video.src = spec.src; video.defaultPlaybackRate = rate; video.playbackRate = rate; video.load();   // load() resets playbackRate
      video.addEventListener("loadeddata", () => { layout(); sync(); }, { once: true });
    }
    function load(i) {
      sc = LIST[i]; spec = sc[kind]; pendingT = null;
      video.pause(); video.removeAttribute("src"); video.load();    // drop the previous clip before anything is drawn
      poster.removeAttribute("src");
      ring = ringMap($(".ringmap", root), sc, { highlight: kind === "slowmo" ? sc.cam : null,
                                                legend: kind === "slowmo" ? `camera ${sc.cam}` : "view" });
      bindRing();
      buildTimeline();
      layout();
      if (near) attach();
    }
    // Seeks that arrive while one is in flight are merged into the latest, which starts when the current one ends.
    function seekFrame(k) {
      if (!video.currentSrc || video.readyState < 1) return;
      const t = (clamp(k, 0, N() - 1) + 0.5) / spec.fps;
      if (video.seeking) { pendingT = t; return; }
      video.currentTime = t;
    }
    function bindRing() {
      if (kind !== "bullet" && kind !== "free") return;
      ring.root.classList.add("drag");
      ring.root.addEventListener("pointerdown", ev => {
        ev.preventDefault(); ring.root.setPointerCapture(ev.pointerId); want = false; sync();
        const move = e => { const az = ring.azFromEvent(e); let best = 0, bd = 1e9;      // the frame whose view is nearest
          spec.degrees.forEach((d, j) => { const x = Math.abs(((az - d) % 360 + 540) % 360 - 180); if (x < bd) { bd = x; best = j; } });
          seekFrame(best); };
        move(ev);
        ring.root.onpointermove = move;
        ring.root.onpointerup = ring.root.onpointercancel = () => { ring.root.onpointermove = null; };
      });
    }
    function buildTimeline() {
      tl = timeline($(".timeline", root), sc, { frozen: kind === "bullet" ? sc.tf : null });
      if (kind === "bullet") return;                       // time is frozen: nothing to scrub
      tl.root.classList.add("drag");
      tl.root.addEventListener("pointerdown", ev => {
        ev.preventDefault(); tl.root.setPointerCapture(ev.pointerId); want = false; sync();
        const move = e => { const f = tl.frameFromEvent(e); let best = 0, bd = 1e9;
          spec.instants.forEach((x, j) => { const d = Math.abs(x - f); if (d < bd) { bd = d; best = j; } }); seekFrame(best); };
        move(ev);
        tl.root.onpointermove = move;
        tl.root.onpointerup = tl.root.onpointercancel = () => { tl.root.onpointermove = null; };
      });
    }
    function sync() {
      playBtn.textContent = want ? "Pause" : "Play";
      if (!video.currentSrc) return;
      if (want && visible) {
        if (video.paused) video.play().catch(e => {        // autoplay refused by the browser: wait for a click on Play
          if (e && e.name === "NotAllowedError") { want = false; playBtn.textContent = "Play"; }
        });
      } else if (!video.paused) video.pause();
    }
    playBtn.addEventListener("click", () => { want = !want; sync(); });
    video.addEventListener("seeked", () => {
      draw();
      if (pendingT !== null) { const t = pendingT; pendingT = null; video.currentTime = t; }
    });
    video.addEventListener("play", draw);
    video.addEventListener("pause", draw);
    $$(".speed-seg button", root).forEach(b => b.addEventListener("click", () => {
      rate = parseFloat(b.dataset.speed); video.defaultPlaybackRate = rate; video.playbackRate = rate; pressed($(".speed-seg", root), b);
    }));
    let userMode = false;
    $$(".mode-seg button", root).forEach(b => b.addEventListener("click", () => { userMode = true; mode = b.dataset.mode; pressed($(".mode-seg", root), b); layout(); }));
    canvas.addEventListener("pointerdown", ev => {
      if (mode !== "slider") return;
      canvas.focus({ preventScroll: true });
      dragX(canvas, ev, e => { const b = canvas.getBoundingClientRect(); split = clamp((e.clientX - b.left) / b.width, 0, 1); draw(); });
    });
    canvas.tabIndex = 0;
    canvas.addEventListener("keydown", ev => {
      if (ev.key === "ArrowRight" || ev.key === "ArrowLeft") {
        ev.preventDefault(); want = false; sync();
        const cur = pendingT !== null ? Math.floor(pendingT * spec.fps) : idx();
        seekFrame(cur + (ev.key === "ArrowRight" ? 1 : -1));
      } else if (ev.key === " ") { ev.preventDefault(); playBtn.click(); }
    });
    let lastW = 0;                                         // re-layout on width changes only: heights follow from the layout
    new ResizeObserver(() => { const w = root.clientWidth; if (!spec || w === lastW) return; lastW = w;
      if (!userMode) { mode = narrow() && kind !== "slowmo" ? "slider" : "side"; $$(".mode-seg button", root).forEach(b => b.setAttribute("aria-pressed", b.dataset.mode === mode ? "true" : "false")); }
      buildTimeline(); layout(); }).observe(root);
    new IntersectionObserver(es => es.forEach(e => { visible = e.isIntersecting; if (spec) sync(); }), { threshold: 0.15 }).observe(root);
    poster.onload = () => { if (!hasVideo()) draw(); };
    window.addEventListener("pageshow", e => { if (e.persisted && spec) sync(); });
    sceneButtons($(".scene-seg", root), LIST, load);
    load(0); loop();
    whenNear(root, () => { near = true; attach(); });
  }

  /* ------------------------------------------------------- held-out frames of every method (image sequences) */
  function HeldPlayer(root) {
    const grid = $(".held-grid", root), sliderBox = $(".held-slider", root), readout = $(".readout", root), playBtn = $(".play", root);
    const pickA = $(".pick-a", root), pickB = $(".pick-b", root);
    const imA = $(".cmp-a", root), imB = $(".cmp-b", root), wrapA = $(".cmp-a-wrap", root), handle = $(".cmp-handle", root);
    let sc = null, spec = null, k = 0, mode = "grid", timer = null, split = 0.5, ring = null, tl = null, cache = [], near = false;
    const ORDER = ["ema", "film", "deform", "stgs", "fdgs", "rtgs", "tween", "gt"];
    const url = (key, t) => `${spec.dir}/${key}_${String(t).padStart(2, "0")}.webp`;
    function build() {
      grid.innerHTML = "";
      ORDER.forEach(key => {
        const cell = document.createElement("div");
        cell.className = "held-cell" + (key === "tween" ? " is-ours" : "");
        const im = document.createElement("img"); im.alt = `${NAMES[key]}, held-out frame`; im.dataset.key = key;
        im.width = spec.w; im.height = spec.h;
        cell.appendChild(im); cell.appendChild(tag(key)); grid.appendChild(cell);
      });
      imA.width = imB.width = spec.w; imA.height = imB.height = spec.h;
    }
    function preload() {
      cache = [];
      spec.frames.forEach(t => ORDER.forEach(key => { const i = new Image(); i.src = url(key, t); cache.push(i); }));
    }
    function show() {
      const t = spec.frames[k];
      tl.set(t);
      readout.textContent = `Camera ${sc.cam}, ${whenText(t, sc)}, ${k + 1} of ${spec.frames.length}`;
      const ta = $(".cmp-tag-a", root), tb = $(".cmp-tag-b", root);
      ta.className = (TAGCLS[pickA.value] || "tag") + " cmp-tag-a"; ta.textContent = NAMES[pickA.value];
      tb.className = (TAGCLS[pickB.value] || "tag") + " cmp-tag-b"; tb.textContent = NAMES[pickB.value];
      if (!near) return;
      $$("img", grid).forEach(im => { im.src = url(im.dataset.key, t); });
      imA.src = url(pickA.value, t); imB.src = url(pickB.value, t);
    }
    function setSplit(x) {
      split = clamp(x, 0, 1);
      wrapA.style.clipPath = `inset(0 ${(100 * (1 - split)).toFixed(2)}% 0 0)`;
      handle.style.left = `${(100 * split).toFixed(2)}%`;
      handle.setAttribute("aria-valuenow", Math.round(100 * split));
    }
    function buildTimeline() {
      tl = timeline($(".timeline", root), sc, {});
      tl.root.classList.add("drag");
      tl.root.addEventListener("click", ev => {
        const f = tl.frameFromEvent(ev); let best = 0, bd = 1e9;
        spec.frames.forEach((t, j) => { const d = Math.abs(t - f); if (d < bd) { bd = d; best = j; } });
        stop(); k = best; show();
      });
    }
    function load(i) {
      sc = MEDIA.scenes[i]; spec = sc.held; k = 0;
      root.style.setProperty("--ar", (spec.w / spec.h).toFixed(4));
      ring = ringMap($(".ringmap", root), sc, { highlight: sc.cam, legend: `camera ${sc.cam}` });
      ring.set(sc.cameras[sc.cam][0], sc.cameras[sc.cam][1]);
      buildTimeline();
      build();
      if (near) preload();
      show();
    }
    function stop() { if (timer) { clearInterval(timer); timer = null; } playBtn.textContent = "Play"; }
    playBtn.addEventListener("click", () => {
      if (timer) return stop();
      playBtn.textContent = "Pause";
      timer = setInterval(() => { k = (k + 1) % spec.frames.length; show(); }, 600);
    });
    $$(".step", root).forEach(b => b.addEventListener("click", () => { stop(); k = (k + parseInt(b.dataset.step, 10) + spec.frames.length) % spec.frames.length; show(); }));
    $$(".mode-seg button", root).forEach(b => b.addEventListener("click", () => {
      mode = b.dataset.mode; pressed($(".mode-seg", root), b);
      grid.hidden = mode !== "grid"; sliderBox.hidden = mode !== "slider";
    }));
    [pickA, pickB].forEach(s => s.addEventListener("change", show));
    const stage = $(".compare-stage", root);
    stage.addEventListener("pointerdown", ev => dragX(stage, ev, e => { const b = stage.getBoundingClientRect(); setSplit((e.clientX - b.left) / b.width); }));
    handle.addEventListener("keydown", ev => {
      if (ev.key === "ArrowLeft") { ev.preventDefault(); setSplit(split - 0.04); }
      if (ev.key === "ArrowRight") { ev.preventDefault(); setSplit(split + 0.04); }
    });
    let lastW = 0;
    new ResizeObserver(() => { const w = root.clientWidth; if (!spec || w === lastW) return; lastW = w; buildTimeline(); tl.set(spec.frames[k]); }).observe(root);
    sceneButtons($(".scene-seg", root), MEDIA.scenes, i => { stop(); load(i); });
    [pickA, pickB].forEach((sel, j) => {
      sel.innerHTML = "";
      ORDER.forEach(key => { const o = document.createElement("option"); o.value = key; o.textContent = NAMES[key]; sel.appendChild(o); });
      sel.value = j === 0 ? "rtgs" : "tween";
    });
    setSplit(0.5); load(0);
    whenNear(root, () => { near = true; preload(); show(); });
  }

  /* ------------------------------------------------- teaser: bullet time and free viewpoint, each with its ring */
  // The teaser videos play only while on screen. If the browser refuses autoplay, a click on a video starts it.
  function hero() {
    const H = MEDIA.hero; if (!H) return;
    $$("[data-hero]").forEach(box => {
      const S = H[box.dataset.hero]; if (!S) return;
      const v = $(".hero-video", box), r = ringMap($(".hero-ring", box), H, { legend: "" }), slow = box.dataset.hero === "bullet";
      const show = () => { const i = Math.min(S.degrees.length - 1, Math.floor(v.currentTime * S.fps + 1e-3)); r.set(S.degrees[i], H.cameras[H.ocam][1]); };
      const step = () => { show(); if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(step); else requestAnimationFrame(step); };
      let inView = false, waiting = false;
      const go = () => {
        if (!inView) return;
        v.play().catch(e => {
          if (!e || e.name !== "NotAllowedError" || waiting) return;
          waiting = true;
          box.addEventListener("click", () => { waiting = false; v.play().catch(() => {}); }, { once: true });
        });
      };
      if (slow) v.playbackRate = 0.6;
      v.addEventListener("loadeddata", () => { if (slow) v.playbackRate = 0.6; go(); });
      new IntersectionObserver(es => es.forEach(e => { inView = e.isIntersecting; if (inView) go(); else v.pause(); }), { threshold: 0.1 }).observe(box);
      document.addEventListener("visibilitychange", () => { if (!document.hidden) go(); });
      window.addEventListener("pageshow", e => { if (e.persisted && inView) { v.pause(); go(); } });
      step();
    });
  }

  /* --------------------------------------------------------------- charts of the paper's tables (time, compression) */
  let tipEl = null;
  function tip(ev, html) {
    if (!tipEl) { tipEl = document.createElement("div"); tipEl.className = "tip"; document.body.appendChild(tipEl); }
    if (!html) { tipEl.style.display = "none"; return; }
    tipEl.innerHTML = html; tipEl.style.display = "block"; tipEl.style.left = ev.clientX + "px"; tipEl.style.top = ev.clientY + "px";
  }
  // Draws a chart at the width of its host in CSS pixels, so its text keeps its size on phones, and again when that width changes.
  function sized(host, draw) {
    let w0 = 0;
    const go = () => { const w = Math.round(Math.max(320, host.clientWidth || 470)); if (w === w0) return; w0 = w; host.innerHTML = ""; draw(w); };
    go();
    if ("ResizeObserver" in window) new ResizeObserver(go).observe(host);
  }
  function linechart() {
    const host = $(".linechart"); if (!host || !PAPER.time) return;
    sized(host, W => {
      const H = 330, l = 40, r = 12, t = 26, b = 44;
      const all = [...PAPER.time.rt, ...PAPER.time.tween];
      const xmax = Math.ceil(Math.max(...all.map(p => p[1])) / 10) * 10, ylo = Math.floor(Math.min(...all.map(p => p[2])) - 0.5), yhi = Math.ceil(Math.max(...all.map(p => p[2]), PAPER.means.sc_reported) + 0.5);
      const X = v => l + (W - l - r) * v / xmax, Y = v => t + (H - t - b) * (yhi - v) / (yhi - ylo);
      const root = svg("svg", { viewBox: `0 0 ${W} ${H}` }, host);
      for (let v = ylo; v <= yhi; v++) {
        svg("line", { x1: l, y1: Y(v), x2: W - r, y2: Y(v), stroke: C.line }, root);
        const tx = svg("text", { x: l - 8, y: Y(v) + 4, "text-anchor": "end", "font-size": 11, fill: C.muted }, root); tx.textContent = v;
      }
      for (let v = 0; v <= xmax; v += 10) {
        svg("line", { x1: X(v), y1: t, x2: X(v), y2: H - b, stroke: C.line }, root);
        const tx = svg("text", { x: X(v), y: H - b + 18, "text-anchor": "middle", "font-size": 11, fill: C.muted }, root); tx.textContent = v;
      }
      const xl = svg("text", { x: (l + W - r) / 2, y: H - 6, "text-anchor": "middle", "font-size": 12, fill: C.ink2 }, root);
      xl.textContent = "end-to-end training time on one A100 (min)";
      const yl = svg("text", { x: 4, y: t - 10, "font-size": 12, fill: C.ink2 }, root); yl.textContent = "foreground PSNR (dB)";
      const yr = Y(PAPER.means.sc_reported);
      svg("line", { x1: l, y1: yr, x2: W - r, y2: yr, stroke: C.rt, "stroke-width": 1.2, "stroke-dasharray": "4 3" }, root);
      const rl = svg("text", { x: l + 4, y: yr - 5, "text-anchor": "start", "font-size": 10.5, fill: C.rt }, root);
      rl.textContent = "RetimeGS, reported";
      [["rt", C.rt, "RetimeGS†"], ["tween", C.ours, "TweenGS"]].forEach(([key, col, name]) => {
        const pts = PAPER.time[key];
        svg("polyline", { points: pts.map(p => `${X(p[1])},${Y(p[2])}`).join(" "), fill: "none", stroke: col, "stroke-width": 2.2 }, root);
        pts.forEach((p, j) => {
          const fast = key === "tween" && p[0] === PAPER.time.fast;
          const c = svg("circle", { cx: X(p[1]), cy: Y(p[2]), r: fast ? 6 : 4.5, fill: fast ? "#fff" : col, stroke: col, "stroke-width": 2 }, root);
          const below = key === "rt" || fast, left = key === "tween" && j === 0 && W < 420;   // narrow: clear of the steep first segment
          const lb = svg("text", { x: X(p[1]) + (left ? -8 : below ? 7 : 0), y: Y(p[2]) + (left ? 4 : below ? 15 : -10),
                                   "text-anchor": left ? "end" : below ? "start" : "middle", "font-size": 10.5, fill: col }, root);
          lb.textContent = p[0] + (fast ? " (fast)" : "");
          const show = ev => tip(ev, `${name}, ${p[0]}: <b>${fmt(p[2])} dB</b> in ${fmt(p[1], 1)} min`);
          const hit = svg("circle", { cx: c.getAttribute("cx"), cy: c.getAttribute("cy"), r: 12, fill: "transparent" }, root);   // a target a finger can hit
          hit.addEventListener("pointermove", show); hit.addEventListener("pointerdown", show);
          hit.addEventListener("pointerleave", ev => { if (ev.pointerType !== "touch") tip(ev, null); });
        });
        const last = pts[pts.length - 1];
        const nm = svg("text", { x: X(last[1]) - 4, y: Y(last[2]) + (key === "tween" ? 22 : -10), "text-anchor": "end", "font-size": 12.5, "font-weight": 700, fill: col }, root);
        nm.textContent = name;
      });
    });
  }

  function compchart() {                                  // compression table of the paper: size against PSNR, log2 size axis
    const host = $(".compchart"); if (!host || !PAPER.deploy) return;
    sized(host, W => {
      const D = PAPER.deploy, H = 330, l = 40, r = 12, t = 26, b = 44, lx0 = 2, lx1 = 7;   // 4 to 128 MB
      const ys = [...D.pruned.flatMap(p => [p[2], p[3]]), ...D.trained.map(p => p[2])];
      const ylo = 2 * Math.floor((Math.min(...ys) - 0.5) / 2), yhi = 2 * Math.ceil((Math.max(...ys) + 0.5) / 2);
      const X = v => l + (W - l - r) * (Math.log2(v) - lx0) / (lx1 - lx0), Y = v => t + (H - t - b) * (yhi - v) / (yhi - ylo);
      const root = svg("svg", { viewBox: `0 0 ${W} ${H}` }, host);
      for (let v = ylo; v <= yhi; v += 2) {
        svg("line", { x1: l, y1: Y(v), x2: W - r, y2: Y(v), stroke: C.line }, root);
        const tx = svg("text", { x: l - 8, y: Y(v) + 4, "text-anchor": "end", "font-size": 11, fill: C.muted }, root); tx.textContent = v;
      }
      for (let e = lx0; e <= lx1; e++) {
        svg("line", { x1: X(2 ** e), y1: t, x2: X(2 ** e), y2: H - b, stroke: C.line }, root);
        const tx = svg("text", { x: X(2 ** e), y: H - b + 18, "text-anchor": "middle", "font-size": 11, fill: C.muted }, root); tx.textContent = 2 ** e;
      }
      const xl = svg("text", { x: (l + W - r) / 2, y: H - 6, "text-anchor": "middle", "font-size": 12, fill: C.ink2 }, root);
      xl.textContent = "compressed size (MB, log scale)";
      const yl = svg("text", { x: 4, y: t - 10, "font-size": 12, fill: C.ink2 }, root); yl.textContent = "foreground PSNR (dB)";
      const series = [
        { name: "RetimeGS†", col: C.rt, pts: D.pruned.map(p => [p[0], p[1], p[3]]), dash: "none", hollow: false },
        { name: "TweenGS", col: C.ours, pts: D.pruned.map(p => [p[0], p[1], p[2]]), dash: "none", hollow: false, labels: true },
        { name: "TweenGS trained at B", col: C.ours, pts: D.trained.map(p => [p[0], p[1], p[2]]), dash: "5 4", hollow: true },
      ];
      series.forEach(S => {
        svg("polyline", { points: S.pts.map(p => `${X(p[1])},${Y(p[2])}`).join(" "), fill: "none", stroke: S.col, "stroke-width": 2.2, "stroke-dasharray": S.dash }, root);
        S.pts.forEach(p => {
          const c = svg("circle", { cx: X(p[1]), cy: Y(p[2]), r: 4.5, fill: S.hollow ? "#fff" : S.col, stroke: S.col, "stroke-width": 2 }, root);
          const show = ev => tip(ev, `${S.name}, B = ${p[0]}: <b>${fmt(p[2])} dB</b> at ${fmt(p[1], 1)} MB`);
          const hit = svg("circle", { cx: c.getAttribute("cx"), cy: c.getAttribute("cy"), r: 12, fill: "transparent" }, root);   // a target a finger can hit
          hit.addEventListener("pointermove", show); hit.addEventListener("pointerdown", show);
          hit.addEventListener("pointerleave", ev => { if (ev.pointerType !== "touch") tip(ev, null); });
          if (S.labels) {
            const top = p[2] > 30.5;
            const lb = svg("text", { x: X(p[1]) + (top ? 0 : 8), y: Y(p[2]) + (top ? -10 : 15), "text-anchor": top ? "middle" : "start", "font-size": 10.5, fill: S.col }, root);
            lb.textContent = p[0];
          }
        });
      });
      const tw = D.pruned.find(p => p[0] === "200k") || D.pruned[D.pruned.length - 2];
      const n1 = svg("text", { x: X(tw[1]) + 10, y: Y(tw[2]) + 34, "font-size": 12.5, "font-weight": 700, fill: C.ours }, root); n1.textContent = "TweenGS";
      const rtLast = D.pruned[0];
      const n2 = svg("text", { x: X(rtLast[1]), y: Y(rtLast[3]) + 22, "text-anchor": "end", "font-size": 12.5, "font-weight": 700, fill: C.rt }, root);
      n2.textContent = "RetimeGS†";
      const tr0 = D.trained[D.trained.length - 1], tr1 = D.trained[D.trained.length - 2];
      const n3 = svg("text", { x: (X(tr0[1]) + X(tr1[1])) / 2, y: Math.min(Y(tr0[2]), Y(tr1[2])) - 14, "text-anchor": "middle", "font-size": 11.5, fill: C.ours }, root);
      n3.appendChild(document.createTextNode("trained at "));
      const it = svg("tspan", { "font-style": "italic" }, n3); it.textContent = "B";
    });
  }

  /* ------------------------------------------------------------------------------------------------- misc */
  function lightbox() {
    const box = $(".lightbox"), im = $("img", box);
    // the whole figure when the window shows it at 1.25 times its size on the page or more; otherwise the figure at the window
    // width or, if that is not larger either, at 2.5 times the window width (at most its own width), panned by scrolling
    $$(".zoomable").forEach(z => z.addEventListener("click", () => {
      const w = z.getBoundingClientRect().width, nw = z.naturalWidth || z.width, nh = z.naturalHeight || z.height;
      const vw = document.documentElement.clientWidth, avail = Math.min(nw, vw - 48), fit = Math.min(avail, (innerHeight - 48) * nw / nh);
      const width = fit >= 1.25 * w ? fit : avail >= 1.25 * w ? avail : Math.min(nw, 2.5 * vw);
      box.classList.toggle("pan", width > vw - 48);
      im.style.width = Math.round(width) + "px";
      im.src = z.currentSrc || z.src; im.alt = z.alt; box.hidden = false; box.scrollTo(0, 0);
    }));
    box.addEventListener("click", () => { box.hidden = true; });
    document.addEventListener("keydown", e => { if (e.key === "Escape") box.hidden = true; });
  }
  function bibtex() {
    const b = $(".bib .copy"); if (!b) return;
    b.addEventListener("click", () => {
      const txt = $(".bib code").textContent;
      (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(() => { b.textContent = "Copied"; },
        () => { const r = document.createRange(); r.selectNodeContents($(".bib code")); const s = getSelection(); s.removeAllRanges(); s.addRange(r); b.textContent = "Selected"; });
      setTimeout(() => { b.textContent = "Copy"; }, 1600);
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    if (MEDIA.scenes.length) {
      $$("[data-player]").forEach(root => {
        const k = root.dataset.player;
        if (k === "held") HeldPlayer(root); else VideoPlayer(root, k);
      });
      hero();
    }
    linechart(); compchart(); lightbox(); bibtex();
    document.addEventListener("pointerdown", ev => { if (!ev.target.closest || !ev.target.closest(".linechart circle, .compchart circle")) tip(ev, null); });
    window.addEventListener("scroll", () => tip(null, null), { passive: true });
  });
})();
