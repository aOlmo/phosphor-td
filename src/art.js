// Drawings of towers, enemies, maps and the boss.
// Glow is slow to draw, so everything that glows is drawn once into its own small canvas.
const GROUND = '#04080a', INK = '#eafff4', MUTED = '#a9bfba', FAINT = '#93aaa5', OFF = '#7f9691', EDGE = '#35504b', PANEL = '#0a1112';
const GREEN = '#5dff9b', GOLD = '#ffd84d', RED = '#ff6a55', WHITE = '#ffffff';
const HUE = { G: GREEN, R: RED, B: '#52c4ff', V: '#d08bff', Y: GOLD };
const TAU = Math.PI * 2, Q = Math.PI / 4;
const fades = new Map();
/** A colour such as #5dff9b at opacity a. */
const alpha = (c, a) => {
  const k = c + Math.round(Math.max(0, Math.min(1, a)) * 255);
  if (!fades.has(k)) fades.set(k, c + Math.round(Math.max(0, Math.min(1, a)) * 255).toString(16).padStart(2, '0'));
  return fades.get(k);
};

/** Collects outlines. Dim ones are the fainter inner detail; face is the opacity of a lit side. */
class Pen {
  shapes = []; dim = false;
  add(path, filled = !this.dim, face = 0) { this.shapes.push({ path, filled, dim: this.dim, face }); return this; }
  pts(p, filled, face) { const d = new Path2D(); p.forEach((v, i) => i ? d.lineTo(v[0], v[1]) : d.moveTo(v[0], v[1])); d.closePath(); return this.add(d, filled, face); }
  poly(n, r, rot = 0, dx = 0) { return this.pts(ring(n, r, rot).map(p => [p[0] + dx, p[1]])); }
  circle(x, y, r) { const d = new Path2D(); d.arc(x, y, r, 0, TAU); return this.add(d); }
  arc(r, a, b) { const d = new Path2D(); d.arc(0, 0, r, a * TAU / 360, b * TAU / 360); return this.add(d, false); }
  /** An SVG path, turned by some radians. */
  d(s, filled = false, turn = 0) { const p = new Path2D(); p.addPath(new Path2D(s), new DOMMatrix().rotate(turn * 360 / TAU)); return this.add(p, filled); }
  detail(f) { this.dim = true; f(this); this.dim = false; return this; }
}
const ring = (n, r, rot) => Array.from({ length: n }, (_, i) => [r * Math.cos(rot + i * TAU / n), r * Math.sin(rot + i * TAU / n)]);
const six = f => { for (let i = 0; i < 6; i++) f(i * TAU / 6); };

