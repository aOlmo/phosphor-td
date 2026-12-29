// Sound effects, made from scratch the first time the player touches the game: browsers allow no sound before that.
const Sound = (() => {
  const RATE = 22050;
  let ctx = null, out = null;
  const buffers = {}, last = {};
  const make = (dur, vol, f) => {
    const n = Math.floor(RATE * dur), b = ctx.createBuffer(1, n, RATE), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.max(-1, Math.min(1, f(i / RATE, i / n) * vol * Math.min(1, (1 - i / n) * 12, i / 40)));
    return b;
  };
  const sine = Math.sin, square = p => Math.sin(p) > 0 ? .6 : -.6;
  const sweep = (a, b, shape = sine) => { let p = 0; return (t, k) => { p += TAU * a * (b / a) ** k / RATE; return shape(p) * (1 - k) ** 1.6; }; };
  const noise = c => { let v = 0; return (t, k) => { v += (Math.random() * 2 - 1 - v) * c * (1 - k * .8); return v * 2.2 * (1 - k) ** 2; }; };
  const both = (a, b, m) => (t, k) => a(t, k) + m * b(t, k);
  const notes = (ns, s) => t => { const i = Math.min(ns.length - 1, Math.floor(t / s)); return (sine(TAU * ns[i] * t) + sine(TAU * ns[i] * 2 * t) / 2) * Math.exp(-(t - i * s) * 7) * .6; };
  const zap = sweep(900, 240, square);
  // name: [seconds, loudness in the file, wave, playing volume, shortest gap in ms]
  const LIST = {
    laser: [.09, .22, sweep(1900, 700), .3, 90], zap: [.14, .2, (t, k) => zap(t, k) * (.6 + .4 * sine(t * 900)), .4, 130],
    launch: [.16, .4, noise(.35), .5, 120], blast: [.4, .55, both(noise(.16), sweep(130, 40), .7), .55, 130],
    kill: [.12, .25, sweep(520, 1250), .5, 70], leak: [.35, .35, sweep(330, 110, square), .9, 150],
    place: [.12, .4, (t, k) => (sine(TAU * 660 * t) + sine(TAU * 990 * t)) * .5 * (1 - k) ** 2, .8, 0], tap: [.04, .25, sweep(1400, 900), .6, 0],
    wave: [.4, .35, notes([330, 440, 660], .09), .8, 0], win: [1.4, .5, notes([440, 554, 659, 880, 1109], .16), 1, 0],
    lose: [1.2, .5, notes([440, 370, 311, 220], .22), 1, 0], boss: [.9, .6, both(noise(.2), sweep(300, 50), .8), 1, 0],
  };
  return {
    on: true,
    /** Call from a tap, click or key press. */
    unlock() {
      if (ctx) { if (ctx.state !== 'running') ctx.resume().catch(() => {}); return; }
      const A = window.AudioContext || window.webkitAudioContext;
      if (!A) return;
      try {
        ctx = new A(); out = ctx.createDynamicsCompressor(); out.connect(ctx.destination);
        for (const n in LIST) buffers[n] = make(LIST[n][0], LIST[n][1], LIST[n][2]);
      } catch { ctx = null; }
    },
    play(name) {
      const now = performance.now();
      if (!this.on || !ctx || ctx.state !== 'running' || now - (last[name] || -1e9) < LIST[name][4]) return;
      last[name] = now;
      const s = ctx.createBufferSource(), g = ctx.createGain();
      s.buffer = buffers[name]; g.gain.value = LIST[name][3];
      s.connect(g).connect(out); s.start();
    },
  };
})();
