// The rules of Phosphor.
const CELL = 32, COLS = 21, ROWS = 11, LAST_WAVE = 40, START_LIVES = 20, MAX_LEVEL = 10;
const fr = Math.fround; // 32-bit rounding, which the recorded games in test/games were played with

const kind = (label, hue, cost, range, damage, rate, about, targets = 1, splash = 0) =>
  ({ label, hue, cost, range, damage, rate, about, targets, splash, booster: hue === 'Y' });
const KINDS = {
  NEEDLE: kind('Needle', 'G', 40, 92, 10, 2.5, 'Fast, cheap laser'),
  ROCKET: kind('Rocket', 'R', 60, 108, 26, 1.1, 'Small splash on impact', 1, 28),
  COIL: kind('Coil', 'B', 80, 84, 14, 2, 'Slows whatever it hits'),
  SPLITTER: kind('Splitter', 'V', 100, 92, 12, 2, 'One ray splits into three', 3),
  TWIN: kind('Twin beam', 'G', 160, 98, 28, 2.2, 'Two lasers, two targets', 2),
  MORTAR: kind('Mortar', 'R', 220, 150, 78, .65, 'Long range, wide splash', 1, 46),
  CHAIN: kind('Chain', 'B', 260, 98, 58, 1.1, 'Jumps between 4 targets', 4),
  ROTOR: kind('Rotor', 'V', 300, 66, 85, 1, 'Cuts all around itself'),
  LANCE: kind('Lance', 'G', 640, 128, 520, 1, 'Heats up the longer it holds'),
  SWARM: kind('Swarm', 'R', 700, 122, 66, .9, 'Six seekers at a time', 6, 24),
  STASIS: kind('Stasis', 'B', 720, 90, 230, .4, 'Freezes everything in range'),
  WELL: kind('Gravity well', 'V', 800, 100, 270, .4, 'Drags enemies backwards'),
  AMP: kind('Amplifier', 'Y', 0, 0, 0, 0, '+25% damage to the 8 towers around it'),
  SCOPE: kind('Extender', 'Y', 0, 0, 0, 0, '+15% range to the 8 towers around it'),
};
for (const id in KINDS) KINDS[id].id = id;
const SHOP = Object.values(KINDS).filter(k => !k.booster);
const AIMS = { LEAD: 'Lead', NEAR: 'Near', WEAK: 'Weak', TANK: 'Tank' };

/** The lane: a polyline through board space, where one cell is CELL units. */
class Track {
  constructor(points) {
    this.p = points.map(([x, y]) => [(x + .5) * CELL, (y + .5) * CELL]);
    this.cum = [0];
    for (let i = 1; i < this.p.length; i++) this.cum.push(this.cum[i - 1] + Math.hypot(this.p[i][0] - this.p[i - 1][0], this.p[i][1] - this.p[i - 1][1]));
    this.length = this.cum[this.cum.length - 1];
  }
  /** x, y and heading (radians) at distance d. */
  at(d) {
    let i = 1;
    while (i < this.cum.length - 1 && d > this.cum[i]) i++;
    const [ax, ay] = this.p[i - 1], [bx, by] = this.p[i], t = (d - this.cum[i - 1]) / (this.cum[i] - this.cum[i - 1]);
    return [ax + (bx - ax) * t, ay + (by - ay) * t, Math.atan2(by - ay, bx - ax)];
  }
  distanceTo(x, y) {
    let best = Infinity;
    for (let i = 1; i < this.p.length; i++) {
      const [ax, ay] = this.p[i - 1], dx = this.p[i][0] - ax, dy = this.p[i][1] - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
      best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
    }
    return best;
  }
}

