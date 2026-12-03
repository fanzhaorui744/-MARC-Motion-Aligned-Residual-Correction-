/* MARC Interactive Showcase Engine — Light/Dark High-Contrast + 10-Host Benchmarks */
(function () {
  "use strict";

  const state = {
    manifest: null,
    benchmarks: null,
    trajCache: {},
    datasetKey: "officeio",
    seqId: null,
    viewMode: "overlay", // "overlay" | "heatmap"
    playing: true,
    speed: 6,
    progress: 1.0, // start near full preview then allow scrubbing / loop
    lastRaf: 0,
    hiddenMethods: new Set(),
    activeBench: "officeio",
    roninSplit: "test_unseen",
    roninMetric: "2d",
    pulsePhase: 0,
  };

  const els = {
    themeToggle: document.getElementById("theme-toggle"),
    themeIcon: document.getElementById("theme-icon"),
    themeLabel: document.getElementById("theme-label"),
    kpiStrip: document.getElementById("kpi-strip"),
    datasetTabs: document.getElementById("dataset-tabs"),
    seqSelectWrap: document.getElementById("sequence-select-wrap"),
    modeOverlay: document.getElementById("mode-overlay"),
    modeHeatmap: document.getElementById("mode-heatmap"),
    overlayStage: document.getElementById("overlay-stage"),
    heatmapStage: document.getElementById("heatmap-stage"),
    trajCanvas: document.getElementById("traj-canvas"),
    hmCanvasBase: document.getElementById("hm-canvas-base"),
    hmCanvasOurs: document.getElementById("hm-canvas-ours"),
    hmBaseName: document.getElementById("hm-base-name"),
    hmBaseAte: document.getElementById("hm-base-ate"),
    hmOursName: document.getElementById("hm-ours-name"),
    hmOursAte: document.getElementById("hm-ours-ate"),
    hmMaxErr: document.getElementById("hm-max-err"),
    btnPlay: document.getElementById("btn-play"),
    btnReset: document.getElementById("btn-reset"),
    scrubber: document.getElementById("time-scrubber"),
    scrubReadout: document.getElementById("scrub-readout"),
    methodLegend: document.getElementById("method-legend"),
    seqTitle: document.getElementById("seq-title"),
    seqSubtitle: document.getElementById("seq-subtitle"),
    statDur: document.getElementById("stat-dur"),
    statLen: document.getElementById("stat-len"),
    statAte: document.getElementById("stat-ate"),
    statGain: document.getElementById("stat-gain"),
    statLiveErr: document.getElementById("stat-live-err"),
    hudTime: document.getElementById("hud-time"),
    benchTabs: document.getElementById("bench-tabs"),
    driftGrid: document.getElementById("drift-grid"),
    driftLegend: document.getElementById("drift-legend"),
    datasetsGrid: document.getElementById("datasets-grid"),
    tooltip: document.getElementById("svg-tooltip"),
  };

  function isDark() {
    return document.documentElement.getAttribute("data-theme") === "dark";
  }

  function getPalette() {
    const dark = isDark();
    return {
      dark,
      bg: dark ? "#0B1120" : "#FFFFFF",
      grid: dark ? "rgba(148, 163, 184, 0.14)" : "rgba(15, 23, 42, 0.08)",
      axis: dark ? "rgba(148, 163, 184, 0.35)" : "rgba(15, 23, 42, 0.25)",
      text: dark ? "#E2E8F0" : "#1E293B",
      textSoft: dark ? "#94A3B8" : "#64748B",
      gt: dark ? "#F8FAFC" : "#0F172A",
      marc: dark ? "#10E3B2" : "#00896B",
      baseBar: dark ? "#64748B" : "#94A3B8",
      surfaceBorder: dark ? "#334155" : "#CBD5E1",
    };
  }

  function mapColor(methodColor, isOurs) {
    if (isOurs) return getPalette().marc;
    return methodColor;
  }

  function syncThemeButton() {
    const dark = isDark();
    if (els.themeIcon) els.themeIcon.textContent = dark ? "☀" : "☾";
    if (els.themeLabel) els.themeLabel.textContent = dark ? "Light" : "Dark";
  }

  function initTheme() {
    syncThemeButton();
    if (els.themeToggle) {
      els.themeToggle.addEventListener("click", function () {
        const next = isDark() ? "light" : "dark";
        document.documentElement.setAttribute("data-theme", next);
        try { localStorage.setItem("marc-theme", next); } catch (e) {}
        syncThemeButton();
        redrawAll();
      });
    }
  }

  const pendingScriptLoads = {};

  function loadJsonBundleScript(url) {
    if (window.__MARC_DATA && window.__MARC_DATA[url]) {
      return Promise.resolve(window.__MARC_DATA[url]);
    }
    const jsUrl = url.replace(/\.json($|\?)/, ".js$1");
    if (pendingScriptLoads[jsUrl]) return pendingScriptLoads[jsUrl];
    pendingScriptLoads[jsUrl] = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = jsUrl;
      s.async = true;
      s.onload = () => {
        if (window.__MARC_DATA && window.__MARC_DATA[url]) {
          resolve(window.__MARC_DATA[url]);
        } else {
          reject(new Error("Bundle script loaded without key: " + url));
        }
      };
      s.onerror = () => reject(new Error("Failed to load script bundle: " + jsUrl));
      document.head.appendChild(s);
    });
    return pendingScriptLoads[jsUrl];
  }

  async function fetchJson(url) {
    if (window.__MARC_DATA && window.__MARC_DATA[url]) {
      return window.__MARC_DATA[url];
    }
    if (window.location.protocol === "file:") {
      return loadJsonBundleScript(url);
    }
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error("Failed to load " + url + ": " + res.status);
      return await res.json();
    } catch (err) {
      return loadJsonBundleScript(url);
    }
  }

  function showTooltip(evt, html) {
    if (!els.tooltip) return;
    els.tooltip.innerHTML = html;
    els.tooltip.classList.remove("hidden");
    const pad = 14;
    const x = Math.min(window.innerWidth - 295, evt.clientX + pad);
    const y = Math.max(12, evt.clientY - 36);
    els.tooltip.style.left = x + "px";
    els.tooltip.style.top = y + "px";
  }

  function hideTooltip() {
    if (els.tooltip) els.tooltip.classList.add("hidden");
  }

  function renderKpis(kpis) {
    if (!els.kpiStrip || !Array.isArray(kpis)) return;
    els.kpiStrip.innerHTML = kpis.map((k) => (
      '<article class="kpi-card" data-accent="' + (k.accent || "emerald") + '">' +
        '<div class="kpi-val">' + k.value + "</div>" +
        '<div class="kpi-label">' + k.label + "</div>" +
        '<div class="kpi-detail">' + k.detail + "</div>" +
      "</article>"
    )).join("");
  }

  function currentSeq() {
    const bundle = state.trajCache[state.datasetKey];
    if (!bundle || !bundle.sequences) return null;
    return bundle.sequences.find((s) => s.id === state.seqId) || bundle.sequences[0];
  }

  async function selectDataset(key) {
    state.datasetKey = key;
    state.hiddenMethods.clear();
    Array.from(els.datasetTabs.querySelectorAll(".pill-btn")).forEach((b) => {
      b.classList.toggle("active", b.dataset.key === key);
    });
    const dsMeta = state.manifest.datasets.find((d) => d.key === key);
    if (!dsMeta) return;
    if (!state.trajCache[key]) {
      state.trajCache[key] = await fetchJson(dsMeta.file);
    }
    const seqs = state.trajCache[key].sequences;
    // Prefer longest sequence first on initial OFFICEIO load (R8)
    const defaultSeq = key === "officeio"
      ? (seqs.find((s) => s.id === "officeio_r8") || seqs[0])
      : seqs[0];
    state.seqId = defaultSeq.id;
    renderSequenceChips();
    resetPlayback(true);
  }

  function renderDatasetTabs() {
    if (!els.datasetTabs || !state.manifest) return;
    els.datasetTabs.innerHTML = state.manifest.datasets.map((ds) => (
      '<button type="button" class="pill-btn' + (ds.key === state.datasetKey ? " active" : "") + '" data-key="' + ds.key + '">' +
        ds.label +
      "</button>"
    )).join("");
    els.datasetTabs.querySelectorAll(".pill-btn").forEach((btn) => {
      btn.addEventListener("click", () => selectDataset(btn.dataset.key));
    });
  }

  function renderSequenceChips() {
    const bundle = state.trajCache[state.datasetKey];
    if (!bundle || !els.seqSelectWrap) return;
    els.seqSelectWrap.innerHTML = bundle.sequences.map((s) => (
      '<button type="button" class="seq-chip' + (s.id === state.seqId ? " active" : "") + '" data-seq="' + s.id + '">' +
        s.title +
      "</button>"
    )).join("");
    els.seqSelectWrap.querySelectorAll(".seq-chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.seqId = btn.dataset.seq;
        state.hiddenMethods.clear();
        renderSequenceChips();
        resetPlayback(true);
      });
    });
  }

  function renderMethodLegend() {
    const seq = currentSeq();
    if (!seq || !els.methodLegend) return;
    const gtChip =
      '<span class="method-pill" style="cursor:default">' +
        '<span class="method-swatch" style="background:' + getPalette().gt + '"></span>' +
        "<span>Ground Truth</span>" +
      "</span>";
    const mChips = seq.methods.map((m) => {
      const hidden = state.hiddenMethods.has(m.id);
      const col = mapColor(m.color, m.is_ours);
      return (
        '<button type="button" class="method-pill' + (hidden ? " muted" : "") + '" data-mid="' + m.id + '">' +
          '<span class="method-swatch" style="background:' + col + '"></span>' +
          "<span>" + m.label + "</span>" +
          '<span class="method-ate">' + m.ate_m.toFixed(2) + " m</span>" +
        "</button>"
      );
    }).join("");
    els.methodLegend.innerHTML = gtChip + mChips;
    els.methodLegend.querySelectorAll("button[data-mid]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const mid = btn.dataset.mid;
        if (state.hiddenMethods.has(mid)) state.hiddenMethods.delete(mid);
        else state.hiddenMethods.add(mid);
        renderMethodLegend();
        drawCurrentScene();
      });
    });
  }

  function formatDuration(sec) {
    if (sec >= 600) return (sec / 60).toFixed(1) + " min";
    const m = Math.floor(sec / 60);
    const s = Math.round(sec % 60);
    return m + "m " + (s < 10 ? "0" : "") + s + "s";
  }

  function resetPlayback(startFromZero) {
    const seq = currentSeq();
    if (!seq) return;
    state.progress = startFromZero ? 0.12 : 1.0;
    state.playing = true;
    if (els.btnPlay) els.btnPlay.textContent = "⏸ Pause";
    els.seqTitle.textContent = seq.title;
    els.seqSubtitle.textContent = seq.subtitle;
    els.statDur.textContent = formatDuration(seq.duration_s);
    els.statLen.textContent = seq.path_len_m.toLocaleString("en-US", { maximumFractionDigits: 0 }) + " m";
    els.statAte.textContent = seq.best_ate_m.toFixed(2) + " m";
    els.statGain.textContent = (seq.headline_gain_pct > 0 ? "+" : "") + seq.headline_gain_pct.toFixed(1) + "%";
    renderMethodLegend();
    drawCurrentScene();
  }

  function computeWorldBounds(seq, methods) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    const expand = (xs, ys) => {
      for (let i = 0; i < xs.length; i++) {
        if (xs[i] < minX) minX = xs[i];
        if (xs[i] > maxX) maxX = xs[i];
        if (ys[i] < minY) minY = ys[i];
        if (ys[i] > maxY) maxY = ys[i];
      }
    };
    expand(seq.gt.x, seq.gt.y);
    methods.forEach((m) => expand(m.x, m.y));
    const dx = Math.max(4, maxX - minX);
    const dy = Math.max(4, maxY - minY);
    const padX = dx * 0.08;
    const padY = dy * 0.08;
    return { minX: minX - padX, maxX: maxX + padX, minY: minY - padY, maxY: maxY + padY };
  }

  function niceStep(spanMeters) {
    const raw = spanMeters / 5;
    const pow = Math.pow(10, Math.floor(Math.log10(Math.max(1e-3, raw))));
    const norm = raw / pow;
    if (norm < 1.5) return pow;
    if (norm < 3.5) return 2 * pow;
    if (norm < 7.5) return 5 * pow;
    return 10 * pow;
  }

  function prepareCanvas(canvas) {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(300, Math.round(rect.width));
    const h = Math.max(240, Math.round(rect.height));
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }

  function makeProjector(bounds, w, h, pad) {
    const innerW = Math.max(40, w - pad * 2);
    const innerH = Math.max(40, h - pad * 2);
    const spanX = bounds.maxX - bounds.minX;
    const spanY = bounds.maxY - bounds.minY;
    const scale = Math.min(innerW / spanX, innerH / spanY);
    const offX = (w - spanX * scale) * 0.5;
    const offY = (h - spanY * scale) * 0.5;
    return {
      scale,
      toX: (x) => offX + (x - bounds.minX) * scale,
      toY: (y) => h - (offY + (y - bounds.minY) * scale),
    };
  }

  function drawGridAndOrigin(ctx, w, h, bounds, proj, pal) {
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, w, h);

    const step = niceStep(Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY));
    ctx.lineWidth = 1;
    ctx.strokeStyle = pal.grid;
    ctx.font = "500 10px 'JetBrains Mono', monospace";
    ctx.fillStyle = pal.textSoft;

    const x0 = Math.ceil(bounds.minX / step) * step;
    for (let x = x0; x <= bounds.maxX; x += step) {
      const px = proj.toX(x);
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, h);
      ctx.stroke();
    }
    const y0 = Math.ceil(bounds.minY / step) * step;
    for (let y = y0; y <= bounds.maxY; y += step) {
      const py = proj.toY(y);
      ctx.beginPath();
      ctx.moveTo(0, py);
      ctx.lineTo(w, py);
      ctx.stroke();
    }

    // Origin crosshair at (0, 0)
    const ox = proj.toX(0);
    const oy = proj.toY(0);
    ctx.strokeStyle = pal.axis;
    ctx.beginPath();
    ctx.arc(ox, oy, 5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = pal.text;
    ctx.fillText("Origin (0,0)", ox + 8, oy - 6);

    // Scale bar bottom-right
    const barM = step;
    const barPx = barM * proj.scale;
    const bx2 = w - 18;
    const bx1 = bx2 - barPx;
    const by = h - 18;
    ctx.strokeStyle = pal.text;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(bx1, by - 4);
    ctx.lineTo(bx1, by);
    ctx.lineTo(bx2, by);
    ctx.lineTo(bx2, by - 4);
    ctx.stroke();
    ctx.fillStyle = pal.text;
    ctx.textAlign = "center";
    ctx.fillText(barM + " m", (bx1 + bx2) * 0.5, by - 7);
    ctx.textAlign = "left";
  }

  function errorColor(errM, maxErr) {
    const t = Math.max(0, Math.min(1, errM / Math.max(0.5, maxErr)));
    // Crisp Emerald (#10B981) -> Amber (#F59E0B) -> Crimson (#EF4444)
    let r, g, b;
    if (t < 0.5) {
      const u = t * 2;
      r = Math.round(16 + (245 - 16) * u);
      g = Math.round(185 + (158 - 185) * u);
      b = Math.round(129 + (11 - 129) * u);
    } else {
      const u = (t - 0.5) * 2;
      r = Math.round(245 + (239 - 245) * u);
      g = Math.round(158 + (68 - 158) * u);
      b = Math.round(11 + (68 - 11) * u);
    }
    return "rgb(" + r + "," + g + "," + b + ")";
  }

  function drawPolyline(ctx, xs, ys, upto, proj, color, width, dashed) {
    if (upto < 1) return;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    if (dashed) ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(proj.toX(xs[0]), proj.toY(ys[0]));
    for (let i = 1; i <= upto; i++) {
      ctx.lineTo(proj.toX(xs[i]), proj.toY(ys[i]));
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawPulseMarker(ctx, x, y, color, radius) {
    const pulse = 0.5 + 0.5 * Math.sin(state.pulsePhase);
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, radius + 3 + pulse * 5, 0, Math.PI * 2);
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.45 * (1 - pulse * 0.5);
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = "#FFFFFF";
    ctx.stroke();
    ctx.restore();
  }

  function drawOverlayCanvas(seq, kEnd) {
    const pal = getPalette();
    const { ctx, w, h } = prepareCanvas(els.trajCanvas);
    const visible = seq.methods.filter((m) => !state.hiddenMethods.has(m.id));
    const bounds = computeWorldBounds(seq, visible);
    const proj = makeProjector(bounds, w, h, 36);

    drawGridAndOrigin(ctx, w, h, bounds, proj, pal);

    // Draw non-MARC baselines softly first, then GT, then MARC prominently on top
    visible.filter((m) => !m.is_ours).forEach((m) => {
      ctx.save();
      ctx.globalAlpha = 0.72;
      drawPolyline(ctx, m.x, m.y, kEnd, proj, m.color, 2.0, false);
      ctx.restore();
    });

    drawPolyline(ctx, seq.gt.x, seq.gt.y, kEnd, proj, pal.gt, 2.8, false);

    visible.filter((m) => m.is_ours).forEach((m) => {
      drawPolyline(ctx, m.x, m.y, kEnd, proj, pal.marc, 3.3, false);
      drawPulseMarker(ctx, proj.toX(m.x[kEnd]), proj.toY(m.y[kEnd]), pal.marc, 5.2);
    });

    // GT live dot
    drawPulseMarker(ctx, proj.toX(seq.gt.x[kEnd]), proj.toY(seq.gt.y[kEnd]), pal.gt, 4.2);

    // Top-right mini error box inside canvas
    const ours = seq.methods.find((m) => m.is_ours);
    if (ours) {
      const dx = ours.x[kEnd] - seq.gt.x[kEnd];
      const dy = ours.y[kEnd] - seq.gt.y[kEnd];
      const errNow = Math.hypot(dx, dy);
      if (els.statLiveErr) els.statLiveErr.textContent = errNow.toFixed(2) + " m";
    }
  }

  function drawHeatmapPane(canvas, seq, method, kEnd, bounds, maxErr, pal) {
    const { ctx, w, h } = prepareCanvas(canvas);
    const proj = makeProjector(bounds, w, h, 30);
    drawGridAndOrigin(ctx, w, h, bounds, proj, pal);

    // Subtle ground truth reference curve
    ctx.save();
    ctx.globalAlpha = 0.42;
    drawPolyline(ctx, seq.gt.x, seq.gt.y, kEnd, proj, pal.gt, 2.0, true);
    ctx.restore();

    ctx.lineCap = "round";
    ctx.lineWidth = method.is_ours ? 3.5 : 3.0;
    for (let i = 1; i <= kEnd; i++) {
      const e = Math.hypot(method.x[i] - seq.gt.x[i], method.y[i] - seq.gt.y[i]);
      ctx.strokeStyle = errorColor(e, maxErr);
      ctx.beginPath();
      ctx.moveTo(proj.toX(method.x[i - 1]), proj.toY(method.y[i - 1]));
      ctx.lineTo(proj.toX(method.x[i]), proj.toY(method.y[i]));
      ctx.stroke();
    }
    const endE = Math.hypot(method.x[kEnd] - seq.gt.x[kEnd], method.y[kEnd] - seq.gt.y[kEnd]);
    drawPulseMarker(ctx, proj.toX(method.x[kEnd]), proj.toY(method.y[kEnd]), errorColor(endE, maxErr), 4.8);
  }

  function drawHeatmapScene(seq, kEnd) {
    const pal = getPalette();
    const ours = seq.methods.find((m) => m.is_ours) || seq.methods[0];
    // Pick primary reference baseline (Phone-Only on OFFICEIO if available, or strongest host baseline)
    const base =
      seq.methods.find((m) => m.id === "phone") ||
      seq.methods.find((m) => m.id === "eqnio") ||
      seq.methods.find((m) => !m.is_ours) ||
      seq.methods[1] ||
      ours;

    const bounds = computeWorldBounds(seq, [ours, base]);
    let maxErr = 4.0;
    [base, ours].forEach((m) => {
      for (let i = 0; i < seq.t.length; i++) {
        const e = Math.hypot(m.x[i] - seq.gt.x[i], m.y[i] - seq.gt.y[i]);
        if (e > maxErr) maxErr = e;
      }
    });
    const capErr = Math.max(4, Math.ceil(maxErr * 0.85));
    els.hmBaseName.textContent = base.label;
    els.hmBaseAte.textContent = "ATE " + base.ate_m.toFixed(2) + " m";
    els.hmOursName.textContent = ours.label;
    els.hmOursAte.textContent = "ATE " + ours.ate_m.toFixed(2) + " m";
    els.hmMaxErr.textContent = capErr.toFixed(0) + ".0 m+";

    drawHeatmapPane(els.hmCanvasBase, seq, base, kEnd, bounds, capErr, pal);
    drawHeatmapPane(els.hmCanvasOurs, seq, ours, kEnd, bounds, capErr, pal);

    const errNow = Math.hypot(ours.x[kEnd] - seq.gt.x[kEnd], ours.y[kEnd] - seq.gt.y[kEnd]);
    if (els.statLiveErr) els.statLiveErr.textContent = errNow.toFixed(2) + " m";
  }

  function drawCurrentScene() {
    const seq = currentSeq();
    if (!seq) return;
    const n = seq.t.length;
    const kEnd = Math.max(1, Math.min(n - 1, Math.round(state.progress * (n - 1))));
    const tCur = seq.t[kEnd];
    const tTot = seq.t[n - 1];
    if (els.hudTime) {
      els.hudTime.textContent = "t = " + (tCur / 60).toFixed(1) + " / " + (tTot / 60).toFixed(1) + " min";
    }
    if (els.scrubber) els.scrubber.value = String(Math.round(state.progress * 1000));
    if (els.scrubReadout) els.scrubReadout.textContent = Math.round(state.progress * 100) + "%";

    if (state.viewMode === "heatmap") {
      drawHeatmapScene(seq, kEnd);
    } else {
      drawOverlayCanvas(seq, kEnd);
    }
  }

  function tickRaf(ts) {
    if (!state.lastRaf) state.lastRaf = ts;
    const dt = Math.min(0.08, (ts - state.lastRaf) / 1000);
    state.lastRaf = ts;
    state.pulsePhase += dt * 4.2;

    const seq = currentSeq();
    if (seq) {
      if (state.playing) {
        const dur = Math.max(15, seq.duration_s);
        const step = (dt * state.speed) / dur * 3.5; // scaled nicely for hour-long walks
        state.progress += Math.max(step, dt * 0.03 * (state.speed / 6));
        if (state.progress >= 1.0) state.progress = 0.04;
      }
      drawCurrentScene();
    }
    requestAnimationFrame(tickRaf);
  }

  /* ---------- Benchmark Visualizations ---------- */
  function svgEl(tag, attrs, text) {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    if (attrs) {
      Object.keys(attrs).forEach((k) => el.setAttribute(k, String(attrs[k])));
    }
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function renderOfficeioBench() {
    const off = state.benchmarks.officeio;
    const pal = getPalette();

    // 1. Horizontal Comparative Bar Chart (All-8 + Long-3)
    const sumWrap = document.getElementById("officeio-summary-chart");
    sumWrap.innerHTML = "";
    const rows = off.summary_methods;
    const W = 560, rowH = 38, padL = 148, padR = 56, padT = 18, padB = 30;
    const H = padT + rows.length * rowH + padB;
    const maxVal = 13.5;
    const sx = (v) => padL + (v / maxVal) * (W - padL - padR);
    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}` });

    [0, 3, 6, 9, 12].forEach((tick) => {
      const x = sx(tick);
      svg.appendChild(svgEl("line", { x1: x, y1: padT, x2: x, y2: H - padB, stroke: pal.grid, "stroke-width": 1 }));
      svg.appendChild(svgEl("text", { x, y: H - 10, fill: pal.textSoft, "font-size": 10, "text-anchor": "middle", "font-family": "JetBrains Mono, monospace" }, tick + "m"));
    });

    rows.forEach((r, i) => {
      const y = padT + i * rowH;
      const colAll = r.is_ours ? pal.marc : pal.baseBar;
      const colLong = r.is_ours ? "#0891B2" : "rgba(148,163,184,0.45)";
      svg.appendChild(svgEl("text", { x: padL - 10, y: y + 18, fill: r.is_ours ? pal.marc : pal.text, "font-size": 11.5, "font-weight": r.is_ours ? 700 : 500, "text-anchor": "end" }, r.method));

      // All-8 bar
      const bAll = svgEl("rect", { x: padL, y: y + 4, width: Math.max(2, sx(r.all8_ate) - padL), height: 11, rx: 3, fill: colAll });
      // Long-3 bar
      const bLong = svgEl("rect", { x: padL, y: y + 18, width: Math.max(2, sx(r.long3_ate) - padL), height: 10, rx: 3, fill: colLong });
      svg.appendChild(bAll);
      svg.appendChild(bLong);

      svg.appendChild(svgEl("text", { x: sx(r.all8_ate) + 5, y: y + 13, fill: r.is_ours ? pal.marc : pal.textSoft, "font-size": 10, "font-weight": 600, "font-family": "JetBrains Mono, monospace" }, r.all8_ate.toFixed(2)));
      svg.appendChild(svgEl("text", { x: sx(r.long3_ate) + 5, y: y + 26, fill: r.is_ours ? "#0891B2" : pal.textSoft, "font-size": 9.5, "font-family": "JetBrains Mono, monospace" }, r.long3_ate.toFixed(2) + " (L3)"));
    });
    sumWrap.appendChild(svg);

    // 2. Per-record Duration Scaling Chart (R7 4.4m -> R8 58.7m)
    const prWrap = document.getElementById("officeio-perrec-chart");
    prWrap.innerHTML = "";
    const sorted = [...off.per_record].sort((a, b) => a.duration_min - b.duration_min);
    const W2 = 560, H2 = 276, pL2 = 42, pR2 = 16, pT2 = 22, pB2 = 44;
    const svg2 = svgEl("svg", { viewBox: `0 0 ${W2} ${H2}` });
    const maxA = 16.5;
    const sy2 = (v) => H2 - pB2 - (v / maxA) * (H2 - pT2 - pB2);
    [0, 5, 10, 15].forEach((tv) => {
      const y = sy2(tv);
      svg2.appendChild(svgEl("line", { x1: pL2, y1: y, x2: W2 - pR2, y2: y, stroke: pal.grid }));
      svg2.appendChild(svgEl("text", { x: pL2 - 6, y: y + 3, fill: pal.textSoft, "font-size": 10, "text-anchor": "end", "font-family": "JetBrains Mono, monospace" }, tv + "m"));
    });

    const grpW = (W2 - pL2 - pR2) / sorted.length;
    sorted.forEach((r, idx) => {
      const cx = pL2 + grpW * (idx + 0.5);
      const bw = Math.min(18, grpW * 0.34);
      const yBase = sy2(r.base_ate);
      const yOurs = sy2(r.ours_ate);
      const rBase = svgEl("rect", { x: cx - bw - 1, y: yBase, width: bw, height: H2 - pB2 - yBase, rx: 3, fill: pal.baseBar });
      const rOurs = svgEl("rect", { x: cx + 1, y: yOurs, width: bw, height: H2 - pB2 - yOurs, rx: 3, fill: pal.marc });

      [rBase, rOurs].forEach((el) => {
        el.style.cursor = "pointer";
        el.addEventListener("mousemove", (e) => {
          const pct = ((r.ours_ate - r.base_ate) / Math.max(0.01, r.base_ate) * 100).toFixed(1);
          showTooltip(e, `<strong>${r.id} (${r.duration_min} min)</strong><br/>Phone-Only: ${r.base_ate.toFixed(2)} m<br/>MARC: <strong>${r.ours_ate.toFixed(2)} m</strong> (${pct}%)`);
        });
        el.addEventListener("mouseleave", hideTooltip);
      });
      svg2.appendChild(rBase);
      svg2.appendChild(rOurs);
      svg2.appendChild(svgEl("text", { x: cx + 1 + bw * 0.5, y: Math.max(12, yOurs - 4), fill: pal.marc, "font-size": 9.5, "font-weight": 700, "text-anchor": "middle", "font-family": "JetBrains Mono, monospace" }, r.ours_ate.toFixed(2)));
      svg2.appendChild(svgEl("text", { x: cx, y: H2 - 22, fill: pal.text, "font-size": 10.5, "font-weight": 600, "text-anchor": "middle" }, r.id));
      svg2.appendChild(svgEl("text", { x: cx, y: H2 - 9, fill: pal.textSoft, "font-size": 9, "text-anchor": "middle", "font-family": "JetBrains Mono, monospace" }, r.duration_min + "m"));
    });
    prWrap.appendChild(svg2);

    // 3. Tables
    document.getElementById("officeio-table-wrap").innerHTML =
      '<table class="booktabs"><thead><tr>' +
      '<th>Method</th><th class="num">All-8 ATE ↓</th><th class="num">Long-3 ATE ↓</th><th class="num">RTE-60s ↓</th><th class="num">PRE (%) ↓</th>' +
      "</tr></thead><tbody>" +
      off.summary_methods.map((r) => (
        '<tr class="' + (r.is_ours ? "row-ours" : "") + '">' +
          "<td>" + r.method + "</td>" +
          '<td class="num">' + r.all8_ate.toFixed(2) + " m</td>" +
          '<td class="num">' + r.long3_ate.toFixed(2) + " m</td>" +
          '<td class="num">' + r.rte60.toFixed(2) + " m</td>" +
          '<td class="num">' + (r.pre_pct === null ? "—" : r.pre_pct.toFixed(2) + "%") + "</td>" +
        "</tr>"
      )).join("") +
      "</tbody></table>";

    document.getElementById("officeio-paired-table-wrap").innerHTML =
      '<table class="booktabs"><thead><tr>' +
      '<th>Method (Paired-5)</th><th class="num">ATE ↓</th><th class="num">RTE-60s ↓</th><th class="num">PRE (%) ↓</th>' +
      "</tr></thead><tbody>" +
      off.paired5_methods.map((r) => (
        '<tr class="' + (r.is_ours ? "row-ours" : "") + '">' +
          "<td>" + r.method + "</td>" +
          '<td class="num">' + r.ate.toFixed(2) + " m</td>" +
          '<td class="num">' + r.rte60.toFixed(2) + " m</td>" +
          '<td class="num">' + r.pre_pct.toFixed(2) + "%</td>" +
        "</tr>"
      )).join("") +
      "</tbody></table>";
  }

  function renderRoninBench() {
    const archs = state.benchmarks.ronin.architectures;
    const sp = state.roninSplit;
    const isNative = state.roninMetric === "native";
    const pal = getPalette();

    const rows = archs.map((a) => {
      const s = a.splits[sp];
      const base = isNative ? s.base_native_ate : s.base_ate;
      const ours = isNative ? s.ours_native_ate : s.ours_ate;
      const full = isNative ? s.full_native_ate : s.full_ate;
      const pct = ((ours - base) / base) * 100;
      const fullPct = full !== null ? ((full - base) / base) * 100 : null;
      return { name: a.name, family: a.family, regime: a.regime, nSeq: s.n_seq, nSeeds: s.n_seeds, base, ours, full, pct, fullPct, wins: s.wins };
    }).sort((x, y) => x.ours - y.ours);

    const improved = rows.filter((r) => r.ours < r.base).length;
    const bestPct = Math.min(...rows.map((r) => r.pct));
    const bestHost = rows[0];
    const sumBadge = document.getElementById("ronin-split-summary");
    if (sumBadge) {
      sumBadge.innerHTML = `<strong>${improved} / ${rows.length} Architectures Improved</strong> · Best: ${bestHost.name} (${bestHost.ours.toFixed(2)} m) · Max Gain ${bestPct.toFixed(1)}%`;
    }

    // Dumbbell SVG
    const wrap = document.getElementById("ronin-dumbbell-chart");
    wrap.innerHTML = "";
    const W = 980, rowH = 38, padL = 205, padR = 110, padT = 18, padB = 34;
    const H = padT + rows.length * rowH + padB;
    const maxV = Math.max(12, Math.ceil(Math.max(...rows.map((r) => r.base)) + 0.8));
    const sx = (v) => padL + (v / maxV) * (W - padL - padR);
    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}` });

    const step = niceStep(maxV);
    for (let t = 0; t <= maxV; t += step) {
      const x = sx(t);
      svg.appendChild(svgEl("line", { x1: x, y1: padT, x2: x, y2: H - padB, stroke: pal.grid }));
      svg.appendChild(svgEl("text", { x, y: H - 10, fill: pal.textSoft, "font-size": 10.5, "text-anchor": "middle", "font-family": "JetBrains Mono, monospace" }, t.toFixed(0) + " m"));
    }

    rows.forEach((r, idx) => {
      const y = padT + idx * rowH + rowH * 0.5;
      if (idx % 2 === 0) {
        svg.appendChild(svgEl("rect", { x: 0, y: padT + idx * rowH, width: W, height: rowH, fill: pal.grid, opacity: 0.32 }));
      }
      const xB = sx(r.base);
      const xO = sx(r.ours);
      svg.appendChild(svgEl("text", { x: padL - 12, y: y + 4, fill: pal.text, "font-size": 12, "font-weight": 600, "text-anchor": "end" }, r.name));

      // Connector
      svg.appendChild(svgEl("line", { x1: xB, y1: y, x2: xO, y2: y, stroke: pal.marc, "stroke-width": 2.6 }));

      // Full-Horizon diamond if present
      if (r.full !== null) {
        const xF = sx(r.full);
        svg.appendChild(svgEl("line", { x1: xO, y1: y, x2: xF, y2: y, stroke: pal.cyan, "stroke-width": 1.6, "stroke-dasharray": "3 2" }));
        svg.appendChild(svgEl("polygon", { points: `${xF},${y - 5.5} ${xF + 5.5},${y} ${xF},${y + 5.5} ${xF - 5.5},${y}`, fill: pal.cyan }));
      }

      const cB = svgEl("circle", { cx: xB, cy: y, r: 5.5, fill: pal.baseBar, stroke: pal.bg, "stroke-width": 1.5 });
      const cO = svgEl("circle", { cx: xO, cy: y, r: 6.5, fill: pal.marc, stroke: pal.bg, "stroke-width": 1.5 });

      const tipHtml = `<strong>${r.name}</strong> (${r.family})<br/>Base: ${r.base.toFixed(2)} m → +MARC: <strong>${r.ours.toFixed(2)} m</strong> (${r.pct.toFixed(1)}%)` +
        (r.full !== null ? `<br/>Full-Horizon: <strong>${r.full.toFixed(2)} m</strong> (${r.fullPct.toFixed(1)}%)` : "") +
        `<br/>Wins: ${r.wins.toFixed(1)} / ${r.nSeq} seqs`;

      [cB, cO].forEach((el) => {
        el.style.cursor = "pointer";
        el.addEventListener("mousemove", (e) => showTooltip(e, tipHtml));
        el.addEventListener("mouseleave", hideTooltip);
      });
      svg.appendChild(cB);
      svg.appendChild(cO);

      const labelX = Math.max(xB, xO) + 12;
      svg.appendChild(svgEl("text", { x: labelX, y: y + 4, fill: pal.marc, "font-size": 11, "font-weight": 700, "font-family": "JetBrains Mono, monospace" }, `${r.base.toFixed(2)} → ${r.ours.toFixed(2)} (${r.pct.toFixed(1)}%)`));
    });
    wrap.appendChild(svg);

    // Table
    document.getElementById("ronin-table-wrap").innerHTML =
      '<table class="booktabs"><thead><tr>' +
      '<th>Architecture</th><th>Family</th><th>Adaptation</th><th class="num">Base ↓</th><th class="num">+ MARC ↓</th><th class="num">Full ↓</th><th class="num">Δ %</th><th class="num">Seq Wins</th>' +
      "</tr></thead><tbody>" +
      rows.map((r, i) => (
        '<tr class="' + (i === 0 ? "row-ours" : "") + '">' +
          "<td>" + r.name + "</td>" +
          "<td>" + r.family + "</td>" +
          "<td>" + r.regime + "</td>" +
          '<td class="num">' + r.base.toFixed(2) + " m</td>" +
          '<td class="num">' + r.ours.toFixed(2) + " m</td>" +
          '<td class="num">' + (r.full !== null ? r.full.toFixed(2) + " m" : "—") + "</td>" +
          '<td class="num"><span class="badge-delta">' + r.pct.toFixed(1) + "%</span></td>" +
          '<td class="num">' + r.wins.toFixed(1) + " / " + r.nSeq + "</td>" +
        "</tr>"
      )).join("") +
      "</tbody></table>";
  }

  function renderSuiteBench() {
    const sui = state.benchmarks.suiteinpp;
    const pal = getPalette();

    // Cohort cards
    document.getElementById("suite-cohorts-grid").innerHTML = sui.cohorts.map((c) => (
      '<div class="cohort-card">' +
        '<div class="cohort-top"><h3>' + c.name + '</h3><span class="tag-chip tag-emerald">' + c.win_rate_pct.toFixed(1) + '% seq wins</span></div>' +
        '<div class="cohort-metrics">' +
          '<div class="c-box"><span>ATE (m)</span><strong>' + c.base_ate.toFixed(2) + " → " + c.ours_ate.toFixed(2) + "</strong></div>" +
          '<div class="c-box"><span>RTE-60s (m)</span><strong>' + c.base_rte.toFixed(2) + " → " + c.ours_rte.toFixed(2) + "</strong></div>" +
          '<div class="c-box"><span>Relative ATE Δ</span><strong class="text-accent">' + (((c.ours_ate - c.base_ate) / c.base_ate) * 100).toFixed(1) + "%</strong></div>" +
        "</div>" +
      "</div>"
    )).join("");

    // U01..U11 Bar Chart
    const uWrap = document.getElementById("suite-users-chart");
    uWrap.innerHTML = "";
    const users = sui.unseen_users;
    const W = 560, H = 290, pL = 40, pR = 12, pT = 22, pB = 42;
    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}` });
    const maxU = 9.0;
    const sy = (v) => H - pB - (v / maxU) * (H - pT - pB);

    [0, 2, 4, 6, 8].forEach((tv) => {
      const y = sy(tv);
      svg.appendChild(svgEl("line", { x1: pL, y1: y, x2: W - pR, y2: y, stroke: pal.grid }));
      svg.appendChild(svgEl("text", { x: pL - 6, y: y + 3, fill: pal.textSoft, "font-size": 10, "text-anchor": "end", "font-family": "JetBrains Mono, monospace" }, tv + "m"));
    });

    const grpW = (W - pL - pR) / users.length;
    users.forEach((u, i) => {
      const cx = pL + grpW * (i + 0.5);
      const bw = Math.min(14, grpW * 0.34);
      const yB = sy(u.base_ate);
      const yO = sy(u.ours_ate);
      const colO = u.improved ? pal.marc : pal.amber;
      const rB = svgEl("rect", { x: cx - bw - 1, y: yB, width: bw, height: H - pB - yB, rx: 2.5, fill: pal.baseBar });
      const rO = svgEl("rect", { x: cx + 1, y: yO, width: bw, height: H - pB - yO, rx: 2.5, fill: colO });
      [rB, rO].forEach((el) => {
        el.style.cursor = "pointer";
        el.addEventListener("mousemove", (e) => {
          const pct = ((u.ours_ate - u.base_ate) / u.base_ate * 100).toFixed(1);
          showTooltip(e, `<strong>${u.user} (${u.n_seq} seq)</strong><br/>Base: ${u.base_ate.toFixed(2)} m → MARC: <strong>${u.ours_ate.toFixed(2)} m</strong> (${pct}%)<br/>Wins: ${u.wins} / ${u.n_seq}`);
        });
        el.addEventListener("mouseleave", hideTooltip);
      });
      svg.appendChild(rB);
      svg.appendChild(rO);
      svg.appendChild(svgEl("text", { x: cx, y: H - 22, fill: pal.text, "font-size": 10, "font-weight": 600, "text-anchor": "middle" }, u.user));
      svg.appendChild(svgEl("text", { x: cx, y: H - 9, fill: pal.textSoft, "font-size": 8.5, "text-anchor": "middle", "font-family": "JetBrains Mono, monospace" }, "n=" + u.n_seq));
    });
    uWrap.appendChild(svg);

    document.getElementById("suite-table-wrap").innerHTML =
      '<table class="booktabs"><thead><tr>' +
      '<th>User</th><th class="num">Seqs</th><th class="num">Base ATE</th><th class="num">+ MARC</th><th class="num">Δ %</th><th class="num">Wins</th>' +
      "</tr></thead><tbody>" +
      users.map((u) => {
        const pct = ((u.ours_ate - u.base_ate) / u.base_ate) * 100;
        return (
          "<tr>" +
            "<td><strong>" + u.user + "</strong></td>" +
            '<td class="num">' + u.n_seq + "</td>" +
            '<td class="num">' + u.base_ate.toFixed(2) + " m</td>" +
            '<td class="num" style="color:' + (u.improved ? "var(--accent)" : "var(--text)") + ';font-weight:700">' + u.ours_ate.toFixed(2) + " m</td>" +
            '<td class="num"><span class="badge-delta' + (u.improved ? "" : " neg-neutral") + '">' + (pct > 0 ? "+" : "") + pct.toFixed(1) + "%</span></td>" +
            '<td class="num">' + u.wins + "/" + u.n_seq + "</td>" +
          "</tr>"
        );
      }).join("") +
      "</tbody></table>";
  }

  /* ---------- 3-Panel Long-Horizon Drift Curves with Hover Crosshair ---------- */
  function renderDriftSection() {
    const curves = state.benchmarks.drift_curves;
    if (!curves || !els.driftGrid) return;
    const pal = getPalette();
    const order = ["officeio_r8", "officeio_r5", "officeio_r4"].filter((k) => curves[k]);

    // Shared Legend from R8
    const refSeries = curves[order[0]].series;
    els.driftLegend.innerHTML = refSeries.map((s) => (
      '<span class="method-pill" style="cursor:default">' +
        '<span class="method-swatch" style="background:' + mapColor(s.color, s.is_ours) + '"></span>' +
        "<span>" + s.label + "</span>" +
      "</span>"
    )).join("");

    els.driftGrid.innerHTML = order.map((key) => {
      const c = curves[key];
      const marc = c.series.find((s) => s.is_ours) || c.series[0];
      return (
        '<div class="drift-card" data-dkey="' + key + '">' +
          '<div class="drift-card-head">' +
            "<h3>" + c.title + "</h3>" +
            '<span class="drift-pill">End: ' + marc.end_err_m.toFixed(2) + " m</span>" +
          "</div>" +
          '<div class="drift-svg-box" id="dbox-' + key + '"></div>' +
          '<div class="drift-readout" id="dread-' + key + '">Hover curve for t = 0.0 – ' + c.duration_min.toFixed(1) + " min readout</div>" +
        "</div>"
      );
    }).join("");

    order.forEach((key) => {
      const c = curves[key];
      const box = document.getElementById("dbox-" + key);
      const readout = document.getElementById("dread-" + key);
      const W = 400, H = 250, pL = 38, pR = 14, pT = 16, pB = 30;
      const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}` });

      let maxErr = 10;
      c.series.forEach((s) => s.err_m.forEach((v) => { if (v !== null && v > maxErr) maxErr = v; }));
      maxErr = Math.ceil(maxErr * 1.08);
      const maxT = Math.max(1, c.duration_min);
      const sx = (t) => pL + (t / maxT) * (W - pL - pR);
      const sy = (e) => H - pB - (e / maxErr) * (H - pT - pB);

      const yStep = niceStep(maxErr);
      for (let v = 0; v <= maxErr; v += yStep) {
        const y = sy(v);
        svg.appendChild(svgEl("line", { x1: pL, y1: y, x2: W - pR, y2: y, stroke: pal.grid }));
        svg.appendChild(svgEl("text", { x: pL - 6, y: y + 3, fill: pal.textSoft, "font-size": 9.5, "text-anchor": "end", "font-family": "JetBrains Mono, monospace" }, v.toFixed(0) + "m"));
      }
      const tStep = niceStep(maxT);
      for (let t = 0; t <= maxT; t += tStep) {
        const x = sx(t);
        svg.appendChild(svgEl("text", { x, y: H - 10, fill: pal.textSoft, "font-size": 9.5, "text-anchor": "middle", "font-family": "JetBrains Mono, monospace" }, t.toFixed(0) + "m"));
      }

      // Draw baselines first, MARC last
      const orderedSeries = [...c.series.filter((s) => !s.is_ours), ...c.series.filter((s) => s.is_ours)];
      orderedSeries.forEach((s) => {
        let d = "";
        for (let i = 0; i < c.t_min.length; i++) {
          const val = s.err_m[i];
          if (val === null || val === undefined) continue;
          const x = sx(c.t_min[i]).toFixed(1);
          const y = sy(val).toFixed(1);
          d += (d === "" ? "M" : "L") + x + "," + y;
        }
        svg.appendChild(svgEl("path", {
          d,
          fill: "none",
          stroke: mapColor(s.color, s.is_ours),
          "stroke-width": s.is_ours ? 2.8 : 1.7,
          opacity: s.is_ours ? 1 : 0.72,
        }));
      });

      // Origin dot (0.0, 0.0)
      svg.appendChild(svgEl("circle", { cx: sx(0), cy: sy(0), r: 3.5, fill: pal.text }));

      // Interactive hover crosshair + hit overlay
      const vLine = svgEl("line", { x1: pL, y1: pT, x2: pL, y2: H - pB, stroke: pal.textSoft, "stroke-width": 1, "stroke-dasharray": "3 3", visibility: "hidden" });
      const dots = orderedSeries.map((s) => svgEl("circle", { r: s.is_ours ? 4.5 : 3.2, fill: mapColor(s.color, s.is_ours), stroke: pal.bg, "stroke-width": 1.2, visibility: "hidden" }));
      svg.appendChild(vLine);
      dots.forEach((dEl) => svg.appendChild(dEl));

      const hit = svgEl("rect", { x: pL, y: pT, width: W - pL - pR, height: H - pT - pB, fill: "transparent", style: "cursor:crosshair" });
      hit.addEventListener("mousemove", (e) => {
        const rect = svg.getBoundingClientRect();
        const svgX = ((e.clientX - rect.left) / rect.width) * W;
        const frac = Math.max(0, Math.min(1, (svgX - pL) / (W - pL - pR)));
        const idx = Math.min(c.t_min.length - 1, Math.max(0, Math.round(frac * (c.t_min.length - 1))));
        const xPos = sx(c.t_min[idx]);
        vLine.setAttribute("x1", String(xPos));
        vLine.setAttribute("x2", String(xPos));
        vLine.setAttribute("visibility", "visible");

        const parts = [`t=${c.t_min[idx].toFixed(1)}m`];
        orderedSeries.forEach((s, si) => {
          const val = s.err_m[idx];
          if (val !== null && val !== undefined) {
            dots[si].setAttribute("cx", String(xPos));
            dots[si].setAttribute("cy", String(sy(val)));
            dots[si].setAttribute("visibility", "visible");
            if (s.is_ours || s.id === "phone" || s.id === "tartan") {
              parts.push(`${s.id === "marc" ? "MARC" : s.label}: ${val.toFixed(1)}m`);
            }
          }
        });
        readout.textContent = parts.join(" · ");
      });
      hit.addEventListener("mouseleave", () => {
        vLine.setAttribute("visibility", "hidden");
        dots.forEach((dEl) => dEl.setAttribute("visibility", "hidden"));
        readout.textContent = `Hover curve for t = 0.0 – ${c.duration_min.toFixed(1)} min readout`;
      });
      svg.appendChild(hit);
      box.appendChild(svg);
    });
  }

  function renderDatasetsGrid() {
    if (!els.datasetsGrid || !state.benchmarks.datasets) return;
    els.datasetsGrid.innerHTML = state.benchmarks.datasets.map((d) => (
      '<article class="dataset-card">' +
        '<span class="tag-chip tag-emerald">' + d.tag + "</span>" +
        '<h3 style="margin-top:10px">' + d.name + "</h3>" +
        '<div class="ds-meta">' +
          "<div><span>Modalities</span><strong>" + d.modalities + "</strong></div>" +
          "<div><span>Scale</span><strong>" + d.scale + "</strong></div>" +
          "<div><span>Highlight</span><strong>" + d.max_duration + "</strong></div>" +
        "</div>" +
        "<p>" + d.description + "</p>" +
      "</article>"
    )).join("");
  }

  function redrawAll() {
    drawCurrentScene();
    renderMethodLegend();
    renderOfficeioBench();
    renderRoninBench();
    renderSuiteBench();
    renderDriftSection();
  }

  function wireControls() {
    els.modeOverlay.addEventListener("click", () => {
      state.viewMode = "overlay";
      els.modeOverlay.classList.add("active");
      els.modeHeatmap.classList.remove("active");
      els.overlayStage.classList.remove("hidden");
      els.heatmapStage.classList.add("hidden");
      drawCurrentScene();
    });
    els.modeHeatmap.addEventListener("click", () => {
      state.viewMode = "heatmap";
      els.modeHeatmap.classList.add("active");
      els.modeOverlay.classList.remove("active");
      els.heatmapStage.classList.remove("hidden");
      els.overlayStage.classList.add("hidden");
      drawCurrentScene();
    });
    els.btnPlay.addEventListener("click", () => {
      state.playing = !state.playing;
      els.btnPlay.textContent = state.playing ? "⏸ Pause" : "▶ Play";
    });
    els.btnReset.addEventListener("click", () => resetPlayback(true));
    document.querySelectorAll(".spd-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.speed = Number(btn.dataset.speed) || 6;
        document.querySelectorAll(".spd-btn").forEach((b) => b.classList.toggle("active", b === btn));
      });
    });
    els.scrubber.addEventListener("input", () => {
      state.playing = false;
      els.btnPlay.textContent = "▶ Play";
      state.progress = Math.max(0.01, Number(els.scrubber.value) / 1000);
      drawCurrentScene();
    });

    // Benchmark tabs
    els.benchTabs.querySelectorAll(".pill-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeBench = btn.dataset.bench;
        els.benchTabs.querySelectorAll(".pill-btn").forEach((b) => b.classList.toggle("active", b === btn));
        ["officeio", "ronin", "suiteinpp"].forEach((k) => {
          document.getElementById("bench-" + k).classList.toggle("hidden", k !== state.activeBench);
        });
      });
    });

    // RoNIN split & metric toggles
    document.querySelectorAll("#ronin-split-group .seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.roninSplit = btn.dataset.split;
        document.querySelectorAll("#ronin-split-group .seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
        renderRoninBench();
      });
    });
    document.querySelectorAll("#ronin-metric-group .seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.roninMetric = btn.dataset.metric;
        document.querySelectorAll("#ronin-metric-group .seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
        renderRoninBench();
      });
    });

    window.addEventListener("resize", () => drawCurrentScene());
  }

  async function init() {
    initTheme();
    wireControls();
    const [manifest, benchmarks] = await Promise.all([
      fetchJson("data/manifest.json"),
      fetchJson("data/benchmarks.json"),
    ]);
    state.manifest = manifest;
    state.benchmarks = benchmarks;
    renderKpis(benchmarks.kpis);
    renderDatasetTabs();
    renderOfficeioBench();
    renderRoninBench();
    renderSuiteBench();
    renderDriftSection();
    renderDatasetsGrid();
    await selectDataset("officeio");
    requestAnimationFrame(tickRaf);
  }

  init().catch((err) => {
    console.error("MARC Showcase failed to initialize:", err);
    if (els.seqTitle) els.seqTitle.textContent = "Unable to load showcase data";
    if (els.seqSubtitle) {
      els.seqSubtitle.textContent = "If opening over the web, check network access; locally run `python -m http.server 8080` or open index.html directly.";
    }
  });
})();
