// Every screen, input, effects and saving.
// Everything is laid out in units: a wide screen is at least 900 by 412 of them, an upright one stacks the panel under the map.
const view = document.getElementById('game');
let c = view.getContext('2d');
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('phosphor.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { v === null ? localStorage.removeItem('phosphor.' + k) : localStorage.setItem('phosphor.' + k, JSON.stringify(v)); } catch { this.memory[k] = v; } },
  memory: {},
};
const ui = {
  screen: 'title', before: 'title', game: null, paused: false, building: null, chosen: null, sure: false, ended: 0,
  speed: store.get('speed', 1), auto: store.get('auto', false), saved: store.get('save', null),
  reduced: store.get('reduced', matchMedia('(prefers-reduced-motion: reduce)').matches),
};
Sound.on = store.get('sound', true);
const records = store.get('records', {});
const record = l => records[l.id] ??= { stars: 0, best: 0 };
const totalStars = () => LEVELS.reduce((s, l) => s + record(l).stars, 0);

let u = 1, vw = 915, vh = 412, tall = false, dpr = 1, sprites, bx = 16, by = 52, titleArt = null;
let panel = { x: 703, y: 0, s: 1, h: 412 }; // where the side panel is drawn, its scale, and its own height
let clock = 0, lastT = 0, debt = 0, idle = 0, shake = 0, toast = '', toastT = 0, queued = false;
let sparks = [], rings = [], hits = [], at = { x: 0, y: 0, s: 1 };
let pressed = null, ghost = null, aiming = false, lift = 0, mouse = null;
const rand = (a = 1) => Math.random() * a;

// ---- layout and loop

function layout() {
  const r = view.getBoundingClientRect(), w = Math.max(1, r.width), h = Math.max(1, r.height);
  dpr = Math.min(2, window.devicePixelRatio || 1);
  view.width = Math.round(w * dpr); view.height = Math.round(h * dpr);
  const was = tall;
  tall = h > w * 1.08;
  const playing = ui.screen === 'game';
  u = tall ? (playing ? w / 688 : Math.min(w / 480, h / 830)) : Math.min(h / 412, w / 900);
  vw = w / u; vh = h / u;
  if (tall) {
    bx = (vw - COLS * CELL) / 2; by = 56;
    const top = by + ROWS * CELL + 14, room = vh - top, s = Math.min(room / 416, vw / 216);
    panel = { x: 0, y: top, s, h: room / s, left: (vw - 212 * s) / 2 };
  } else {
    bx = Math.max(8, (vw - 212 - COLS * CELL) / 2); by = 52 + (vh - 412) / 2;
    panel = { x: vw - 212, y: 0, s: 1, h: vh, left: vw - 212 };
  }
  const px = u * dpr;
  if (!sprites || Math.abs(sprites.px - px) > .001 || was !== tall) sprites = new Sprites(px);
  titleArt = null;
  redraw();
}
const redraw = () => { if (!queued) { queued = true; requestAnimationFrame(frame); } };
function frame(now) {
  queued = false;
  if (lastT) advance(Math.max(0, Math.min(.05, (now - lastT) / 1000)));
  lastT = now;
  render();
  const still = ui.reduced && ui.screen === 'title';
  if (!document.hidden && !still && (ui.screen === 'title' || ui.screen === 'game' && !ui.paused)) redraw(); else lastT = 0;
}
function show(s) {
  const resize = tall && (s === 'game') !== (ui.screen === 'game');
  ui.screen = s; ui.sure = false; lastT = 0; mouse = null;
  if (resize) layout();
  redraw();
}
function save() {
  const g = ui.game;
  if (!g) return;
  if (g.result === 'PLAYING') { if (g.wave > 0 || g.towers.length) store.set('save', ui.saved = g.save()); } else store.set('save', ui.saved = null);
}
function start(g, held = false) {
  Object.assign(ui, { game: g, paused: held, building: null, chosen: null, ended: 0 });
  ghost = null; aiming = false; debt = idle = toastT = shake = 0; sparks = []; rings = [];
  show('game');
}
/** One step back; false when there is nowhere left to go. */
function back() {
  const g = ui.game;
  if (ui.screen === 'title') return false;
  if (ui.screen === 'settings') show(ui.before);
  else if (ui.screen !== 'game') show('title');
  else if (g.result !== 'PLAYING') { save(); show('maps'); }
  else if (ui.building || ui.chosen) { ui.building = ui.chosen = ghost = null; redraw(); }
  else { ui.paused = !ui.paused; ui.sure = false; if (ui.paused) save(); redraw(); }
  return true;
}

function advance(dt) {
  clock += dt;
  const g = ui.game;
  if (ui.screen !== 'game' || !g || ui.paused) return;
  toastT -= dt; shake -= dt;
  for (const s of sparks) { s.age += dt; const k = dt * (1 - s.age / s.life); s.x += s.vx * k; s.y += s.vy * k; }
  sparks = sparks.filter(s => s.age < s.life);
  for (const r of rings) r.age += dt;
  rings = rings.filter(r => r.age < r.life);
  if (g.result !== 'PLAYING') { if (!ui.ended) finish(g); ui.ended += dt; return; }
  debt += dt * ui.speed;
  const fought = g.fighting;
  while (debt >= 1 / 60) { g.step(1 / 60); debt -= 1 / 60; }
  if (fought && !g.fighting) save();
  if (ui.auto && !g.fighting && g.wave > 0 && g.wave < LAST_WAVE) { idle += dt; if (idle > 2) send(g); } else idle = 0;
  for (const e of g.events) feel(e);
  g.events.length = 0;
}
function finish(g) {
  Sound.play(g.result === 'WON' ? 'win' : 'lose');
  ui.building = ui.chosen = ghost = null; aiming = false;
  const r = record(g.level);
  r.stars = Math.max(r.stars, g.stars); r.best = Math.max(r.best, g.wave);
  store.set('records', records); save();
}
function send(g) {
  idle = 0;
  if (!g.sendWave()) return;
  record(g.level).best = Math.max(record(g.level).best, g.wave);
  store.set('records', records);
  Sound.play(Waves.of(g.level, g.wave).foe === FOES.BOSS ? 'boss' : 'wave');
}

// ---- effects

