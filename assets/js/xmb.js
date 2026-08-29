/* ============================================================================
   darrensweeney.net — PS3 XMB engine
   Content lives in menu.js (window.XMB_MENU). This file never needs editing
   to change what the menu shows.

   Sections: Store · State · Audio · Wave · Clock · Status · Layout · View ·
             Panels · Viewer · Toast · Input · Keyboard · Pointer · Gamepad · boot
   ========================================================================== */
(function () {
  'use strict';

  const MENU = window.XMB_MENU;
  const MONTHS = window.XMB_MONTHS || [];
  if (!MENU || !MENU.columns || !MENU.columns.length) return;

  const root = document.documentElement;
  const $ = (id) => document.getElementById(id);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const reduced = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  const stage = $('xmb'), barEl = $('bar'), colsEl = $('cols');

  /* ----------------------------------------------------------------- helpers */
  function el(tag, attrs, text) {
    const n = document.createElement(tag);
    if (attrs) for (const k in attrs) if (attrs[k] != null) n.setAttribute(k, attrs[k]);
    if (text != null) n.textContent = text;
    return n;
  }
  // Icons are PS3 XMB glyph PNGs in assets/icons, named after the id used in menu.js.
  function iconSrc(id) { return 'assets/icons/' + id + '.png'; }
  function iconEl(id) {
    return el('img', { class: 'glyph', src: iconSrc(id), alt: '', 'aria-hidden': 'true', decoding: 'async' });
  }
  function setText(n, t) { if (n && n.textContent !== t) n.textContent = t; }
  function setVar(n, k, v) { const s = String(v); if (n.style.getPropertyValue(k) !== s) n.style.setProperty(k, s); }
  function setInert(on) {
    if ('inert' in stage) stage.inert = on;
    if (on) stage.setAttribute('aria-hidden', 'true'); else stage.removeAttribute('aria-hidden');
  }
  function debounce(fn, ms) { let t; return function () { clearTimeout(t); t = setTimeout(fn, ms); }; }
  function closest(e, sel) { const t = e.target; return (t && typeof t.closest === 'function') ? t.closest(sel) : null; }

  /* ------------------------------------------------------------------- Store */
  const Store = {
    mem: {},
    get(k) { try { const v = localStorage.getItem(k); if (v != null) return JSON.parse(v); } catch (e) { /* private mode etc. */ } return this.mem[k]; },
    set(k, v) { this.mem[k] = v; try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } },
    sget(k) { try { return sessionStorage.getItem(k); } catch (e) { return this.mem['s:' + k] || null; } },
    sset(k, v) { this.mem['s:' + k] = v; try { sessionStorage.setItem(k, v); } catch (e) { /* ignore */ } }
  };
  const KEY = 'xmb.v1';

  /* ------------------------------------------------------------------- State */
  const state = {
    col: 0, rows: [], modal: null,
    settings: { sound: true, bgMonth: 'auto' },
    badges: {}, gamepad: null
  };
  const currentColumn = () => MENU.columns[state.col];
  const currentItem = () => currentColumn().items[state.rows[state.col]];

  function loadState() {
    const saved = Store.get(KEY) || {};
    const cols = MENU.columns;
    let ci = cols.findIndex((c) => c.id === saved.col);
    if (ci < 0) ci = cols.findIndex((c) => c.id === MENU.defaultColumn);
    state.col = ci < 0 ? 0 : ci;
    state.rows = cols.map((c) => {
      const want = saved.rows && saved.rows[c.id];
      const ri = c.items.findIndex((it) => it.id === want);
      return ri < 0 ? 0 : ri;
    });
    if (saved.settings && typeof saved.settings === 'object') {
      if (typeof saved.settings.sound === 'boolean') state.settings.sound = saved.settings.sound;
      const m = saved.settings.bgMonth;
      state.settings.bgMonth = (m === 'auto' || !(m >= 1 && m <= 12)) ? 'auto' : Number(m);
    }
  }
  function saveState() {
    const rows = {};
    MENU.columns.forEach((c, i) => { const it = c.items[state.rows[i]]; if (it) rows[c.id] = it.id; });
    Store.set(KEY, { col: MENU.columns[state.col].id, rows, settings: state.settings });
  }

  /* ------------------------------------------------------------------- Audio */
  // The real PS3 XMB cues (assets/audio, see assets/CREDITS.md). Bytes are fetched
  // at boot; they can only be decoded once an AudioContext exists, which the
  // autoplay policy delays until the first gesture. Until a buffer is ready — or
  // if the fetch/decode fails outright — `recipes` synthesises a stand-in tone,
  // so navigation is never waiting on the network.
  const Audio = {
    ctx: null, master: null, raw: null, buffers: {},
    // name → [preferred, fallback]. Single-entry lists are universally decodable.
    FILES: {
      tick:    ['assets/audio/cursor.wav'],
      cancel:  ['assets/audio/cancel.wav'],
      confirm: ['assets/audio/ok.ogg', 'assets/audio/ok.m4a'],
      notice:  ['assets/audio/notice.ogg', 'assets/audio/notice.m4a'],
      trophy:  ['assets/audio/unlock.ogg', 'assets/audio/unlock.m4a']
    },
    // Per-cue trim, on top of the master gain. The samples are near full-scale.
    GAIN: { tick: 1, cancel: 1, confirm: 1, notice: .9, trophy: .9 },
    canOgg() {
      try { return !!document.createElement('audio').canPlayType('audio/ogg; codecs="vorbis"'); }
      catch (e) { return false; }
    },
    // No AudioContext needed — just warms the cache so the first click is a real one.
    prefetch() {
      if (this.raw || !window.fetch) return;
      const ogg = this.canOgg();
      this.raw = {};
      for (const name in this.FILES) {
        const f = this.FILES[name];
        const url = f.length > 1 && !ogg ? f[1] : f[0];
        this.raw[name] = fetch(url).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)));
      }
    },
    decodeAll() {
      if (!this.raw || this.decoding) return;
      this.decoding = true;
      for (const name in this.raw) this.decodeOne(name, this.raw[name]);
    },
    decodeOne(name, pending) {
      pending
        .then((bytes) => new Promise((res, rej) => {
          // Safari's decodeAudioData is callback-only; Chrome/Firefox also return a promise.
          const r = this.ctx.decodeAudioData(bytes, res, rej);
          if (r && r.then) r.then(res, rej);
        }))
        .then((buf) => { this.buffers[name] = buf; })
        .catch(() => { /* stays on the synthesised fallback */ });
    },
    // Must be called synchronously inside a user-gesture handler (autoplay policy, iOS).
    unlock() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
        this.master = this.ctx.createGain(); this.master.gain.value = 0.25;
        this.master.connect(this.ctx.destination);
        if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
        this.decodeAll();
        Toast.onAudioUnlocked();
      } catch (e) { this.ctx = null; }
    },
    sample(name) {
      const buf = this.buffers[name];
      if (!buf) return false;
      const src = this.ctx.createBufferSource(); src.buffer = buf;
      const g = this.ctx.createGain(); g.gain.value = this.GAIN[name] == null ? 1 : this.GAIN[name];
      src.connect(g); g.connect(this.master);
      src.start();
      return true;
    },
    tone(o) {
      const c = this.ctx;
      const t0 = c.currentTime + 0.01 + (o.t0 || 0);
      const attack = o.attack == null ? 0.002 : o.attack, hold = o.hold || 0;
      const release = o.release == null ? 0.05 : o.release, peak = o.peak == null ? 0.2 : o.peak;
      const end = t0 + attack + hold + release;
      const osc = c.createOscillator(), g = c.createGain();
      osc.type = o.type || 'sine';
      osc.frequency.setValueAtTime(o.freq, t0);
      if (o.endFreq) osc.frequency.exponentialRampToValueAtTime(o.endFreq, end);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(peak, t0 + attack);
      g.gain.setValueAtTime(peak, t0 + attack + hold);
      g.gain.exponentialRampToValueAtTime(0.0001, end);
      osc.connect(g); g.connect(this.master);
      osc.start(t0); osc.stop(end + 0.02);
    },
    play(name) {
      if (!this.ctx || !state.settings.sound) return;
      try { if (this.sample(name)) return; } catch (e) { /* fall through to the synth */ }
      const r = this.recipes[name];
      if (r) { try { r.call(this); } catch (e) { /* never let audio break navigation */ } }
    },
    // Fallbacks only — used until the samples decode, or if they never do.
    recipes: {
      tick() {
        this.tone({ freq: 1800, endFreq: 1200, release: 0.038, peak: 0.18 });
        this.tone({ freq: 2400, type: 'triangle', release: 0.015, peak: 0.06 });
      },
      confirm() {
        this.tone({ freq: 880, hold: 0.04, release: 0.02, peak: 0.2 });
        this.tone({ freq: 1320, t0: 0.05, release: 0.13, peak: 0.2 });
      },
      cancel() { this.tone({ freq: 1100, endFreq: 700, release: 0.12, peak: 0.18 }); },
      notice() { this.tone({ freq: 1174.7, hold: 0.05, release: 0.2, peak: 0.2 }); },
      trophy() {
        this.tone({ freq: 1046.5, hold: 0.1, release: 0.05, peak: 0.22 });
        this.tone({ freq: 1568, t0: 0.12, release: 0.55, peak: 0.22 });
        this.tone({ freq: 3136, t0: 0.12, type: 'triangle', release: 0.55, peak: 0.05 });
      }
    }
  };

  /* -------------------------------------------------------------------- Wave */
  // Background: the PS3 wave.
  //   WebGL2 path — vendored linkev/PlayStation-3-XMB (assets/js/vendor/ps3xmbwave, MIT): reverse-engineered
  //                 spline mesh + particles, with the measured month presets (day / night by local hour).
  //   Fallback   — 2D-canvas ribbons on a fresh canvas when WebGL2 or float-texture filtering is unavailable.
  // Both paths share the same colour source, so Settings → Background Colour and the --accent vars work either way.
  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
    if (max === min) return [0, 0, Math.round(l * 100)];
    const d = max - min, s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [Math.round(h * 60), Math.round(s * 100), Math.round(l * 100)];
  }
  function hslToRgb(h, s, l) {
    s /= 100; l /= 100;
    const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
    const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
    return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
  }
  function luminance(rgb) {
    const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
    return 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
  }

  const Wave = {
    // Used only if the vendored preset tables are missing: [hue, sat] per month → dark gradient.
    HUES: [[210, 8], [45, 70], [110, 45], [335, 60], [140, 55], [275, 45],
           [190, 70], [215, 75], [260, 55], [25, 80], [32, 55], [0, 65]],
    // Fallback ribbon shapes (2D-canvas path only).
    bands: [
      { A1: 60, k1: 0.0050, w1: 0.35, phi: 0.0, A2: 22, k2: 0.011, w2: 0.20, thick: 80,  T: 28, k3: 0.007, w3: 0.30, a: 0.22 },
      { A1: 45, k1: 0.0062, w1: 0.28, phi: 1.7, A2: 18, k2: 0.009, w2: 0.26, thick: 55,  T: 22, k3: 0.006, w3: 0.36, a: 0.16 },
      { A1: 70, k1: 0.0041, w1: 0.42, phi: 3.1, A2: 26, k2: 0.013, w2: 0.17, thick: 110, T: 34, k3: 0.005, w3: 0.24, a: 0.12 },
      { A1: 38, k1: 0.0074, w1: 0.31, phi: 4.6, A2: 14, k2: 0.010, w2: 0.31, thick: 40,  T: 18, k3: 0.008, w3: 0.40, a: 0.18 }
    ],
    ANGLE: -12 * Math.PI / 180,
    canvas: null, mode: null, gl: null, spline: null, particles: null,
    ctx: null, off: null, octx: null, sparkles: [],
    w: 0, h: 0, dpr: 1, raf: 0, last: 0, t0: 0, tSpline: 0, tParticles: Math.random() * 1000,
    cur: null, target: null, settled: true, static: false, night: false, monthKey: '', forceNight: null,

    init() {
      this.canvas = $('bg');
      if (!this.canvas) return;
      this.static = reduced.matches;
      if (!this.initGL()) this.initCanvas();
      if (!this.mode) return;
      this.resize();
      this.retint(true);
      this.t0 = performance.now();
      this.start();
      window.addEventListener('resize', debounce(() => { this.resize(); if (this.static) this.drawOnce(); }, 100));
      document.addEventListener('visibilitychange', () => { if (document.hidden) this.stop(); else this.start(); });
      if (reduced.addEventListener) reduced.addEventListener('change', () => { this.static = reduced.matches; this.start(); });
      setInterval(() => this.retint(false), 60000);          // day/night and auto-month roll over
    },
    initGL() {
      if (!window.createSplineLayer || !window.createParticlesLayer || !window.SPLINE_SETTINGS || !window.PARTICLE_SETTINGS) return false;
      let gl = null;
      try { gl = this.canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' }); } catch (e) { gl = null; }
      if (!gl) return false;
      this.glTried = true;
      if (!gl.getExtension('OES_texture_float_linear')) return false;    // spline.js samples an R32F texture with LINEAR
      gl.getExtension('EXT_color_buffer_float');
      try {
        window.BG_GRADIENT_PRESETS = Object.assign(window.BG_GRADIENT_PRESETS || {}, { xmb: { angleDeg: 90, colorStart: [0, 0, 0, 255], colorEnd: [0, 0, 0, 255] } });
        window.SPLINE_SETTINGS.gradientPreset = 'xmb';
        if (window.innerWidth < 700) window.PARTICLE_SETTINGS.count = Math.min(window.PARTICLE_SETTINGS.count, 900);
        this.spline = window.createSplineLayer(gl, this.canvas);
        this.particles = window.createParticlesLayer(gl, this.canvas);
      } catch (e) { return false; }
      this.gl = gl; this.mode = 'gl';
      return true;
    },
    initCanvas() {
      if (this.glTried) {                                   // a canvas can't switch context types — use a fresh one
        const c = this.canvas.cloneNode(false); this.canvas.replaceWith(c); this.canvas = c;
      }
      const ctx = this.canvas.getContext && this.canvas.getContext('2d');
      if (!ctx) return false;
      this.off = document.createElement('canvas'); this.octx = this.off.getContext('2d');
      if (!this.octx) return false;
      this.ctx = ctx;
      for (let i = 0; i < 40; i++) this.sparkles.push(this.spawn(true));
      this.mode = 'canvas';
      return true;
    },
    resize() {
      this.w = window.innerWidth; this.h = window.innerHeight;
      this.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      this.canvas.width = Math.round(this.w * this.dpr); this.canvas.height = Math.round(this.h * this.dpr);
      if (this.mode === 'gl') this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      else {
        this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        this.off.width = Math.max(1, Math.round(this.w / 4)); this.off.height = Math.max(1, Math.round(this.h / 4));
      }
    },
    monthIndex() {
      const m = state.settings.bgMonth;
      return m === 'auto' ? new Date().getMonth() : clamp(m - 1, 0, 11);
    },
    isNight() {
      if (this.forceNight != null) return !!this.forceNight;
      const h = new Date().getHours();
      return h < 6 || h >= 19;
    },
    preset() {
      const mi = this.monthIndex(), key = (mi < 9 ? '0' : '') + (mi + 1), night = this.isNight();
      const table = (night ? window.BG_GRADIENT_PRESETS_NIGHT : window.BG_GRADIENT_PRESETS_DAY) || {};
      const p = table[key];
      if (p && p.colorStart && p.colorEnd) {
        return { key, night, angle: p.angleDeg || 90, start: p.colorStart.slice(0, 3), end: p.colorEnd.slice(0, 3) };
      }
      const hs = this.HUES[mi];                              // vendored tables missing → derive a dark gradient
      return { key, night, angle: 90, start: hslToRgb(hs[0], hs[1] * 0.6, night ? 18 : 28), end: hslToRgb(hs[0], hs[1] * 0.7, 6) };
    },
    describe() {
      return `${MONTHS[this.monthIndex()] || ''} · ${this.night ? 'night' : 'day'} · ${this.mode === 'gl' ? 'WebGL2' : this.mode === 'canvas' ? 'Canvas 2D' : 'off'}`;
    },
    retint(immediate) {
      if (!this.mode) return;
      const p = this.preset();
      this.target = p; this.night = p.night; this.monthKey = p.key; this.settled = false;
      if (immediate || !this.cur || this.static) this.cur = { angle: p.angle, start: p.start.slice(), end: p.end.slice() };
      this.applyVars();
      this.start();
    },
    applyVars() {
      const c = this.cur;
      const s = c.start.map(Math.round), e = c.end.map(Math.round);
      const hsl = rgbToHsl(s[0], s[1], s[2]);
      root.style.setProperty('--accent', `hsl(${hsl[0]}, ${hsl[1]}%, 65%)`);
      root.style.setProperty('--accent-glow', `hsla(${hsl[0]}, ${hsl[1]}%, 70%, .55)`);
      root.style.setProperty('--bg-top', `rgb(${s.join(',')})`);
      root.style.setProperty('--bg-bottom', `rgb(${e.join(',')})`);
      root.classList.toggle('theme-light', Math.max(luminance(s), luminance(e)) > 0.3);   // bright day presets → legibility scrim (xmb.css)
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', `rgb(${e.join(',')})`);
      if (this.mode === 'gl') {
        const g = window.BG_GRADIENT_PRESETS.xmb;
        g.angleDeg = c.angle; g.colorStart = [s[0], s[1], s[2], 255]; g.colorEnd = [e[0], e[1], e[2], 255];
      }
    },
    lerp(dt) {
      const c = this.cur, t = this.target;
      if (!t || this.settled) return;
      const k = Math.min(1, dt / 0.15);                      // ~600ms to settle
      let done = true;
      const step = (a, b) => { const d = b - a; if (Math.abs(d) < 0.5) return b; done = false; return a + d * k; };
      c.angle = step(c.angle, t.angle);
      for (let i = 0; i < 3; i++) { c.start[i] = step(c.start[i], t.start[i]); c.end[i] = step(c.end[i], t.end[i]); }
      this.applyVars();
      if (done) this.settled = true;
    },
    start() {
      if (!this.mode) return;
      this.stop();
      if (this.static) { this.drawOnce(); return; }
      this.last = 0;
      this.raf = requestAnimationFrame((t) => this.frame(t));
    },
    stop() { if (this.raf) cancelAnimationFrame(this.raf); this.raf = 0; },
    drawOnce() {
      if (!this.mode) return;
      if (this.target) { this.cur = { angle: this.target.angle, start: this.target.start.slice(), end: this.target.end.slice() }; this.settled = true; this.applyVars(); }
      if (this.mode === 'gl') { for (let i = 0; i < 40; i++) this.draw(0, 1 / 30); }   // let the temporal smoothing settle
      else this.draw(1000, 0);
    },
    frame(now) {
      this.raf = requestAnimationFrame((t) => this.frame(t));
      if (this.mode === 'canvas' && now - this.last < 33) return;   // ~30 fps is plenty for the 2D fallback
      const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 1 / 60;
      this.last = now;
      this.lerp(dt);
      this.draw((now - this.t0) / 1000, dt);
    },
    draw(t, dt) {
      if (this.mode === 'gl') {
        this.tSpline += dt; this.tParticles += dt;
        this.spline.render(this.tSpline);
        this.particles.render(this.tParticles);
        return;
      }
      const ctx = this.ctx, octx = this.octx, w = this.w, h = this.h, c = this.cur;
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, `rgb(${c.start.map(Math.round).join(',')})`);
      g.addColorStop(1, `rgb(${c.end.map(Math.round).join(',')})`);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      // white ribbons at 1/4 resolution → upscaled for a soft glow (like the fresnel wave)
      octx.setTransform(1, 0, 0, 1, 0, 0);
      octx.globalCompositeOperation = 'source-over';
      octx.clearRect(0, 0, this.off.width, this.off.height);
      octx.setTransform(0.25, 0, 0, 0.25, 0, 0);
      octx.translate(w / 2, h * 0.62);
      octx.rotate(this.ANGLE);
      octx.globalCompositeOperation = 'lighter';
      const span = w * 0.75, step = 16;
      for (let bi = 0; bi < this.bands.length; bi++) {
        const b = this.bands[bi];
        const grad = octx.createLinearGradient(-span, 0, span, 0);
        grad.addColorStop(0, 'rgba(255,255,255,0)');
        grad.addColorStop(0.3, `rgba(255,255,255,${b.a})`);
        grad.addColorStop(0.55, `rgba(255,255,255,${b.a * 0.7})`);
        grad.addColorStop(0.8, `rgba(255,255,255,${b.a})`);
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        octx.fillStyle = grad;
        octx.beginPath();
        const bot = [];
        let first = true;
        for (let x = -span; x <= span; x += step) {
          const yT = b.A1 * Math.sin(x * b.k1 + t * b.w1 + b.phi) + b.A2 * Math.sin(x * b.k2 - t * b.w2);
          const yB = yT + b.thick + b.T * Math.sin(x * b.k3 + t * b.w3 + b.phi);
          if (first) { octx.moveTo(x, yT); first = false; } else octx.lineTo(x, yT);
          bot.push(x, yB);
        }
        for (let i = bot.length - 2; i >= 0; i -= 2) octx.lineTo(bot[i], bot[i + 1]);
        octx.closePath(); octx.fill();
      }
      ctx.globalCompositeOperation = 'lighter';
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(this.off, 0, 0, w, h);
      const dx = Math.cos(this.ANGLE), dy = Math.sin(this.ANGLE);
      for (let i = 0; i < this.sparkles.length; i++) {
        const p = this.sparkles[i];
        if (dt) {
          p.x += dx * p.v * dt; p.y += dy * p.v * dt - p.rise * dt;
          if (p.x > w + 10 || p.y < -10) Object.assign(p, this.spawn(false));
        }
        const a = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(t * p.f + p.phase));
        ctx.fillStyle = `rgba(255,255,255,${(a * 0.8).toFixed(3)})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
    },
    spawn(anywhere) {
      const w = this.w || window.innerWidth, h = this.h || window.innerHeight;
      return {
        x: anywhere ? Math.random() * w : -20 + Math.random() * w * 0.2,
        y: h * (0.3 + Math.random() * 0.6),
        r: 1 + Math.random() * 1.5, v: 8 + Math.random() * 14, rise: 2 + Math.random() * 4,
        f: 0.8 + Math.random() * 1.6, phase: Math.random() * Math.PI * 2
      };
    }
  };

  /* ------------------------------------------------------------------- Clock */
  const Clock = {
    el: null, fmt: null, timer: 0,
    init() {
      this.el = $('clock'); if (!this.el) return;
      try { this.fmt = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }); }
      catch (e) { this.fmt = null; }
      this.tick();
    },
    tick() {
      if (!this.el) return;
      const d = new Date();
      setText(this.el, this.fmt ? this.fmt.format(d) : d.toLocaleString());
      this.el.setAttribute('datetime', d.toISOString());
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.tick(), 60000 - (Date.now() % 60000) + 50);
    }
  };

  /* ------------------------------------------------------------------ Status */
  const Status = {
    init() {
      const watched = [];
      MENU.columns.forEach((c) => c.items.forEach((it) => { if (it.badge && it.badge.url) watched.push(it); }));
      if (!watched.length || !window.fetch) return;
      watched.forEach((it) => {
        this.load(it);
        const ms = Math.max(15000, Number(it.badge.refreshMs) || 0);
        if (it.badge.refreshMs) setInterval(() => { if (!document.hidden) this.load(it); }, ms);
      });
      document.addEventListener('visibilitychange', () => { if (!document.hidden) watched.forEach((it) => this.load(it)); });
    },
    load(it) {
      fetch(it.badge.url, { cache: 'no-store' })
        .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then((s) => {
          const b = this.format(s);
          if (b) state.badges[it.id] = b; else delete state.badges[it.id];
          View.render();
        })
        .catch(() => { if (state.badges[it.id]) { delete state.badges[it.id]; View.render(); } });
    },
    format(s) {
      if (!s || typeof s.funcs_pct !== 'number') return null;
      const n = (v) => (typeof v === 'number' ? v.toLocaleString() : '?');
      return {
        text: `${s.funcs_pct.toFixed(1)}% matched · ${n(s.funcs_matched)} / ${n(s.funcs_total)} functions`,
        verified: s.rebuild === 'match'
      };
    }
  };

  /* ------------------------------------------------------------------ Layout */
  const Layout = {
    v: {},
    read() {
      const cs = getComputedStyle(root);
      const px = (name) => parseFloat(cs.getPropertyValue(name)) || 0;
      this.v = {
        catW: px('--cat-w') || 128, catGap: px('--cat-gap'),
        catScaleOff: px('--cat-scale-off') || 0.6, catOpacityOff: px('--cat-opacity-off') || 0.5,
        iconSel: px('--item-icon-sel') || 72, icon: px('--item-icon') || 48,
        selH: px('--sel-h') || 88, selGap: px('--sel-gap'),
        rowH: px('--row-h') || 58, rowHAbove: px('--row-h-above') || 46,
        colTop: px('--col-top') || 118, aboveStart: px('--above-start') || 70
      };
      return this.v;
    },
    catX(i, c) { const d = i - c; return d * this.v.catW + Math.sign(d) * this.v.catGap; },
    itemY(j, r) {
      const v = this.v;
      if (j === r) return v.colTop;
      if (j > r) return v.colTop + v.selH / 2 + v.selGap + (j - r - 1) * v.rowH + v.rowH / 2;
      return -(v.aboveStart + (r - j - 1) * v.rowHAbove);
    }
  };

  /* -------------------------------------------------------------------- View */
  const View = {
    cats: [], tabs: [], cols: [], items: [], subEls: [], badgeEls: [],
    announceTimer: 0, lastKey: '',
    build() {
      MENU.columns.forEach((col, k) => {
        const li = el('li', { class: 'cat', role: 'presentation' });
        const btn = el('button', { type: 'button', role: 'tab', id: 'tab-' + col.id, 'aria-controls': 'col-' + col.id, tabindex: '-1', 'aria-selected': 'false' });
        const ico = el('span', { class: 'ico' }); ico.appendChild(iconEl(col.icon || 'i-folder'));
        btn.appendChild(ico); btn.appendChild(el('span', { class: 'cat-label' }, col.label));
        li.appendChild(btn); barEl.appendChild(li);
        this.cats.push(li); this.tabs.push(btn);

        const list = el('div', { class: 'col', id: 'col-' + col.id, role: 'listbox', 'aria-labelledby': 'tab-' + col.id, tabindex: '-1' });
        const rowEls = [], subs = [], badges = [];
        col.items.forEach((it, j) => {
          const isLink = it.action && it.action.type === 'link';
          const node = el(isLink ? 'a' : 'div', { class: 'item', role: 'option', id: 'item-' + col.id + '-' + it.id, 'aria-selected': 'false', tabindex: '-1' });
          if (isLink) { node.setAttribute('href', it.action.href); if (it.action.newTab) { node.setAttribute('target', '_blank'); node.setAttribute('rel', 'noopener'); } }
          node.dataset.col = String(k); node.dataset.row = String(j);
          const ic = el('span', { class: 'ico' });
          if (it.thumb || it.avatar) {
            const img = el('img', { src: it.thumb || it.avatar, alt: '', loading: 'lazy' });
            img.className = it.avatar ? 'avatar' : 'thumb';
            ic.appendChild(img);
          } else ic.appendChild(iconEl(it.icon || 'i-disc'));
          node.appendChild(ic);
          const txt = el('span', { class: 'txt' });
          const title = el('span', { class: 'title' }, it.title);
          if (it.placeholder) title.appendChild(el('span', { class: 'tag' }, 'TODO'));
          const sub = el('span', { class: 'sub' });
          const badge = el('span', { class: 'badge', hidden: '' });
          txt.appendChild(title); txt.appendChild(sub); txt.appendChild(badge);
          node.appendChild(txt);
          list.appendChild(node); rowEls.push(node); subs.push(sub); badges.push(badge);
        });
        colsEl.appendChild(list);
        this.cols.push(list); this.items.push(rowEls); this.subEls.push(subs); this.badgeEls.push(badges);
      });
      const sn = $('static-nav'); if (sn) sn.hidden = true;
    },
    render(opts) {
      const L = Layout.v, c = state.col;
      this.cats.forEach((li, i) => {
        const d = i - c;
        setVar(li, '--x', Layout.catX(i, c) + 'px');
        setVar(li, '--s', d ? L.catScaleOff : 1);
        setVar(li, '--o', d ? L.catOpacityOff : 1);
        li.classList.toggle('is-selected', !d);
        this.tabs[i].setAttribute('aria-selected', d ? 'false' : 'true');
      });
      this.cols.forEach((list, k) => {
        const d = k - c, r = state.rows[k], col = MENU.columns[k];
        setVar(list, '--cx', Layout.catX(k, c) + 'px');
        list.classList.toggle('is-active', !d);
        list.tabIndex = d ? -1 : 0;
        this.items[k].forEach((node, j) => {
          const sel = j === r, it = col.items[j];
          setVar(node, '--y', Layout.itemY(j, r) + 'px');
          setVar(node, '--s', sel ? 1 : (L.icon / L.iconSel).toFixed(3));
          setVar(node, '--ts', sel ? 1 : 0.8);
          node.classList.toggle('is-selected', sel);
          node.classList.toggle('is-above', j < r);
          node.setAttribute('aria-selected', sel ? 'true' : 'false');
          const b = state.badges[it.id];
          const subText = b ? b.text : (typeof it.subtitle === 'function' ? String(it.subtitle(state)) : (it.subtitle || ''));
          setText(this.subEls[k][j], subText);
          const be = this.badgeEls[k][j];
          if (b && b.verified) { setText(be, 'rebuild verified'); be.hidden = false; } else be.hidden = true;
        });
        if (!d) { const sel = this.items[k][r]; if (sel) list.setAttribute('aria-activedescendant', sel.id); }
      });
      if (opts && opts.focus && !state.modal) {
        const active = this.cols[c];
        if (active && document.activeElement !== active) { try { active.focus({ preventScroll: true }); } catch (e) { active.focus(); } }
      }
      Panels.sync();
      const key = c + ':' + state.rows[c];
      if (key !== this.lastKey) { this.lastKey = key; this.announce(); }
    },
    announce() {
      clearTimeout(this.announceTimer);
      this.announceTimer = setTimeout(() => {
        const col = currentColumn(), it = currentItem(); if (!it) return;
        const sub = this.subEls[state.col][state.rows[state.col]].textContent;
        setText($('announcer'), `${col.label}: ${it.title}${sub ? ', ' + sub : ''}, ${state.rows[state.col] + 1} of ${col.items.length}`);
      }, 150);
    }
  };

  /* ------------------------------------------------------------------ Panels */
  const Panels = {
    el: null, title: null, body: null, key: '', mode: null, kind: null, item: null, cursor: 0, hideTimer: 0, handler: null,
    init() {
      this.el = $('panel'); this.title = $('panel-title'); this.body = $('panel-body');
      $('panel-close').addEventListener('click', () => Input.dispatch('back'));
      this.handler = this.handle.bind(this);
    },
    // Preview follows the selection in columns that declare preview:"info".
    sync() {
      if (this.mode === 'modal') return;
      const col = currentColumn(), it = currentItem();
      if (col.preview === 'info' && it && it.info) this.show(it, 'info', false);
      else this.hide();
    },
    open(it, kind, modal) { this.show(it, kind, modal); },
    openSelect(it) { this.show(it, 'select', true); },
    show(it, kind, modal) {
      const key = kind + ':' + (it ? it.id : '');
      const wasModal = this.mode === 'modal';
      if (key !== this.key || kind === 'sysinfo' || kind === 'select') { this.key = key; this.kind = kind; this.item = it; this.build(kind, it); }
      clearTimeout(this.hideTimer);
      if (this.el.hidden) { this.el.hidden = false; void this.el.offsetWidth; }
      this.el.classList.add('is-open');
      this.el.classList.toggle('is-modal', !!modal);
      if (modal) {
        this.mode = 'modal';
        state.modal = { type: kind === 'select' ? 'select' : 'panel', item: it };
        if (!wasModal) { Input.push(this.handler); setInert(true); }
        try { this.el.focus({ preventScroll: true }); } catch (e) { this.el.focus(); }
      } else this.mode = 'preview';
    },
    close(silent) {
      if (this.mode !== 'modal') return;
      Input.pop(this.handler); state.modal = null; this.mode = null; setInert(false);
      if (!silent) Audio.play('cancel');
      View.render({ focus: true });          // sync() re-shows as preview or hides
    },
    hide() {
      if (this.el.hidden || this.mode === 'modal') return;
      this.el.classList.remove('is-open'); this.el.classList.remove('is-modal');
      this.mode = null; this.key = '';
      clearTimeout(this.hideTimer);
      this.hideTimer = setTimeout(() => { this.el.hidden = true; }, 220);
    },
    handle(action) {
      const isSelect = state.modal && state.modal.type === 'select';
      switch (action) {
        case 'up': case 'down':
          if (isSelect) this.moveCursor(action === 'up' ? -1 : 1);
          else this.body.scrollBy({ top: action === 'up' ? -48 : 48, behavior: reduced.matches ? 'auto' : 'smooth' });
          return true;
        case 'confirm': if (isSelect) this.applySelect(); else this.close(true); return true;
        case 'back': this.close(false); return true;
        default: return true;                 // left/right/jump are swallowed while modal
      }
    },
    build(kind, it) {
      const body = this.body; body.textContent = '';
      const dl = (rows) => { const d = el('dl', { class: 'meta' }); rows.forEach((r) => { d.appendChild(el('dt', {}, r[0])); d.appendChild(el('dd', {}, r[1])); }); return d; };
      if (kind === 'info') {
        const info = it.info || {};
        setText(this.title, info.heading || it.title);
        if (info.meta && info.meta.length) body.appendChild(dl(info.meta));
        (info.body || []).forEach((p) => body.appendChild(el('p', {}, p)));
      } else if (kind === 'about') {
        const ab = it.about || {};
        setText(this.title, it.title);
        if (it.avatar) body.appendChild(el('img', { class: 'avatar-lg', src: it.avatar, alt: '' }));
        (ab.body || []).forEach((p) => body.appendChild(el('p', {}, p)));
        if (ab.links && ab.links.length) {
          const row = el('div', { class: 'links' });
          ab.links.forEach((l) => row.appendChild(el('a', { class: 'pill', href: l[1], target: '_blank', rel: 'noopener' }, l[0])));
          body.appendChild(row);
        }
      } else if (kind === 'sysinfo') {
        setText(this.title, 'System Information');
        body.appendChild(dl([
          ['Site', 'darrensweeney.net'],
          ['XMB build', `${MENU.version || '?'} · ${MENU.built || ''}`],
          ['Background', (state.settings.bgMonth === 'auto' ? 'Auto · ' : '') + Wave.describe()],
          ['Sound', state.settings.sound ? 'On' : 'Off'],
          ['Controller', state.gamepad ? state.gamepad.replace(/\s*\(.*$/, '') : 'none — press any button on a connected pad'],
          ['Display', `${window.innerWidth} × ${window.innerHeight} @ ${(window.devicePixelRatio || 1).toFixed(2)}×`]
        ]));
        const tbl = el('table', { class: 'controls' });
        [['Navigate', 'Arrow keys · D-pad / left stick · mouse wheel · swipe'],
         ['Confirm', 'Enter / Space / X · ✕ button · click or tap the selected item'],
         ['Back', 'Esc / Backspace / O · ○ button']].forEach((r) => {
          const tr = el('tr'); tr.appendChild(el('td', {}, r[0])); tr.appendChild(el('td', {}, r[1])); tbl.appendChild(tr);
        });
        body.appendChild(tbl);
        body.appendChild(el('p', {}, 'Vanilla HTML, CSS and JavaScript, no frameworks. The background colour follows the month and the time of day, the way the PS3 did.'));
        const credit = el('p', {}, 'Wave background: ');
        credit.appendChild(el('a', { href: 'https://github.com/linkev/PlayStation-3-XMB', target: '_blank', rel: 'noopener' }, 'PlayStation-3-XMB by linkev'));
        credit.appendChild(document.createTextNode(' (MIT). Icons and sound effects: '));
        credit.appendChild(el('a', { href: 'https://github.com/JMRDev0/XMB-PS3-Icons-Sounds-Pack', target: '_blank', rel: 'noopener' }, 'XMB PS3 Icons + Sounds Pack by JMRDev0'));
        credit.appendChild(document.createTextNode(' (MIT).'));
        body.appendChild(credit);
        if (MENU.repo) { const p = el('p'); p.appendChild(el('a', { href: MENU.repo, target: '_blank', rel: 'noopener' }, 'Source on GitHub')); body.appendChild(p); }
      } else if (kind === 'select') {
        const a = it.action, cur = state.settings[a.setting];
        setText(this.title, it.title);
        const ul = el('ul', { class: 'opts', role: 'listbox', 'aria-label': it.title });
        this.cursor = Math.max(0, a.options.findIndex((o) => o.value === cur));
        a.options.forEach((o, i) => {
          const li = el('li', { role: 'option', id: 'opt-' + i, 'aria-selected': o.value === cur ? 'true' : 'false' }, o.label);
          li.addEventListener('click', () => { this.cursor = i; this.applySelect(); });
          ul.appendChild(li);
        });
        body.appendChild(ul);
        this.paintCursor();
      }
    },
    moveCursor(d) {
      const n = clamp(this.cursor + d, 0, this.body.querySelectorAll('.opts li').length - 1);
      if (n === this.cursor) return;
      this.cursor = n; Audio.play('tick'); this.paintCursor();
    },
    paintCursor() {
      const opts = this.body.querySelectorAll('.opts li');
      opts.forEach((li, i) => li.classList.toggle('is-cursor', i === this.cursor));
      const cur = opts[this.cursor];
      if (cur) { cur.scrollIntoView({ block: 'nearest' }); const ul = this.body.querySelector('.opts'); if (ul) ul.setAttribute('aria-activedescendant', cur.id); }
    },
    applySelect() {
      const a = this.item.action, opt = a.options[this.cursor];
      if (opt) { state.settings[a.setting] = opt.value; saveState(); Settings.changed(a.setting); }
      Audio.play('confirm');
      this.close(true);
    }
  };

  const Settings = { changed(k) { if (k === 'bgMonth') Wave.retint(false); } };

  /* ------------------------------------------------------------------ Viewer */
  const Viewer = {
    el: null, img: null, cap: null, cnt: null, photos: [], idx: 0, chromeTimer: 0, handler: null,
    init() {
      this.el = $('viewer'); this.img = $('viewer-img'); this.cap = $('viewer-caption'); this.cnt = $('viewer-counter');
      $('viewer-close').addEventListener('click', (e) => { e.stopPropagation(); Input.dispatch('back'); });
      this.el.addEventListener('click', (e) => {
        if (e.target === this.img) this.toggleChrome();
        else if (e.target === this.el || e.target.classList.contains('viewer-chrome')) Input.dispatch('back');
      });
      this.handler = this.handle.bind(this);
    },
    open(it) {
      const col = currentColumn();
      this.photos = col.items.filter((x) => x.action && x.action.type === 'photo');
      this.idx = Math.max(0, this.photos.indexOf(it));
      Panels.hide();
      this.el.hidden = false; void this.el.offsetWidth; this.el.classList.add('is-open');
      this.load();
      state.modal = { type: 'viewer' };
      Input.push(this.handler); setInert(true);
      try { this.el.focus({ preventScroll: true }); } catch (e) { this.el.focus(); }
      this.showChrome();
    },
    load() {
      const p = this.photos[this.idx]; if (!p) return;
      this.img.src = p.action.src; this.img.alt = p.action.alt || p.title || '';
      setText(this.cap, p.title || ''); setText(this.cnt, `${this.idx + 1} / ${this.photos.length}`);
      [this.idx - 1, this.idx + 1].forEach((i) => { const q = this.photos[i]; if (q) { const im = new Image(); im.src = q.action.src; } });
    },
    step(d) {
      const n = clamp(this.idx + d, 0, this.photos.length - 1);
      if (n === this.idx) return;
      this.idx = n; Audio.play('tick'); this.load(); this.showChrome();
    },
    close() {
      Input.pop(this.handler); state.modal = null; setInert(false);
      this.el.classList.remove('is-open'); clearTimeout(this.chromeTimer);
      setTimeout(() => { this.el.hidden = true; }, 220);
      // leave the menu on the photo that was being viewed, like the PS3
      const col = currentColumn(), ri = col.items.indexOf(this.photos[this.idx]);
      if (ri >= 0) { state.rows[state.col] = ri; saveState(); }
      Audio.play('cancel');
      View.render({ focus: true });
    },
    showChrome() {
      this.el.classList.remove('chrome-hidden'); clearTimeout(this.chromeTimer);
      this.chromeTimer = setTimeout(() => this.el.classList.add('chrome-hidden'), 2000);
    },
    toggleChrome() {
      if (this.el.classList.contains('chrome-hidden')) this.showChrome();
      else { clearTimeout(this.chromeTimer); this.el.classList.add('chrome-hidden'); }
    },
    handle(action) {
      switch (action) {
        case 'left': this.step(-1); return true;
        case 'right': this.step(1); return true;
        case 'confirm': this.toggleChrome(); return true;
        case 'back': this.close(); return true;
        default: return true;
      }
    }
  };

  /* ------------------------------------------------------------------- Toast */
  const Toast = {
    el: null, queue: [], showing: false, timer: 0, pendingSound: null,
    init() { this.el = $('toast'); },
    show(o) { if (!this.el) return; this.queue.push(o); if (!this.showing) this.next(); },
    next() {
      const o = this.queue.shift();
      if (!o) { this.showing = false; return; }
      this.showing = true;
      setText($('toast-title'), o.title || ''); setText($('toast-body'), o.body || '');
      const ico = $('toast-icon'); if (ico) ico.src = iconSrc(o.icon || 'i-trophy');
      this.el.hidden = false; void this.el.offsetWidth; this.el.classList.add('is-in');
      if (o.sound) { if (Audio.ctx) Audio.play(o.sound); else this.pendingSound = o.sound; }
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.out(), o.stay || 4000);
    },
    out() {
      this.pendingSound = null;
      this.el.classList.remove('is-in');
      clearTimeout(this.timer);
      this.timer = setTimeout(() => { this.el.hidden = true; this.next(); }, 400);
    },
    extend(ms) { if (!this.showing) return; clearTimeout(this.timer); this.timer = setTimeout(() => this.out(), ms); },
    // The welcome chime can't play before a gesture; play it at the first gesture if the toast is still up.
    onAudioUnlocked() {
      if (this.pendingSound && this.showing) {
        const s = this.pendingSound; this.pendingSound = null;
        setTimeout(() => Audio.play(s), 60);
        this.extend(2000);
      }
    }
  };

  /* ------------------------------------------------------------------- Input */
  const Input = {
    stack: [],
    push(h) { this.stack.push(h); },
    pop(h) { const i = this.stack.lastIndexOf(h); if (i >= 0) this.stack.splice(i, 1); },
    dispatch(action, meta) {
      for (let i = this.stack.length - 1; i >= 0; i--) if (this.stack[i](action, meta || {})) return true;
      return false;
    }
  };

  function menuHandler(action, meta) {
    switch (action) {
      case 'left': return move(-1, 0);
      case 'right': return move(1, 0);
      case 'up': return move(0, -1);
      case 'down': return move(0, 1);
      case 'confirm': activate(currentItem()); return true;
      case 'back': return true;
      case 'jump': {
        const col = clamp(meta.col | 0, 0, MENU.columns.length - 1);
        const row = meta.row == null ? state.rows[col] : clamp(meta.row | 0, 0, MENU.columns[col].items.length - 1);
        if (col === state.col && row === state.rows[col]) { if (meta.row != null) activate(currentItem()); return true; }
        state.col = col; state.rows[col] = row;
        Audio.play('tick'); saveState(); View.render({ focus: true });
        return true;
      }
      default: return false;
    }
  }
  function move(dc, dr) {
    if (dc) {
      const nc = clamp(state.col + dc, 0, MENU.columns.length - 1);
      if (nc === state.col) return true;                    // edge: silent, like the PS3
      state.col = nc;
    } else {
      const items = currentColumn().items;
      const nr = clamp(state.rows[state.col] + dr, 0, items.length - 1);
      if (nr === state.rows[state.col]) return true;
      state.rows[state.col] = nr;
    }
    Audio.play('tick'); saveState(); View.render({ focus: !!dc });
    return true;
  }
  function activate(it) {
    if (!it || !it.action) return;
    const a = it.action;
    switch (a.type) {
      case 'link':
        Audio.play('confirm');
        if (a.newTab) window.open(a.href, '_blank', 'noopener');
        else setTimeout(() => { window.location.href = a.href; }, 120);
        break;
      case 'panel': Audio.play('confirm'); Panels.open(it, a.panel || 'info', true); break;
      case 'photo': Audio.play('confirm'); Viewer.open(it); break;
      case 'toggle':
        state.settings[a.setting] = !state.settings[a.setting];
        saveState(); Audio.play('confirm'); Settings.changed(a.setting); View.render();
        break;
      case 'select': Audio.play('confirm'); Panels.openSelect(it); break;
      default: break;
    }
  }

  /* ---------------------------------------------------------------- Keyboard */
  const Keyboard = {
    lastRepeat: 0,
    MAP: { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down',
           Enter: 'confirm', ' ': 'confirm', x: 'confirm', X: 'confirm',
           Escape: 'back', Backspace: 'back', o: 'back', O: 'back' },
    init() {
      window.addEventListener('keydown', (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        const t = e.target;
        if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
        document.body.classList.add('kb');
        if (e.key === 'Tab') { this.trapTab(e); return; }
        const action = this.MAP[e.key];
        if (!action) return;
        // let real buttons/links inside dialogs handle their own Enter/Space
        if (action === 'confirm' && t && (t.tagName === 'BUTTON' || t.tagName === 'A') && state.modal) return;
        e.preventDefault();
        Audio.unlock();
        if (e.repeat) { const now = performance.now(); if (now - this.lastRepeat < 90) return; this.lastRepeat = now; }
        Input.dispatch(action);
      });
    },
    trapTab(e) {
      if (!state.modal) return;
      const dlg = state.modal.type === 'viewer' ? Viewer.el : Panels.el;
      const f = dlg.querySelectorAll('button:not([hidden]), a[href], [tabindex]:not([tabindex="-1"])');
      const visible = Array.prototype.filter.call(f, (n) => n.offsetParent !== null);
      if (!visible.length) { e.preventDefault(); dlg.focus(); return; }
      const first = visible[0], last = visible[visible.length - 1], cur = document.activeElement;
      if (e.shiftKey && (cur === first || cur === dlg)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (cur === last || !dlg.contains(cur))) { e.preventDefault(); first.focus(); }
    }
  };

  /* ----------------------------------------------------------------- Pointer */
  const Pointer = {
    init() {
      stage.addEventListener('pointerdown', () => Audio.unlock());
      stage.addEventListener('click', (e) => {
        const catBtn = closest(e, '.cat button');
        if (catBtn) { Audio.unlock(); Input.dispatch('jump', { col: View.tabs.indexOf(catBtn) }); return; }
        const item = closest(e, '.item');
        if (!item) return;
        if (item.tagName === 'A' && (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey)) return;   // native open-in-new-tab
        e.preventDefault(); Audio.unlock();
        Input.dispatch('jump', { col: +item.dataset.col, row: +item.dataset.row });
      });
      // modal backdrop
      document.addEventListener('click', (e) => {
        if (!state.modal || state.modal.type === 'viewer') return;
        if (!closest(e, '#panel')) Input.dispatch('back');
      });
      // wheel → steps (the panel body keeps native scrolling)
      let accX = 0, accY = 0, idle = 0, lastStep = 0;
      window.addEventListener('wheel', (e) => {
        if (state.modal) { if (state.modal.type === 'viewer') e.preventDefault(); return; }
        e.preventDefault();
        const m = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1;
        accX += e.deltaX * m; accY += e.deltaY * m;
        clearTimeout(idle); idle = setTimeout(() => { accX = accY = 0; }, 200);
        const now = performance.now();
        if (now - lastStep < 120) return;
        if (Math.abs(accY) >= 60) { Audio.unlock(); Input.dispatch(accY > 0 ? 'down' : 'up'); accY = 0; lastStep = now; }
        else if (Math.abs(accX) >= 60) { Audio.unlock(); Input.dispatch(accX > 0 ? 'right' : 'left'); accX = 0; lastStep = now; }
      }, { passive: false });
      // swipe (touch / pen)
      let start = null;
      document.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse' || !e.isPrimary) return;
        Audio.unlock();
        start = closest(e, '.panel-body') ? null : { x: e.clientX, y: e.clientY };
      });
      document.addEventListener('pointerup', (e) => {
        if (!start) return;
        const dx = e.clientX - start.x, dy = e.clientY - start.y; start = null;
        const ax = Math.abs(dx), ay = Math.abs(dy);
        if (Math.max(ax, ay) < 40) return;
        let action, dist;
        if (ax >= ay * 1.5) { action = dx < 0 ? 'right' : 'left'; dist = ax; }
        else if (ay >= ax * 1.5) { action = dy < 0 ? 'down' : 'up'; dist = ay; }
        else return;
        const steps = clamp(Math.round(dist / 80), 1, 3);
        for (let i = 0; i < steps; i++) setTimeout(() => Input.dispatch(action), i * 60);
      });
      document.addEventListener('pointercancel', () => { start = null; });
    }
  };

  /* ----------------------------------------------------------------- Gamepad */
  const Gamepad = {
    raf: 0, prev: {}, held: {},
    init() {
      if (!navigator.getGamepads) return;
      window.addEventListener('gamepadconnected', (e) => {
        state.gamepad = e.gamepad.id;
        Toast.show({ title: 'Controller connected', body: e.gamepad.id.replace(/\s*\(.*$/, '') || 'Gamepad', sound: 'notice', icon: 'i-gamepad', stay: 3000 });
        this.start();
      });
      window.addEventListener('gamepaddisconnected', () => { state.gamepad = null; this.stop(); });
    },
    start() { if (!this.raf) this.raf = requestAnimationFrame((t) => this.poll(t)); },
    stop() { if (this.raf) cancelAnimationFrame(this.raf); this.raf = 0; this.prev = {}; },
    poll(now) {
      this.raf = requestAnimationFrame((t) => this.poll(t));
      let pads; try { pads = navigator.getGamepads(); } catch (e) { return; }
      let pad = null;
      for (let i = 0; pads && i < pads.length; i++) if (pads[i]) { pad = pads[i]; break; }
      if (!pad) return;
      const b = (i) => !!(pad.buttons[i] && (pad.buttons[i].pressed || pad.buttons[i].value > 0.5));
      const dz = 0.5, ax = pad.axes[0] || 0, ay = pad.axes[1] || 0;
      const dirs = { up: b(12) || ay < -dz, down: b(13) || ay > dz, left: b(14) || ax < -dz, right: b(15) || ax > dz };
      const btns = { confirm: b(0), back: b(1) };
      for (const k in btns) { if (btns[k] && !this.prev[k]) { Audio.unlock(); Input.dispatch(k); } this.prev[k] = btns[k]; }
      for (const k in dirs) {
        if (dirs[k]) {
          if (!this.prev[k]) { Input.dispatch(k); this.held[k] = now + 400; }
          else if (now >= this.held[k]) { Input.dispatch(k); this.held[k] = now + 120; }
        }
        this.prev[k] = dirs[k];
      }
    }
  };

  /* -------------------------------------------------------------------- boot */
  function boot() {
    loadState();
    Audio.prefetch();
    Layout.read();
    View.build();
    Panels.init(); Viewer.init(); Toast.init();
    Input.push(menuHandler);
    View.render({ focus: true });
    requestAnimationFrame(() => requestAnimationFrame(() => stage.classList.remove('no-anim')));
    Keyboard.init(); Pointer.init(); Gamepad.init();
    Wave.init(); Clock.init(); Status.init();
    window.addEventListener('resize', debounce(() => { Layout.read(); View.render(); }, 100));
    window.addEventListener('pageshow', (e) => { if (e.persisted) { Clock.tick(); Wave.start(); if (state.gamepad) Gamepad.start(); } });
    if (!Store.sget('xmb.welcomed')) {
      Store.sset('xmb.welcomed', '1');
      setTimeout(() => Toast.show({ title: 'Trophy unlocked', body: 'Welcome to darrensweeney.net', sound: 'trophy' }), 1200);
    }
    window.XMB = { state, wave: Wave, render: () => View.render(), dispatch: (a, m) => Input.dispatch(a, m) };   // handy for debugging
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
