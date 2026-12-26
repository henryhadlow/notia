// The instrument: holds the settings, decides which notes each module plays and
// when, and hands them to "sinks" (the built-in synth, MIDI out).
// It knows nothing about the DOM or Web Audio, so it runs under node for tests.

import { chordFor, voiceChord, strumNotes, bassNotes, sameChord, snapNote, mod, LEAD_SCALE_NAMES } from './harmony.js';

export const MODULES = ['keys', 'bass', 'arp', 'pad', 'lead'];

const STRUM_STRINGS = 12;
export const RATES = { '1/4': 1, '1/8': 0.5, '1/8T': 1 / 3, '1/16': 0.25, '1/16T': 1 / 6, '1/32': 0.125 };

// Four steps to the beat. R root, A alternate note, O root an octave up.
// In four-time (sixteen steps to the bar):
export const BASS_PATTERNS = {
  pulse: 'R-R-R-R-R-R-R-R-',
  halves: 'R-------A-------',
  octaves: 'R-O-R-O-R-O-R-O-',
  bounce: 'R--R--A-R--R--O-',
  push: 'R-----R-R---A-R-',
  walk: 'R---O---A---O-A-',
};

// In three-time (twelve steps to the bar):
export const WALTZ_PATTERNS = {
  waltz: 'R---A---A---',
  downbeat: 'R-----------',
  lilt: 'R-------A---',
  dotted: 'R-----A-----',
  walk: 'R---A---O---',
  pulse: 'R-R-R-R-R-R-',
};

export const TIMES = { '4/4': 4, '3/4': 3 }; // beats to the bar

// pulse plays the whole chord on every step; pah does the same but leaves
// the first beat of the bar to the bass (oom-pah-pah).
export const ARP_PATTERNS = ['up', 'down', 'updown', 'random', 'pulse', 'pah'];

export const SOUND_NAMES = {
  keys: ['tines', 'felt', 'pluck', 'organ'],
  bass: ['round', 'sub', 'pick'],
  arp: ['pluck', 'bell', 'square'],
  pad: ['warm', 'strings', 'glass'],
  lead: ['soft', 'reed', 'bright'],
};

const float = (min, max, label) => ({ type: 'float', min, max, label });
const int = (min, max, label) => ({ type: 'int', min, max, label });
const bool = (label) => ({ type: 'bool', label });
const pick = (options, label) => ({ type: 'enum', options, label });

// Every setting, by path. The UI, saved state and MIDI learn all go through this.
export const PARAMS = {
  'tonic': int(0, 11, 'Home key'),
  'minor': bool('Minor'),
  'layout': pick(['static', 'real'], 'Layout'),
  'ext': int(0, 5, 'Chord size'),
  'altLock': bool('Shift lock'),
  'hold': bool('Hold'),
  'voicing': int(48, 72, 'Voicing'),
  'spread': pick(['close', 'open', 'wide', 'rootless'], 'Spread'),
  'tempo': int(50, 180, 'Tempo'),
  'time': pick(Object.keys(TIMES), 'Time'),
  'swing': float(0, 0.6, 'Swing'),
  'fx.filter': float(0, 1, 'Filter'),
  'fx.drive': float(0, 1, 'Drive'),
  'fx.tape': float(0, 1, 'Tape'),
  'fx.delay': float(0, 1, 'Delay'),
  'fx.reverb': float(0, 1, 'Reverb'),
  'fx.volume': float(0, 1, 'Volume'),
  'bass.mode': pick(['linked', 'pads', 'auto'], 'Bass mode'),
  'bass.pattern': pick(Object.keys(BASS_PATTERNS), 'Bass pattern'),
  'bass.waltz': pick(Object.keys(WALTZ_PATTERNS), 'Bass pattern in three'),
  'arp.pattern': pick(ARP_PATTERNS, 'Arp pattern'),
  'arp.rate': pick(Object.keys(RATES), 'Arp rate'),
  'arp.range': int(1, 3, 'Arp range'),
  'arp.gate': float(0.1, 1, 'Arp gate'),
  'plate': pick(['strum', 'lead'], 'Strum or lead plate'),
  'lead.snap': pick(['free', 'static', 'scale', 'chord'], 'Lead notes'),
  'lead.scale': pick(LEAD_SCALE_NAMES, 'Lead scale'),
};
for (const m of MODULES) {
  const name = m[0].toUpperCase() + m.slice(1);
  PARAMS[`${m}.on`] = bool(`${name} on`);
  PARAMS[`${m}.vol`] = float(0, 1, `${name} level`);
  PARAMS[`${m}.tone`] = float(0, 1, `${name} tone`);
  PARAMS[`${m}.octave`] = int(-2, 2, `${name} octave`);
  PARAMS[`${m}.sound`] = pick(SOUND_NAMES[m], `${name} sound`);
}