function burst(x, y, color, n, v, len = 5) {
  if (ui.reduced) return;
  for (n = Math.min(n, 420 - sparks.length); n > 0; n--) { const a = rand(TAU), s = v * (.35 + rand()); sparks.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: .22 + rand(.35), color, len: len * (.4 + rand()), age: 0 }); }
}
const ripple = (x, y, from, to, life, color) => { if (rings.length < 60) rings.push({ x, y, from, to, life, color, age: 0 }); };
const say = s => { toast = s; toastT = 1.8; };
function feel({ type, x, y, hue, value }) {
  const k = HUE[hue];
  switch (type) {
    case 'HIT': burst(x, y, k, 2, 60, 4); break;
    case 'SHOT': Sound.play(hue === 'B' ? 'zap' : 'laser'); break;
    case 'LAUNCH': Sound.play('launch'); break;
    case 'BLAST': ripple(x, y, 4, value, .3, k); burst(x, y, GOLD, 7, 110); Sound.play('blast'); break;
    case 'KILL': burst(x, y, k, 12, 95, 7); ripple(x, y, 3, 16, .25, k); Sound.play('kill'); break;
    case 'BOSS_DOWN': burst(x, y, k, 90, 240, 14); burst(x, y, WHITE, 30, 170); for (let i = 1; i < 5; i++) ripple(x, y, 8, 45 * i, .4 + i * .12, k); shake = .4; say('+1 core'); Sound.play('boss'); break;
    case 'LEAK': shake = .25; ripple(x, y, 6, 40, .4, RED); Sound.play('leak'); break;
    case 'FREEZE': ripple(x, y, 10, value, .45, k); Sound.play('zap'); break;
    case 'PULL': for (let i = 0; i < 3; i++) ripple(x, y, value - i * 16, 12, .5, k); Sound.play('zap'); break;
    case 'INTEREST': say(`+$${value} interest`);
  }
}

// ---- drawing helpers

function text(s, x, y, size, color = INK, strong = false, align = 'left') {
  c.font = `${strong ? 600 : 400} ${size}px Oxanium, "Trebuchet MS", sans-serif`;
  c.fillStyle = color; c.textAlign = align;
  c.fillText(s, x, y);
  return c.measureText(s).width;
}
/** Wraps to width w; returns the baseline after the last line. */
function para(s, x, y, w, size, color = MUTED) {
  let line = '';
  c.font = `400 ${size}px Oxanium, "Trebuchet MS", sans-serif`;
  for (const word of s.split(' ')) {
    const next = line ? line + ' ' + word : word;
    if (line && c.measureText(next).width > w) { text(line, x, y, size, color); y += size * 1.3; line = word; } else line = next;
  }
  text(line, x, y, size, color);
  return y + size * 1.3;
}
function sprite(s, x, y, k = 1, turn = 0) {
  const h = s.half * k;
  if (!turn) return c.drawImage(s.b, x - h, y - h, h * 2, h * 2);
  c.save(); c.translate(x, y); c.rotate(turn); c.drawImage(s.b, -h, -h, h * 2, h * 2); c.restore();
}
function glow(hue, x, y, r, a) {
  if (ui.reduced) return;
  c.globalAlpha = Math.max(0, Math.min(1, a)); c.globalCompositeOperation = 'lighter';
  sprite(sprites.glow(hue), x, y, r / 32);
  c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
}
function box(l, t, r, b, fill, line, width = .8, round = 3) {
  c.beginPath();
  if (c.roundRect) c.roundRect(l, t, r - l, b - t, round); else c.rect(l, t, r - l, b - t);
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (line) { c.lineWidth = width; c.strokeStyle = line; c.stroke(); }
}
/** Declares a button while it is drawn. Returns 2 when pressed, 1 when the mouse is over it. */
function button(l, t, r, b, act, enabled = true, drag = null) {
  const h = { l: at.x + l * at.s, t: at.y + t * at.s, r: at.x + r * at.s, b: at.y + b * at.s, act, drag };
  if (!enabled) return 0;
  hits.push(h);
  if (pressed && Math.abs(pressed.l - h.l) < .5 && Math.abs(pressed.t - h.t) < .5) return 2;
  return mouse && !pressed && inside(h, mouse) ? 1 : 0;
}
const inside = (h, p) => p.x >= h.l && p.x <= h.r && p.y >= h.t && p.y <= h.b;
/** The bright, glowing kind of button. */
function primary(l, t, r, b, label, act, side = '', enabled = true, size = 17) {
  const s = button(l, t, r, b, act, enabled);
  if (enabled && !ui.reduced) for (let i = 3; i > 0; i--) box(l - i * 1.6, t - i * 1.6, r + i * 1.6, b + i * 1.6, null, alpha(GREEN, s ? .17 : .1), 2.4, 3 + i * 1.6);
  box(l, t, r, b, !enabled ? GROUND : s === 2 ? '#1b6b44' : s ? '#124029' : '#0c2e1d', enabled ? GREEN : EDGE, 1);
  const y = (t + b) / 2 + size * .35;
  text(label, l + 14, y, size, enabled ? INK : OFF, true);
  if (side) text(side, r - 14, y, 13, enabled ? INK : OFF, true, 'right');
}
function plain(l, t, r, b, label, act, size = 15, center = false, on = false) {
  const s = button(l, t, r, b, act);
  box(l, t, r, b, s === 2 || on ? '#0f2c1f' : s ? '#0a1816' : GROUND, on || s ? GREEN : '#3f6a60');
  text(label, center ? (l + r) / 2 : l + 16, (t + b) / 2 + size * .35, size, INK, !center, center ? 'center' : 'left');
}
function iconButton(l, t, on, act, draw) {
  const s = button(l, t, l + 44, t + 40, act);
  box(l, t, l + 44, t + 40, on || s === 2 ? '#0f2c1f' : PANEL, on || s ? GREEN : EDGE);
  draw(l + 22, t + 20, on ? GREEN : '#d7ebe5');
}
function strokes(color, w, ...q) {
  c.strokeStyle = color; c.lineWidth = w; c.beginPath();
  for (let i = 0; i < q.length; i += 4) { c.moveTo(q[i], q[i + 1]); c.lineTo(q[i + 2], q[i + 3]); }
  c.stroke();
}
function circle(x, y, r, fill, line, w = .9) {
  c.beginPath(); c.arc(x, y, Math.max(0, r), 0, TAU);
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (line) { c.strokeStyle = line; c.lineWidth = w; c.stroke(); }
}
function star(x, y, r, on) {
  c.beginPath();
  for (let i = 0; i < 10; i++) { const a = -TAU / 4 + i * TAU / 10, q = i % 2 ? r * .42 : r; c.lineTo(x + q * Math.cos(a), y + q * Math.sin(a)); }
  c.closePath(); c.lineWidth = .8;
  if (on) { c.fillStyle = GOLD; c.fill(); }
  c.strokeStyle = on ? GOLD : '#5b726d'; c.stroke();
}
/** A soft halo, a coloured line and a white-hot core. */
function beam(x0, y0, x1, y1, color, w) {
  if (!ui.reduced) for (let i = 5; i > 0; i--) strokes(alpha(color, .035 * (7 - i)), w * (1.3 + i * 1.5), x0, y0, x1, y1);
  strokes(color, w * 1.3, x0, y0, x1, y1); strokes(WHITE, w * .5, x0, y0, x1, y1);
}
function bolt(x0, y0, x1, y1, color, k) {
  const len = Math.max(1, Math.hypot(x1 - x0, y1 - y0)), n = Math.max(3, Math.min(14, Math.floor(len / 9)));
  for (const faint of [false, true]) {
    c.beginPath(); c.moveTo(x0, y0);
    for (let i = 1; i < n; i++) { const j = (rand() - .5) * 2 * k * (faint ? 2 : 1); c.lineTo(x0 + (x1 - x0) * i / n - (y1 - y0) / len * j, y0 + (y1 - y0) * i / n + (x1 - x0) / len * j); }
    c.lineTo(x1, y1);
    for (const [col, w] of faint ? [[alpha(color, .5), .5]] : [[alpha(color, ui.reduced ? 0 : .2), 5], [color, 1.2], [WHITE, .45]]) { c.strokeStyle = col; c.lineWidth = w; c.stroke(); }
  }
}

