// Gol Senja — sound: WebAudio synth only, no audio files. Whistle, kick thump,
// crowd cheer (filtered noise) and a short goal jingle. Everything is created
// lazily on the first user gesture; M toggles mute.

export function createAudio() {
  let ctx = null;
  let muted = false;

  function ensure() {
    if (!ctx) {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        ctx = new AC();
      } catch {
        ctx = null;
      }
    }
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  function tone(freq, dur, type, gain, when = 0) {
    const c = ensure();
    if (!c || muted) return;
    const t0 = c.currentTime + when;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(g).connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  function noiseBurst(dur, gain, filterFreq) {
    const c = ensure();
    if (!c || muted) return;
    const len = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = c.createBufferSource();
    src.buffer = buf;
    const filter = c.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    filter.Q.value = 0.8;
    const g = c.createGain();
    g.gain.value = gain;
    src.connect(filter).connect(g).connect(c.destination);
    src.start();
  }

  return {
    unlock() {
      ensure();
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    isMuted() {
      return muted;
    },
    // Two short blasts: kickoff, halftime, full-time.
    whistle(long = false) {
      tone(2350, long ? 0.9 : 0.28, 'square', 0.05);
      tone(2350, long ? 0.9 : 0.28, 'square', 0.05, long ? 0 : 0.32);
      if (long) tone(2350, 0.9, 'square', 0.05, 1.0);
    },
    // Low thump when a foot meets the ball.
    kick(power = 0.5) {
      const c = ensure();
      if (!c || muted) return;
      const t0 = c.currentTime;
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(160 + power * 60, t0);
      osc.frequency.exponentialRampToValueAtTime(55, t0 + 0.12);
      g.gain.setValueAtTime(0.18 + power * 0.12, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.14);
      osc.connect(g).connect(c.destination);
      osc.start(t0);
      osc.stop(t0 + 0.16);
    },
    // Crowd roar: noise swell, louder on a goal.
    cheer(big = false) {
      noiseBurst(big ? 1.6 : 0.7, big ? 0.22 : 0.1, big ? 900 : 700);
    },
    // Little rising arpeggio when the net ripples.
    goalJingle() {
      [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, 'triangle', 0.09, i * 0.11));
    },
  };
}
