// Built-in synth: a voice engine per module, feeding one effects chain.
// Plain Web Audio nodes, no worklets, so it runs anywhere a browser does.

const midiToHz = (n) => 440 * 2 ** ((n - 69) / 12);

// Each sound: oscillators (ratio is a frequency multiple), optional FM on the
// first oscillator, optional low-pass with a decaying envelope, and an ADSR.
const SOUNDS = {
  keys: {
    tines: {
      oscs: [{ type: 'sine', gain: 1 }, { type: 'sine', ratio: 2, gain: 0.14 }, { type: 'sine', ratio: 4, gain: 0.03 }],
      fm: { ratio: 1, index: 0.6, decay: 0.4, sustain: 0.5 },
      env: { a: 0.028, d: 2.6, s: 0, r: 0.25 }, gain: 0.5,
    },
    felt: {
      oscs: [{ type: 'triangle', gain: 1 }, { type: 'sine', ratio: 2, gain: 0.25 }, { type: 'sine', ratio: 3, gain: 0.07 }],
      filter: { cutoff: 1100, env: 700, decay: 0.5, q: 0.4 },
      env: { a: 0.035, d: 2.2, s: 0, r: 0.3 }, gain: 0.55,
    },
    pluck: {
      oscs: [{ type: 'sawtooth', gain: 0.6 }, { type: 'square', detune: 7, gain: 0.3 }],
      filter: { cutoff: 480, env: 4200, decay: 0.16, q: 2 },
      env: { a: 0.002, d: 0.55, s: 0, r: 0.15 }, gain: 0.4,
    },
    organ: {
      oscs: [{ type: 'sine', gain: 1 }, { type: 'sine', ratio: 2, gain: 0.5 }, { type: 'sine', ratio: 3, gain: 0.28 }, { type: 'sine', ratio: 4, gain: 0.12 }],
      env: { a: 0.008, d: 0.1, s: 1, r: 0.07 }, gain: 0.28,
    },
  },
  bass: {
    round: {
      oscs: [{ type: 'sawtooth', gain: 0.7 }, { type: 'sine', gain: 0.6 }],
      filter: { cutoff: 240, env: 300, decay: 0.3, q: 1 },
      env: { a: 0.02, d: 0.4, s: 0.75, r: 0.14 }, gain: 0.75,
    },
    sub: {
      oscs: [{ type: 'sine', gain: 1 }, { type: 'triangle', gain: 0.2 }],
      env: { a: 0.02, d: 0.3, s: 0.9, r: 0.16 }, gain: 0.9,
    },
    pick: {
      oscs: [{ type: 'square', gain: 0.5 }, { type: 'sawtooth', gain: 0.4 }],
      filter: { cutoff: 220, env: 2200, decay: 0.12, q: 3 },
      env: { a: 0.002, d: 0.5, s: 0.25, r: 0.1 }, gain: 0.7,
    },
  },
  arp: {
    pluck: {
      oscs: [{ type: 'sawtooth', gain: 0.6 }, { type: 'triangle', gain: 0.4 }],
      filter: { cutoff: 700, env: 5000, decay: 0.12, q: 2.5 },
      env: { a: 0.002, d: 0.4, s: 0, r: 0.12 }, gain: 0.4,
    },
    bell: {
      oscs: [{ type: 'sine', gain: 1 }],
      fm: { ratio: 3.5, index: 2.2, decay: 0.5, sustain: 0.05 },
      env: { a: 0.002, d: 1.2, s: 0, r: 0.4 }, gain: 0.35,
    },
    square: {
      oscs: [{ type: 'square', gain: 0.5 }, { type: 'square', detune: -9, gain: 0.3 }],
      filter: { cutoff: 1500, env: 1500, decay: 0.2, q: 1 },
      env: { a: 0.003, d: 0.25, s: 0.5, r: 0.08 }, gain: 0.3,
    },
  },
  pad: {
    warm: {
      oscs: [{ type: 'sawtooth', detune: -9, gain: 0.5 }, { type: 'sawtooth', detune: 9, gain: 0.5 }, { type: 'sine', ratio: 0.5, gain: 0.3 }],
      filter: { cutoff: 700, env: 0, decay: 1, q: 0.7 },
      env: { a: 0.5, d: 1, s: 0.85, r: 1.4 }, gain: 0.22,
    },
    strings: {
      oscs: [{ type: 'sawtooth', detune: -13, gain: 0.45 }, { type: 'sawtooth', detune: 12, gain: 0.45 }, { type: 'sawtooth', ratio: 2, detune: 4, gain: 0.18 }],
      filter: { cutoff: 2200, env: 0, decay: 1, q: 0.5 },
      env: { a: 0.28, d: 1, s: 0.9, r: 0.9 }, gain: 0.2,
    },
    glass: {
      oscs: [{ type: 'sine', gain: 1 }, { type: 'triangle', ratio: 2, detune: 5, gain: 0.2 }],
      fm: { ratio: 2, index: 0.9, decay: 2.5, sustain: 0.5 },
      env: { a: 0.7, d: 2, s: 0.8, r: 2.2 }, gain: 0.3,
    },
  },
  lead: {
    soft: {
      oscs: [{ type: 'triangle', gain: 1 }, { type: 'sine', ratio: 2, gain: 0.12 }],
      filter: { cutoff: 1500, env: 500, decay: 0.3, q: 0.5 },
      env: { a: 0.03, d: 0.6, s: 0.8, r: 0.25 }, gain: 0.5,
    },
    reed: {
      oscs: [{ type: 'square', gain: 0.5 }, { type: 'sine', gain: 0.5 }],
      filter: { cutoff: 1100, env: 600, decay: 0.25, q: 1.2 },
      env: { a: 0.04, d: 0.5, s: 0.85, r: 0.2 }, gain: 0.42,
    },
    bright: {
      oscs: [{ type: 'sawtooth', detune: -6, gain: 0.5 }, { type: 'sawtooth', detune: 6, gain: 0.5 }],
      filter: { cutoff: 1400, env: 2200, decay: 0.35, q: 1.5 },
      env: { a: 0.012, d: 0.5, s: 0.75, r: 0.22 }, gain: 0.32,
    },
  },
};