// ---- screens

function render() {
  hits = []; at = { x: 0, y: 0, s: 1 };
  c.setTransform(dpr * u, 0, 0, dpr * u, 0, 0);
  c.fillStyle = GROUND; c.fillRect(0, 0, vw, vh);
  c.lineCap = c.lineJoin = 'round'; c.textBaseline = 'alphabetic';
  ({ title, maps, towers, settings, game: play })[ui.screen]();
  view.style.cursor = mouse && hits.some(h => inside(h, mouse)) ? 'pointer' : ui.building && ghost ? 'crosshair' : 'default';
}
function header(y, s) {
  iconButton(24, y, false, back, (x, m, k) => strokes(k, 1.2, x + 3, m - 6, x - 4, m, x - 4, m, x + 3, m + 6));
  text(s, 82, y + 28, 24, INK, true);
}
const menuTop = () => tall ? 12 : 12 + (vh - 412) / 2;
const openSettings = from => { ui.before = from; show('settings'); };

function title() {
  const top = tall ? vh - 412 : (vh - 412) / 2, dx = vw - 915, mt = tall ? Math.max(0, (vh - 412 - 400) / 2) : top;
  titleArt ??= paintTitle(dx, top);
  c.drawImage(titleArt, 0, 0, vw, vh);
  c.save(); c.translate(dx, top);
  const x = 690, y = 124 + Math.sin(clock * .8) * 4, f = .85 + .15 * Math.sin(clock * 23);
  beam(530, 226, x - 46, y + 38, GREEN, 1.8 * f);
  bolt(664, 279, x - 6, y + 66, HUE.B, 8);
  geodesic(c, x, y, 64, clock, sprites, .85);
  glow('G', x - 46, y + 38, 24 * f, .9);
  const k = (clock * .55) % 1;
  shell(826 + (x + 60 - 826) * k, 226 + (y + 56 - 226) * k, -142 * TAU / 360, 1.9);
  if (k > .94) glow('R', x + 60, y + 56, 40, 1);
  [['G', 545, 64], ['R', 818, 52], ['B', 872, 112], ['G', 566, 140], ['V', 800, 130]].forEach(([h, ex, ey], i) =>
    sprite(sprites.foe(FOES.TANK, h, 12), ex + Math.sin(clock * .5 + i) * 6, ey + Math.cos(clock * .7 + i * 2) * 5, 1.15, clock * .25 * (i % 2 ? -1 : 1)));
  c.restore();

  c.font = '600 66px Oxanium, "Trebuchet MS", sans-serif'; c.textAlign = 'left';
  c.fillStyle = alpha(GREEN, .1); c.fillText('Phosphor', 40, mt + 97);
  for (const [w, col] of [[7, alpha(GREEN, .06)], [4, alpha(GREEN, .12)], [1, '#a9ffd0']]) { c.lineWidth = w; c.strokeStyle = col; c.strokeText('Phosphor', 40, mt + 97); }
  text('Vector tower defense', 41, mt + 132, 17, '#c4d8d3');
  const r = tall ? vw - 40 : 290, old = ui.saved && Game.load(ui.saved);
  let b = mt + 160;
  if (old) {
    primary(40, b, r, b + 56, `Continue, wave ${Math.max(1, old.wave)}`, () => start(old, true), '', true, 19);
    b += 66;
    plain(40, b, r, b + 46, 'New game', () => show('maps'), 16);
    b += 56;
  } else { primary(40, b, r, b + 56, 'Play', () => show('maps'), '', true, 19); b += 66; }
  plain(40, b, r, b + 46, 'Towers', () => show('towers'), 16);
  plain(40, b + 56, r, b + 102, 'Settings', () => openSettings('title'), 16);
}