const level = (id, label, difficulty, color, hp, starsNeeded, core, points) => {
  const track = new Track(points);
  const open = Array.from({ length: COLS }, (_, x) => Array.from({ length: ROWS }, (_, y) => track.distanceTo((x + .5) * CELL, (y + .5) * CELL) >= CELL * .95));
  return { id, label, difficulty, color, hp, starsNeeded, core, track, open };
};
const LEVELS = [
  level('SWITCHBACK', 'Switchback', 'Easy', '#38c79f', .7, 0, false, [[-1, 2], [5, 2], [5, 8], [9, 8], [9, 1], [14, 1], [14, 9], [18, 9], [18, 4], [21, 4]]),
  level('SPIRAL', 'Spiral', 'Medium', '#e0689d', 1.05, 0, true, [[-1, 1], [18, 1], [18, 9], [3, 9], [3, 4], [14, 4], [14, 7], [7, 7]]),
  level('ZIGZAG', 'Zigzag', 'Easy', '#52c4ff', .52, 0, false, [[-1, 1], [4, 9], [8, 1], [12, 9], [16, 1], [21, 9]]),
  level('CROSSING', 'Crossing', 'Hard', '#ff8a5c', 1.25, 0, false, [[-1, 5], [14, 5], [14, 1], [7, 1], [7, 9], [21, 9]]),
  level('DIAMOND', 'Diamond', 'Medium', '#d08bff', .62, 0, false, [[8.8, -1], [8.8, 1], [3, 5], [10, 9], [17, 5], [11.2, 1], [11.2, -1]]),
  level('LONG_HAUL', 'Long haul', 'Hard', '#ffd84d', .9, 12, false, [[-1, 1], [19, 1], [19, 4], [1, 4], [1, 7], [19, 7], [19, 10], [-1, 10]]),
];

const foeKind = (label, hp, speed, count, gap, radius) => ({ label, hp, speed, count, gap, radius });
const FOES = {
  NORMAL: foeKind('Steady', 1, 44, 14, .75, 9.6), FAST: foeKind('Fast', .7, 78, 14, .5, 8.8), MIXED: foeKind('Mixed', 1.05, 46, 16, .7, 9.6),
  TANK: foeKind('Heavy', 2.7, 31, 7, 1.5, 12), SWARM: foeKind('Swarm', .42, 54, 32, .3, 7.2), BOSS: foeKind('Boss', 15, 27, 1, 1, 27),
};
for (const id in FOES) FOES[id].id = id;
const HUES = ['G', 'R', 'B', 'V'];

const Waves = {
  of(lvl, n) {
    const foe = FOES[['BOSS', 'NORMAL', 'FAST', 'MIXED', n % 10 === 4 ? 'TANK' : 'SWARM'][n % 5]];
    const a = (n * 3 + Math.floor(n / 4) + LEVELS.indexOf(lvl)) % 4;
    const hues = foe === FOES.MIXED ? [HUES[a], HUES[(a + 1 + n % 3) % 4]] : [HUES[a]];
    return { number: n, foe, hues, count: foe.count + (foe === FOES.BOSS ? 0 : Math.floor(n / 10)) };
  },
  baseHp: (lvl, n) => lvl.hp * 34 * 1.125 ** (n - 1) * (1 + n * .07),
  reward: (foe, n) => foe === FOES.BOSS ? 40 + n * 6 : Math.trunc(Math.max(1, fr(fr(fr(3.2) + fr(n * fr(.62))) * 14) / foe.count)),
  earlyBonus: n => Math.trunc(n * (1.107 + .0496 * n)),
};

const enemy = (foe, hue, maxHp, reward) => ({ foe, hue, maxHp, reward, hp: maxHp, d: 0, x: 0, y: 0, heading: 0, slowT: 0, slow: 0, freezeT: 0, freezeRest: 0, pullRest: 0, gone: false, boss: foe === FOES.BOSS, radius: foe.radius });

class Tower {
  constructor(k, cx, cy) {
    Object.assign(this, { kind: k, cx, cy, x: (cx + .5) * CELL, y: (cy + .5) * CELL, level: 1, spent: 0, fresh: true, aim: 'LEAD', dmgMul: 1, rangeMul: 1, wait: 0, heat: 0, angle: -.8, hits: [], shotT: 0 });
  }
  damageAt(l) { return this.kind.damage * 1.26 ** (l - 1) * this.dmgMul; }
  rangeAt(l) { return this.kind.range * (1 + .02 * (l - 1)) * this.rangeMul; }
  heatTimeAt(l) { return 2.4 - .2 * Math.min(l, 9); }
  get damage() { return this.damageAt(this.level); }
  get range() { return this.rangeAt(this.level); }
  get upgradeCost() { return Math.trunc(fr(this.kind.cost * fr(fr(.45) + fr(fr(.1) * this.level)))); }
  /** A tower that hasn't fired yet sells for its full price. */
  get sellValue() { return this.fresh ? this.spent : Math.trunc(this.spent * .75); }
}

class Game {
  constructor(lvl) {
    Object.assign(this, { level: lvl, wave: 0, cash: 200, lives: START_LIVES, interest: 3, cores: 0, time: 0, result: 'PLAYING', towers: [], enemies: [], shells: [], spawns: [], events: [] });
  }
  get fighting() { return this.enemies.length > 0 || this.spawns.length > 0; }
  get boss() { return this.enemies.find(e => e.boss); }
  get stars() { return this.result !== 'WON' ? 0 : this.lives >= 18 ? 3 : this.lives >= 10 ? 2 : 1; }
  emit(type, x, y, hue, value = 0) { this.events.push({ type, x, y, hue, value }); }