/** The towers, drawn facing right within a radius of about 14 units. */
const TOWER_ART = {
  NEEDLE: p => p.pts([[-9, -4], [-3, -6.5], [4, -3.5], [4, 3.5], [-3, 6.5], [-9, 4]]).d('M4 -1.3H15V1.3H4Z', true).circle(-2.5, 0, 2.6)
    .detail(q => q.d('M7 -3.4V3.4M9.4 -2.7V2.7M-9 0H-5.1M-3 -6.5V-2.6M-3 6.5V2.6M4 0H15')),
  TWIN: p => p.poly(6, 9, 0, -1.5).d('M2 -5.6H15V-3H2ZM2 5.6H15V3H2Z', true).circle(-2.5, 0, 3)
    .detail(q => q.d('M6 -5.6V-3M9 -5.6V-3M6 5.6V3M9 5.6V3M-10 0H-5.5M.5 0H7.5M-6 -7.5L-4 -2.6M-6 7.5L-4 2.6M11 -3V3')),
  LANCE: p => p.pts([[-12, -9.5], [7, -2.4], [7, 2.4], [-12, 9.5], [-6.5, 0]]).circle(11, 0, 3.6).circle(11, 0, 1.2)
    .detail(q => q.d('M-6.5 0H7.4M-9.6 -5L7 -1.1M-9.6 5L7 1.1M-5 -6.8V6.8M-1 -5.3V5.3M3 -3.8V3.8')),
  ROCKET: p => p.d('M-10 -9H4L11 -5L4 -1H-10ZM-10 1H4L11 5L4 9H-10Z', true)
    .detail(q => q.d('M4 -9V-1M4 1V9M-7 -9V-1M-7 1V9M-7 -5H4M-7 5H4M4 -5H11M4 5H11M-10 -7H-13M-10 -3H-13M-10 3H-13M-10 7H-13')),
  MORTAR: p => p.circle(-3, 0, 9.5).d('M-3 -3.4H11V3.4H-3Z', true).d('M11 -4.6H14.5V4.6H11Z', true).circle(-3, 0, 3.4)
    .detail(q => { q.circle(-3, 0, 7).d('M3 -3.4V3.4M6 -3.4V3.4M-12.5 0H-6.4M-3 -9.5V-3.4M-3 9.5V3.4'); }),
  SWARM: p => { p.poly(6, 12.5); six(a => p.circle(7.3 * Math.cos(a), 7.3 * Math.sin(a), 2.5)); p.circle(0, 0, 2.5).detail(q => { q.poly(6, 10.9); six(a => q.circle(7.3 * Math.cos(a), 7.3 * Math.sin(a), .7).d('M2.5 0H4.8', false, a)); }); },
  COIL: p => p.circle(0, 0, 3).arc(10.8, 124, 236).arc(10.8, -56, 56).circle(0, -11, 1.7).circle(0, 11, 1.7)
    .detail(q => q.circle(0, 0, 5.4).arc(8, 124, 236).arc(8, -56, 56).d('M0 -3V-9.3M0 3V9.3M-10.8 0H-5.4M5.4 0H10.8')),
  CHAIN: p => p.poly(8, 12, Q / 2).d('M2.5 -7.5L-4.5 1H-.4L-2.5 7.5L4.5 -1H.4Z', true).detail(q => { q.poly(8, 9.6, Q / 2); for (let i = 0; i < 8; i++) q.d('M9.6 0H12', false, Q / 2 + i * Q); }),
  STASIS: p => { six(a => p.d('M3 0H13M8 0L11 -2.8M8 0L11 2.8', false, a)); p.poly(6, 3.2).detail(q => { q.poly(6, 7.4).circle(0, 0, 1); six(a => q.d('M5.2 0L7.2 -1.9M5.2 0L7.2 1.9', false, a)); }); },
  SPLITTER: p => p.poly(3, 11.5).d('M-15 0H-5.7M4.5 -4L13 -8.5M11.5 0H15M4.5 4L13 8.5').detail(q => q.poly(3, 7.4).d('M-5.7 0L4.5 -4M-5.7 0L11.5 0M-5.7 0L4.5 4')),
  ROTOR: p => {
    for (let i = 0; i < 3; i++) p.d('M2 -2C4 -10 11 -9.5 13.5 -2.6L3 1', true, i * TAU / 3);
    p.circle(0, 0, 3.2).detail(q => { q.circle(0, 0, 1.2); for (let i = 0; i < 3; i++) q.d('M3 -1.2C6 -6 9 -6 11 -3.2', false, i * TAU / 3); });
  },
  WELL: p => {
    p.circle(0, 0, 12.8);
    for (let i = 0; i < 3; i++) { const d = new Path2D(); d.ellipse(0, 0, 12.8, 4.6, i * TAU / 6, 0, TAU); p.add(d, false); }
    p.circle(0, 0, 2).detail(q => { for (let i = 0; i < 12; i++) q.arc(10.2, i * 30, i * 30 + 16); });
  },
  AMP: p => p.poly(4, 12.5).d('M-5 1L0 -4L5 1M-5 5L0 0L5 5').detail(q => q.poly(4, 10)),
  SCOPE: p => p.poly(4, 12.5).circle(0, 0, 4.2).detail(q => q.poly(4, 10).d('M0 -7.5V-2M0 7.5V2M-7.5 0H-2M7.5 0H2')),
};
const towerShapes = id => { const p = new Pen(); TOWER_ART[id](p); return p.shapes; };