/** Stars, mountains, floor and tower stands: the still part of the title screen. */
function paintTitle(dx, top) {
  const b = canvas(vw * u * dpr, vh * u * dpr), c = b.getContext('2d'), hy = 214 + top, teal = '#4fd6b4';
  let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const line = (x, y, x1, y1) => { c.beginPath(); c.moveTo(x, y); c.lineTo(x1, y1); c.stroke(); };
  c.scale(u * dpr, u * dpr); c.lineJoin = 'round';
  c.fillStyle = GROUND; c.fillRect(0, 0, vw, vh);
  for (let i = 0; i < 150; i++) { c.fillStyle = alpha('#cfeee6', .2 + rnd() * .7); c.beginPath(); c.arc(rnd() * vw, rnd() * hy, .3 + rnd() * .6, 0, TAU); c.fill(); }
  for (const [m, h, a] of [[24, 62, .45], [38, 30, .8]]) {
    const n = Math.max(8, Math.round(m * vw / 915)), q = Array.from({ length: n + 1 }, (_, i) => [i * vw / n, hy - h * (.25 + rnd() * .75) * (.45 + .55 * Math.abs(Math.cos(i * 3.6 / n + .5)))]);
    c.beginPath(); c.moveTo(-5, hy); q.forEach(v => c.lineTo(...v)); c.lineTo(vw + 5, hy); c.closePath();
    c.fillStyle = '#050b0e'; c.fill(); c.lineWidth = .8; c.strokeStyle = alpha(teal, a); c.stroke();
    c.lineWidth = .5; c.strokeStyle = alpha(teal, a * .5);
    q.forEach((v, i) => { line(v[0], v[1], v[0] - 14, hy); line(v[0], v[1], v[0] + 18, hy); if (i < n) line(v[0], v[1], (v[0] + q[i + 1][0]) / 2, hy); });
  }
  c.lineWidth = .6; c.strokeStyle = alpha('#38a98c', .5);
  for (let i = -30; i <= 30; i++) line(640 + dx + i * 9, hy, 640 + dx + i * 85 * (vh - hy) / 198, vh);
  for (let j = 0; j < 15; j++) { const y = hy + (vh - hy) * (j / 14) ** 2.2; line(0, y, vw, y); }
  const sky = new Path2D(`M0 ${hy}H${vw}`);
  halo(c, sky, alpha(GREEN, .45), 6, 6); c.lineWidth = .8; c.strokeStyle = '#c9ffe0'; c.stroke(sky);
  c.translate(dx, top);
  for (const [id, x, y, s, turn] of [['LANCE', 500, 248, 2.5, -37], ['MORTAR', 848, 250, 2.3, -142], ['CHAIN', 664, 312, 2.8, 0]]) {
    const color = HUE[KINDS[id].hue], oct = (r, dy) => ring(8, r * s, Q / 2).map(v => [v[0], v[1] * .3 + dy * s]);
    const trace = (q, a) => { c.beginPath(); q.forEach(v => c.lineTo(...v)); c.closePath(); c.fillStyle = '#060c0f'; c.fill(); c.lineWidth = .8; c.strokeStyle = alpha(color, a); c.stroke(); };
    c.save(); c.translate(x, y);
    const pool = new Path2D(); pool.ellipse(0, 22 * s, 24 * s, 8 * s, 0, 0, TAU); halo(c, pool, alpha(color, .28), 0, 10, true);
    const a = oct(15, 17), d = oct(19, 22);
    trace(d, 1); a.forEach((v, i) => line(...v, ...d[i])); trace(a, 1); trace(oct(11, 17), .5);
    c.strokeStyle = color; line(-3 * s, 17 * s, 0, 4 * s); line(3 * s, 17 * s, 0, 4 * s);
    c.rotate(turn * TAU / 360); c.scale(s, s); drawShapes(c, towerShapes(id), color, 1 / s, .8);
    c.restore();
  }
  return b;
}

function maps() {
  const y = menuTop(), got = totalStars(), cols = tall ? 2 : 3, cw = (vw - 48 - 12 * (cols - 1)) / cols;
  header(y, 'Choose a map');
  const w = text(`${got} of ${LEVELS.length * 3}`, vw - 24, y + 26, 16, INK, false, 'right');
  star(vw - 24 - w - 14, y + 20, 7.5, true);
  if (ui.saved) text('Starting a new game replaces your saved one', vw / 2 + (tall ? 0 : 20), tall ? y + 590 : y + 26, 13, MUTED, false, 'center');
  LEVELS.forEach((l, i) => {
    const x = 24 + (i % cols) * (cw + 12), t = y + 50 + Math.floor(i / cols) * 172, open = got >= l.starsNeeded, r = record(l);
    const s = button(x, t, x + cw, t + 160, () => { Sound.play('tap'); start(new Game(l)); }, open);
    box(x, t, x + cw, t + 160, s === 2 ? '#10201f' : '#080e10', s ? WHITE : alpha(l.color, .4));
    c.globalAlpha = open ? 1 : .3; c.drawImage(sprites.thumb(l, cw - 2, 116), x + 1, t + 1, cw - 2, 116); c.globalAlpha = 1;
    const n = text(l.label, x + 12, t + 145, 16, INK, true), tried = r.best > 0 && !r.stars;
    text(tried ? (tall ? `wave ${r.best}` : `${l.difficulty}, reached wave ${r.best}`) : l.difficulty, x + 20 + n, t + 145, 13, MUTED);
    if (open) for (let j = 0; j < 3; j++) star(x + cw - 58 + j * 19, t + 140, 7, j < r.stars);
    else text(`Needs ${l.starsNeeded} stars`, x + cw - 12, tall ? t + 20 : t + 145, 13, MUTED, false, 'right');
  });
}

function towers() {
  const y = menuTop(), cols = tall ? 2 : 4, cw = (vw - 48 - 12 * (cols - 1)) / cols;
  header(y, 'Towers');
  if (tall) text('Double damage to the matching shape', 24, y + 752, 14, MUTED); else text('Each colour deals double damage to its matching shape', vw - 24, y + 25, 14, MUTED, false, 'right');
  [['G', 'Beam', 'Never misses'], ['R', 'Burst', 'Splash damage'], ['B', 'Arc', 'Slows and jumps'], ['V', 'Prism', 'Hits many at once']].forEach(([h, n, d], i) => {
    const x = 24 + (i % cols) * (cw + 12), t = y + 50 + Math.floor(i / cols) * 346, k = HUE[h];
    box(x, t, x + cw, t + 334, '#080e10', alpha(k, .45)); box(x, t, x + cw, t + 50, alpha(k, .11), alpha(k, .5));
    text(n, x + 12, t + 22, 18, k, true); text(d, x + 12, t + 39, 12);
    sprite(sprites.glyph(h), x + cw - 28, t + 25, 1.2);
    SHOP.filter(q => q.hue === h).forEach((q, j) => {
      const m = t + 50 + j * 94.6;
      if (j) strokes('#1c2c2a', .8, x, m, x + cw, m);
      sprite(sprites.icon(q), x + 36, m + 47, 1.6);
      text(q.label, x + 70, m + 34, 15, INK, true); text('$' + q.cost, x + cw - 10, m + 34, 13, GOLD, false, 'right');
      para(q.about, x + 70, m + 51, cw - 78, 12);
    });
  });
}

