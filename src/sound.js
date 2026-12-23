// All sound is made here, in the browser: a crowd that follows the game, the boot, the gloves and the whistle.
export function buildSound(ctx = null) {
  let master, bed, noise, on = true, mood = 0;
  const now = () => ctx.currentTime;
  function open() {
    if (ctx && ctx.state !== 'running' && !ctx.startRendering) ctx.resume();
    if (master) return;
    const A = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!ctx && !A) return; ctx ??= new A();
    const squash = ctx.createDynamicsCompressor(); squash.threshold.value = -7; squash.knee.value = 5; squash.ratio.value = 10; squash.attack.value = 0.002; squash.connect(ctx.destination);
    master = ctx.createGain(); master.gain.value = on ? 0.8 : 0; master.connect(squash);
    noise = ctx.createBuffer(1, ctx.sampleRate * 5, ctx.sampleRate); const d = noise.getChannelData(0); let b0 = 0, b1 = 0, b2 = 0; // pink, closer to a crowd than white
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b0 = 0.997 * b0 + 0.029 * w; b1 = 0.985 * b1 + 0.032 * w; b2 = 0.95 * b2 + 0.048 * w; d[i] = (b0 + b1 + b2 + w * 0.05) * 1.6; }
    bed = ctx.createGain(); bed.gain.value = 0.1; bed.connect(master);
    for (const [f, q, g, wob] of [[420, 0.6, 1, 0.11], [950, 0.8, 0.7, 0.23], [2100, 0.9, 0.22, 0.37]]) {
      const s = hiss(f, q), v = ctx.createGain(), lfo = ctx.createOscillator(), depth = ctx.createGain(); v.gain.value = g; lfo.frequency.value = wob; depth.gain.value = g * 0.3; lfo.connect(depth).connect(v.gain); lfo.start(); s.out.connect(v).connect(bed); s.src.start(0, Math.random() * 4);
    }
  }
  function hiss(f, q, type = 'bandpass') { const src = ctx.createBufferSource(), out = ctx.createBiquadFilter(); src.buffer = noise; src.loop = true; out.type = type; out.frequency.value = f; out.Q.value = q; src.connect(out); return { src, out }; }
  function env(peak, rise, fall, at = now()) { const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(peak, at + rise); g.gain.exponentialRampToValueAtTime(0.0001, at + rise + fall); g.connect(master); return g; }
  function burst(f, q, peak, rise, fall, f2 = f) { const s = hiss(f, q); s.out.frequency.exponentialRampToValueAtTime(f2, now() + rise + fall); s.out.connect(env(peak, rise, fall)); s.src.start(now(), Math.random() * 4); s.src.stop(now() + rise + fall + 0.05); }
  function tone(f, f2, peak, fall, type = 'sine') { const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, now()); o.frequency.exponentialRampToValueAtTime(f2, now() + fall); o.connect(env(peak, 0.004, fall)); o.start(); o.stop(now() + fall + 0.05); }
  function voices(vowel, from, to, peak, rise, fall) { // many throats on one vowel
    const g = env(peak, rise, fall), end = now() + rise + fall;
    for (const [f, q, v] of vowel) {
      const band = ctx.createBiquadFilter(), v2 = ctx.createGain(); band.type = 'bandpass'; band.frequency.value = f; band.Q.value = q; v2.gain.value = v; band.connect(v2).connect(g);
      for (let i = 0; i < 9; i++) { const o = ctx.createOscillator(), k = 0.72 + Math.random() * 0.75; o.type = 'sawtooth'; o.frequency.setValueAtTime(from * k, now()); o.frequency.linearRampToValueAtTime(to * k, end); o.detune.value = Math.random() * 60 - 30; o.connect(band); o.start(now() + Math.random() * 0.12); o.stop(end); }
    }
  }
  const OH = [[430, 5, 0.5], [820, 7, 0.3]], AH = [[750, 4, 0.5], [1220, 6, 0.35]];
  const play = (f) => (...a) => { if (master && on) f(...a); };
  return {
    open, get on() { return on; },
    set(v) { on = v; if (master) master.gain.setTargetAtTime(v ? 0.8 : 0, now(), 0.03); },
    sleep(v) { if (ctx && master) v ? ctx.suspend() : ctx.resume(); },
    mood(v) { if (master && Math.abs(v - mood) > 0.02) { mood = v; bed.gain.setTargetAtTime(0.07 + v * 0.22, now(), 0.5); } }, // 0 calm, 1 on their feet
    whistle: play(() => { for (const f of [2750, 2920]) { const o = ctx.createOscillator(), t = ctx.createOscillator(), d = ctx.createGain(); o.frequency.value = f; t.frequency.value = 34; d.gain.value = 70; t.connect(d).connect(o.frequency); o.connect(env(0.13, 0.02, 0.42)); o.start(); t.start(); o.stop(now() + 0.5); t.stop(now() + 0.5); } }),
    kick: play((hard = 0.5) => { tone(150, 46, 1.3 + hard * 0.6, 0.38); burst(1500, 0.8, 1.6, 0.002, 0.16); }),
    save: play((big) => { tone(230, 80, 1, 0.24); burst(1900, 1, 1.8, 0.002, 0.18); voices(OH, 210, 165, big ? 1 : 0.6, 0.12, big ? 1.7 : 1.1); burst(1300, 0.6, big ? 0.9 : 0.5, 0.25, big ? 2.4 : 1.3); }),
    goal: play(() => { burst(500, 0.7, 0.35, 0.03, 0.3); voices(AH, 180, 235, 1.1, 0.18, 1.9); burst(1000, 0.5, 1, 0.2, 2.2, 1500); }),
  };
}