  // ---- player actions
  towerAt(cx, cy) { return this.towers.find(t => t.cx === cx && t.cy === cy); }
  canPlace(cx, cy) { return cx >= 0 && cy >= 0 && cx < COLS && cy < ROWS && this.level.open[cx][cy] && !this.towerAt(cx, cy); }
  canAfford(k) { return k.booster ? this.cores >= 1 : this.cash >= k.cost; }
  place(k, cx, cy) {
    if (this.result !== 'PLAYING' || !this.canPlace(cx, cy) || !this.canAfford(k)) return null;
    if (k.booster) this.cores--; else this.cash -= k.cost;
    const t = new Tower(k, cx, cy);
    t.spent = k.cost;
    this.towers.push(t);
    this.boost();
    return t;
  }
  upgrade(t) {
    const c = t.upgradeCost;
    if (t.kind.booster || t.level >= MAX_LEVEL || this.cash < c) return false;
    this.cash -= c; t.spent += c; t.level++;
    return true;
  }
  sell(t) {
    const i = this.towers.indexOf(t);
    if (i < 0) return;
    this.towers.splice(i, 1);
    if (t.kind.booster) this.cores++; else this.cash += t.sellValue;
    this.boost();
  }
  buyInterest() { if (this.cores < 1) return false; this.cores--; this.interest++; return true; }
  sendWave() {
    if (this.result !== 'PLAYING' || this.wave >= LAST_WAVE) return false;
    if (this.wave > 0) {
      if (this.fighting) this.cash += Waves.earlyBonus(this.wave + 1);
      const gain = Math.floor(this.cash * this.interest / 100);
      this.cash += gain;
      if (gain > 0) this.emit('INTEREST', 0, 0, 'Y', gain);
    }
    const n = ++this.wave, w = Waves.of(this.level, n), base = Waves.baseHp(this.level, n);
    for (let i = 0; i < w.count; i++) this.spawns.push({ at: this.time + i * w.foe.gap, enemy: enemy(w.foe, w.hues[i % w.hues.length], base * w.foe.hp, Waves.reward(w.foe, n)) });
    if (w.foe === FOES.BOSS) for (let i = 0; i < 4 + Math.floor(n / 10); i++) // escorts
      this.spawns.push({ at: this.time + 2.5 + i * 1.2, enemy: enemy(FOES.NORMAL, HUES[(HUES.indexOf(w.hues[0]) + 1 + i % 3) % 4], base * .8, Waves.reward(FOES.NORMAL, n)) });
    return true;
  }
  boost() {
    for (const t of this.towers) {
      t.dmgMul = t.rangeMul = 1;
      for (const b of this.towers) if (b !== t && Math.abs(b.cx - t.cx) <= 1 && Math.abs(b.cy - t.cy) <= 1) {
        if (b.kind === KINDS.AMP) t.dmgMul += .25;
        if (b.kind === KINDS.SCOPE) t.rangeMul += .15;
      }
    }
  }

