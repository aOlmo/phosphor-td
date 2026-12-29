// Plays the browser version with a real mouse, finger and keyboard, and saves pictures to test/screens. Needs Playwright.
const { chromium } = require('playwright'), fs = require('fs'), path = require('path'), assert = require('assert');
const url = 'file://' + path.join(__dirname, '../docs/index.html'), dir = path.join(__dirname, 'screens');
fs.mkdirSync(dir, { recursive: true });
const errors = [];
const busy = `(id, wave, secs) => { const g = new Game(LEVELS.find(l => l.id === id)); g.cash = 1e6; g.cores = 4; let s = 4; const r = n => (s = s * 16807 % 2147483647) % n;
  const cells = []; for (let x = 0; x < COLS; x++) for (let y = 0; y < ROWS; y++) if (g.canPlace(x, y)) cells.push([x, y]);
  cells.sort((a, b) => g.level.track.distanceTo((a[0] + .5) * CELL, (a[1] + .5) * CELL) - g.level.track.distanceTo((b[0] + .5) * CELL, (b[1] + .5) * CELL));
  SHOP.forEach((k, i) => { for (let n = 0; n < (i < 4 ? 3 : 2); n++) { const f = cells.filter(c => g.canPlace(...c)); g.place(k, ...f[r(60)]); } });
  g.wave = wave - 1; g.towers.forEach(t => { for (let i = 0; i < Math.floor(wave / 9); i++) g.upgrade(t); }); g.sendWave(); for (let i = 0; i < secs * 60; i++) g.step(1 / 60); g.events = []; g.cash = 1385; start(g); }`;
async function open(b, o) { const c = await b.newContext(o), p = await c.newPage(); p.on('pageerror', e => errors.push(String(e))); p.on('console', m => m.type() === 'error' && errors.push(m.text())); await p.goto(url); await p.waitForTimeout(300); return p; }
const shot = (p, n) => p.screenshot({ path: path.join(dir, n + '.png') });
(async () => {
  const b = await chromium.launch();
  await Promise.all([desktop(b), phone(b), rotate(b)]);
  await b.close();
  assert.deepStrictEqual(errors, []);
  console.log('browser checks passed');
})().catch(e => { console.error(e); process.exit(1); });