const canFill = () => document.fullscreenEnabled && document.documentElement.requestFullscreen;
function settings() {
  const y = menuTop(), rows = [
    ['Sound', 'Shots, blasts and alerts', Sound.on, () => { Sound.on = !Sound.on; store.set('sound', Sound.on); }],
    ['Send waves automatically', 'Two seconds after the field is clear', ui.auto, () => { ui.auto = !ui.auto; store.set('auto', ui.auto); }],
    ['Reduced effects', 'Less glow, no sparks or shaking', ui.reduced, () => { ui.reduced = !ui.reduced; store.set('reduced', ui.reduced); }],
  ];
  if (canFill()) rows.push(['Full screen', 'Uses the whole display', !!document.fullscreenElement, () => { (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {}); }]);
  header(y, 'Settings');
  rows.forEach(([name, about, on, flip], i) => {
    const t = y + 52 + i * 68, x = vw - 96, s = button(24, t, vw - 24, t + 60, () => { flip(); Sound.play('tap'); });
    box(24, t, vw - 24, t + 60, s === 2 ? '#10201f' : '#080e10', s ? '#5b8a80' : EDGE);
    text(name, 42, t + 26, 17, INK, true); text(about, 42, t + 45, 13, MUTED);
    box(x, t + 17, x + 50, t + 43, on ? '#0c2e1d' : GROUND, on ? GREEN : '#5b726d', 1, 13);
    circle(on ? x + 37 : x + 13, t + 30, 8, on ? GREEN : FAINT);
  });
  para('Keys: 1 to 9 and 0 pick a tower, U upgrades, Space sends a wave, F changes speed, Escape goes back or pauses', 24, y + 52 + rows.length * 68 + 22, vw - 48, 13);
}

// ---- the game itself

function play() {
  const g = ui.game, over = g.result !== 'PLAYING';
  stats(g); field(g);
  c.fillStyle = PANEL; c.fillRect(panel.x, panel.y, vw, vh);
  if (tall) strokes('#29403c', .8, 0, panel.y, vw, panel.y); else strokes('#29403c', .8, panel.x, 0, panel.x, vh);
  c.save(); c.translate(panel.left, panel.y); c.scale(panel.s, panel.s);
  at = { x: panel.left, y: panel.y, s: panel.s };
  if (ui.chosen) details(g, ui.chosen); else shop(g);
  c.restore();
  at = { x: 0, y: 0, s: 1 };
  if (!ui.paused && !(over && ui.ended > .7)) return;
  hits = [];
  c.fillStyle = alpha(GROUND, .8); c.fillRect(0, 0, vw, vh);
  const s = tall ? 1.7 : 1; // the upright game is laid out small, so bring its menus up to size
  c.save(); c.translate(vw / 2, vh / 2); c.scale(s, s); at = { x: vw / 2, y: vh / 2, s };
  if (over) result(g); else pauseMenu(g);
  c.restore();
}

function stats(g) {
  const y = by - 22, r = bx + COLS * CELL;
  let x = bx;
  const stat = (l, v, k = INK) => { x += text(l, x, y, 12, FAINT) + 6; x += text(v, x, y, 18, k, true) + 18; };
  stat('Wave', `${g.wave}/${LAST_WAVE}`); stat('Lives', g.lives, g.lives < 8 ? RED : INK);
  const cash = x;
  stat('Cash', '$' + g.cash, GOLD); stat('Interest', g.interest + '%'); stat('Cores', g.cores, GOLD);
  if (toastT > 0) { box(cash - 6, y + 5, cash + 112, y + 25, PANEL, alpha(GOLD, .5)); text(toast, cash + 53, y + 19, 13, GOLD, true, 'center'); }
  iconButton(r - 94, y - 25, ui.speed > 1, faster, (m, n, k) => text(ui.speed + '×', m, n + 5.5, 16, k, true, 'center'));
  iconButton(r - 44, y - 25, false, () => { ui.paused = true; ui.sure = false; save(); }, (m, n, k) => strokes(k, 1.3, m - 4, n - 6, m - 4, n + 6, m + 4, n - 6, m + 4, n + 6));
}
const faster = () => { ui.speed = ui.speed % 3 + 1; store.set('speed', ui.speed); Sound.play('tap'); };