export function defaultState() {
  return {
    tonic: 0, minor: false, layout: 'static', ext: 2, altLock: false, hold: false,
    voicing: 60, spread: 'open', tempo: 96, time: '4/4', swing: 0, plate: 'strum',
    keys: { on: true, vol: 0.8, tone: 0.5, octave: 0, sound: 'tines' },
    bass: { on: true, vol: 0.75, tone: 0.5, octave: 0, sound: 'round', mode: 'linked', pattern: 'pulse', waltz: 'waltz' },
    arp: { on: false, vol: 0.55, tone: 0.5, octave: 1, sound: 'pluck', pattern: 'up', rate: '1/16', range: 2, gate: 0.6 },
    pad: { on: true, vol: 0.5, tone: 0.5, octave: 0, sound: 'warm' },
    lead: { on: true, vol: 0.7, tone: 0.5, octave: 0, sound: 'soft', snap: 'scale', scale: 'chord' },
    fx: { filter: 0.5, drive: 0.05, tape: 0.2, delay: 0.15, reverb: 0.35, volume: 0.8 },
  };
}

const LOOKAHEAD = 0.08; // seconds scheduled ahead of the clock
const STRUM_RING = 1.8; // seconds a strummed string rings
const HARMONY_PARAMS = new Set(['tonic', 'minor', 'layout', 'ext', 'voicing', 'spread']);

export class Instrument {
  // clock: { now() } returning seconds on the same timeline the sinks understand.
  constructor(clock) {
    this.clock = clock;
    this.state = defaultState();
    this.sinks = [];
    this.listeners = new Map();

    this.held = []; // chord keys currently down, oldest first
    this.active = null; // { chord, key, alt, vel } while a chord sounds
    this.last = null; // most recent chord, for strumming after release
    this.voicing = []; // the active chord's notes before module octaves
    this.shift = false;
    this.sounding = { keys: new Set(), bass: new Set(), pad: new Set() };
    this.bassPads = { root: false, alt: false };
    this.strumAt = null; // the string a strumming wheel or strip was last on
    this.leadDown = new Map(); // key played -> { out, vel, start, taped }

    this.t0 = 0; // clock time of beat zero
    this.arpStep = 0;
    this.arpIndex = 0;
    this.bassStep = 0;
    this.taps = [];

    this.loop = {
      slots: [0, 1, 2].map(() => ({ events: [], length: 0, bar: 4 })),
      slot: 0,
      mode: 'stop', // stop | armed | rec | play | dub
      origin: 0, // beat where the loop's first pass began
      cursor: 0, // beats already scheduled
      pending: null, // slot to switch to at the next bar
    };
  }

  // ---- plumbing ----------------------------------------------------------

  on(event, fn) {
    if (!this.listeners.has(event)) this.listeners.set(event, []);
    this.listeners.get(event).push(fn);
  }

  emit(event, ...args) {
    for (const fn of this.listeners.get(event) || []) fn(...args);
  }

  addSink(sink) {
    this.sinks.push(sink);
  }

  noteOn(module, note, vel, time) {
    for (const s of this.sinks) s.noteOn(module, note, vel, time);
  }

  noteOff(module, note, time) {
    for (const s of this.sinks) s.noteOff(module, note, time);
  }

  play(module, note, vel, time, duration) {
    this.noteOn(module, note, vel, time);
    this.noteOff(module, note, time + duration);
  }

  get(path) {
    return path.split('.').reduce((o, k) => o[k], this.state);
  }