/** Enemies are faceted solids seen from above. Every colour has its own outline. */
function enemyShapes(hue, r) {
  const p = new Pen(), next = (a, i) => a[(i + 1) % a.length];
  const line = (a, b) => { const d = new Path2D(); d.moveTo(...a); d.lineTo(...b); p.dim = true; p.add(d, false); p.dim = false; };
  const outline = (a, dim) => { p.dim = !!dim; p.pts(a, false); p.dim = false; };
  if (hue === 'G') {
    const a = ring(3, r, 0), z = [-r * .12, -r * .08];
    a.forEach((v, i) => { p.pts([v, next(a, i), z], false, [.42, .1, .24][i]); line(v, z); });
    outline(a);
  } else if (hue === 'B') {
    const a = ring(6, r, 0), q = ring(3, r * .56, TAU / 12);
    q.forEach((v, i) => {
      p.pts([v, a[i * 2], a[i * 2 + 1]], false, [.4, .14, .3][i]).pts([v, a[i * 2 + 1], next(q, i)], false, [.2, .34, .12][i]);
      line(v, a[i * 2]); line(v, a[i * 2 + 1]); line(v, a[(i * 2 + 2) % 6]);
    });
    outline(q, true); outline(a);
  } else {
    const red = hue === 'R', squash = v => [v[0] * 1.2, v[1] * .82];
    const a = red ? ring(4, r, Q) : ring(4, r, 0).map(squash), q = red ? ring(4, r * .52, Q).map(v => [v[0] + r * .08, v[1] - r * .1]) : ring(4, r * .38, 0).map(squash);
    a.forEach((v, i) => { p.pts([v, next(a, i), next(q, i), q[i]], false, (red ? [.12, .2, .42, .28] : [.16, .24, .42, .3])[i]); line(v, q[i]); });
    outline(q, true); outline(a);
  }
  return p.shapes;
}

/** Strokes only the blur of a path, by casting its shadow from far outside the canvas. */
function halo(c, path, color, width, blur, fill) {
  const m = c.getTransform(), k = Math.hypot(m.a, m.b), far = 20000;
  c.save();
  c.setTransform(m.a, m.b, m.c, m.d, m.e - far, m.f);
  c.shadowColor = color; c.shadowBlur = blur * 1.2 * k; c.shadowOffsetX = far; c.shadowOffsetY = 0;
  c.lineWidth = width;
  if (fill) { c.fillStyle = '#000'; c.fill(path); } else { c.strokeStyle = '#000'; c.stroke(path); }
  c.restore();
}

/** Draws outlines with their glow. Only for baking into sprites. */
function drawShapes(c, list, color, width, glow = 1) {
  c.lineJoin = c.lineCap = 'round';
  if (glow) for (const [blur, a] of [[5.5, .5], [1.6, .6]]) for (const s of list) if (!s.face && !s.dim) halo(c, s.path, alpha(color, a * glow), width * 1.9, blur);
  for (const s of list) {
    if (s.face) { c.fillStyle = alpha(color, s.face); c.fill(s.path); continue; }
    if (s.filled) { c.fillStyle = '#070d10'; c.fill(s.path); }
    if (!s.dim) { c.lineWidth = width; c.strokeStyle = color; c.stroke(s.path); }
  }
  c.lineWidth = width * .8; c.strokeStyle = alpha(color, .58);
  for (const s of list) if (s.dim) c.stroke(s.path);
}

const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.ceil(w)), height: Math.max(1, Math.ceil(h)) });
const lanePath = l => { const d = new Path2D(); l.track.p.forEach((v, i) => i ? d.lineTo(v[0], v[1]) : d.moveTo(v[0], v[1])); return d; };

