// Wires the instrument to the synth, MIDI, the screen and the computer keyboard.

import { Instrument } from './engine.js';
import { AudioEngine } from './audio.js';
import { Midi } from './midi.js';
import { buildUI } from './ui.js';

const STORE = 'notia.state.v3'; // bumped whenever the dial positions change meaning

const audio = new AudioEngine();
// One timeline for everything: the audio clock once it exists.
const clock = { now: () => (audio.ctx ? audio.ctx.currentTime : performance.now() / 1000) };
const inst = new Instrument(clock);
const midi = new Midi(inst);
inst.addSink(audio);
inst.addSink(midi);

try {
  const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
  if (saved) inst.loadState({ ...saved, hold: false, quality: 'key' });
} catch { /* start from the defaults */ }

let saveTimer = 0;
inst.on('change', () => {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(STORE, JSON.stringify(inst.state)); } catch { /* fine without it */ }
  }, 400);
});

// Browsers only allow sound after a click or key press, so the first one
// anywhere on the page switches the synth on.
let ui;
function wake() {
  const fresh = !audio.ctx;
  const started = audio.start(inst.state);
  if (fresh) {
    inst.resetTransport();
    audio.ctx.onstatechange = () => ui?.paintSound(audio.running);
  }
  started.then(() => ui?.paintSound(audio.running)).catch(() => ui?.paintSound(false));
}
window.addEventListener('pointerdown', wake, true);
window.addEventListener('keydown', wake, true);

ui = buildUI(inst, midi, { wake });

// Scheduler tick. A worker keeps time when the tab is in the background,
// where ordinary timers are slowed to once a second.
try {
  const src = 'setInterval(() => postMessage(0), 25);';
  const worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
  worker.onmessage = () => inst.tick();
} catch {
  setInterval(() => inst.tick(), 25);
}

// ---- computer keyboard ------------------------------------------------------

const CHORD_KEYS = ['KeyA', 'KeyW', 'KeyS', 'KeyE', 'KeyD', 'KeyF', 'KeyT', 'KeyG', 'KeyY', 'KeyH', 'KeyU', 'KeyJ'];
const STRUM_KEYS = ['KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB', 'KeyN', 'KeyM', 'Comma', 'Period', 'Slash'];
const LEAD_NOTES = [60, 62, 64, 65, 67, 69, 71, 72, 74, 76]; // the same row as a melody keyboard
const DIAL_KEYS = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6'];
const TYPE_KEYS = { Digit7: 'maj', Digit8: 'min', Digit9: 'dom', Digit0: 'sus', Minus: 'dim' }; // held, like Shift

let tabbing = false; // true while the person is moving focus with Tab
window.addEventListener('pointerdown', () => { tabbing = false; }, true);

const typing = (e) => {
  const t = e.target;
  if (!(t instanceof HTMLElement)) return false;
  if (t.tagName === 'SELECT' || t.tagName === 'TEXTAREA') return true;
  return t.tagName === 'INPUT' && t.type !== 'range';
};

window.addEventListener('keydown', (e) => {
  if (e.key === 'Tab') tabbing = true;
  if (e.ctrlKey || e.metaKey || e.altKey || typing(e)) return;
  const code = e.code;
  if (code === 'ShiftLeft' || code === 'ShiftRight') return inst.setShift(true);
  if (code === 'Space') {
    if (tabbing) return; // leave Space to the focused button
    e.preventDefault();
    if (!e.repeat) inst.set('hold', !inst.state.hold);
    return;
  }
  if (e.repeat) return;
  let i;
  if ((i = CHORD_KEYS.indexOf(code)) >= 0) inst.pressKey(i, 0.8);
  else if ((i = STRUM_KEYS.indexOf(code)) >= 0) {
    e.preventDefault();
    if (inst.state.plate === 'lead') inst.leadOn(LEAD_NOTES[i], 0.8);
    else inst.strum(i, 0.75);
  }
  else if ((i = DIAL_KEYS.indexOf(code)) >= 0) inst.set('ext', i);
  else if (code in TYPE_KEYS) inst.holdQuality(TYPE_KEYS[code], true);
  else if (code === 'KeyK') inst.bassPad('root', true);
  else if (code === 'KeyL') inst.bassPad('alt', true);
  else if (code === 'KeyQ') inst.set('minor', !inst.state.minor);
  else if (code === 'KeyR') inst.set('layout', inst.state.layout === 'static' ? 'real' : 'static');
  else if (code === 'BracketLeft') inst.set('tonic', (inst.state.tonic + 11) % 12);
  else if (code === 'BracketRight') inst.set('tonic', (inst.state.tonic + 1) % 12);
  else if (code === 'KeyO') inst.set('voicing', inst.state.voicing - 2);
  else if (code === 'KeyP') inst.set('voicing', inst.state.voicing + 2);
  else if (code === 'Escape') inst.panic();
});

window.addEventListener('keyup', (e) => {
  const code = e.code;
  if (code === 'ShiftLeft' || code === 'ShiftRight') return inst.setShift(false);
  const i = CHORD_KEYS.indexOf(code);
  const lead = STRUM_KEYS.indexOf(code);
  if (lead >= 0) inst.leadOff(LEAD_NOTES[lead]);
  if (i >= 0) inst.releaseKey(i);
  else if (code in TYPE_KEYS) inst.holdQuality(TYPE_KEYS[code], false);
  else if (code === 'KeyK') inst.bassPad('root', false);
  else if (code === 'KeyL') inst.bassPad('alt', false);
});

// Nothing should be left ringing if the window loses focus mid-chord.
window.addEventListener('blur', () => {
  for (const h of [...inst.held]) inst.releaseKey(h.key);
  inst.setShift(false);
  inst.releaseLead();
  for (const name of Object.values(TYPE_KEYS)) inst.holdQuality(name, false);
  inst.bassPad('root', false);
  inst.bassPad('alt', false);
});

// Handy from the browser console.
window.notia = { inst, audio, midi };
