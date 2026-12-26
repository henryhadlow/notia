// Wires the instrument to the synth, MIDI, the screen and the computer keyboard.

import { Instrument } from './engine.js';
import { AudioEngine } from './audio.js';
import { Midi } from './midi.js';
import { buildUI } from './ui.js';
import { Notebook } from './notebook.js';
import { TONIC_NAMES } from './harmony.js';

const STORE = 'notia.state.v3'; // bumped whenever the dial positions change meaning
const NOTES = 'notia.notebook.v1';

const audio = new AudioEngine();
// One timeline for everything: the audio clock once it exists.
const clock = { now: () => (audio.ctx ? audio.ctx.currentTime : performance.now() / 1000) };
const inst = new Instrument(clock);
const midi = new Midi(inst);
inst.addSink(audio);
inst.addSink(midi);

try {
  const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
  if (saved) inst.loadState({ ...saved, hold: false });
} catch { /* start from the defaults */ }

// The notebook writes down each chord played by hand.
let notebook = new Notebook();
try { notebook = new Notebook(JSON.parse(localStorage.getItem(NOTES) || '[]')); } catch { /* start empty */ }
inst.on('played', (chord, revised) => {
  const key = `${TONIC_NAMES[inst.state.tonic]} ${inst.state.minor ? 'minor' : 'major'}`;
  notebook.add(chord.symbol, key, clock.now(), revised);
  try { localStorage.setItem(NOTES, JSON.stringify(notebook.lines)); } catch { /* fine without it */ }
});
inst.on('chord', (chord) => { if (!chord) notebook.rest(clock.now()); });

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
  if (audio.running) return;
  const fresh = !audio.ctx;
  const started = audio.start(inst.state);
  if (fresh) {
    inst.resetTransport();
    audio.ctx.onstatechange = () => ui?.paintSound(audio.running);
  }
  started.then(() => ui?.paintSound(audio.running)).catch(() => ui?.paintSound(false));
}
// A touch only counts as the player's go-ahead once the finger lifts (iPhone
// and iPad hold to this strictly), so listen for the release as well as the
// press. The press is kept for the mouse, where it does count.
for (const type of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) {
  window.addEventListener(type, wake, true);
}

ui = buildUI(inst, midi, { wake, notebook, forgetNotes: () => { try { localStorage.removeItem(NOTES); } catch { /* nothing to forget */ } } });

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
  else if (code === 'KeyK') inst.bassPad('root', false);
  else if (code === 'KeyL') inst.bassPad('alt', false);
});

// Nothing should be left ringing if the window loses focus mid-chord.
window.addEventListener('blur', () => {
  for (const h of [...inst.held]) inst.releaseKey(h.key);
  inst.setShift(false);
  inst.releaseLead();
  inst.bassPad('root', false);
  inst.bassPad('alt', false);
});

// Handy from the browser console.
window.notia = { inst, audio, midi, notebook };
