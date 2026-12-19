// A little WebAudio engine: a puttering prop whose note follows the
// throttle, a brass chime for a clean ring, a soft thump for the crate.
// Everything is synthesised; M mutes.

export function makeAudio() {
  let ctx = null, engineOsc = null, engineGain = null, muted = false;
  function ensure() {
    if (ctx || muted) return;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass'; filter.frequency.value = 420;
      engineGain = ctx.createGain(); engineGain.gain.value = 0.0;
      engineOsc.connect(filter).connect(engineGain).connect(ctx.destination);
      engineOsc.start();
    } catch { ctx = null; }
  }
  function tone(freq, dur, type = 'sine', gain = 0.12, slide = 0) {
    if (!ctx || muted) return;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), ctx.currentTime + dur);
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    o.connect(g).connect(ctx.destination);
    o.start(); o.stop(ctx.currentTime + dur);
  }
  return {
    start() { ensure(); if (ctx && ctx.state === 'suspended') ctx.resume(); },
    toggleMute() { muted = !muted; if (engineGain) engineGain.gain.value = 0; return muted; },
    engine(throttle, speed) {
      if (!ctx || muted) return;
      engineOsc.frequency.value = 52 + throttle * 88 + speed * 0.35;
      engineGain.gain.value = 0.018 + throttle * 0.05;
    },
    ring(combo) { tone(880 + combo * 90, 0.35, 'sine', 0.14); tone(1320 + combo * 90, 0.45, 'sine', 0.08); },
    drop() { tone(300, 0.4, 'triangle', 0.1, -180); },
    thump(good) { tone(good ? 190 : 110, 0.3, 'sine', 0.16, -60); if (good) tone(660, 0.4, 'sine', 0.1); },
    alarm() { tone(1180, 0.16, 'square', 0.05); },
    fanfare() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.5, 'triangle', 0.12), i * 130)); },
  };
}