  // ---- simulation, always called with a small fixed step
  step(dt) {
    if (this.result !== 'PLAYING') return;
    this.time += dt;
    for (let i = 0; i < this.spawns.length;) {
      if (this.spawns[i].at <= this.time) { const e = this.spawns.splice(i, 1)[0].enemy; this.enemies.push(e); this.put(e); } else i++;
    }
    for (const e of this.enemies) this.move(e, dt);
    for (const t of this.towers) if (!t.kind.booster) this.act(t, dt);
    this.shells = this.shells.filter(s => !this.fly(s, dt));
    if (this.enemies.some(e => e.gone)) this.enemies = this.enemies.filter(e => !e.gone);
    if (this.lives <= 0) { this.lives = 0; this.result = 'LOST'; } else if (this.wave >= LAST_WAVE && !this.fighting) this.result = 'WON';
  }
  put(e) { [e.x, e.y, e.heading] = this.level.track.at(e.d); }
  move(e, dt) {
    let v = e.foe.speed;
    if (e.slowT > 0) { e.slowT -= dt; v *= 1 - e.slow; }
    if (e.freezeRest > 0) e.freezeRest -= dt;
    if (e.pullRest > 0) e.pullRest -= dt;
    if (e.freezeT > 0) { e.freezeT -= dt; v *= e.boss ? .5 : 0; }
    e.d += v * dt;
    this.put(e);
    if (e.d >= this.level.track.length) { e.gone = true; this.lives -= e.boss ? 5 : 1; this.emit('LEAK', e.x, e.y, e.hue); }
  }
  hurt(e, amount, hue) {
    if (e.gone) return;
    e.hp -= hue === e.hue ? amount * 2 : amount;
    if (e.hp > 0) return;
    e.gone = true;
    this.cash += e.reward;
    this.emit(e.boss ? 'BOSS_DOWN' : 'KILL', e.x, e.y, e.hue, e.reward);
    if (e.boss) this.cores++;
  }
  reach(t, e) { return !e.gone && Math.hypot(e.x - t.x, e.y - t.y) <= t.range + (e.boss ? 18 : 4); }
  /** Enemies in range, best target first. */
  look(t) {
    const near = e => Math.hypot(e.x - t.x, e.y - t.y);
    const order = { LEAD: (a, b) => b.d - a.d, NEAR: (a, b) => near(a) - near(b), WEAK: (a, b) => a.hp - b.hp, TANK: (a, b) => b.hp - a.hp }[t.aim];
    return this.enemies.filter(e => this.reach(t, e)).sort(order);
  }
  act(t, dt) {
    const k = t.kind;
    if (t.shotT > 0) t.shotT -= dt;
    if (k === KINDS.LANCE) return this.lance(t, dt);
    if (k === KINDS.ROTOR) {
      const pool = this.look(t);
      if (pool.length) { t.fresh = false; t.shotT = .1; t.angle += dt * 9; } else t.angle += dt;
      for (const e of pool) this.hurt(e, t.damage * dt, k.hue);
      return;
    }
    t.wait -= dt;
    if (t.wait > 0) return;
    const pool = this.look(t), lead = pool[0];
    if (!lead) { t.wait = 0; return; }
    t.wait += 1 / k.rate;
    t.fresh = false;
    t.hits = [];
    const dmg = t.damage, face = e => { t.angle = Math.atan2(e.y - t.y, e.x - t.x); };
    switch (k) {
      case KINDS.CHAIN: {
        face(lead);
        t.hits.push(lead);
        for (let from = lead; t.hits.length < k.targets;) {
          let next = null, best = 80;
          for (const e of this.enemies) if (!e.gone && !t.hits.includes(e)) { const d = Math.hypot(e.x - from.x, e.y - from.y); if (d < best) { best = d; next = e; } }
          if (!next) break;
          t.hits.push(from = next);
        }
        t.hits.forEach((e, i) => { this.hurt(e, dmg * .85 ** i, k.hue); this.emit('HIT', e.x, e.y, k.hue); });
        t.shotT = .18;
        this.emit('SHOT', t.x, t.y, k.hue);
        break;
      }
      case KINDS.ROCKET: case KINDS.SWARM:
        face(lead);
        for (let i = 0; i < k.targets; i++) {
          const e = pool[i % pool.length];
          this.shells.push({ kind: k, x: t.x, y: t.y, sx: t.x, sy: t.y, target: e, tx: e.x, ty: e.y, damage: dmg, age: 0, flight: 0, angle: t.angle + (k === KINDS.SWARM ? (i - 2.5) * .5 : 0) });
        }
        this.emit('LAUNCH', t.x, t.y, k.hue);
        break;
      case KINDS.MORTAR: {
        const flight = .3 + Math.hypot(lead.x - t.x, lead.y - t.y) / 340;
        const v = lead.freezeT > 0 ? 0 : lead.foe.speed * (lead.slowT > 0 ? 1 - lead.slow : 1);
        const [tx, ty] = this.level.track.at(Math.min(lead.d + v * flight, this.level.track.length));
        face({ x: tx, y: ty });
        this.shells.push({ kind: k, x: t.x, y: t.y, sx: t.x, sy: t.y, target: null, tx, ty, damage: dmg, age: 0, flight, angle: t.angle });
        this.emit('LAUNCH', t.x, t.y, k.hue);
        break;
      }
      case KINDS.STASIS:
        for (const e of pool) { if (e.freezeRest <= 0) { e.freezeT = .9; e.freezeRest = 3; } this.hurt(e, dmg, k.hue); }
        this.emit('FREEZE', t.x, t.y, k.hue, t.range);
        break;
      case KINDS.WELL:
        for (const e of pool) { if (e.pullRest <= 0) { e.d = Math.max(0, e.d - (e.boss ? 10 : 36)); e.pullRest = 5; this.put(e); } this.hurt(e, dmg, k.hue); }
        this.emit('PULL', t.x, t.y, k.hue, t.range);
        break;
      default: // needle, twin beam, splitter, coil
        face(lead);
        for (const e of pool.slice(0, k.targets)) {
          t.hits.push(e);
          if (k === KINDS.COIL) { e.slowT = 1.5; e.slow = e.boss ? .18 : .35; }
          this.hurt(e, dmg, k.hue);
          this.emit('HIT', e.x, e.y, k.hue);
        }
        t.shotT = .12;
        this.emit('SHOT', t.x, t.y, k.hue);
    }
  }
  /** Holds one target and burns hotter over time. */
  lance(t, dt) {
    let e = t.hits[0];
    if (!e || !this.reach(t, e)) {
      e = this.look(t)[0];
      t.hits = e ? [e] : [];
      t.heat = 0;
      if (!e) return;
      this.emit('SHOT', t.x, t.y, t.kind.hue);
    }
    t.fresh = false;
    t.shotT = .05;
    t.angle = Math.atan2(e.y - t.y, e.x - t.x);
    t.heat = Math.min(1, t.heat + dt / t.heatTimeAt(t.level));
    this.hurt(e, t.damage * (.3 + .7 * t.heat) * dt, t.kind.hue);
  }
  /** Moves a shell; true once it has landed. */
  fly(s, dt) {
    s.age += dt;
    if (s.kind === KINDS.MORTAR) {
      const k = Math.min(1, s.age / s.flight);
      s.x = s.sx + (s.tx - s.sx) * k;
      s.y = s.sy + (s.ty - s.sy) * k;
      if (k < 1) return false;
    } else {
      if (!s.target.gone) { s.tx = s.target.x; s.ty = s.target.y; }
      let turn = Math.atan2(s.ty - s.y, s.tx - s.x) - s.angle;
      while (turn > Math.PI) turn -= 2 * Math.PI;
      while (turn < -Math.PI) turn += 2 * Math.PI;
      const cap = (6 + s.age * 22) * dt;
      s.angle += Math.max(-cap, Math.min(cap, turn));
      s.x += Math.cos(s.angle) * 210 * dt;
      s.y += Math.sin(s.angle) * 210 * dt;
      if (Math.hypot(s.tx - s.x, s.ty - s.y) > 7 && s.age < 3) return false;
    }
    const r = s.kind.splash;
    for (const e of this.enemies) if (Math.hypot(e.x - s.x, e.y - s.y) <= r + e.radius * .5) this.hurt(e, s.damage, s.kind.hue);
    this.emit('BLAST', s.x, s.y, s.kind.hue, r);
    return true;
  }

