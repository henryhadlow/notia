// Web MIDI: controller in, one channel out per module, and a learnable mapping.

import { MODULES, PARAMS } from './engine.js';
import { EXT_LABELS, noteName } from './harmony.js';

export const MODULE_CHANNELS = { keys: 0, bass: 1, arp: 2, pad: 3, lead: 4 }; // MIDI channels 1-5

// Things a pad or button can trigger, beyond the settings in PARAMS.
export const ACTIONS = {
  'act:shift': 'Shift (second chord)',
  'act:sustain': 'Hold while pressed',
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
  if (target === 'strum') return 'Strum (sweep across the strings)';
  if (ACTIONS[target]) return ACTIONS[target];
  let m;
  if ((m = /^act:ext(\d)$/.exec(target))) return `Chord size ${EXT_LABELS[+m[1]]}`;
  if ((m = /^act:key(\d+)$/.exec(target))) return `Chord key ${+m[1] + 1}`;
  if ((m = /^act:strum(\d+)$/.exec(target))) return `Strum string ${+m[1] + 1}`;
  return PARAMS[target]?.label ?? target;
}

// Starting points. Keys are "cc:<number>" or "note:<channel 1-16>:<number>".
// Pads are assumed to send notes 36-43 on channel 10, which is the factory
// default on most small controllers. Anything that differs can be re-learned.
// Shift and the two basses, then a pad for each chord size: 13 on pad 4 and
// 3, 7, 9, 11 along pads 5 to 8 (the number is the dial position).
const PADS = ['act:shift', 'act:bassRoot', 'act:bassAlt', 'act:ext5', 'act:ext1', 'act:ext2', 'act:ext3', 'act:ext4'];
const padMap = () => Object.fromEntries(PADS.map((t, i) => [`note:10:${36 + i}`, t]));

export const PROFILES = {
  generic: {
    label: 'Generic keyboard',
    map: { 'cc:1': 'strum', 'cc:64': 'act:sustain', 'cc:7': 'fx.volume', ...padMap() },
  },
  minilab3: {
    label: 'Arturia MiniLab 3',
    // Knobs 1-8 and faders 1-4 as sent by the factory "Arturia" preset.
    // The effects run along the knobs in the order the sound passes through them.
    // Shift with pads 4-8 sends CC 105-109: a switch for each module.
    map: {
      'cc:1': 'strum', 'cc:64': 'act:sustain', ...padMap(),
      'cc:74': 'fx.filter', 'cc:71': 'fx.drive', 'cc:76': 'fx.tape', 'cc:77': 'fx.delay',
      'cc:93': 'fx.reverb', 'cc:18': 'voicing', 'cc:19': 'tempo', 'cc:16': 'swing',
      'cc:82': 'keys.vol', 'cc:83': 'bass.vol', 'cc:85': 'arp.vol', 'cc:17': 'pad.vol',
      'cc:105': 'keys.on', 'cc:106': 'bass.on', 'cc:107': 'arp.on', 'cc:108': 'pad.on', 'cc:109': 'lead.on',
    },
  },
  eightKnobs: {
    label: 'Eight knobs on CC 70-77',
    map: {
      'cc:1': 'strum', 'cc:64': 'act:sustain', ...padMap(),
      'cc:70': 'ext', 'cc:71': 'voicing', 'cc:72': 'fx.filter', 'cc:73': 'fx.delay',
      'cc:74': 'fx.reverb', 'cc:75': 'keys.vol', 'cc:76': 'bass.vol', 'cc:77': 'arp.vol',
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
    this.ccDown = new Set(); // controls currently past halfway, to spot a button being pressed
    this.recent = []; // the last few messages received, newest first, for the monitor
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

  // Also how a learned map is thrown away: choose the same profile again.
  setProfile(name = this.profile) {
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
    if (kind === 0x90 && d2 > 0) {
      const did = this.noteIn(ch, d1, d2 / 127, true);
      this.note(`note:${ch}:${d1}`, `${ch === 10 ? 'Pad' : 'Key'} ${noteName(d1 % 12)}${Math.floor(d1 / 12) - 1} (note ${d1}, channel ${ch})`, did);
    } else if (kind === 0x80 || kind === 0x90) {
      this.noteIn(ch, d1, 0, false);
    } else if (kind === 0xb0) {
      const did = this.ccIn(d1, d2 / 127);
      this.note(`cc:${d1}`, `Control ${d1} at ${d2}`, did, true);
    } else if (kind === 0xe0) {
      this.inst.setBend((((d2 << 7) | d1) - 8192) / 8192 * 2);
      this.note('bend', 'Pitch bend', 'Bend', true);
    } else {
      return;
    }
    this.onActivity();
  }

  // Keep a short record of what arrived and what it did. A knob sends a
  // stream of values, so those update one line instead of filling the list.
  note(id, what, did, merge = false) {
    const entry = { id, what, did: did || 'nothing' };
    if (merge && this.recent[0]?.id === id) this.recent[0] = entry;
    else this.recent.unshift(entry);
    this.recent.length = Math.min(this.recent.length, 12);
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
    const pressed = value >= 0.5 && !this.ccDown.has(cc);
    if (value >= 0.5) this.ccDown.add(cc); else this.ccDown.delete(cc);
    if (this.learning) return this.learned(control);
    const target = this.map[control];
    if (!target) return 'nothing assigned';
    // A button sends a high value when pressed and 0 when let go. For an on/off
    // setting each press flips it, and letting go does nothing.
    if (PARAMS[target]?.type === 'bool') { if (pressed) this.inst.cycle(target); }
    else if (target === 'strum') this.inst.strumTo(value);
    else if (target.startsWith('act:')) this.inst.action(target.slice(4), value >= 0.5, 0.8);
    else this.inst.setNormalized(target, value);
    return targetLabel(target);
  }

  learned(control) {
    const label = targetLabel(this.learning);
    this.bind(control);
    return `now assigned to ${label}`;
  }

  noteIn(ch, note, vel, on) {
    const id = `${ch}:${note}`;
    if (!on) {
      const release = this.downNotes.get(id);
      this.downNotes.delete(id);
      return release?.();
    }
    const control = `note:${ch}:${note}`;
    if (this.learning) return this.learned(control);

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
      return targetLabel(target);
    }
    if (ch === 10) return 'nothing assigned'; // unmapped drum pads do nothing

    // Keyboard zones, counted from the base note.
    const offset = note - this.base;
    if (offset >= 0 && offset < 12) {
      inst.pressKey(offset, vel);
      this.downNotes.set(id, () => inst.releaseKey(offset));
      return `Chord key ${offset + 1}`;
    }
    if (offset >= 12) {
      inst.leadOn(note, vel); // everything above the chord keys is a melody keyboard
      this.downNotes.set(id, () => inst.leadOff(note));
      return 'Lead note';
    }
    if (offset >= -12) {
      inst.set('tonic', offset + 12);
      return `Home key set to ${noteName(offset + 12)}`;
    }
    return 'nothing (below the home-key octave)';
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