/** Every picture that is drawn once and reused, for a screen with px pixels to a unit. */
class Sprites {
  constructor(px) { this.px = px; this.made = new Map(); }
  /** A square picture, half units from its centre to each edge. */
  get(key, half, draw, px = this.px) {
    let s = this.made.get(key);
    if (!s) {
      const b = canvas(half * 2 * px, half * 2 * px), c = b.getContext('2d');
      c.translate(b.width / 2, b.height / 2); c.scale(px, px);
      draw(c);
      this.made.set(key, s = { b, half });
    }
    return s;
  }
  tower(k) { return this.get('t' + k.id, 22, c => { c.scale(.86, .86); drawShapes(c, towerShapes(k.id), HUE[k.hue], 1); }); }
  icon(k) { return this.get('i' + k.id, 17, c => drawShapes(c, towerShapes(k.id), HUE[k.hue], .8, 0), this.px * 1.7); }
  foe(f, h, r) { return this.get('f' + f.id + h, r * 1.25 + 9, c => drawShapes(c, enemyShapes(h, r), HUE[h], .85)); }
  glyph(h) { return this.get('g' + h, 13, c => drawShapes(c, enemyShapes(h, 10), HUE[h], .8, 0), this.px * 1.5); }
  glow(h) {
    return this.get('l' + h, 32, c => {
      const g = c.createRadialGradient(0, 0, 0, 0, 0, 32);
      g.addColorStop(0, alpha(HUE[h], .75)); g.addColorStop(.35, alpha(HUE[h], .28)); g.addColorStop(1, alpha(HUE[h], 0));
      c.fillStyle = g; c.fillRect(-32, -32, 64, 64);
    }, this.px * .5);
  }
  /** The round tower base; lit segments show the level. */
  base(h, lvl) {
    return this.get('b' + h + lvl, 17, c => {
      c.beginPath(); c.arc(0, 0, 15, 0, TAU); c.fillStyle = GROUND; c.fill(); c.fillStyle = alpha(HUE[h], .08); c.fill();
      for (let i = 0; i < 10; i++) {
        const lit = i < lvl;
        c.lineWidth = lit ? 1.15 : .7; c.strokeStyle = lit ? INK : alpha(HUE[h], .32);
        c.beginPath(); c.arc(0, 0, 14.8, -TAU / 4 + (i + .11) * TAU / 10, -TAU / 4 + (i + .89) * TAU / 10); c.stroke();
      }
    });
  }
  board(l) {
    if (this.boardOf === l) return this.boardArt;
    const w = COLS * CELL, h = ROWS * CELL, b = canvas(w * this.px, h * this.px), c = b.getContext('2d'), path = lanePath(l);
    let seed = l.hp * 1000 + 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    c.scale(this.px, this.px);
    c.lineJoin = 'miter'; c.lineCap = 'square'; c.miterLimit = 8;
    halo(c, path, alpha(l.color, .22), 74, 22);
    c.lineWidth = .5; c.strokeStyle = alpha(l.color, .2); c.beginPath();
    for (let i = 0; i <= COLS; i++) { c.moveTo(i * CELL, 0); c.lineTo(i * CELL, h); }
    for (let j = 0; j <= ROWS; j++) { c.moveTo(0, j * CELL); c.lineTo(w, j * CELL); }
    c.stroke();
    c.lineWidth = .7; c.strokeStyle = alpha(l.color, .7); c.beginPath();
    for (let i = 0; i <= COLS; i++) for (let j = 0; j <= ROWS; j++) { const x = i * CELL, y = j * CELL; c.moveTo(x - 2, y); c.lineTo(x + 2, y); c.moveTo(x, y - 2); c.lineTo(x, y + 2); }
    c.stroke();
    for (let i = 0; i < 70; i++) { c.fillStyle = alpha(l.color, .3 + rnd() * .6); c.beginPath(); c.arc(rnd() * w, rnd() * h, .35 + rnd() * .5, 0, TAU); c.fill(); }
    halo(c, path, alpha(l.color, .55), 34, 5);
    for (const [width, color] of [[33, l.color], [31.3, '#060b0e'], [26, alpha(l.color, .4)], [25, '#060b0e']]) { c.lineWidth = width; c.strokeStyle = color; c.stroke(path); }
    c.lineWidth = .75; c.strokeStyle = alpha(l.color, .5);
    for (let d = 18; d < l.track.length - 16; d += 20) {
      const [x, y, a] = l.track.at(d);
      c.save(); c.translate(x, y); c.rotate(a); c.beginPath(); c.moveTo(-2, -3.5); c.lineTo(1.5, 0); c.lineTo(-2, 3.5); c.stroke(); c.restore();
    }
    if (l.core) {
      const [x, y] = l.track.p[l.track.p.length - 1];
      c.save(); c.translate(x, y);
      drawShapes(c, new Pen().poly(8, 15.5, Q / 2).poly(8, 12.5, Q / 2).poly(8, 6, Q / 2).shapes, INK, .9);
      c.fillStyle = WHITE; c.beginPath(); c.arc(0, 0, 2.4, 0, TAU); c.fill(); c.restore();
    }
    this.boardOf = l;
    return this.boardArt = b;
  }
  thumb(l, w, h) {
    const key = 'm' + l.id;
    if (!this.made.has(key)) {
      const b = canvas(w * this.px, h * this.px), c = b.getContext('2d'), k = Math.min(w / (COLS * CELL), (h - 6) / (ROWS * CELL)), path = lanePath(l);
      c.scale(this.px, this.px); c.translate((w - COLS * CELL * k) / 2, (h - ROWS * CELL * k) / 2); c.scale(k, k);
      c.lineWidth = .4 / k; c.strokeStyle = alpha(l.color, .16); c.beginPath();
      for (let i = -12; i <= COLS + 12; i++) { c.moveTo(i * CELL, -200); c.lineTo(i * CELL, 600); }
      for (let j = -5; j <= ROWS + 5; j++) { c.moveTo(-400, j * CELL); c.lineTo(1100, j * CELL); }
      c.stroke();
      c.lineJoin = 'miter'; c.miterLimit = 8;
      halo(c, path, alpha(l.color, .4), 48, 14);
      c.lineWidth = 30; c.strokeStyle = l.color; c.stroke(path);
      c.lineWidth = 30 - 1.7 / k; c.strokeStyle = '#060b0e'; c.stroke(path);
      c.lineWidth = .6 / k; c.strokeStyle = alpha(l.color, .7); c.setLineDash([5, 16]); c.stroke(path);
      this.made.set(key, b);
    }
    return this.made.get(key);
  }
}

