// Web MIDI: controller in, one channel out per module, and a learnable mapping.

import { MODULES, PARAMS } from './engine.js';

export const MODULE_CHANNELS = { keys: 0, bass: 1, arp: 2, pad: 3, lead: 4 }; // MIDI channels 1-5

// Things a pad or button can trigger, beyond the settings in PARAMS.
export const ACTIONS = {
  'act:shift': 'Shift (second chord)',
  'act:sustain': 'Hold while pressed',
  'act:typeMaj': 'Chord type: major (while held)',
  'act:typeMin': 'Chord type: minor (while held)',
  'act:typeDom': 'Chord type: dominant (while held)',
  'act:typeSus': 'Chord type: sus (while held)',
  'act:typeDim': 'Chord type: dim (while held)',
  'act:bassRoot': 'Bass pad: root',
  'act:bassAlt': 'Bass pad: alternate',
  'act:repeat': 'Beat repeat',
  'act:tap': 'Tap tempo',
  'act:panic': 'All notes off',
  'act:loopRec0': 'Loop 1 record', 'act:loopPlay0': 'Loop 1 play',
  'act:loopRec1': 'Loop 2 record', 'act:loopPlay1': 'Loop 2 play',
  'act:loopRec2': 'Loop 3 record', 'act:loopPlay2': 'Loop 3 play',
};

export function targetLabel(target) {
  if (ACTIONS[target]) return ACTIONS[target];
  let m;
  if ((m = /^act:key(\d+)$/.exec(target))) return `Chord key ${+m[1] + 1}`;
  if ((m = /^act:strum(\d+)$/.exec(target))) return `Strum string ${+m[1] + 1}`;
  return PARAMS[target]?.label ?? target;
}

// Starting points. Keys are "cc:<number>" or "note:<channel 1-16>:<number>".
// Pads are assumed to send notes 36-43 on channel 10, which is the factory
// default on most small controllers. Anything that differs can be re-learned.
const PADS = ['act:bassRoot', 'act:bassAlt', 'act:shift', 'minor', 'keys.on', 'bass.on', 'arp.on', 'pad.on'];
const padMap = () => Object.fromEntries(PADS.map((t, i) => [`note:10:${36 + i}`, t]));

export const PROFILES = {
  generic: {
    label: 'Generic keyboard',
    map: { 'cc:1': 'ext', 'cc:64': 'act:sustain', 'cc:7': 'fx.volume', ...padMap() },
  },
  minilab3: {
    label: 'Arturia MiniLab 3',
    // Knobs 1-8 and faders 1-4 as sent by the factory "Arturia" preset.
    map: {
      'cc:1': 'ext', 'cc:64': 'act:sustain', ...padMap(),
      'cc:74': 'fx.filter', 'cc:71': 'fx.drive', 'cc:76': 'fx.delay', 'cc:77': 'fx.reverb',
      'cc:93': 'keys.tone', 'cc:18': 'pad.tone', 'cc:19': 'arp.gate', 'cc:16': 'tempo',
      'cc:82': 'voicing', 'cc:83': 'keys.vol', 'cc:85': 'pad.vol', 'cc:17': 'arp.vol',
    },
  },
  eightKnobs: {
    label: 'Eight knobs on CC 70-77',
    map: {
      'cc:1': 'ext', 'cc:64': 'act:sustain', ...padMap(),
      'cc:70': 'voicing', 'cc:71': 'fx.filter', 'cc:72': 'fx.delay', 'cc:73': 'fx.reverb',
      'cc:74': 'keys.vol', 'cc:75': 'bass.vol', 'cc:76': 'arp.vol', 'cc:77': 'pad.vol',
    },
  },
};

const STORE = 'notia.midi.v1';

export class Midi {
  constructor(instrument) {
    this.inst = instrument;
    this.access = null;
    this.output = null;
    this.outputId = '';
    this.profile = 'generic';
    this.map = { ...PROFILES.generic.map };
    this.base = 48; // lowest note of the chord octave (C3)
    this.learning = null; // target waiting for a control, or null
    this.onChange = () => {};
    this.onActivity = () => {};
    this.downNotes = new Map(); // "ch:note" -> how to release it
    this.load();
  }

  get supported() {
    return typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator;
  }