  set(path, value) {
    const meta = PARAMS[path];
    if (!meta) return;
    if (meta.type === 'int') value = Math.round(Math.max(meta.min, Math.min(meta.max, Number(value))));
    else if (meta.type === 'float') value = Math.max(meta.min, Math.min(meta.max, Number(value)));
    else if (meta.type === 'bool') value = !!value;
    else if (!meta.options.includes(value)) return;
    if (this.get(path) === value) return;

    const now = this.clock.now();
    const beat = this.beatAt(now);
    const keys = path.split('.');
    const leaf = keys.pop();
    keys.reduce((o, k) => o[k], this.state)[leaf] = value;

    if (path === 'tempo') {
      this.t0 = now - beat * this.spb(); // keep our place in the bar
    } else if (path === 'arp.rate') {
      this.arpStep = Math.ceil(beat / RATES[value]);
    } else if (path === 'hold') {
      if (!value && !this.held.length && !this.loopRunning()) this.clearChord();
    } else if (HARMONY_PARAMS.has(path) || /\.(on|octave)$/.test(path) || path === 'bass.mode') {
      this.refresh();
    }
    for (const s of this.sinks) s.param?.(path, value, this.state);
    this.emit('change', path, value);
  }

  // 0..1 in, for MIDI knobs.
  setNormalized(path, x) {
    const meta = PARAMS[path];
    if (!meta) return;
    x = Math.max(0, Math.min(1, x));
    if (meta.type === 'bool') this.set(path, x >= 0.5);
    else if (meta.type === 'enum') this.set(path, meta.options[Math.min(meta.options.length - 1, Math.floor(x * meta.options.length))]);
    else this.set(path, meta.min + x * (meta.max - meta.min));
  }

  cycle(path) {
    const meta = PARAMS[path];
    if (!meta) return;
    if (meta.type === 'bool') this.set(path, !this.get(path));
    else if (meta.type === 'enum') this.set(path, meta.options[(meta.options.indexOf(this.get(path)) + 1) % meta.options.length]);
  }

  loadState(saved) {
    for (const path of Object.keys(PARAMS)) {
      let v;
      try { v = path.split('.').reduce((o, k) => o[k], saved); } catch { continue; }
      if (v !== undefined && v !== null) this.set(path, v);
    }
  }

  // ---- time --------------------------------------------------------------

  spb() {
    return 60 / this.state.tempo;
  }

  beatsPerBar() {
    return TIMES[this.state.time];
  }

  beatAt(time) {
    return (time - this.t0) / this.spb();
  }

  timeAt(beat) {
    return this.t0 + beat * this.spb();
  }

  resetTransport(time = this.clock.now()) {
    this.t0 = time;
    this.arpStep = 0;
    this.bassStep = 0;
    this.loop.cursor = 0;
    this.loop.origin = 0;
  }

  tap() {
    const now = this.clock.now();
    this.taps = this.taps.filter((t) => now - t < 2.5);
    this.taps.push(now);
    if (this.taps.length >= 2) {
      const span = this.taps[this.taps.length - 1] - this.taps[0];
      this.set('tempo', 60 / (span / (this.taps.length - 1)));
    }
  }

  // ---- chords ------------------------------------------------------------

  get alt() {
    return this.shift !== this.state.altLock;
  }

  chordForKey(key, alt = this.alt) {
    return chordFor(this.state, key, { level: this.state.ext, alt });
  }

  setShift(on) {
    if (this.shift === !!on) return;
    this.shift = !!on;
    this.emit('shift', this.alt);
  }

  pressKey(key, vel = 0.8, time) {
    if (this.held.some((h) => h.key === key)) return;
    const entry = { key, alt: this.alt, vel };
    this.held.push(entry);
    this.setChord(this.chordForKey(key, entry.alt), vel, time, entry);
    this.emit('keys', this.held.map((h) => h.key));
  }

  releaseKey(key, time) {
    const i = this.held.findIndex((h) => h.key === key);
    if (i < 0) return;
    this.held.splice(i, 1);
    this.emit('keys', this.held.map((h) => h.key));
    const top = this.held[this.held.length - 1];
    if (top) {
      if (!this.active || this.active.key !== top.key) {
        this.setChord(this.chordForKey(top.key, top.alt), top.vel, time, top);
      }
    } else if (!this.state.hold) {
      this.clearChord(time);
    }
  }