function field(g) {
  const w = COLS * CELL, h = ROWS * CELL, b = ui.building, sel = ui.chosen;
  c.save();
  c.translate(bx, by);
  if (shake > 0 && !ui.reduced) c.translate((rand() - .5) * 6 * shake, (rand() - .5) * 6 * shake);
  c.drawImage(sprites.board(g.level), 0, 0, w, h);
  if (b) { // show where it can go
    c.fillStyle = alpha(HUE[b.hue], .1);
    for (let x = 0; x < COLS; x++) for (let y = 0; y < ROWS; y++) if (g.canPlace(x, y)) c.fillRect(x * CELL + 1.5, y * CELL + 1.5, CELL - 3, CELL - 3);
  }
  const gx = ghost && (ghost[0] + .5) * CELL, gy = ghost && (ghost[1] + .5) * CELL;
  c.save(); c.beginPath(); c.rect(-4, -4, w + 8, h + 8); c.clip(); c.setLineDash([5, 4]);
  const reach = (k, x, y, r) => circle(x, y, r, alpha(HUE[k.hue], .07), HUE[k.hue]);
  const near = (x, y) => box(x - CELL * 1.5, y - CELL * 1.5, x + CELL * 1.5, y + CELL * 1.5, alpha(GOLD, .07), GOLD, .9, 0);
  if (sel) sel.kind.booster ? near(sel.x, sel.y) : reach(sel.kind, sel.x, sel.y, sel.range);
  if (b && ghost) b.booster ? near(gx, gy) : reach(b, gx, gy, b.range);
  c.restore();
  for (const t of g.towers) {
    sprite(sprites.base(t.kind.hue, t.kind.booster ? 0 : t.level), t.x, t.y);
    sprite(sprites.tower(t.kind), t.x, t.y, 1, t.kind.booster || t.kind === KINDS.CHAIN ? 0 : t.kind === KINDS.WELL || t.kind === KINDS.STASIS ? clock * .7 : t.angle);
  }
  if (sel) for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) strokes(WHITE, 1, sel.x + i * 19, sel.y + j * 10, sel.x + i * 19, sel.y + j * 19, sel.x + i * 19, sel.y + j * 19, sel.x + i * 10, sel.y + j * 19);
  if (b && ghost) { sprite(sprites.base(b.hue, 0), gx, gy); sprite(sprites.tower(b), gx, gy, 1, b.booster || b === KINDS.CHAIN ? 0 : -Q); box(gx - 16, gy - 16, gx + 16, gy + 16, null, WHITE, 1, 0); }

  c.save(); c.beginPath(); c.rect(0, 0, w, h + 8); c.clip(); // enemies come in from beyond the edge
  for (const e of g.enemies) foe(e);
  c.restore();
  for (const t of g.towers) if (t.shotT > 0) shots(t);
  for (const s of g.shells) {
    if (s.kind === KINDS.MORTAR) {
      const k = Math.min(1, s.age / s.flight), up = Math.sin(k * Math.PI), y = s.y - up * 26;
      circle(s.tx, s.ty, s.kind.splash * (1 - k * .6), null, alpha(RED, .5), .7);
      glow('R', s.x, y, 12, .8); circle(s.x, y, 1.6 + up * 1.4, WHITE);
    } else { glow('R', s.x, s.y, 9, .5); shell(s.x, s.y, s.angle, s.kind === KINDS.SWARM ? .75 : 1); }
  }
  for (const r of rings) { const k = r.age / r.life; circle(r.x, r.y, r.from + (r.to - r.from) * (1 - (1 - k) ** 2), null, alpha(r.color, 1 - k), 1.1); }
  for (const s of sparks) { const v = Math.max(1, Math.hypot(s.vx, s.vy)), k = 1 - s.age / s.life; strokes(alpha(s.color, k), .85, s.x, s.y, s.x - s.vx / v * s.len * k, s.y - s.vy / v * s.len * k); }
  const o = g.boss;
  if (o) {
    const k = Math.max(0, o.hp / o.maxHp), l = w / 2 - 124;
    box(l - 8, -1, w / 2 + 132, 24, alpha(GROUND, .82));
    text('Octarch', l, 12, 13, HUE.V, true); text(Math.ceil(k * 100) + '%', w / 2 + 124, 12, 13, INK, true, 'right');
    strokes('#3a2447', 2, l, 19, w / 2 + 124, 19); strokes(HUE.V, 2, l, 19, l + 248 * k, 19);
  }
  c.restore();
}
function shell(x, y, turn, s) {
  c.save(); c.translate(x, y); c.rotate(turn); c.scale(s, s);
  strokes(RED, .8 / s, -5, -1.8, 2, -1.8, 2, -1.8, 6, 0, 6, 0, 2, 1.8, 2, 1.8, -5, 1.8, -5, 1.8, -5, -1.8, -3, -1.8, -6, -3.6, -3, 1.8, -6, 3.6);
  strokes(WHITE, 1.1 / s, -6, 0, -10, 0); strokes(GOLD, .8 / s, -11, 0, -15, 0, -17, 0, -20, 0, -22, 0, -24, 0);
  c.restore();
}
function foe(e) {
  if (e.boss) return geodesic(c, e.x, e.y, 26, clock, sprites);
  const r = e.radius, k = e.foe === FOES.FAST ? 1.8 : 1;
  if (e.freezeT <= 0) {
    c.save(); c.translate(e.x, e.y); c.rotate(e.heading);
    strokes(alpha(HUE[e.hue], .5), .7, -r - 3, -r * .36, -r - 3 - 6 * k, -r * .36, -r - 3, r * .36, -r - 3 - 6 * k, r * .36, -r - 4, 0, -r - 4 - 11 * k, 0);
    c.restore();
  }
  sprite(sprites.foe(e.foe, e.hue, r), e.x, e.y, 1, e.heading);
  if (e.freezeT > 0) { c.strokeStyle = '#d5f2ff'; c.lineWidth = 1.2; c.beginPath(); for (const [x, y] of ring(6, r + 4, 0)) c.lineTo(e.x + x, e.y + y); c.closePath(); c.stroke(); }
  else if (e.slowT > 0) { c.strokeStyle = alpha(HUE.B, .8); c.lineWidth = .8; for (let i = 0; i < 3; i++) { const a = clock * 2 + i * TAU / 3; c.beginPath(); c.arc(e.x, e.y, r + 3, a, a + 1); c.stroke(); } }
  if (e.hp < e.maxHp) { const y = e.y - r - 5; strokes('#33443f', 1.2, e.x - 8, y, e.x + 8, y); strokes(INK, 1.2, e.x - 8, y, e.x - 8 + 16 * Math.max(0, e.hp / e.maxHp), y); }
}
function shots(t) {
  const k = t.kind, color = HUE[k.hue], cos = Math.cos(t.angle), sin = Math.sin(t.angle), nx = t.x + 12.5 * cos, ny = t.y + 12.5 * sin;
  if (k === KINDS.LANCE) {
    const e = t.hits[0];
    if (!e) return;
    beam(nx, ny, e.x, e.y, color, .7 + t.heat * 1.7 + rand(.3));
    glow('G', e.x, e.y, 14 + t.heat * 18, .9); glow('G', nx, ny, 9, .7);
    if (rand() < t.heat * .5 && !ui.paused) burst(e.x, e.y, color, 1, 110);
  } else if (k === KINDS.ROTOR) {
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { const a = t.angle + j * TAU / 3 - i * .12; c.strokeStyle = alpha(color, 1 - i * .3); c.lineWidth = 1; c.beginPath(); c.arc(t.x, t.y, t.range - i * 4, a, a + 1.08 - i * .21); c.stroke(); }
  } else if (k.hue === 'B') {
    let x = t.x, y = t.y;
    for (const e of t.hits) { bolt(x, y, e.x, e.y, color, 5); glow('B', e.x, e.y, 13, .7); x = e.x; y = e.y; }
  } else t.hits.forEach((e, i) => {
    const o = k === KINDS.TWIN ? (i ? 3.7 : -3.7) : 0;
    beam(nx - o * sin, ny + o * cos, e.x, e.y, color, k === KINDS.SPLITTER ? .75 : .9);
    glow(k.hue, e.x, e.y, 13, .8);
  });
}

// ---- side panel, drawn in its own units: 212 wide, panel.h high

