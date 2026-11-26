// Synthesised engine sound: a sawtooth hum whose pitch follows throttle,
// wind noise that grows with speed, and a soft chime when a ring is passed.
// No audio files, no network — everything is built with WebAudio.

export function createSound() {
  let ctx = null;
  let engine = null;
  let engineGain = null;
  let wind = null;
  let windGain = null;
  let windFilter = null;
  let muted = false;
  let started = false;

  function ensure() {
    if (started) return;
    started = true;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      engine = ctx.createOscillator();
      engine.type = 'sawtooth';
      engine.frequency.value = 55;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      const engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 320;
      engine.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(ctx.destination);
      engine.start();
      // Wind: looped noise through a band-pass filter.
      const length = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
      wind = ctx.createBufferSource();
      wind.buffer = buffer;
      wind.loop = true;
      windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 700;
      windFilter.Q.value = 0.6;
      windGain = ctx.createGain();
      windGain.gain.value = 0;
      wind.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(ctx.destination);
      wind.start();
    } catch {
      ctx = null;
    }
  }

  function update(throttle, speed, flying) {
    if (!ctx || muted) return;
    const now = ctx.currentTime;
    const targetEngine = flying ? 0.045 + throttle * 0.05 : 0;
    engineGain.gain.setTargetAtTime(targetEngine, now, 0.2);
    engine.frequency.setTargetAtTime(52 + throttle * 68 + speed * 0.12, now, 0.15);
    windGain.gain.setTargetAtTime(flying ? Math.min(0.09, speed * 0.0007) : 0, now, 0.3);
    windFilter.frequency.setTargetAtTime(500 + speed * 6, now, 0.2);
  }

  function chime() {
    if (!ctx || muted) return;
    const now = ctx.currentTime;
    [880, 1318].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.12, now + i * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 0.5);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.09);
      osc.stop(now + i * 0.09 + 0.55);
    });
  }

  function thud() {
    if (!ctx || muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(90, now);
    osc.frequency.exponentialRampToValueAtTime(35, now + 0.3);
    gain.gain.setValueAtTime(0.3, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.4);
  }

  function toggleMute() {
    muted = !muted;
    if (ctx) {
      const now = ctx.currentTime;
      engineGain.gain.setTargetAtTime(0, now, 0.05);
      windGain.gain.setTargetAtTime(0, now, 0.05);
    }
    return muted;
  }

  return { ensure, update, chime, thud, toggleMute, isMuted: () => muted };
}