  setChord(chord, vel = 0.8, time, { key = null, alt = false, fromLoop = false } = {}) {
    const t = time ?? this.clock.now();
    if (!fromLoop) this.touch(t);
    const wasActive = !!this.active;
    if (!wasActive && !this.loopRunning()) this.resetTransport(t);
    this.active = { chord, key, alt, vel };
    this.last = chord;
    this.arpIndex = 0;
    this.applyVoicing(t, true);
    if (!fromLoop) this.record({ kind: 'chord', chord, vel }, t);
    this.emit('chord', chord);
    if (!fromLoop) this.emit('played', chord, false); // for the notebook
    if (!wasActive && !fromLoop) this.tick();
  }

  clearChord(time, { fromLoop = false } = {}) {
    if (!this.active) return;
    const t = time ?? this.clock.now();
    this.active = null;
    this.voicing = [];
    this.sustain('keys', [], 0, t, false);
    this.sustain('pad', [], 0, t, false);
    this.sustain('bass', this.bassTargets(), 0.8, t, false);
    if (!fromLoop) this.record({ kind: 'clear' }, t);
    this.emit('chord', null);
  }

  // Re-read the settings for a chord that is still sounding (dial turned,
  // voicing moved, module switched). Notes that stay are left ringing.
  refresh() {
    if (!this.active) {
      this.emit('layout');
      return;
    }
    const a = this.active;
    if (a.key !== null && this.held.some((h) => h.key === a.key)) {
      const chord = this.chordForKey(a.key, a.alt);
      if (!sameChord(chord, a.chord)) {
        a.chord = chord;
        this.last = chord;
        this.emit('chord', chord);
        this.emit('played', chord, true);
      }
    }
    this.applyVoicing(this.clock.now(), false);
    this.emit('layout');
  }

  applyVoicing(time, retrigger) {
    const s = this.state;
    const { chord, vel } = this.active;
    this.voicing = voiceChord(chord, { centre: s.voicing, spread: s.spread });
    this.sustain('keys', s.keys.on ? this.voicing.map((n) => n + 12 * s.keys.octave) : [], vel, time, retrigger);
    this.sustain('pad', s.pad.on ? this.voicing.map((n) => n + 12 * s.pad.octave) : [], vel * 0.85, time, false);
    this.sustain('bass', this.bassTargets(), vel, time, retrigger);
  }

  bassTargets() {
    const s = this.state.bass;
    const chord = this.active?.chord ?? this.last;
    if (!chord) return [];
    const { root, alt } = bassNotes(chord);
    const notes = new Set();
    if (this.active && s.on && s.mode === 'linked') notes.add(root + 12 * s.octave);
    if (this.bassPads.root) notes.add(root + 12 * s.octave);
    if (this.bassPads.alt) notes.add(alt + 12 * s.octave);
    return [...notes];
  }

  // Make `module` hold exactly `notes`.
  sustain(module, notes, vel, time, retrigger) {
    const current = this.sounding[module];
    const next = new Set(notes);
    for (const n of current) {
      if (retrigger || !next.has(n)) this.noteOff(module, n, time);
    }
    for (const n of next) {
      if (retrigger || !current.has(n)) this.noteOn(module, n, vel, time);
    }
    this.sounding[module] = next;
  }

  // ---- strum, bass pads, bend --------------------------------------------

  strumNotes() {
    const chord = this.active?.chord ?? this.last;
    return chord ? strumNotes(chord, { centre: this.state.voicing, count: STRUM_STRINGS }) : [];
  }

  strum(index, vel = 0.7, time, { fromLoop = false } = {}) {
    const t = time ?? this.clock.now();
    const note = this.strumNotes()[index];
    if (note === undefined) return;
    if (!fromLoop) this.touch(t);
    this.play('keys', note + 12 * this.state.keys.octave, vel, t, STRUM_RING);
    if (!fromLoop) this.record({ kind: 'strum', index, vel }, t);
    this.emit('strum', index);
  }

  // A wheel or touch strip swept across the strings (0 to 1, low string to
  // high). Every string it passes is plucked, a moment apart, so a quick
  // sweep is a strum and a slow one picks the chord out note by note.
  strumTo(pos, vel = 0.7) {
    const at = Math.max(0, Math.min(STRUM_STRINGS - 1, Math.floor(pos * STRUM_STRINGS)));
    const from = this.strumAt;
    this.strumAt = at;
    if (from === null) return this.strum(at, vel);
    const step = Math.sign(at - from);
    const now = this.clock.now();
    for (let i = from + step, n = 0; step && i !== at + step; i += step, n++) this.strum(i, vel, now + n * 0.012);
  }