function shop(g) {
  const x = 10, r = 202, b = ui.building, next = g.wave + 1, last = g.wave >= LAST_WAVE;
  const item = (k, l, t, w, label) => {
    const ok = g.canAfford(k), on = b === k, s = button(l, t, l + w, t + 54, () => pickKind(k), true, k);
    box(l, t, l + w, t + 54, on ? '#1b2b2c' : s ? '#0d1719' : GROUND, on ? WHITE : alpha(HUE[k.hue], s ? .8 : .35));
    c.globalAlpha = ok ? 1 : .37; sprite(sprites.icon(k), l + w / 2, t + 19); c.globalAlpha = 1;
    text(label, l + w / 2, t + 48, 12, ok ? INK : OFF, false, 'center');
  };
  SHOP.forEach((k, i) => item(k, x + (i % 4) * 49, 8 + Math.floor(i / 4) * 58, 45, '$' + k.cost));
  const bw = 184 / 3, l = x + 2 * bw + 8, ok = g.cores > 0;
  item(KINDS.AMP, x, 182, bw, '+Damage'); item(KINDS.SCOPE, x + bw + 4, 182, bw, '+Range');
  const s = button(l, 182, r, 236, () => { if (g.buyInterest()) { Sound.play('place'); say(`Interest now ${g.interest}%`); } }, ok);
  box(l, 182, r, 236, s === 2 ? '#1b2b2c' : GROUND, alpha(GOLD, s ? .8 : .35));
  text('+1%', l + bw / 2, 208, 17, alpha(GOLD, ok ? 1 : .4), true, 'center'); text('Interest', l + bw / 2, 230, 12, ok ? INK : OFF, false, 'center');

  if (b) {
    text(b.label, x, 260, 15, HUE[b.hue], true); text(b.booster ? '1 core' : '$' + b.cost, r, 260, 15, GOLD, true, 'right');
    const y = para(b.about, x, 278, 192, 12);
    if (!g.canAfford(b)) text(b.booster ? 'Beat a boss to earn a core' : `You need $${b.cost - g.cash} more`, x, y + 2, 12, RED);
    else if (!b.booster) { const n = text('Double damage to', x, y + 2, 12, MUTED); sprite(sprites.glyph(b.hue), x + n + 15, y - 2, .85); }
  } else if (!g.towers.length) {
    text('Build your first tower', x, 260, 15, INK, true);
    para('Pick a tower above, then a place on the grid. You can also drag it there.', x, 278, 192, 12);
  } else if (!last) {
    const w = Waves.of(g.level, next), boss = w.foe === FOES.BOSS;
    let gx = x + 12;
    text(`Next: wave ${next}`, x, 260, 15, INK, true);
    for (const h of w.hues) { sprite(sprites.glyph(h), gx, 283); gx += 28; }
    text(boss ? 'Boss and escorts' : `${w.count} ${w.foe.label.toLowerCase()}`, gx - 6, 287, 14);
    text(boss ? 'Beat it for 1 core' : 'Matching towers hit twice as hard', x, 312, 12, boss ? GOLD : MUTED);
  } else { text('Final wave', x, 260, 15, GOLD, true); para('Survive this and the map is yours.', x, 278, 192, 12); }
  const h = panel.h;
  primary(x, h - 58, r, h - 8, last ? 'Last wave' : g.wave ? `Send wave ${next}` : 'Start wave 1', () => send(g), g.fighting && !last ? `+$${Waves.earlyBonus(next)}` : '', !last, next > 9 ? 16 : 17);
}
function pickKind(k) { ui.building = ui.building === k ? null : k; ui.chosen = null; ghost = null; Sound.play('tap'); }
function upgrade(g, t) { if (g.upgrade(t)) { const k = HUE[t.kind.hue]; Sound.play('place'); ripple(t.x, t.y, 6, 30, .4, k); burst(t.x, t.y, k, 14, 80); } }

function details(g, t) {
  const k = t.kind, color = HUE[k.hue], x = 10, r = 202, h = panel.h, top = t.level >= MAX_LEVEL, n = t.level + 1;
  const close = () => { ui.chosen = null; Sound.play('tap'); }, sell = () => { g.sell(t); ui.chosen = null; Sound.play('place'); };
  sprite(sprites.icon(k), x + 24, 32, 1.45);
  text(k.label, x + 56, 29, 18, color, true);
  if (k.booster) {
    text('Booster', x + 56, 47, 13, MUTED); para(k.about, x, 84, 192, 13);
    plain(x, h - 108, r, h - 64, 'Back to build', close, 14, true); plain(x, h - 56, r, h - 12, 'Remove, get core back', sell, 14, true);
    return;
  }
  text(`Level ${t.level} of ${MAX_LEVEL}`, x + 56, 47, 13, MUTED);
  for (let i = 0; i < 10; i++) { c.fillStyle = i < t.level ? color : i === t.level ? alpha(color, .4) : '#1a2726'; c.fillRect(x + i * 19.5, 63, 16.5, 4); }
  const num = v => v < 100 && v % 1 > .05 ? v.toFixed(1) : String(Math.trunc(v));
  const row = (y, l, a, b) => { text(l, x, y, 13, FAINT); const w = top || a === b ? 0 : text('→ ' + b, r, y, 13, GREEN, true, 'right') + 5; text(a, r - w, y, 13, INK, false, 'right'); };
  row(87, k === KINDS.LANCE || k === KINDS.ROTOR ? 'Damage/s' : 'Damage', num(t.damage), num(t.damageAt(n)));
  row(106, 'Range', num(t.range), num(t.rangeAt(n)));
  if (k === KINDS.LANCE) row(125, 'Heat-up', t.heatTimeAt(t.level).toFixed(1) + 's', t.heatTimeAt(n).toFixed(1) + 's'); else if (k !== KINDS.ROTOR) row(125, 'Shots/s', num(k.rate), num(k.rate));
  strokes('#29403c', .8, x, 136, r, 136);
  const a = Math.round((t.dmgMul - 1) * 100), s = Math.round((t.rangeMul - 1) * 100), boosts = [a && `+${a}% damage`, s && `+${s}% range`].filter(Boolean).join(', ');
  text(boosts || k.about, x, 154, 12, boosts ? GOLD : MUTED);
  text('Target first', x, 176, 12, FAINT);
  Object.keys(AIMS).forEach((m, i) => plain(x + i * 49, 183, x + i * 49 + 45, 223, AIMS[m], () => { t.aim = m; t.hits = []; Sound.play('tap'); }, 12, true, t.aim === m));
  plain(x, 233, r, 273, 'Back to build', close, 14, true);
  primary(x, h - 118, r, h - 68, top ? 'Top level' : 'Upgrade', () => upgrade(g, t), top ? '' : '$' + t.upgradeCost, !top && g.cash >= t.upgradeCost);
  plain(x, h - 56, r, h - 12, t.fresh ? `Undo, get $${t.sellValue} back` : `Sell for $${t.sellValue}`, sell, 14, true);
}

// ---- overlays, drawn around the middle of the screen

