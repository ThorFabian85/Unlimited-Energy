// The dual torus from the book cover, in 3D.
// Nested loops r = L sin²θ turn around a vertical axis and all pass through the neck at the centre.
// Matter leaves the neck at the top, flows around the outside, and returns into the neck from below:
// fresh (cream and gold) on the way out, worn (violet) on the way back.
// Drag to turn it, tap the neck to send a pulse, arrow keys and Enter work too.
(() => {
  const canvas = document.getElementById('torus');
  if (!canvas || !canvas.getContext) return;
  const ctx = canvas.getContext('2d');
  const hint = document.querySelector('.torus-hint');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const STOPS = [[0, [255, 237, 189]], [0.28, [255, 179, 77]], [0.55, [250, 92, 107]], [0.8, [204, 77, 204]], [1, [115, 107, 255]]];
  const colour = (t) => {
    t = Math.max(0, Math.min(1, t));
    for (let i = 1; i < STOPS.length; i++) {
      const [t1, c1] = STOPS[i];
      if (t <= t1) {
        const [t0, c0] = STOPS[i - 1];
        const u = (t - t0) / (t1 - t0);
        return c0.map((v, k) => Math.round(v + (c1[k] - v) * u));
      }
    }
    return STOPS[STOPS.length - 1][1];
  };

  const D = 4.2;            // camera distance, in torus radii
  const Y_MAX = 0.3849;     // highest point of a loop of size 1 (2 / (3 sqrt 3))
  let W = 0, H = 0, dpr = 1, S = 1, CX = 0, CY = 0, small = false;
  let loops = [], parts = [], stars = [], sprites = [], buf = new Float32Array(0);
  let yaw = 0.5, yawVel = 0, pitch = 0.2, look = { x: 0, y: 0 }, lookNow = { x: 0, y: 0 };
  let dragging = false, drag = null, onNeck = false, glowBoost = 0, used = false;
  let pulses = [];
  let visible = true, running = false, last = 0, clock = 0, needDraw = true;
  let lite = false, perfN = 0, perfSum = 0;   // lighter drawing on slow devices

  function lerpL(t) { return 0.16 + 0.84 * Math.pow(t, 1.12); }

  function build() {
    small = W / dpr < 640;
    const N = small ? 9 : 12, K = small ? 10 : 14, M = small ? 60 : 80, P = small ? 200 : 380;
    loops = [];
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1), L = lerpL(t), rgb = colour(t * 0.92 + 0.04);
      for (let k = 0; k < K; k++) {
        const phi = (k + (i % 2) * 0.5) / K * Math.PI * 2;
        const pts = new Float32Array(M * 3);
        for (let j = 0; j < M; j++) {
          const th = 0.015 + (Math.PI - 0.03) * (j / (M - 1));
          const r = L * Math.sin(th) ** 2, x = r * Math.sin(th);
          pts[j * 3] = x * Math.cos(phi);
          pts[j * 3 + 1] = r * Math.cos(th);
          pts[j * 3 + 2] = x * Math.sin(phi);
        }
        loops.push({ L, t, phi, pts, rgb, inner: 1 - t });
      }
    }
    buf = new Float32Array(M * 3);
    parts = Array.from({ length: P }, () => spawn(true));
    stars = Array.from({ length: small ? 50 : 110 }, () => ({
      x: Math.random(), y: Math.random(), r: Math.random() * 1.1 + 0.3, a: Math.random() * 0.5 + 0.15,
      w: Math.random() * 1.5 + 0.4, p: Math.random() * 6.3,
    }));
    sprites = [];
    for (let i = 0; i < 8; i++) {
      const c = document.createElement('canvas');
      c.width = c.height = 48;
      const g = c.getContext('2d'), [r, gg, b] = colour(i / 7);
      const grad = g.createRadialGradient(24, 24, 0, 24, 24, 24);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(0.18, `rgba(${r},${gg},${b},0.95)`);
      grad.addColorStop(0.5, `rgba(${r},${gg},${b},0.25)`);
      grad.addColorStop(1, `rgba(${r},${gg},${b},0)`);
      g.fillStyle = grad;
      g.fillRect(0, 0, 48, 48);
      sprites.push(c);
    }
  }

  function spawn(anywhere) {
    const t = Math.pow(Math.random(), 0.85);
    return { t, L: lerpL(t), phi: Math.random() * Math.PI * 2, th: anywhere ? Math.random() * Math.PI : 0.02,
      v: 0.3 + Math.random() * 0.35, sx: NaN, sy: NaN };
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (w === W && h === H) return;
    const wasSmall = small;
    W = canvas.width = w;
    H = canvas.height = h;
    if (!loops.length || wasSmall !== (W / dpr < 640)) build();
    needDraw = true;
  }

  // ---------------------------------------------------------------- drawing
  let cyw, syw, cpt, spt;
  function project(x, y, z, out, i) {
    const x1 = x * cyw + z * syw, z1 = -x * syw + z * cyw;
    const y2 = y * cpt - z1 * spt, z2 = y * spt + z1 * cpt;
    const f = D / (D + z2);
    out[i] = CX + x1 * S * f;
    out[i + 1] = CY - y2 * S * f;
    out[i + 2] = z2;
  }

  function draw(now) {
    const p = pitch + lookNow.y, a = yaw + lookNow.x;
    cyw = Math.cos(a); syw = Math.sin(a); cpt = Math.cos(p); spt = Math.sin(p);
    CX = W / 2; CY = H / 2;
    S = Math.min(W * 0.44, (H * 0.46) / (0.42 + 0.95 * Math.abs(Math.sin(p))));

    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, W, H);
    for (const s of stars) {
      const tw = reduce ? 1 : 0.65 + 0.35 * Math.sin(now * 0.001 * s.w + s.p);
      ctx.fillStyle = `rgba(220,225,255,${(s.a * tw).toFixed(3)})`;
      ctx.fillRect(s.x * W, s.y * H, s.r * dpr, s.r * dpr);
    }

    ctx.globalCompositeOperation = 'lighter';
    ctx.lineJoin = 'round';
    // the loops: a wide faint pass for glow and a thin bright pass, dimmer at the back
    for (const lp of loops) {
      const zf = -Math.sin(lp.phi - a) * cpt;         // >0 towards the viewer
      const depth = Math.max(0.22, Math.min(1, 0.62 + 0.38 * zf));
      const n = lp.pts.length / 3;
      for (let j = 0; j < n; j++) project(lp.pts[j * 3], lp.pts[j * 3 + 1], lp.pts[j * 3 + 2], buf, j * 3);
      const [r, g, b] = lp.rgb;
      ctx.beginPath();
      ctx.moveTo(buf[0], buf[1]);
      for (let j = 1; j < n; j++) ctx.lineTo(buf[j * 3], buf[j * 3 + 1]);
      if (!lite) {
        ctx.strokeStyle = `rgba(${r},${g},${b},${(0.085 * depth).toFixed(3)})`;
        ctx.lineWidth = 4.2 * dpr;
        ctx.stroke();
      }
      ctx.strokeStyle = `rgba(${r},${g},${b},${((0.34 + 0.22 * lp.inner) * depth).toFixed(3)})`;
      ctx.lineWidth = 1.05 * dpr;
      ctx.stroke();
    }

    // fountain jet along the axis
    const jet = new Float32Array(6);
    project(0, Y_MAX * 0.9, 0, jet, 0);
    project(0, -Y_MAX * 0.9, 0, jet, 3);
    const jg = ctx.createLinearGradient(jet[0], jet[1], jet[3], jet[4]);
    jg.addColorStop(0, 'rgba(255,237,189,0)');
    jg.addColorStop(0.5, 'rgba(255,245,225,0.55)');
    jg.addColorStop(1, 'rgba(115,107,255,0)');
    ctx.strokeStyle = jg;
    ctx.lineWidth = 2 * dpr;
    ctx.beginPath(); ctx.moveTo(jet[0], jet[1]); ctx.lineTo(jet[3], jet[4]); ctx.stroke();

    // pulses: rings that spread out from the neck in the equator
    const ring = new Float32Array(3);
    pulses = pulses.filter((pu) => now - pu.t0 < 1700);
    for (const pu of pulses) {
      for (const [lag, bright] of [[0, 0.9], [220, 0.45]]) {
        const u = Math.max(0, (now - pu.t0 - lag) / 1450);
        if (u <= 0 || u >= 1) continue;
        const rad = 0.05 + 1.1 * (1 - Math.pow(1 - u, 2)), alpha = Math.pow(1 - u, 1.4) * bright;
        ctx.beginPath();
        for (let k = 0; k <= 90; k++) {
          const ph = (k / 90) * Math.PI * 2;
          project(Math.cos(ph) * rad, 0, Math.sin(ph) * rad, ring, 0);
          if (k) ctx.lineTo(ring[0], ring[1]); else ctx.moveTo(ring[0], ring[1]);
        }
        ctx.strokeStyle = `rgba(255,223,154,${(0.25 * alpha).toFixed(3)})`;
        ctx.lineWidth = (5 + 9 * (1 - u)) * dpr;
        ctx.stroke();
        ctx.strokeStyle = `rgba(255,245,220,${(0.85 * alpha).toFixed(3)})`;
        ctx.lineWidth = (1.4 + 2.2 * (1 - u)) * dpr;
        ctx.stroke();
      }
    }

    // particles, with a short trail
    const pos = new Float32Array(3);
    ctx.lineCap = 'round';
    for (const pa of parts) {
      const r = pa.L * Math.sin(pa.th) ** 2, x = r * Math.sin(pa.th), y = r * Math.cos(pa.th);
      project(x * Math.cos(pa.phi), y, x * Math.sin(pa.phi), pos, 0);
      const depth = Math.max(0.25, Math.min(1, 0.65 - 0.35 * pos[2]));
      const ny = y / (Y_MAX * pa.L);
      const ci = Math.max(0, Math.min(7, Math.round((0.5 - 0.5 * ny) * 7)));
      const [cr, cg, cb] = colour(ci / 7);
      if (!Number.isNaN(pa.sx)) {
        const dx = pos[0] - pa.sx, dy = pos[1] - pa.sy;
        if (dx * dx + dy * dy < (40 * dpr) ** 2) {
          ctx.strokeStyle = `rgba(${cr},${cg},${cb},${(0.35 * depth).toFixed(3)})`;
          ctx.lineWidth = 1.6 * dpr;
          ctx.beginPath(); ctx.moveTo(pa.sx, pa.sy); ctx.lineTo(pos[0], pos[1]); ctx.stroke();
        }
      }
      pa.sx = pos[0]; pa.sy = pos[1];
      const size = (9 + 7 * (1 - pa.t)) * dpr * (D / (D + pos[2])) * 0.55;
      ctx.globalAlpha = 0.85 * depth;
      ctx.drawImage(sprites[ci], pos[0] - size / 2, pos[1] - size / 2, size, size);
      ctx.globalAlpha = 1;
    }

    // the neck: a white-hot centre that breathes, brighter when touched
    const pulseGlow = pulses.reduce((m, pu) => Math.max(m, 1 - (now - pu.t0) / 900), 0);
    const R = S * 0.13 * (1 + 0.07 * Math.sin(now * 0.0022)) * (1 + 0.35 * glowBoost + 0.9 * Math.max(0, pulseGlow));
    const ng = ctx.createRadialGradient(CX, CY, 0, CX, CY, R);
    ng.addColorStop(0, 'rgba(255,255,255,0.95)');
    ng.addColorStop(0.22, 'rgba(255,240,205,0.6)');
    ng.addColorStop(0.55, 'rgba(250,120,110,0.14)');
    ng.addColorStop(1, 'rgba(115,107,255,0)');
    ctx.fillStyle = ng;
    ctx.beginPath(); ctx.arc(CX, CY, R, 0, Math.PI * 2); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }

  // ---------------------------------------------------------------- motion
  function step(dt, now) {
    if (!dragging) {
      yaw += yawVel * dt + (reduce ? 0 : 0.11 * dt);
      yawVel *= Math.exp(-dt * 2.2);
    }
    lookNow.x += (look.x - lookNow.x) * Math.min(1, dt * 3);
    lookNow.y += (look.y - lookNow.y) * Math.min(1, dt * 3);
    glowBoost += ((onNeck ? 1 : 0) - glowBoost) * Math.min(1, dt * 6);
    if (reduce) return;
    const boost = 1 + pulses.reduce((m, pu) => Math.max(m, 2.6 * Math.pow(Math.max(0, 1 - (now - pu.t0) / 1400), 2)), 0);
    for (let i = 0; i < parts.length; i++) {
      const pa = parts[i];
      pa.th += dt * pa.v * boost * (0.5 + 1.6 * (1 - Math.sin(pa.th))) / (0.55 + 0.75 * pa.L);
      if (pa.th >= Math.PI - 0.02) parts[i] = spawn(false);   // back into the neck, out again on a new loop
    }
  }

  function frame(now) {
    running = false;
    if (!visible || document.hidden) return;
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
    last = now;
    clock = now;
    if (!lite && !reduce && ++perfN > 30 && perfN <= 120) {
      perfSum += dt;
      if (perfN === 120 && perfSum / 90 > 0.034) { lite = true; parts.length = Math.floor(parts.length * 0.55); }
    }
    step(dt, now);
    if (!reduce || needDraw || dragging || pulses.length) { draw(now); needDraw = false; }
    if (!reduce || dragging || pulses.length || Math.abs(lookNow.x - look.x) + Math.abs(lookNow.y - look.y) > 0.001 || Math.abs(yawVel) > 0.001) request();
  }
  function request() {
    if (running) return;
    running = true;
    requestAnimationFrame(frame);
  }

  // ---------------------------------------------------------------- input
  const markUsed = () => { if (!used) { used = true; if (hint) hint.classList.add('used'); } };
  const neckHit = (e) => {
    const r = canvas.getBoundingClientRect();
    const x = (e.clientX - r.left) * dpr, y = (e.clientY - r.top) * dpr;
    return Math.hypot(x - CX, y - CY) < Math.max(S * 0.2, 26 * dpr);
  };
  const pulse = () => {
    pulses.push({ t0: clock || performance.now() });
    if (!reduce) for (let i = 0; i < parts.length; i += 5) parts[i] = spawn(false);
    needDraw = true;
    request();
  };

  canvas.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0, lx: e.clientX, ly: e.clientY, lt: performance.now() };
    dragging = true;
    canvas.classList.add('dragging');
    canvas.setPointerCapture(e.pointerId);
    request();
  });
  canvas.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    if (dragging && drag) {
      const dx = e.clientX - drag.lx, dy = e.clientY - drag.ly, t = performance.now();
      drag.moved += Math.abs(dx) + Math.abs(dy);
      yaw += dx * 0.0075;
      pitch = Math.max(-0.75, Math.min(1.05, pitch + dy * 0.005));
      yawVel = (dx * 0.0075) / Math.max(0.008, (t - drag.lt) / 1000);
      yawVel = Math.max(-4, Math.min(4, yawVel));
      drag.lx = e.clientX; drag.ly = e.clientY; drag.lt = t;
      if (drag.moved > 8) markUsed();
      needDraw = true;
    } else if (e.pointerType === 'mouse') {
      look.x = ((e.clientX - r.left) / r.width - 0.5) * 0.5;
      look.y = ((e.clientY - r.top) / r.height - 0.5) * 0.3;
      onNeck = neckHit(e);
      canvas.classList.toggle('on-neck', onNeck);
    }
    request();
  });
  const end = (e) => {
    if (!dragging) return;
    dragging = false;
    canvas.classList.remove('dragging');
    if (drag && drag.moved < 8 && performance.now() - drag.t < 450 && e.type === 'pointerup') { markUsed(); pulse(); }
    else if (drag && performance.now() - drag.lt > 90) yawVel = 0;
    drag = null;
    request();
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('pointerleave', () => { look.x = 0; look.y = 0; onNeck = false; canvas.classList.remove('on-neck'); request(); });
  canvas.addEventListener('keydown', (e) => {
    const k = e.key;
    if (k === 'ArrowLeft') yaw -= 0.18;
    else if (k === 'ArrowRight') yaw += 0.18;
    else if (k === 'ArrowUp') pitch = Math.max(-0.75, pitch - 0.12);
    else if (k === 'ArrowDown') pitch = Math.min(1.05, pitch + 0.12);
    else if (k === 'Enter' || k === ' ') pulse();
    else return;
    e.preventDefault();
    markUsed();
    needDraw = true;
    request();
  });

  if ('IntersectionObserver' in window) {
    new IntersectionObserver((entries) => {
      visible = entries[0].isIntersecting;
      if (visible) { last = 0; request(); }
    }).observe(canvas);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { last = 0; request(); } });
  if ('ResizeObserver' in window) new ResizeObserver(() => { resize(); request(); }).observe(canvas);
  else addEventListener('resize', () => { resize(); request(); });

  resize();
  needDraw = true;
  request();
})();