  bassPad(which, on, time, { fromLoop = false } = {}) {
    if (this.bassPads[which] === !!on) return;
    const t = time ?? this.clock.now();
    if (!fromLoop) this.touch(t);
    this.bassPads[which] = !!on;
    this.sustain('bass', this.bassTargets(), 0.85, t, false);
    if (!fromLoop) this.record({ kind: 'bass', which, on: !!on }, t);
    this.emit('bassPad', which, !!on);
  }

  // ---- lead ---------------------------------------------------------------

  // The note a lead key will actually sound over the current chord.
  leadTarget(note) {
    return snapNote(note, this.active?.chord ?? this.last, this.state, this.state.lead.snap, this.state.lead.scale);
  }

  leadOn(note, vel = 0.8, time) {
    const s = this.state.lead;
    if (!s.on || this.leadDown.has(note)) return;
    const t = time ?? this.clock.now();
    this.touch(t);
    const out = this.leadTarget(note) + 12 * s.octave;
    this.leadDown.set(note, { out, vel, start: t, taped: false });
    this.noteOn('lead', out, vel, t);
    this.emit('lead', note, true);
  }

  leadOff(note, time) {
    const d = this.leadDown.get(note);
    if (!d) return;
    const t = time ?? this.clock.now();
    this.leadDown.delete(note);
    this.noteOff('lead', d.out, t);
    this.tapeLead(d, t);
    this.emit('lead', note, false);
  }

  // Lead notes go on the loop whole, with their length, so none can hang.
  tapeLead(d, end) {
    if (d.taped) return;
    d.taped = true;
    this.record({ kind: 'lead', note: d.out, vel: d.vel, dur: Math.max(0.05, (end - d.start) / this.spb()) }, d.start);
  }

  releaseLead() {
    for (const note of [...this.leadDown.keys()]) this.leadOff(note);
  }

  setBend(semitones) {
    for (const s of this.sinks) s.bend?.(semitones);
  }

  // Named, momentary things a MIDI pad or computer key can be bound to.
  action(name, on, vel = 0.8) {
    let m;
    if (name === 'shift') this.setShift(on);
    else if (name === 'sustain') this.set('hold', on);
    else if (name === 'bassRoot') this.bassPad('root', on);
    else if (name === 'bassAlt') this.bassPad('alt', on);
    else if (name === 'tap') { if (on) this.tap(); }
    else if (name === 'repeat') { for (const s of this.sinks) s.repeat?.(on, this.spb() / 2); this.emit('repeat', on); }
    else if (name === 'panic') { if (on) this.panic(); }
    else if ((m = /^ext(\d)$/.exec(name))) { if (on) this.set('ext', +m[1]); }
    else if ((m = /^key(\d+)$/.exec(name))) on ? this.pressKey(+m[1], vel) : this.releaseKey(+m[1]);
    else if ((m = /^strum(\d+)$/.exec(name))) { if (on) this.strum(+m[1], vel); }
    else if ((m = /^loopRec(\d)$/.exec(name))) { if (on) this.loopRec(+m[1]); }
    else if ((m = /^loopPlay(\d)$/.exec(name))) { if (on) this.loopPlay(+m[1]); }
  }

  panic() {
    this.held = [];
    this.releaseLead();
    this.bassPads = { root: false, alt: false };
    if (this.loopRunning() || this.loop.mode === 'armed') this.loopStop();
    this.clearChord();
    for (const s of this.sinks) s.allOff?.();
    this.emit('keys', []);
  }

  // ---- scheduler ---------------------------------------------------------