  load() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
      if (!saved) return;
      if (saved.map) this.map = saved.map;
      if (saved.profile in PROFILES) this.profile = saved.profile;
      if (Number.isInteger(saved.base)) this.base = saved.base;
      if (typeof saved.outputId === 'string') this.outputId = saved.outputId;
    } catch { /* no storage: start from the defaults */ }
  }

  save() {
    try {
      localStorage.setItem(STORE, JSON.stringify({ map: this.map, profile: this.profile, base: this.base, outputId: this.outputId }));
    } catch { /* fine without it */ }
  }

  // Must be called from a click. Resolves to an error message, or null.
  async connect() {
    if (!this.supported) return 'This browser has no Web MIDI. Use Chrome, Edge or Firefox on a computer.';
    try {
      this.access = await navigator.requestMIDIAccess({ sysex: false });
    } catch (err) {
      return window.top !== window
        ? 'MIDI is blocked inside this embedded preview. Open Notia from its own address to use a controller.'
        : `MIDI access was refused (${err.name}). Allow it in the browser's site settings and try again.`;
    }
    this.access.onstatechange = () => this.bindPorts();
    this.bindPorts();
    return null;
  }

  bindPorts() {
    for (const input of this.access.inputs.values()) input.onmidimessage = (e) => this.receive(e.data);
    this.setOutput(this.outputId, false);
    this.onChange();
  }

  inputs() {
    return this.access ? [...this.access.inputs.values()].filter((p) => p.state === 'connected') : [];
  }

  outputs() {
    return this.access ? [...this.access.outputs.values()].filter((p) => p.state === 'connected') : [];
  }

  setOutput(id, notify = true) {
    this.allOff();
    this.outputId = id || '';
    this.output = this.access?.outputs.get(this.outputId) ?? null;
    this.save();
    if (notify) this.onChange();
  }

  setProfile(name) {
    if (!(name in PROFILES)) return;
    this.profile = name;
    this.map = { ...PROFILES[name].map };
    this.save();
    this.onChange();
  }

  setBase(note) {
    this.base = note;
    this.save();
    this.onChange();
  }

  unbind(control) {
    delete this.map[control];
    this.save();
    this.onChange();
  }

  startLearn(target) {
    this.learning = target;
    this.onChange();
  }

  // ---- input -------------------------------------------------------------

  receive(data) {
    const [status, d1, d2 = 0] = data;
    const kind = status & 0xf0;
    const ch = (status & 0x0f) + 1;
    if (kind === 0x90 && d2 > 0) this.noteIn(ch, d1, d2 / 127, true);
    else if (kind === 0x80 || kind === 0x90) this.noteIn(ch, d1, 0, false);
    else if (kind === 0xb0) this.ccIn(d1, d2 / 127);
    else if (kind === 0xe0) this.inst.setBend((((d2 << 7) | d1) - 8192) / 8192 * 2);
    else return;
    this.onActivity();
  }

  bind(control) {
    for (const [k, t] of Object.entries(this.map)) if (t === this.learning) delete this.map[k];
    this.map[control] = this.learning;
    this.learning = null;
    this.save();
    this.onChange();
  }

  ccIn(cc, value) {
    const control = `cc:${cc}`;
    if (this.learning) return this.bind(control);
    const target = this.map[control];
    if (!target) return;
    if (target.startsWith('act:')) this.inst.action(target.slice(4), value >= 0.5, 0.8);
    else this.inst.setNormalized(target, value);
  }

  noteIn(ch, note, vel, on) {
    const id = `${ch}:${note}`;
    if (!on) {
      const release = this.downNotes.get(id);
      this.downNotes.delete(id);
      return release?.();
    }
    const control = `note:${ch}:${note}`;
    if (this.learning) return this.bind(control);

    const inst = this.inst;
    const target = this.map[control];
    if (target) {
      if (target.startsWith('act:')) {
        const name = target.slice(4);
        inst.action(name, true, vel);
        this.downNotes.set(id, () => inst.action(name, false));
      } else {
        inst.cycle(target); // pads toggle switches and step through choices
      }
      return;
    }
    if (ch === 10) return; // unmapped drum pads do nothing

    // Keyboard zones, counted from the base note.
    const offset = note - this.base;
    if (offset >= 0 && offset < 12) {
      inst.pressKey(offset, vel);
      this.downNotes.set(id, () => inst.releaseKey(offset));
    } else if (offset >= 12 && inst.state.plate === 'lead') {
      inst.leadOn(note, vel); // everything above the chord keys is a melody keyboard
      this.downNotes.set(id, () => inst.leadOff(note));
    } else if (offset >= 12 && offset <= 24) {
      inst.strum(Math.min(11, offset - 12), vel);
    } else if (offset >= -12 && offset < 0) {
      inst.set('tonic', offset + 12);
    }
  }

  // ---- output (this object is also a sink for the instrument) -------------

  stamp(time) {
    return time === undefined ? undefined : performance.now() + Math.max(0, time - this.inst.clock.now()) * 1000;
  }

  noteOn(module, note, vel, time) {
    if (!this.output || note < 0 || note > 127) return;
    this.output.send([0x90 | MODULE_CHANNELS[module], note, Math.max(1, Math.min(127, Math.round(vel * 127)))], this.stamp(time));
  }

  noteOff(module, note, time) {
    if (!this.output || note < 0 || note > 127) return;
    this.output.send([0x80 | MODULE_CHANNELS[module], note, 0], this.stamp(time));
  }

  bend(semitones) {
    if (!this.output) return;
    const v = Math.max(0, Math.min(16383, Math.round(8192 + (semitones / 2) * 8191)));
    for (const m of MODULES) this.output.send([0xe0 | MODULE_CHANNELS[m], v & 0x7f, v >> 7]);
  }

  allOff() {
    if (!this.output) return;
    for (const m of MODULES) this.output.send([0xb0 | MODULE_CHANNELS[m], 123, 0]);
  }
}
