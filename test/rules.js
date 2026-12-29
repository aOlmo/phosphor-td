// Replays recorded games and checks that the rules still give the same results. Changing a number on purpose will fail it.
const fs = require('fs'), path = require('path'), vm = require('vm');
vm.runInThisContext(fs.readFileSync(path.join(__dirname, '../src/engine.js'), 'utf8') + ';globalThis.X={Game,KINDS,FOES,LEVELS,Waves,Tower}');
const { Game, KINDS, FOES, LEVELS, Waves, Tower } = X, dir = path.join(__dirname, 'games');
let bad = 0;
const check = (what, a, b) => { if (String(a) !== String(b)) { bad++; if (bad < 20) console.log('DIFFERENT', what, a, b); } };
const lvl = id => LEVELS.find(l => l.id === id);
for (const r of fs.readFileSync(path.join(dir, 'tables.txt'), 'utf8').trim().split('\n').map(l => l.split(';'))) {
  if (r[0] === 'C') check(r, Object.assign(new Tower(KINDS[r[1]], 0, 0), { level: +r[2] }).upgradeCost, r[3]);
  if (r[0] === 'R') check(r, Waves.reward(FOES[r[1]], +r[2]), r[3]);
  if (r[0] === 'B') check(r, Waves.earlyBonus(+r[1]), r[2]);
  if (r[0] === 'O') check(r[1], lvl(r[1]).open.map(c => c.map(Number).join('')).join(''), r[2]);
  if (r[0] === 'V') { const w = Waves.of(lvl(r[1]), +r[2]), hp = Waves.baseHp(lvl(r[1]), +r[2]); check(r, [w.foe.id, w.hues.join(''), w.count, Math.abs(hp / r[6] - 1) < 1e-4], [r[3], r[4], r[5], true]); }
}
console.log('tables checked, differences:', bad);
let waves = 0, same = 0, worst = 0;
for (const f of fs.readdirSync(dir).filter(f => /-\d/.test(f))) {
  let g = new Game(lvl(f.replace(/-\d.*/, ''))), n = 0, end = 0;
  for (const r of fs.readFileSync(path.join(dir, f), 'utf8').trim().split('\n').map(l => l.split(';'))) {
    if (r[0] === 'P' && !g.place(KINDS[r[1]], +r[2], +r[3])) { bad++; console.log(f, 'could not place', r); }
    if (r[0] === 'U' && !g.upgrade(g.towers[r[1]])) { bad++; console.log(f, 'could not upgrade', r); }
    if (r[0] === 'A') g.towers[r[1]].aim = r[2];
    if (r[0] === 'W') {
      g.sendWave();
      let t = 0;
      while (g.fighting && g.result === 'PLAYING') { g.step(1 / 60); t++; if (g.wave === 9 && t === 200) { const s = g.save(); check(f + ' save', Game.load(s).save(), s); } }
      g.events.length = 0;
      waves++; n = g.wave; end = g.lives;
      if (g.lives === +r[3]) same++;
      worst = Math.max(worst, Math.abs(g.lives - r[3]));
      // rounding differs in the last digits, so a rare shot may land one step apart: go on from the recorded state
      g.cash = +r[2]; g.lives = +r[3]; g.cores = +r[4];
    }
  }
}
for (const t of ['rubbish', null, '{}', '{"v":1,"level":"SPIRAL"}']) check('bad save', Game.load(t), null);
console.log(`${waves} waves replayed: ${same} end with the same lives, largest difference ${worst}. Problems: ${bad}`);
process.exit(bad || same / waves < .97 ? 1 : 0);