/** The boss: a turning geodesic sphere, projected afresh every frame. */
const geodesic = (() => {
  const t = (1 + Math.sqrt(5)) / 2, unit = v => { const l = Math.hypot(...v); return v.map(a => a / l); };
  const V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(unit);
  const base = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  const mids = {}, mid = (a, b) => mids[Math.min(a, b) + '_' + Math.max(a, b)] ??= V.push(unit(V[a].map((q, i) => q + V[b][i]))) - 1;
  const faces = base.flatMap(([a, b, c]) => { const x = mid(a, b), y = mid(b, c), z = mid(c, a); return [[a, x, z], [b, y, x], [c, z, y], [x, y, z]]; });
  const edges = [...new Set(faces.flatMap(f => [[0, 1], [1, 2], [2, 0]].map(([i, j]) => Math.min(f[i], f[j]) + '_' + Math.max(f[i], f[j]))))].map(k => k.split('_').map(Number));
  return function draw(c, x, y, r, time, sprites, width = .8) {
    const color = HUE.V, ca = Math.cos(time * .7), sa = Math.sin(time * .7), tilt = .45 + .3 * Math.sin(time * .4), cb = Math.cos(tilt), sb = Math.sin(tilt);
    const o = V.map(([a, b, d]) => { const q = d * ca - a * sa; return [(a * ca + d * sa) * r, (b * cb - q * sb) * r, b * sb + q * cb]; });
    c.save(); c.translate(x, y); c.lineCap = c.lineJoin = 'round';
    c.globalCompositeOperation = 'lighter'; c.drawImage(sprites.glow('V').b, -r * 2.1, -r * 2.1, r * 4.2, r * 4.2); c.globalCompositeOperation = 'source-over';
    c.fillStyle = 'rgba(13,7,20,.7)'; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill();
    const trace = front => { c.beginPath(); for (const [i, j] of edges) if (o[i][2] + o[j][2] > 0 === front) { c.moveTo(o[i][0], o[i][1]); c.lineTo(o[j][0], o[j][1]); } c.stroke(); };
    c.lineWidth = width * .7; c.strokeStyle = alpha(color, .3); trace(false);
    for (const f of faces) {
      const [a, b, d] = f.map(i => o[i]), z = a[2] + b[2] + d[2];
      if (z <= 0) continue;
      const lit = (-(a[0] + b[0] + d[0]) * .5 - (a[1] + b[1] + d[1]) * .7) / (3 * r) + z * .13;
      c.fillStyle = alpha(color, .06 + Math.max(0, lit) * .42);
      c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.lineTo(d[0], d[1]); c.fill();
    }
    c.lineWidth = width * 3.4; c.strokeStyle = alpha(color, .22); trace(true);
    c.lineWidth = width; c.strokeStyle = color; trace(true);
    for (const [spin, a] of [[.35, 1], [-.22, .5]]) { c.strokeStyle = alpha(color, a); c.beginPath(); for (const [u, v] of ring(8, r * 1.2, time * spin)) c.lineTo(u, v); c.closePath(); c.stroke(); }
    c.strokeStyle = alpha(color, .6); c.lineWidth = width * .8; c.beginPath();
    for (let i = 0; i < 48; i++) { const a = i * TAU / 48 - time * .1, e = r * (i % 6 ? 1.34 : 1.42); c.moveTo(r * 1.3 * Math.cos(a), r * 1.3 * Math.sin(a)); c.lineTo(e * Math.cos(a), e * Math.sin(a)); }
    c.stroke();
    c.fillStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.arc(0, 0, r * .24, 0, TAU); c.fill();
    c.fillStyle = WHITE; c.beginPath(); c.arc(0, 0, r * .13, 0, TAU); c.fill();
    c.restore();
  };
})();