async function desktop(b) {
  const p = await open(b, { viewport: { width: 1280, height: 720 } });
  const click = async (x, y) => { const [k] = await p.evaluate(() => [u]); await p.mouse.move(x * k, y * k); await p.mouse.down(); await p.mouse.up(); };
  const cell = async (x, y) => { const [ox, oy] = await p.evaluate(() => [bx, by]); return [ox + (x + .5) * 32, oy + (y + .5) * 32]; };
  await shot(p, 'title');
  const top = await p.evaluate(() => (vh - 412) / 2);
  await click(165, top + 188); assert.equal(await p.evaluate(() => ui.screen), 'maps'); await shot(p, 'maps');
  await click(160, top + 140); assert.equal(await p.evaluate(() => ui.game.level.id), 'SWITCHBACK');
  await p.keyboard.press('1'); assert.equal(await p.evaluate(() => ui.building.id), 'NEEDLE');
  await click(...await cell(4, 1)); assert.equal(await p.evaluate(() => ui.game.towers.length), 1);
  await click(...await cell(4, 3)); assert.equal(await p.evaluate(() => ui.game.cash), 120);
  await p.keyboard.press('Escape'); // put the needle away
  const s = await p.evaluate(() => u), px = await p.evaluate(() => panel.x), c = await cell(6, 3);
  await p.mouse.move((px + 180) * s, 30 * s); await p.mouse.down(); await p.mouse.move(c[0] * s, c[1] * s, { steps: 5 }); await shot(p, 'placing'); await p.mouse.up();
  assert.equal(await p.evaluate(() => ui.game.towerAt(6, 3)?.kind.id), 'SPLITTER', 'dragged out of the shop');
  await p.keyboard.press(' '); assert.equal(await p.evaluate(() => ui.game.wave), 1);
  await p.keyboard.press('f'); await p.keyboard.press('f'); assert.equal(await p.evaluate(() => ui.speed), 3);
  await p.waitForTimeout(4500); assert(await p.evaluate(() => ui.game.cash) > 20, 'enemies were beaten');
  await click(...await cell(4, 1)); assert.equal(await p.evaluate(() => ui.chosen.kind.id), 'NEEDLE'); await shot(p, 'first-wave');
  await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); assert(await p.evaluate(() => ui.paused));
  await p.reload(); await p.waitForTimeout(300); await click(165, top + 188);
  assert.deepStrictEqual(await p.evaluate(() => [ui.screen, ui.game.wave, ui.game.towers.length, ui.paused]), ['game', 1, 3, true], 'the game survives a reload');
  await p.keyboard.press('Escape');
  for (const [id, w, t, n] of [['SWITCHBACK', 28, 9, 'battle'], ['SPIRAL', 30, 12, 'boss']]) { await p.evaluate(`(${busy})('${id}', ${w}, ${t})`); await p.waitForTimeout(500); await shot(p, n); }
  await p.evaluate(() => { ui.chosen = ui.game.towers.find(t => t.kind.id === 'LANCE'); render(); }); await shot(p, 'upgrade');
  // how long one busy frame takes, on this machine without a graphics chip
  console.log('ms to draw a boss fight', await p.evaluate(() => { const t = performance.now(); for (let i = 0; i < 40; i++) { advance(.016); render(); } c.getImageData(0, 0, 1, 1); return ((performance.now() - t) / 40).toFixed(1); }));
  await p.evaluate(() => { const g = new Game(LEVELS[2]); g.wave = 40; g.lives = 14; start(g); }); await p.waitForTimeout(1300); await shot(p, 'won');
  assert.equal(await p.evaluate(() => totalStars()), 2);
  for (const n of ['towers', 'settings']) { await p.evaluate(s => show(s), n); await p.waitForTimeout(100); await shot(p, n); }
}
async function phone(b) {
  const p = await open(b, { viewport: { width: 390, height: 700 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const tap = async f => { const [x, y] = await p.evaluate(f); await p.touchscreen.tap(x, y); await p.waitForTimeout(60); };
  const hit = i => `(() => { render(); const h = hits.at(${i}); return [(h.l + h.r) / 2 * u, (h.t + h.b) / 2 * u]; })()`;
  await shot(p, 'phone-title');
  await tap(hit(0)); assert.equal(await p.evaluate(() => ui.screen), 'maps'); await shot(p, 'phone-maps');
  await tap(hit(1)); assert.equal(await p.evaluate(() => ui.screen), 'game');
  await tap(hit(2)); assert.equal(await p.evaluate(() => ui.building?.id), 'NEEDLE');
  await tap('[(bx + 4.5 * 32) * u, (by + 1.5 * 32) * u]'); assert.equal(await p.evaluate(() => ui.game.towers.length), 1, 'touch builds');
  await tap(hit(-1)); assert.equal(await p.evaluate(() => ui.game.wave), 1);
  await p.evaluate(`(${busy})('DIAMOND', 24, 9)`); await p.waitForTimeout(400); await shot(p, 'phone-battle');
  await p.evaluate(() => { back(); render(); }); await shot(p, 'phone-paused');
  for (const n of ['towers', 'settings']) { await p.evaluate(s => show(s), n); await p.waitForTimeout(100); await shot(p, 'phone-' + n); }
}
async function rotate(b) {
  const p = await open(b, { viewport: { width: 700, height: 760 } });
  await shot(p, 'pane-title'); await p.evaluate(`(${busy})('ZIGZAG', 14, 8)`); await p.waitForTimeout(300); await shot(p, 'pane-battle');
  await p.setViewportSize({ width: 844, height: 390 }); await p.waitForTimeout(300); await shot(p, 'landscape-battle');
  // every map runs to an end
  const ends = await p.evaluate(() => LEVELS.map(l => { const g = new Game(l); start(g); for (let n = 0; g.result === 'PLAYING' && n < 40000; n++) { if (n % 400 === 1) g.sendWave(); advance(.05); if (n % 100 === 0) render(); } return g.result; }));
  assert.deepStrictEqual(ends, Array(6).fill('LOST'));
}
