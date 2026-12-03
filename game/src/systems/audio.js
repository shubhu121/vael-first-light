/** Procedural soundscape: wind, water, a slow pad, night chimes and UI one-shots. No audio files. */
export function createAudio() {
  let ctx = null;
  let master = null;
  let volume = 0.7;
  let windGain = null;
  let windFilter = null;
  let waterGain = null;
  let padGain = null;
  let nightGain = null;
  let scanOsc = null;
  let scanGain = null;
  let noise = null;
  let nightTimer = 3;

  const now = () => ctx.currentTime;

  function noiseBuffer() {
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.5;
    }
    return buf;
  }

  function loopNoise() {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    src.start();
    return src;
  }

  function start() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      ctx = new AC();
    } catch {
      ctx = null;
      return;
    }
    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    master.gain.linearRampToValueAtTime(volume, now() + 2.5);
    noise = noiseBuffer();

    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.value = 420;
    windGain = ctx.createGain();
    windGain.gain.value = 0.16;
    loopNoise().connect(windFilter).connect(windGain).connect(master);

    const waterFilter = ctx.createBiquadFilter();
    waterFilter.type = 'bandpass';
    waterFilter.frequency.value = 1500;
    waterFilter.Q.value = 0.6;
    waterGain = ctx.createGain();
    waterGain.gain.value = 0;
    loopNoise().connect(waterFilter).connect(waterGain).connect(master);

    padGain = ctx.createGain();
    padGain.gain.value = 0.05;
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 700;
    padFilter.connect(padGain).connect(master);
    [73.42, 110.0, 174.61, 329.63].forEach((f, i) => {
      const o = ctx.createOscillator();
      o.type = i < 2 ? 'sine' : 'triangle';
      o.frequency.value = f;
      o.detune.value = (i - 1.5) * 4;
      const g = ctx.createGain();
      g.gain.value = i === 3 ? 0.12 : 0.3;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.05 + i * 0.023;
      const lg = ctx.createGain();
      lg.gain.value = i === 3 ? 0.08 : 0.18;
      lfo.connect(lg).connect(g.gain);
      o.connect(g).connect(padFilter);
      o.start();
      lfo.start();
    });

    nightGain = ctx.createGain();
    nightGain.gain.value = 0;
    nightGain.connect(master);

    scanOsc = ctx.createOscillator();
    scanOsc.type = 'sine';
    scanOsc.frequency.value = 420;
    scanGain = ctx.createGain();
    scanGain.gain.value = 0;
    scanOsc.connect(scanGain).connect(master);
    scanOsc.start();
  }

  function tone(freq, dur, gain, type = 'sine', dest = master, when = 0, slideTo = 0) {
    if (!ctx) return;
    const t = now() + when;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  function burst(freq, q, dur, gain) {
    if (!ctx) return;
    const t = now();
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(master);
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  return {
    start,
    setVolume(v) {
      volume = v;
      if (master) master.gain.setTargetAtTime(v, now(), 0.1);
    },
    suspend() {
      if (ctx && ctx.state === 'running') ctx.suspend();
    },
    resume() {
      if (ctx && ctx.state === 'suspended') ctx.resume();
    },
    /** @param s { water: 0..1 closeness to water, night: 0..1, speed: m/s, scanning: bool, progress: 0..1 } */
    update(dt, s) {
      if (!ctx) return;
      const t = now();
      windFilter.frequency.setTargetAtTime(380 + s.speed * 40 + Math.sin(t * 0.21) * 120, t, 0.4);
      windGain.gain.setTargetAtTime(0.13 + Math.min(0.12, s.speed * 0.014), t, 0.4);
      waterGain.gain.setTargetAtTime(s.water * 0.2, t, 0.3);
      nightGain.gain.setTargetAtTime(s.night * 0.5, t, 0.5);
      if (s.scanning) {
        scanOsc.frequency.setTargetAtTime(420 + s.progress * 520, t, 0.03);
        scanGain.gain.setTargetAtTime(0.05, t, 0.03);
      } else {
        scanGain.gain.setTargetAtTime(0, t, 0.05);
      }
      nightTimer -= dt;
      if (nightTimer <= 0) {
        nightTimer = 2.5 + Math.random() * 6;
        if (s.night > 0.3) {
          const f = [1318.5, 1568, 1975.5, 2349.3][Math.floor(Math.random() * 4)];
          tone(f, 1.6, 0.035, 'sine', nightGain);
        }
      }
    },
    step(surface) {
      if (surface === 'water') burst(620, 0.8, 0.28, 0.22);
      else if (surface === 'grass') burst(950, 0.7, 0.16, 0.12);
      else burst(1700, 1.4, 0.09, 0.14);
    },
    scanDone() {
      tone(880, 0.9, 0.09);
      tone(1318.5, 1.3, 0.08, 'sine', master, 0.12);
      tone(1760, 1.6, 0.05, 'sine', master, 0.24);
    },
    pulse() {
      tone(190, 0.9, 0.2, 'sine', master, 0, 55);
      burst(500, 0.5, 1.1, 0.12);
    },
    mote() {
      tone(1318.5, 0.8, 0.08);
      tone(1975.5, 1.1, 0.06, 'sine', master, 0.07);
    },
    complete() {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, 2.2, 0.07, 'sine', master, i * 0.16));
    },
    ui() {
      tone(660, 0.12, 0.04);
    }
  };
}