  // Call every ~25 ms. Schedules everything that falls due in the next LOOKAHEAD.
  tick() {
    const now = this.clock.now();
    const horizon = now + LOOKAHEAD;
    const s = this.state;
    const spb = this.spb();

    this.tickLoop(horizon);

    const rate = RATES[s.arp.rate];
    const arpDur = rate * spb;
    const swings = rate === 0.25 || rate === 0.5;
    for (;;) {
      let t = this.t0 + this.arpStep * arpDur;
      if (swings && this.arpStep % 2 === 1) t += s.swing * arpDur * 0.6;
      if (t >= horizon) break;
      if (t >= now - 0.03 && this.active && s.arp.on) this.arpNote(t, arpDur);
      this.arpStep++;
    }

    const stepDur = spb / 4;
    for (;;) {
      let t = this.t0 + this.bassStep * stepDur;
      if (this.bassStep % 2 === 1) t += s.swing * stepDur * 0.6;
      if (t >= horizon) break;
      if (t >= now - 0.03 && this.active && s.bass.on && s.bass.mode === 'auto') this.bassNoteAt(t, stepDur);
      this.bassStep++;
    }
  }

  arpNote(time, stepDur) {
    const a = this.state.arp;
    const base = this.voicing.map((n) => n + 12 * a.octave);
    if (!base.length) return;
    const vel = this.active.vel;
    const dur = Math.max(0.03, stepDur * a.gate);
    if (a.pattern === 'pah') {
      const inBar = mod(this.arpStep * RATES[a.rate], this.beatsPerBar());
      if (inBar < 1e-6 || this.beatsPerBar() - inBar < 1e-6) return;
    }
    if (a.pattern === 'pulse' || a.pattern === 'pah') {
      for (const n of base) this.play('arp', n, vel * 0.8, time, dur);
      this.arpIndex++;
      return;
    }
    const pool = [];
    for (let o = 0; o < a.range; o++) for (const n of base) pool.push(n + 12 * o);
    const notes = [...new Set(pool)].sort((x, y) => x - y);
    const n = notes.length;
    let i;
    if (a.pattern === 'up') i = this.arpIndex % n;
    else if (a.pattern === 'down') i = n - 1 - (this.arpIndex % n);
    else if (a.pattern === 'updown') {
      const span = Math.max(1, 2 * n - 2);
      const p = this.arpIndex % span;
      i = p < n ? p : span - p;
    } else i = Math.floor(Math.random() * n);
    const accent = this.arpIndex % 4 === 0 ? 1 : 0.8;
    this.play('arp', notes[i], vel * accent, time, dur);
    this.arpIndex++;
  }

  bassNoteAt(time, stepDur) {
    const b = this.state.bass;
    const pattern = this.state.time === '3/4' ? WALTZ_PATTERNS[b.waltz] : BASS_PATTERNS[b.pattern];
    const steps = pattern.length;
    const step = mod(this.bassStep, steps);
    const hit = pattern[step];
    if (hit === '-') return;
    let length = 1;
    while (length < steps && pattern[(step + length) % steps] === '-') length++;
    const { root, alt } = bassNotes(this.active.chord);
    const note = (hit === 'A' ? alt : hit === 'O' ? root + 12 : root) + 12 * b.octave;
    this.play('bass', note, this.active.vel, time, length * stepDur * 0.9);
  }

  // ---- looper ------------------------------------------------------------

  loopRunning() {
    const m = this.loop.mode;
    return m === 'rec' || m === 'play' || m === 'dub';
  }

  // First thing every live gesture calls: starts an armed recording on the beat.
  touch(time) {
    if (this.loop.mode !== 'armed') return;
    this.resetTransport(time);
    this.loop.mode = 'rec';
    this.emit('loop');
  }

  record(event, time) {
    const L = this.loop;
    if (L.mode !== 'rec' && L.mode !== 'dub') return;
    const slot = L.slots[L.slot];
    let beat = Math.max(0, this.beatAt(time) - L.origin);
    if (slot.length) beat = mod(beat, slot.length);
    slot.events.push({ ...event, beat });
  }

  loopRec(i) {
    const L = this.loop;
    if (L.slot === i && L.mode === 'rec') return this.loopClose();
    if (L.slot === i && L.mode === 'armed') return this.loopStop();
    if (L.slot === i && (L.mode === 'play' || L.mode === 'dub')) {
      L.mode = L.mode === 'dub' ? 'play' : 'dub';
      return this.emit('loop');
    }
    if (L.mode !== 'stop') this.loopStop();
    L.slots[i] = { events: [], length: 0, bar: this.beatsPerBar() };
    L.slot = i;
    L.mode = 'armed';
    this.emit('loop');
  }