  // ---- saving
  save() {
    const foe = e => [e.foe.id, e.hue, e.maxHp, e.reward];
    return JSON.stringify({
      v: 1, level: this.level.id, wave: this.wave, cash: this.cash, lives: this.lives, interest: this.interest, cores: this.cores, time: this.time,
      towers: this.towers.map(t => [t.kind.id, t.cx, t.cy, t.level, t.spent, t.fresh, t.aim]),
      enemies: this.enemies.filter(e => !e.gone).map(e => [...foe(e), e.hp, e.d, e.slowT, e.slow, e.freezeT, e.freezeRest, e.pullRest]),
      spawns: this.spawns.map(s => [...foe(s.enemy), s.at]),
    });
  }
  static load(text) {
    try {
      const s = JSON.parse(text);
      const g = new Game(LEVELS.find(l => l.id === s.level));
      if (s.v !== 1 || !g.level) return null;
      for (const k of ['wave', 'cash', 'lives', 'interest', 'cores', 'time']) if (Number.isFinite(s[k])) g[k] = s[k]; else return null;
      for (const [id, cx, cy, lvl, spent, fresh, aim] of s.towers) g.towers.push(Object.assign(new Tower(KINDS[id], cx, cy), { level: lvl, spent, fresh, aim }));
      for (const [f, h, m, r, hp, d, slowT, slow, freezeT, freezeRest, pullRest] of s.enemies) {
        const e = Object.assign(enemy(FOES[f], h, m, r), { hp, d, slowT, slow, freezeT, freezeRest, pullRest });
        g.put(e);
        g.enemies.push(e);
      }
      for (const [f, h, m, r, at] of s.spawns) g.spawns.push({ at, enemy: enemy(FOES[f], h, m, r) });
      g.boost();
      return g;
    } catch { return null; }
  }
}