function pauseMenu(g) {
  text('Paused', 0, -124, 28, INK, true, 'center');
  text(`${g.level.label}, wave ${g.wave} of ${LAST_WAVE}`, 0, -100, 14, MUTED, false, 'center');
  primary(-130, -82, 130, -30, 'Resume', () => { ui.paused = false; lastT = 0; });
  plain(-130, -18, 130, 28, 'Settings', () => openSettings('game'), 16);
  plain(-130, 38, 130, 84, ui.sure ? 'Click again to start over' : 'Restart map', () => { if (ui.sure) start(new Game(g.level)); else ui.sure = true; }, 16);
  plain(-130, 94, 130, 140, 'Save and quit', () => { save(); show('title'); }, 16);
}
function result(g) {
  const won = g.result === 'WON';
  text(won ? `${g.level.label} held` : 'Overrun', 0, -100, 32, won ? GREEN : RED, true, 'center');
  if (won) for (let i = 0; i < 3; i++) star((i - 1) * 44, -64, 17, i < g.stars);
  text(won ? `All ${LAST_WAVE} waves, ${g.lives} lives left` : `You reached wave ${g.wave} of ${LAST_WAVE}`, 0, won ? -18 : -64, 16, INK, false, 'center');
  if (!won) text("Match tower colours to the next wave's shapes", 0, -40, 13, MUTED, false, 'center');
  else if (g.stars < 3) text(`Finish with ${g.stars === 1 ? 10 : 18} lives for another star`, 0, 4, 13, MUTED, false, 'center');
  primary(-130, 22, 130, 74, 'Play again', () => start(new Game(g.level)));
  plain(-130, 86, 130, 132, 'Choose a map', () => show('maps'), 16);
}

// ---- mouse, touch and keyboard

const point = e => { const r = view.getBoundingClientRect(); return { x: (e.clientX - r.left) / u, y: (e.clientY - r.top) / u }; };
const live = () => ui.screen === 'game' && !ui.paused && ui.game.result === 'PLAYING';
const onPanel = q => tall ? q.y >= panel.y : q.x >= panel.x;
/** Snaps to the nearest free cell close to the pointer. */
function aim(q) {
  const x = q.x - bx, y = q.y - by - lift, cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
  ghost = null;
  if (onPanel(q)) return;
  let best = CELL;
  for (let i = cx - 1; i <= cx + 1; i++) for (let j = cy - 1; j <= cy + 1; j++) if (ui.game.canPlace(i, j)) { const d = Math.hypot((i + .5) * CELL - x, (j + .5) * CELL - y); if (d < best) { best = d; ghost = [i, j]; } }
}
function drop(q) {
  const g = ui.game, k = ui.building;
  // touching a tower while holding another means "show me that one"
  const there = !lift && g.towerAt(Math.floor((q.x - bx) / CELL), Math.floor((q.y - by) / CELL));
  if (there) { ui.building = null; ui.chosen = there; Sound.play('tap'); return; }
  if (!ghost || !k) return;
  const t = g.place(k, ...ghost);
  if (!t) { Sound.play('leak'); return; }
  Sound.play('place'); ripple(t.x, t.y, 5, 26, .35, HUE[k.hue]);
  if (!g.canAfford(k)) ui.building = null;
}
function pick(q) {
  let best = 24; ui.chosen = null;
  for (const t of ui.game.towers) { const d = Math.hypot(t.x - q.x + bx, t.y - q.y + by); if (d < best) { best = d; ui.chosen = t; } }
  if (ui.chosen) Sound.play('tap');
}
let finger = null;
view.addEventListener('pointerdown', e => {
  if (e.button || finger !== null) return;
  finger = e.pointerId;
  try { view.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
  Sound.unlock(); view.focus({ preventScroll: true });
  const q = point(e);
  mouse = e.pointerType === 'mouse' ? q : null;
  render();
  pressed = hits.findLast ? hits.findLast(h => inside(h, q)) : [...hits].reverse().find(h => inside(h, q));
  if (!pressed && live()) { lift = 0; aiming = !!ui.building; if (aiming) aim(q); }
  redraw();
});
view.addEventListener('pointermove', e => {
  const q = point(e);
  if (e.pointerType === 'mouse') mouse = q;
  if (finger === null) { // a mouse passing over
    if (live() && ui.building) { lift = 0; aim(q); }
    return redraw();
  }
  if (e.pointerId !== finger) return;
  if (pressed?.drag && live() && !onPanel(q)) { // pulled out of the shop: a finger would cover it, so hold it above
    ui.building = pressed.drag; ui.chosen = pressed = null; aiming = true; lift = e.pointerType === 'mouse' ? 0 : 40;
  }
  if (aiming) aim(q);
  redraw();
});
view.addEventListener('pointerup', e => {
  if (e.pointerId !== finger) return;
  finger = null;
  Sound.unlock(); // phones count a tap only when the finger lifts
  const q = point(e), h = pressed;
  pressed = null;
  if (h) { if (inside(h, q)) h.act(); } else if (aiming) drop(q); else if (live() && !onPanel(q)) pick(q);
  aiming = false; ghost = null;
  if (mouse && live() && ui.building) aim(q);
  redraw();
});
view.addEventListener('pointercancel', () => { finger = pressed = ghost = null; aiming = false; redraw(); });
view.addEventListener('pointerleave', () => { mouse = null; if (finger === null) ghost = null; redraw(); });
view.addEventListener('contextmenu', e => { e.preventDefault(); if (live()) { ui.building = ui.chosen = ghost = null; redraw(); } });
window.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const g = ui.game, k = e.key.toLowerCase();
  Sound.unlock();
  if (k === 'escape') { if (!back()) return; }
  else if (k === 'enter' && !live()) { render(); hits[ui.screen === 'title' || ui.screen === 'game' ? 0 : 1]?.act(); }
  else if (!live()) return;
  else if (k === ' ') { if (!e.repeat) send(g); }
  else if (k === 'f') faster();
  else if (k === 'u' && ui.chosen) upgrade(g, ui.chosen);
  else if (/^\d$/.test(k)) { pickKind(SHOP[(+k + 9) % 10]); if (ui.building && mouse) aim(mouse); }
  else return;
  e.preventDefault(); redraw();
});
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (live()) ui.paused = true; save(); } lastT = 0; redraw(); });
window.addEventListener('pagehide', save);
document.addEventListener('fullscreenchange', redraw);

// ---- start

function boot(kept) {
  if (kept?.save && !ui.saved) ui.saved = kept.save; // the game in progress, when the page itself is updated
  new ResizeObserver(layout).observe(view);
  layout();
  document.fonts?.load('600 20px Oxanium').then(() => document.fonts.load('400 20px Oxanium')).then(layout, () => {});
}
const hot = window.claude?.hot;
hot?.snapshot?.(() => { save(); return { save: ui.saved }; });
if (hot?.ready) hot.ready(boot); else boot(hot?.data);