  loopPlay(i) {
    const L = this.loop;
    if (L.slot === i && L.mode === 'rec') return this.loopClose();
    if (L.slot === i && (L.mode === 'play' || L.mode === 'dub')) return this.loopStop();
    if (!L.slots[i].length) return;
    if (L.mode === 'play' || L.mode === 'dub') {
      L.pending = i; // change over at the next bar line
      return this.emit('loop');
    }
    if (L.mode !== 'stop') this.loopStop();
    this.resetTransport();
    L.slot = i;
    L.mode = 'play';
    this.emit('loop');
    this.tick();
  }

  loopClose() {
    const L = this.loop;
    const slot = L.slots[L.slot];
    const now = this.clock.now();
    for (const d of this.leadDown.values()) this.tapeLead(d, now); // notes still held end here
    const played = this.beatAt(now) - L.origin;
    slot.bar = this.beatsPerBar();
    slot.length = Math.max(1, Math.round(played / slot.bar)) * slot.bar; // whole bars
    for (const e of slot.events) e.beat = mod(e.beat, slot.length);
    L.mode = 'play';
    // Closed a touch late? Start from the bar line so the downbeat still sounds.
    L.cursor = Math.min(this.beatAt(now), L.origin + slot.length);
    this.emit('loop');
  }

  loopStop() {
    const L = this.loop;
    if (L.mode === 'rec') L.slots[L.slot] = { events: [], length: 0, bar: 4 };
    L.mode = 'stop';
    L.pending = null;
    for (const which of ['root', 'alt']) this.bassPad(which, false, undefined, { fromLoop: true });
    if (!this.held.length) this.clearChord(undefined, { fromLoop: true });
    this.emit('loop');
  }

  loopClear(i) {
    const L = this.loop;
    if (L.slot === i && L.mode !== 'stop') this.loopStop();
    L.slots[i] = { events: [], length: 0, bar: 4 };
    this.emit('loop');
  }

  // Where the playing loop is, 0..1, for the progress display.
  loopPosition() {
    const L = this.loop;
    const slot = L.slots[L.slot];
    if (!slot.length || (L.mode !== 'play' && L.mode !== 'dub')) return null;
    return mod(this.beatAt(this.clock.now()) - L.origin, slot.length) / slot.length;
  }

  tickLoop(horizon) {
    const L = this.loop;
    if (L.mode !== 'play' && L.mode !== 'dub') return;
    const to = this.beatAt(horizon);
    if (to <= L.cursor) return;

    let end = to;
    let switchAt = null;
    if (L.pending !== null) {
      const size = L.slots[L.slot].bar;
      const bar = L.origin + Math.ceil((L.cursor - L.origin) / size - 1e-9) * size;
      if (bar < to) { switchAt = bar; end = bar; }
    }
    this.playLoopSpan(L.cursor, end);
    if (switchAt !== null) {
      L.slot = L.pending;
      L.pending = null;
      L.origin = switchAt;
      L.mode = 'play';
      this.playLoopSpan(switchAt, to);
      this.emit('loop');
    }
    L.cursor = to;
  }

  playLoopSpan(from, to) {
    const L = this.loop;
    const slot = L.slots[L.slot];
    if (!slot.length || to <= from) return;
    const due = [];
    for (const e of slot.events) {
      const pass = Math.ceil((from - L.origin - e.beat) / slot.length - 1e-9);
      const beat = L.origin + e.beat + pass * slot.length;
      if (beat < to) due.push([beat, e]);
    }
    due.sort((a, b) => a[0] - b[0]);
    for (const [beat, e] of due) {
      const t = this.timeAt(beat);
      const opts = { fromLoop: true };
      if (e.kind === 'chord') this.setChord(e.chord, e.vel, t, opts);
      else if (e.kind === 'clear') { if (!this.held.length) this.clearChord(t, opts); }
      else if (e.kind === 'strum') this.strum(e.index, e.vel, t, opts);
      else if (e.kind === 'bass') this.bassPad(e.which, e.on, t, opts);
      else if (e.kind === 'lead') this.play('lead', e.note, e.vel, t, e.dur * this.spb());
    }
  }
}