const MAX_VOICES = 48;

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.voices = new Map(); // "module:note" -> voices, oldest first
    this.all = new Set();
    this.sounds = { keys: 'tines', bass: 'round', arp: 'pluck', pad: 'warm', lead: 'soft' };
    this.tones = { keys: 0.5, bass: 0.5, arp: 0.5, pad: 0.5, lead: 0.5 };
  }

  get running() {
    return !!this.ctx && this.ctx.state === 'running';
  }

  // Must be called from a click or key press.
  async start(state) {
    if (!this.ctx) {
      // On iPhone and iPad a page's sound obeys the ring/silent switch unless the
      // page says it is for playback, which an instrument is.
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* not offered here */ }
      const Ctx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new Ctx({ latencyHint: 'interactive' });
      this.build();
      this.applyState(state);
    }
    if (this.ctx.state !== 'running') await this.ctx.resume();
    return this.running;
  }

  build() {
    const ctx = this.ctx;
    const g = (v = 1) => { const n = ctx.createGain(); n.gain.value = v; return n; };

    // One shared pitch-bend signal, in cents, wired to every oscillator.
    this.bendNode = ctx.createConstantSource();
    this.bendNode.offset.value = 0;
    this.bendNode.start();

    this.buses = {};
    this.mix = g();
    for (const m of Object.keys(SOUNDS)) {
      this.buses[m] = g(0.8);
      this.buses[m].connect(this.mix);
    }

    // Drive
    this.drivePre = g();
    this.shaper = ctx.createWaveShaper();
    const curve = new Float32Array(2048);
    for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh((i / (curve.length - 1)) * 2 - 1);
    this.shaper.curve = curve;
    this.shaper.oversample = '2x';
    this.drivePost = g();

    // One-knob filter: low-pass below centre, high-pass above.
    this.lp = ctx.createBiquadFilter();
    this.lp.type = 'lowpass';
    this.lp.Q.value = 0.9;
    this.hp = ctx.createBiquadFilter();
    this.hp.type = 'highpass';
    this.hp.Q.value = 0.9;

    // Tape: a short delay whose length wobbles, plus some treble loss.
    this.tape = ctx.createDelay(0.05);
    this.tape.delayTime.value = 0.004;
    this.tapeTone = ctx.createBiquadFilter();
    this.tapeTone.type = 'lowpass';
    this.wow = ctx.createOscillator();
    this.wow.frequency.value = 0.55;
    this.wowDepth = g(0);
    this.flutter = ctx.createOscillator();
    this.flutter.frequency.value = 6.3;
    this.flutterDepth = g(0);
    this.wow.connect(this.wowDepth).connect(this.tape.delayTime);
    this.flutter.connect(this.flutterDepth).connect(this.tape.delayTime);
    this.wow.start();
    this.flutter.start();

    this.mix.connect(this.drivePre).connect(this.shaper).connect(this.drivePost)
      .connect(this.lp).connect(this.hp).connect(this.tape).connect(this.tapeTone);

    // Delay and reverb sends
    this.sum = g();
    this.tapeTone.connect(this.sum);

    this.delaySend = g(0);
    this.delay = ctx.createDelay(2);
    this.delayFb = g(0.4);
    this.delayTone = ctx.createBiquadFilter();
    this.delayTone.type = 'lowpass';
    this.delayTone.frequency.value = 2600;
    this.tapeTone.connect(this.delaySend).connect(this.delay);
    this.delay.connect(this.delayTone).connect(this.delayFb).connect(this.delay);
    this.delayTone.connect(this.sum);

    this.reverbSend = g(0);
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.impulse(2.8);
    this.tapeTone.connect(this.reverbSend).connect(this.reverb).connect(this.sum);
    this.delayTone.connect(this.reverbSend);

    // Beat repeat: a delay line that is always being filled. Holding the
    // button closes its input and lets the last slice circle round.
    this.repDry = g(1);
    this.repIn = g(1);
    this.repLine = ctx.createDelay(2);
    this.repFb = g(0);
    this.repWet = g(0);
    this.sum.connect(this.repDry);
    this.sum.connect(this.repIn).connect(this.repLine);
    this.repLine.connect(this.repFb).connect(this.repLine);
    this.repLine.connect(this.repWet);

    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -9;
    this.limiter.knee.value = 6;
    this.limiter.ratio.value = 12;
    this.limiter.attack.value = 0.003;
    this.limiter.release.value = 0.15;
    this.master = g(0.8);
    this.repDry.connect(this.limiter);
    this.repWet.connect(this.limiter);
    this.limiter.connect(this.master).connect(ctx.destination);
  }

  impulse(seconds) {
    const ctx = this.ctx;
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let smooth = 0;
      for (let i = 0; i < length; i++) {
        const t = i / length;
        // Noise that darkens as it decays.
        smooth += (Math.random() * 2 - 1 - smooth) * (0.7 - 0.55 * t);
        data[i] = smooth * (1 - t) ** 2.6 * (i < 400 ? i / 400 : 1);
      }
    }
    return buffer;
  }

  applyState(state) {
    for (const m of Object.keys(SOUNDS)) {
      for (const k of ['vol', 'sound', 'tone']) this.param(`${m}.${k}`, state[m][k], state);
    }
    for (const k of Object.keys(state.fx)) this.param(`fx.${k}`, state.fx[k], state);
    this.param('tempo', state.tempo, state);
  }

  // Called by the instrument whenever a setting changes.
  param(path, value) {
    const [a, b] = path.split('.');
    if (b === 'sound' && a in this.sounds) this.sounds[a] = value;
    if (b === 'tone' && a in this.tones) this.tones[a] = value;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const glide = (p, v, tc = 0.03) => p.setTargetAtTime(v, now, tc);

    if (b === 'vol' && this.buses[a]) glide(this.buses[a].gain, value * value * 1.2);
    else if (path === 'tempo') glide(this.delay.delayTime, Math.min(1.9, (60 / value) * 0.75), 0.1);
    else if (path === 'fx.volume') glide(this.master.gain, value * value * 1.25);
    else if (path === 'fx.reverb') glide(this.reverbSend.gain, value * value * 1.3);
    else if (path === 'fx.delay') { glide(this.delaySend.gain, value * 0.8); glide(this.delayFb.gain, 0.25 + value * 0.4); }
    else if (path === 'fx.drive') { glide(this.drivePre.gain, 1 + value * 9); glide(this.drivePost.gain, 1 / (1 + value * 2.2)); }
    else if (path === 'fx.tape') {
      glide(this.wowDepth.gain, value * 0.0022);
      glide(this.flutterDepth.gain, value * 0.00028);
      glide(this.tapeTone.frequency, 18000 * 0.22 ** value);
    } else if (path === 'fx.filter') {
      const low = Math.min(1, value * 2); // 0..1 across the lower half
      const high = Math.max(0, value * 2 - 1);
      glide(this.lp.frequency, 120 * (20000 / 120) ** low);
      glide(this.hp.frequency, 20 * (5000 / 20) ** high);
    }
  }

  // Convert the instrument's clock (performance time in seconds, or this
  // context's own time once running) to context time.
  at(time) {
    const now = this.ctx.currentTime;
    return time === undefined ? now : Math.max(now, time);
  }

  noteOn(module, note, vel, time) {
    if (!this.ctx) return;
    const sound = SOUNDS[module][this.sounds[module]];
    const voice = this.voice(module, sound, note, vel, this.at(time));
    const key = `${module}:${note}`;
    if (!this.voices.has(key)) this.voices.set(key, []);
    this.voices.get(key).push(voice);
    this.all.add(voice);
    if (this.all.size > MAX_VOICES) {
      const oldest = this.all.values().next().value;
      oldest.release(this.ctx.currentTime, 0.03);
    }
  }

  noteOff(module, note, time) {
    if (!this.ctx) return;
    const list = this.voices.get(`${module}:${note}`);
    const voice = list?.find((v) => !v.released);
    if (voice) voice.release(this.at(time));
  }

  allOff() {
    if (!this.ctx) return;
    for (const v of this.all) v.release(this.ctx.currentTime, 0.05);
  }

  bend(semitones) {
    if (!this.ctx) return;
    this.bendNode.offset.setTargetAtTime(semitones * 100, this.ctx.currentTime, 0.012);
  }

  repeat(on, slice) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (on) this.repLine.delayTime.setValueAtTime(Math.min(1.9, slice), t);
    this.repIn.gain.setTargetAtTime(on ? 0 : 1, t, 0.004);
    this.repFb.gain.setTargetAtTime(on ? 1 : 0, t, 0.004);
    this.repWet.gain.setTargetAtTime(on ? 1 : 0, t, 0.004);
    this.repDry.gain.setTargetAtTime(on ? 0 : 1, t, 0.004);
  }

  voice(module, p, note, vel, t) {
    const ctx = this.ctx;
    const hz = midiToHz(note);
    const tone = 2 ** ((this.tones[module] - 0.5) * 4); // a quarter to four times
    const level = p.gain * (0.25 + 0.75 * vel * vel);
    const { a, d, s, r } = p.env;

    const vca = ctx.createGain();
    vca.gain.setValueAtTime(0, t);
    vca.gain.linearRampToValueAtTime(level, t + a);
    vca.gain.setTargetAtTime(level * s, t + a, d / 3);

    let input = vca;
    let filter = null;
    if (p.filter) {
      filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.value = p.filter.q;
      const base = Math.min(18000, p.filter.cutoff * tone * (1 + hz / 900));
      const peak = Math.min(19000, base + p.filter.env * tone * (0.35 + 0.65 * vel));
      filter.frequency.setValueAtTime(peak, t);
      filter.frequency.setTargetAtTime(base, t, p.filter.decay / 3);
      filter.connect(vca);
      input = filter;
    }

    const sources = [];
    p.oscs.forEach((o, i) => {
      const osc = ctx.createOscillator();
      osc.type = o.type;
      osc.frequency.value = hz * (o.ratio || 1);
      osc.detune.value = o.detune || 0;
      this.bendNode.connect(osc.detune);
      const amp = ctx.createGain();
      amp.gain.value = o.gain;
      osc.connect(amp).connect(input);
      osc.start(t);
      sources.push(osc);
      if (i === 0 && p.fm) {
        const m = ctx.createOscillator();
        m.frequency.value = hz * p.fm.ratio;
        this.bendNode.connect(m.detune);
        const depth = ctx.createGain();
        const index = p.fm.index * hz * p.fm.ratio * (0.3 + 0.7 * vel) * (0.5 + this.tones[module]);
        depth.gain.setValueAtTime(index, t);
        depth.gain.setTargetAtTime(index * p.fm.sustain, t, p.fm.decay / 3);
        m.connect(depth).connect(osc.frequency);
        m.start(t);
        sources.push(m);
      }
    });
    vca.connect(this.buses[module]);

    const voice = {
      released: false,
      release: (when, fast) => {
        if (voice.released) return;
        voice.released = true;
        const rel = fast ?? r;
        const tr = Math.max(when, t + a + 0.002); // let the attack finish first
        vca.gain.setTargetAtTime(0, tr, rel / 3);
        for (const src of sources) src.stop(tr + rel * 2.5 + 0.05);
      },
    };
    sources[0].onended = () => {
      vca.disconnect();
      for (const src of sources) { try { this.bendNode.disconnect(src.detune); } catch { /* already gone */ } }
      this.all.delete(voice);
      const key = `${module}:${note}`;
      const list = this.voices.get(key);
      if (list) {
        const i = list.indexOf(voice);
        if (i >= 0) list.splice(i, 1);
        if (!list.length) this.voices.delete(key);
      }
    };
    // Sounds that die away by themselves free their voice even if still held.
    if (s === 0) for (const src of sources) src.stop(t + a + d * 2.5);
    return voice;
  }
}
