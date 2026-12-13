// Everything on screen. Reads and writes the instrument's settings; holds no
// musical state of its own.

import { PARAMS, MODULES, RATES } from './engine.js';
import {
  TONIC_NAMES, DEGREE_NAMES, EXT_LABELS, EXT_NAMES, LEAD_IN_LEVEL, TABLE_LEVELS, bassNotes, chordFor, midiNoteName, nextDegrees, noteName, tableLayout,
  prefersFlats,
} from './harmony.js';
import { PROFILES, MODULE_CHANNELS, targetLabel } from './midi.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('data-') || k.startsWith('aria-') || k === 'role' || k === 'for') node.setAttribute(k, v);
    else node[k] = v;
  }
  node.append(...children);
  return node;
};

const BLACK = new Set([1, 3, 6, 8, 10]);
// Column where each key starts on a 14-column grid (two columns per key).
const KEY_COLUMN = [1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 12, 13];
const KEY_HINTS = ['A', 'W', 'S', 'E', 'D', 'F', 'T', 'G', 'Y', 'H', 'U', 'J'];
const STRINGS = 12;
const title = (s) => s[0].toUpperCase() + s.slice(1);

// Write a chord symbol with its accidentals set apart, and let long ones wrap
// before an accidental (A7 / ♭9♭13) instead of mid-number.
function paintSymbol(node, symbol) {
  node.replaceChildren();
  const parts = symbol.split(/([♭♯])/);
  parts.forEach((part, i) => {
    if (part === '♭' || part === '♯') {
      const onRoot = i === 1 && parts[0].length === 1;
      if (!onRoot && parts[i - 1] !== '') node.append(document.createElement('wbr'));
      node.append(el('span', { class: 'acc', text: part }));
    } else if (part) node.append(part);
  });
  node.classList.toggle('long', symbol.length > 6);
}

export function buildUI(inst, midi, { wake }) {
  const state = inst.state;
  const updaters = new Map(); // path -> [fn]
  const onParam = (path, fn) => {
    if (!updaters.has(path)) updaters.set(path, []);
    updaters.get(path).push(fn);
    fn(inst.get(path));
  };
  inst.on('change', (path, value) => { for (const fn of updaters.get(path) || []) fn(value); });

  // Momentary press that survives the pointer sliding off the element.
  const momentary = (node, down, up) => {
    node.addEventListener('pointerdown', (e) => {
      if (document.body.classList.contains('learning')) return;
      e.preventDefault();
      node.setPointerCapture(e.pointerId);
      node.classList.add('down');
      down(e);
    });
    const end = (e) => {
      if (!node.classList.contains('down')) return;
      node.classList.remove('down');
      up(e);
    };
    node.addEventListener('pointerup', end);
    node.addEventListener('pointercancel', end);
    node.addEventListener('lostpointercapture', end);
    node.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter') && !e.repeat) { node.classList.add('down'); down(e); }
    });
    node.addEventListener('keyup', (e) => {
      if (e.key === 'Enter') end(e);
    });
  };

  // ---- small control builders ---------------------------------------------

  const slider = (path, label, fmt = (v) => Math.round(v * 100)) => {
    const meta = PARAMS[path];
    const id = `c-${path.replace('.', '-')}`;
    const out = el('output', { htmlFor: id });
    const input = el('input', {
      type: 'range', id, min: meta.min, max: meta.max, step: meta.type === 'int' ? 1 : (meta.max - meta.min) / 100,
    });
    input.addEventListener('input', () => inst.set(path, Number(input.value)));
    onParam(path, (v) => { input.value = v; out.textContent = fmt(v); });
    return el('label', { class: 'ctl', 'data-learn': path }, el('span', { class: 'ctl-label', text: `${label} ` }, out), input);
  };

  const select = (path, label, names = {}) => {
    const meta = PARAMS[path];
    const id = `c-${path.replace('.', '-')}`;
    const input = el('select', { id }, ...meta.options.map((o) => el('option', { value: o, text: names[o] ?? title(o) })));
    input.addEventListener('change', () => inst.set(path, input.value));
    onParam(path, (v) => { input.value = v; });
    return el('label', { class: 'ctl', 'data-learn': path }, el('span', { class: 'ctl-label', text: label }), input);
  };

  const segmented = (host, path, options) => {
    for (const [value, label] of options) {
      const b = el('button', { type: 'button', text: label });
      b.addEventListener('click', () => inst.set(path, value));
      onParam(path, (v) => b.setAttribute('aria-pressed', String(v === value)));
      host.append(b);
    }
  };

  const toggle = (node, path) => {
    node.addEventListener('click', () => inst.set(path, !inst.get(path)));
    onParam(path, (v) => node.setAttribute('aria-pressed', String(!!v)));
  };

  // ---- chord builder ------------------------------------------------------

  segmented($('view'), 'view', [['keys', 'Keys'], ['table', 'Table']]);

  const ckeys = $('ckeys');
  const keyEls = [];
  for (let k = 0; k < 12; k++) {
    const b = el('button', { type: 'button', class: `ckey${BLACK.has(k) ? ' upper' : ''}`, 'data-learn': `act:key${k}` },
      el('span', { class: 'ckey-deg' }),
      el('span', { class: 'ckey-sym' }),
      el('span', { class: 'ckey-rn' }),
      el('kbd', { text: KEY_HINTS[k] }));
    b.style.gridColumn = `${KEY_COLUMN[k]} / span 2`;
    b.style.gridRow = BLACK.has(k) ? '1' : '2';
    momentary(b, (e) => {
      const r = b.getBoundingClientRect();
      const y = e.clientY ? (e.clientY - r.top) / r.height : 0.6;
      inst.pressKey(k, 0.5 + 0.5 * Math.max(0, Math.min(1, y)));
    }, () => inst.releaseKey(k));
    keyEls.push(b);
    ckeys.append(b);
  }

  // The legend names the chords of the current home key that do each job.
  const paintLegend = () => {
    const chords = keyEls.map((_, k) => chordFor(state, k, { level: 1 }));
    const arrow = () => el('span', { class: 'arrow', 'aria-hidden': 'true', text: '→' });
    const group = (fn, label, names = true) => el('span', { class: 'group' },
      el('span', { class: 'chip', 'data-fn': fn, text: label }),
      ...(names ? [el('span', { class: 'names', text: chords.filter((c) => c.fn === fn).map((c) => c.symbol).join(' ') })] : []));
    $('legendFlow').replaceChildren(
      group('T', 'Home'), arrow(), group('S', 'Away'), arrow(), group('D', 'Tension'), arrow(), group('T', 'Home', false));
    const from = chords.findIndex((c) => c.fn === 'A');
    $('legendSignpost').textContent = from < 0 ? ''
      : `, as ${chordFor(state, from, { level: 2 }).symbol} leads to ${chords[(from + 1) % 12].symbol}`;
  };

  const paintKeys = () => {
    const flats = prefersFlats(state.tonic, state.minor);
    keyEls.forEach((b, k) => {
      const chord = chordFor(state, k, { level: state.ext, alt: inst.alt });
      b.dataset.fn = chord.fn;
      b.children[0].textContent = state.layout === 'real' ? noteName(k, flats) : DEGREE_NAMES[k];
      paintSymbol(b.children[1], chord.symbol);
      b.children[2].textContent = chord.roman;
      b.setAttribute('aria-label', `${chord.symbol}, ${chord.roman}, ${chord.fnName}`);
    });
    const home = `${TONIC_NAMES[state.tonic]} ${state.minor ? 'minor' : 'major'}`;
    paintNext();
    paintLegend();
    $('builderHint').textContent = state.view === 'table'
      ? inst.alt
        ? `Shift is on: the main columns show each key's second chord. The lead-ins and borrowed chords stay put.`
        : `The chords of ${home}, grouped by job. Go down a column to add notes. The chords above a column lead into it.`
      : state.layout === 'real'
        ? `Each key is its own note. The chords come from ${home}.`
        : `Each key is a degree of ${home}. The first key is always home.`;
    paintTable();
  };

  // ---- chord table: the same chords, laid out by job ------------------------
  // Every cell is a chord key at one dial position, so pressing a cell sets the
  // dial and presses the key. The keyboard and MIDI light the table up too.

  const ctable = $('ctable');
  let cells = []; // { node, degree, alt, level (null for a lead-in), shifts }
  let heads = []; // { node, degree, alt, shifts }
  let tableMode = null;
  const keyOfDegree = (d) => (state.layout === 'real' ? (state.tonic + d) % 12 : d);
  const cellLevel = (c) => c.level ?? Math.max(state.ext, LEAD_IN_LEVEL);
  // A column that shows a key's ordinary chord swaps to its second chord under
  // Shift, as the key does. Lead-ins and borrowed columns stay as they are.
  const cellAlt = (c) => (c.shifts ? inst.alt : c.alt);

  const buildTable = () => {
    cells = [];
    heads = [];
    const groups = tableLayout(state.minor);
    const leadRows = Math.max(...groups.flatMap((g) => g.columns.map((c) => c.leadIns.length)));
    const cell = (degree, alt, level, shifts = false) => {
      const node = el('button', { type: 'button', class: `tcell${level === null ? ' tlead' : ''}` }, el('span', { class: 'tsym' }));
      const c = { node, degree, alt, level, shifts };
      momentary(node, () => {
        inst.set('ext', cellLevel(c));
        inst.pressKey(keyOfDegree(degree), 0.8, undefined, cellAlt(c));
      }, () => inst.releaseKey(keyOfDegree(degree)));
      cells.push(c);
      return node;
    };
    ctable.replaceChildren(...groups.map((g) => {
      // Rows the other groups need for their lead-ins and this one does not.
      const spare = leadRows - Math.max(...g.columns.map((c) => c.leadIns.length));
      const group = el('div', { class: 'tgroup', role: 'group', 'aria-label': g.label },
        el('h3', { 'data-fn': g.fn, text: g.label }),
        el('div', { class: 'tcols' }, ...g.columns.flatMap((col) => {
          const head = el('div', { class: 'thead' });
          heads.push({ node: head, degree: col.degree, alt: col.alt, shifts: !col.alt });
          return [
            ...Array.from({ length: leadRows - col.leadIns.length }, (_, i) => el('span', { class: i < spare ? 'tgap spare' : 'tgap' })),
            ...[...col.leadIns].reverse().map((l) => cell(l.degree, l.alt, null)),
            head,
            ...TABLE_LEVELS.map((level) => cell(col.degree, col.alt, level, !col.alt)),
          ];
        })));
      group.style.setProperty('--cols', g.columns.length);
      group.style.setProperty('--rows', leadRows + 1 + TABLE_LEVELS.length);
      group.style.setProperty('--own-rows', leadRows - spare + 1 + TABLE_LEVELS.length);
      return group;
    }));
  };

  const paintTable = () => {
    ctable.hidden = state.view !== 'table';
    ckeys.hidden = !ctable.hidden;
    document.querySelector('.stage').classList.toggle('wide-builder', !ctable.hidden);
    if (ctable.hidden) return;
    if (tableMode !== state.minor) { tableMode = state.minor; buildTable(); }
    let above = null;
    for (const c of cells) {
      const chord = chordFor(state, keyOfDegree(c.degree), { level: cellLevel(c), alt: cellAlt(c) });
      // Where the dial adds nothing new, the column has a gap.
      const same = c.level !== null && above?.degree === c.degree && above.shifts === c.shifts && above.type === chord.type;
      const name = chord.alias ?? chord.symbol; // an inversion goes by its slash-chord name here
      c.node.dataset.fn = chord.fn;
      c.node.disabled = same;
      paintSymbol(c.node.firstChild, same ? '' : name);
      c.node.setAttribute('aria-label', `${name}, ${chord.roman}, ${chord.fnName}`);
      above = { degree: c.degree, shifts: c.shifts, type: c.level === null ? null : chord.type };
    }
    for (const h of heads) h.node.textContent = chordFor(state, keyOfDegree(h.degree), { level: 2, alt: cellAlt(h) }).roman;
    paintTableState();
  };

  // Which cell is sounding, and which columns the chord usually moves to.
  const paintTableState = () => {
    if (ctable.hidden) return;
    const a = inst.active;
    for (const c of cells) {
      const on = !!a && a.key === keyOfDegree(c.degree) && a.alt === cellAlt(c) && (c.level === null || c.level === a.chord.level);
      c.node.classList.toggle('on', on);
    }
    const next = nextKeys();
    for (const h of heads) h.node.classList.toggle('next', h.shifts && next.includes(keyOfDegree(h.degree)));
  };

  inst.on('keys', (held) => keyEls.forEach((b, k) => b.classList.toggle('held', held.includes(k))));

  // The keys the last chord usually moves to. Hidden while Shift is down,
  // since the marks refer to the keys' ordinary chords.
  const nextKeys = () => {
    const chord = inst.active?.chord ?? inst.last;
    if (!chord || inst.alt) return [];
    return nextDegrees(chord, state).map((d) => (state.layout === 'real' ? (state.tonic + d) % 12 : d));
  };
  const paintNext = () => {
    const next = nextKeys();
    keyEls.forEach((b, k) => b.classList.toggle('next', next.includes(k)));
    paintTableState();
    return next;
  };

  // ---- readout ------------------------------------------------------------

  const paintReadout = () => {
    const live = inst.active?.chord;
    const chord = live ?? inst.last ?? chordFor(state, 0, { level: state.ext });
    $('readout').dataset.fn = chord.fn;
    $('readout').classList.toggle('idle', !live);
    paintSymbol($('chordName'), chord.symbol);
    $('chordRoman').textContent = chord.roman;
    const next = paintNext().map((k) => chordFor(state, k, { level: state.ext }).symbol);
    const after = !next.length ? (chord.to ? `, leads to ${chord.to}` : '')
      : chord.to ? `, leads to ${next[0]}`
        : `, often followed by ${next.slice(0, -1).join(', ')}${next.length > 1 ? ' or ' : ''}${next[next.length - 1]}`;
    $('chordFn').textContent = chord.fnName + after + (chord.alias ? `, same notes as ${chord.alias}` : '');
    $('chordNotes').textContent = chord.noteNames.join(' ');
    const flats = prefersFlats(state.tonic, state.minor);
    const bass = bassNotes(chord);
    $('bassRootName').textContent = noteName(bass.root, flats);
    $('bassAltName').textContent = noteName(bass.alt, flats);
    paintStrings();
    paintLead();
  };

  // ---- extensions dial ----------------------------------------------------

  const dial = $('dial');
  const angleFor = (level) => -135 + level * (270 / (EXT_LABELS.length - 1));
  EXT_LABELS.forEach((label, i) => {
    const a = (angleFor(i) - 90) * Math.PI / 180;
    const b = el('button', { type: 'button', class: 'dial-tick', text: label, tabIndex: -1 });
    b.style.left = `${50 + Math.cos(a) * 50}%`;
    b.style.top = `${50 + Math.sin(a) * 50}%`;
    b.addEventListener('click', () => inst.set('ext', i));
    onParam('ext', (v) => b.classList.toggle('on', v === i));
    dial.append(b);
  });
  onParam('ext', (v) => {
    dial.style.setProperty('--angle', `${angleFor(v)}deg`);
    dial.setAttribute('aria-valuenow', v);
    dial.setAttribute('aria-valuetext', EXT_NAMES[v]);
  });
  {
    const knob = dial.querySelector('.dial-knob');
    let drag = null;
    knob.addEventListener('pointerdown', (e) => {
      if (document.body.classList.contains('learning')) return;
      e.preventDefault();
      knob.setPointerCapture(e.pointerId);
      drag = { y: e.clientY, x: e.clientX, from: state.ext };
    });
    knob.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const travel = (drag.y - e.clientY) + (e.clientX - drag.x);
      inst.set('ext', drag.from + Math.round(travel / 22));
    });
    const stop = () => { drag = null; };
    knob.addEventListener('pointerup', stop);
    knob.addEventListener('pointercancel', stop);
    dial.addEventListener('wheel', (e) => { e.preventDefault(); inst.set('ext', state.ext + (e.deltaY < 0 ? 1 : -1)); }, { passive: false });
    dial.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowUp' || e.key === 'ArrowRight') { inst.set('ext', state.ext + 1); e.preventDefault(); }
      if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') { inst.set('ext', state.ext - 1); e.preventDefault(); }
    });
  }

  momentary($('shift'), () => inst.setShift(true), () => inst.setShift(false));
  toggle($('altLock'), 'altLock');
  toggle($('hold'), 'hold');
  inst.on('shift', (alt) => { $('shift').classList.toggle('lit', alt); paintKeys(); });

  // ---- home key -----------------------------------------------------------

  const tonics = $('tonics');
  TONIC_NAMES.forEach((name, i) => {
    const b = el('button', { type: 'button', class: `tonic${BLACK.has(i) ? ' upper' : ''}`, text: name });
    b.style.gridColumn = `${KEY_COLUMN[i]} / span 2`;
    b.style.gridRow = BLACK.has(i) ? '1' : '2';
    b.addEventListener('click', () => inst.set('tonic', i));
    onParam('tonic', (v) => b.setAttribute('aria-pressed', String(v === i)));
    tonics.append(b);
  });
  segmented($('minor'), 'minor', [[false, 'Major'], [true, 'Minor']]);
  segmented($('layout'), 'layout', [['static', 'Static'], ['real', 'Real']]);
  segmented($('spread'), 'spread', [['close', 'Close'], ['open', 'Open'], ['wide', 'Wide'], ['rootless', 'Rootless']]);
  $('voicing').addEventListener('input', (e) => inst.set('voicing', Number(e.target.value)));
  onParam('voicing', (v) => { $('voicing').value = v; $('voicingOut').textContent = `around ${midiNoteName(v)}`; });

  // Bend strip: drag sideways from wherever you touch, springs back on release.
  {
    const strip = $('bend');
    const thumb = $('bendThumb');
    let from = null;
    const show = (x) => { thumb.style.transform = `translateX(${x * 100}%)`; };
    strip.addEventListener('pointerdown', (e) => { e.preventDefault(); strip.setPointerCapture(e.pointerId); from = e.clientX; strip.classList.add('down'); });
    strip.addEventListener('pointermove', (e) => {
      if (from === null) return;
      const x = Math.max(-1, Math.min(1, (e.clientX - from) / (strip.clientWidth / 2)));
      inst.setBend(x * 2);
      show(x * 0.45);
    });
    const stop = () => { if (from === null) return; from = null; inst.setBend(0); show(0); strip.classList.remove('down'); };
    strip.addEventListener('pointerup', stop);
    strip.addEventListener('pointercancel', stop);
  }

  // ---- transport ----------------------------------------------------------

  $('tempo').addEventListener('change', (e) => inst.set('tempo', Number(e.target.value) || state.tempo));
  onParam('tempo', (v) => { $('tempo').value = v; });
  $('swing').addEventListener('input', (e) => inst.set('swing', Number(e.target.value)));
  onParam('swing', (v) => { $('swing').value = v; });
  $('tap').addEventListener('click', () => inst.tap());
  segmented($('time'), 'time', [['4/4', '4/4'], ['3/4', '3/4']]);

  // ---- strum plate and bass pads -------------------------------------------

  const plate = $('strum');
  const strings = [];
  for (let i = 0; i < STRINGS; i++) {
    const s = el('div', { class: 'string' }, el('span', { class: 'string-name' }));
    strings.push(s);
    plate.append(s);
  }
  // Lead keyboard: two octaves from C4. Each key is labelled with the note it
  // will sound over the current chord; keys that get moved are shown fainter.
  const LEAD_LOW = 60;
  const leadEl = $('leadkeys');
  const leadKeys = [];
  for (let i = 0; i < 25; i++) {
    const k = el('div', { class: `lkey${BLACK.has(i % 12) ? ' upper' : ''}` }, el('span', { class: 'lkey-name' }));
    leadKeys.push(k);
    leadEl.append(k);
  }
  function paintLead() {
    const flats = prefersFlats(state.tonic, state.minor);
    leadKeys.forEach((k, i) => {
      const out = inst.leadTarget(LEAD_LOW + i);
      k.firstChild.textContent = noteName(out, flats);
      k.classList.toggle('moved', out !== LEAD_LOW + i);
    });
  }
  {
    const pointers = new Map(); // pointer -> note
    const noteAt = (e) => {
      let last = 0;
      for (let i = 0; i < leadKeys.length; i++) {
        const r = leadKeys[i].getBoundingClientRect();
        if (!r.width) continue;
        if (e.clientX < r.right) return LEAD_LOW + i;
        last = i;
      }
      return LEAD_LOW + last;
    };
    const vel = (e) => {
      const r = leadEl.getBoundingClientRect();
      return 0.5 + 0.45 * Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
    };
    leadEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      leadEl.setPointerCapture(e.pointerId);
      const note = noteAt(e);
      pointers.set(e.pointerId, note);
      inst.leadOn(note, vel(e));
    });
    leadEl.addEventListener('pointermove', (e) => {
      if (!pointers.has(e.pointerId)) return;
      const note = noteAt(e);
      const old = pointers.get(e.pointerId);
      if (note === old) return;
      inst.leadOff(old);
      pointers.set(e.pointerId, note);
      inst.leadOn(note, vel(e));
    });
    const stop = (e) => {
      if (!pointers.has(e.pointerId)) return;
      inst.leadOff(pointers.get(e.pointerId));
      pointers.delete(e.pointerId);
    };
    leadEl.addEventListener('pointerup', stop);
    leadEl.addEventListener('pointercancel', stop);
  }
  inst.on('lead', (note, on) => leadKeys[note - LEAD_LOW]?.classList.toggle('held', on));
  onParam('lead.snap', paintLead);

  segmented($('plate'), 'plate', [['strum', 'Strum'], ['lead', 'Lead']]);
  onParam('plate', (v) => {
    const lead = v === 'lead';
    plate.hidden = lead;
    leadEl.hidden = !lead;
    $('h-strum').textContent = lead ? 'Lead' : 'Strum';
    $('plateHint').textContent = lead
      ? 'Play a melody over the chord. Each key shows the note it will sound.'
      : 'Drag across the strings to play the chord one note at a time.';
    inst.releaseLead();
  });

  function paintStrings() {
    const notes = inst.strumNotes();
    const flats = prefersFlats(state.tonic, state.minor);
    strings.forEach((s, i) => { s.firstChild.textContent = notes[i] === undefined ? '' : noteName(notes[i], flats); });
  }
  {
    const pointers = new Map();
    const where = (e) => {
      const r = plate.getBoundingClientRect();
      return { x: (e.clientX - r.left) / r.width * STRINGS, y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) };
    };
    const vel = (y) => 0.45 + 0.5 * y;
    plate.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      plate.setPointerCapture(e.pointerId);
      const p = where(e);
      pointers.set(e.pointerId, p.x);
      inst.strum(Math.max(0, Math.min(STRINGS - 1, Math.floor(p.x))), vel(p.y));
    });
    plate.addEventListener('pointermove', (e) => {
      if (!pointers.has(e.pointerId)) return;
      const p = where(e);
      const last = pointers.get(e.pointerId);
      // Pluck every string whose centre line was crossed since the last event.
      const lo = Math.min(last, p.x);
      const hi = Math.max(last, p.x);
      const crossed = [];
      for (let i = 0; i < STRINGS; i++) if (i + 0.5 > lo && i + 0.5 <= hi) crossed.push(i);
      if (p.x < last) crossed.reverse();
      for (const i of crossed) inst.strum(i, vel(p.y));
      pointers.set(e.pointerId, p.x);
    });
    const stop = (e) => pointers.delete(e.pointerId);
    plate.addEventListener('pointerup', stop);
    plate.addEventListener('pointercancel', stop);
  }
  inst.on('strum', (i) => {
    const s = strings[i];
    s.classList.remove('ring');
    void s.offsetWidth; // restart the animation
    s.classList.add('ring');
  });

  momentary($('bassRoot'), () => inst.bassPad('root', true), () => inst.bassPad('root', false));
  momentary($('bassAlt'), () => inst.bassPad('alt', true), () => inst.bassPad('alt', false));
  inst.on('bassPad', (which, on) => $(which === 'root' ? 'bassRoot' : 'bassAlt').classList.toggle('lit', on));

  // ---- modules ------------------------------------------------------------

  const blurbs = {
    keys: 'Plays the chord when you press a key.',
    bass: 'Follows the chord with its root.',
    arp: 'Unfolds the chord in time.',
    pad: 'Sustains the chord underneath.',
    lead: 'Plays a melody over the chord.',
  };
  for (const m of MODULES) {
    const power = el('button', { type: 'button', class: 'power', 'data-learn': `${m}.on` }, el('span', { class: 'power-dot' }), title(m));
    toggle(power, `${m}.on`);
    const octave = el('div', { class: 'stepper', 'data-learn': `${m}.octave` });
    const octOut = el('output');
    const down = el('button', { type: 'button', text: '−', 'aria-label': `${title(m)} octave down` });
    const up = el('button', { type: 'button', text: '+', 'aria-label': `${title(m)} octave up` });
    down.addEventListener('click', () => inst.set(`${m}.octave`, state[m].octave - 1));
    up.addEventListener('click', () => inst.set(`${m}.octave`, state[m].octave + 1));
    onParam(`${m}.octave`, (v) => { octOut.textContent = `Octave ${v > 0 ? '+' : ''}${v}`; });
    octave.append(down, octOut, up);

    const body = el('div', { class: 'module-body' },
      select(`${m}.sound`, 'Sound'),
      slider(`${m}.vol`, 'Level'),
      slider(`${m}.tone`, 'Tone'),
      octave);
    if (m === 'bass') {
      const mode = el('div', { class: 'seg', 'data-learn': 'bass.mode', role: 'group', 'aria-label': 'Bass mode' });
      segmented(mode, 'bass.mode', [['linked', 'Linked'], ['pads', 'Pads'], ['auto', 'Auto']]);
      const pattern = select('bass.pattern', 'Auto pattern');
      const waltz = select('bass.waltz', 'Auto pattern', {
        waltz: 'Waltz (root, fifth, fifth)', downbeat: 'Downbeat only', lilt: 'Lilt (fifth on three)',
        dotted: 'Jazz waltz (dotted)', walk: 'Walk (root, fifth, octave)', pulse: 'Pulse',
      });
      onParam('bass.mode', (v) => { for (const p of [pattern, waltz]) p.classList.toggle('dim', v !== 'auto'); });
      onParam('time', (v) => { pattern.hidden = v === '3/4'; waltz.hidden = v !== '3/4'; });
      body.append(mode, pattern, waltz);
    }
    if (m === 'lead') {
      const snap = el('div', { class: 'seg', 'data-learn': 'lead.snap', role: 'group', 'aria-label': 'Lead notes' });
      segmented(snap, 'lead.snap', [['free', 'Free'], ['scale', 'Scale'], ['chord', 'Chord']]);
      const note = el('p', { class: 'module-blurb' });
      onParam('lead.snap', (v) => {
        note.textContent = v === 'free' ? 'Every key plays its own note.'
          : v === 'scale' ? 'Keys move to the nearest note of the scale that fits the chord.'
            : 'Keys move to the nearest note of the chord.';
      });
      body.append(snap, note);
    }
    if (m === 'arp') {
      body.append(
        select('arp.pattern', 'Pattern', { updown: 'Up and down', pulse: 'Pulse (whole chord)', pah: 'Oom-pah (chord after beat one)' }),
        select('arp.rate', 'Rate', Object.fromEntries(Object.keys(RATES).map((r) => [r, r.replace('T', ' triplet')]))),
        slider('arp.range', 'Octaves', (v) => v),
        slider('arp.gate', 'Length'));
    }
    const card = el('section', { class: 'panel module', 'data-module': m },
      el('div', { class: 'module-head' }, power, el('span', { class: 'chan', text: `MIDI ch ${MODULE_CHANNELS[m] + 1}` })),
      el('p', { class: 'module-blurb', text: blurbs[m] }),
      body);
    onParam(`${m}.on`, (v) => card.classList.toggle('off', !v));
    $('modules').append(card);
  }

  // ---- effects ------------------------------------------------------------

  const fx = $('fx');
  const filterText = (v) => (Math.abs(v - 0.5) < 0.02 ? 'open' : v < 0.5 ? 'low-pass' : 'high-pass');
  fx.append(
    slider('fx.filter', 'Filter', filterText),
    slider('fx.drive', 'Drive'),
    slider('fx.tape', 'Tape'),
    slider('fx.delay', 'Delay'),
    slider('fx.reverb', 'Reverb'),
    slider('fx.volume', 'Volume'));
  momentary($('repeat'), () => inst.action('repeat', true), () => inst.action('repeat', false));
  inst.on('repeat', (on) => $('repeat').classList.toggle('lit', on));

  // ---- looper -------------------------------------------------------------

  const loops = $('loops');
  const loopRows = [0, 1, 2].map((i) => {
    const rec = el('button', { type: 'button', class: 'btn loop-rec', 'data-learn': `act:loopRec${i}`, text: 'Record' });
    const play = el('button', { type: 'button', class: 'btn loop-play', 'data-learn': `act:loopPlay${i}`, text: 'Play' });
    const clear = el('button', { type: 'button', class: 'btn loop-clear', text: 'Clear' });
    const info = el('span', { class: 'loop-info' });
    const bar = el('div', { class: 'loop-bar' }, el('i'));
    rec.addEventListener('click', () => inst.loopRec(i));
    play.addEventListener('click', () => inst.loopPlay(i));
    clear.addEventListener('click', () => inst.loopClear(i));
    loops.append(el('div', { class: 'loop' }, el('span', { class: 'loop-num', text: String(i + 1) }), rec, play, clear, info, bar));
    return { rec, play, clear, info, bar: bar.firstChild };
  });
  const paintLoops = () => {
    const L = inst.loop;
    loopRows.forEach((row, i) => {
      const slot = L.slots[i];
      const mine = L.slot === i;
      const mode = mine ? L.mode : 'stop';
      row.rec.textContent = mode === 'armed' ? 'Waiting' : mode === 'rec' ? 'Finish' : mode === 'dub' ? 'Adding' : slot.length ? (mode === 'play' ? 'Add' : 'Redo') : 'Record';
      row.rec.classList.toggle('lit', mode === 'armed' || mode === 'rec' || mode === 'dub');
      row.play.textContent = mode === 'play' || mode === 'dub' ? 'Stop' : L.pending === i ? 'Next' : 'Play';
      row.play.classList.toggle('lit', mode === 'play' || mode === 'dub' || L.pending === i);
      row.play.disabled = !slot.length && mode !== 'rec';
      row.clear.disabled = !slot.length && mode === 'stop';
      row.info.textContent = mode === 'armed' ? 'play a chord to begin' : mode === 'rec' ? 'recording' : slot.length ? `${slot.length / slot.bar} bar${slot.length === slot.bar ? '' : 's'} of ${slot.bar}` : 'empty';
      if (!(mode === 'play' || mode === 'dub')) row.bar.style.width = '0%';
    });
  };
  inst.on('loop', paintLoops);
  paintLoops();
  const frame = () => {
    const pos = inst.loopPosition();
    if (pos !== null) loopRows[inst.loop.slot].bar.style.width = `${pos * 100}%`;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  // ---- controller ---------------------------------------------------------

  const midiOut = $('midiOut');
  const midiProfile = $('midiProfile');
  const midiBase = $('midiBase');
  for (const [id, p] of Object.entries(PROFILES)) midiProfile.append(el('option', { value: id, text: p.label }));
  for (let n = 24; n <= 84; n += 12) midiBase.append(el('option', { value: String(n), text: midiNoteName(n) }));
  midiOut.addEventListener('change', () => midi.setOutput(midiOut.value));
  midiProfile.addEventListener('change', () => midi.setProfile(midiProfile.value));
  midiBase.addEventListener('change', () => midi.setBase(Number(midiBase.value)));

  let midiError = null;
  const controlName = (control) => {
    const [kind, a, b] = control.split(':');
    return kind === 'cc' ? `CC ${a}` : `Note ${midiNoteName(Number(b))}, channel ${a}`;
  };
  const paintMidi = () => {
    const pill = $('midiPill');
    const inputs = midi.inputs();
    if (midiError) {
      pill.dataset.state = 'error';
      pill.textContent = 'MIDI unavailable';
      $('midiStatus').textContent = midiError;
    } else if (!midi.access) {
      pill.dataset.state = 'off';
      pill.textContent = 'Connect MIDI';
      $('midiStatus').textContent = 'No MIDI connected. Press Connect MIDI at the top.';
    } else {
      pill.dataset.state = inputs.length ? 'on' : 'off';
      pill.textContent = inputs.length ? `MIDI: ${inputs[0].name}${inputs.length > 1 ? ` +${inputs.length - 1}` : ''}` : 'MIDI: no controller found';
      $('midiStatus').textContent = inputs.length
        ? `Listening to ${inputs.map((p) => p.name).join(', ')}.`
        : 'MIDI is on, but no controller is plugged in.';
    }
    const outs = midi.outputs();
    midiOut.replaceChildren(el('option', { value: '', text: 'Nothing (built-in sound only)' }), ...outs.map((p) => el('option', { value: p.id, text: p.name })));
    midiOut.value = outs.some((p) => p.id === midi.outputId) ? midi.outputId : '';
    midiProfile.value = midi.profile;
    midiBase.value = String(midi.base);

    const learning = document.body.classList.contains('learning');
    $('learnHint').textContent = !learning
      ? 'Turn on Learn, click a control here, then move a knob or hit a pad.'
      : midi.learning ? `Now move a knob or hit a pad for: ${targetLabel(midi.learning)}.` : 'Click the control you want to assign.';
    for (const node of document.querySelectorAll('.learn-target')) node.classList.remove('learn-target');
    if (midi.learning) document.querySelector(`[data-learn="${midi.learning}"]`)?.classList.add('learn-target');

    const entries = Object.entries(midi.map);
    $('bindCount').textContent = entries.length;
    $('bindList').replaceChildren(...entries.map(([control, target]) => {
      const remove = el('button', { type: 'button', class: 'link', text: 'Remove' });
      remove.addEventListener('click', () => midi.unbind(control));
      return el('li', {}, el('span', { class: 'bind-control', text: controlName(control) }), el('span', { text: targetLabel(target) }), remove);
    }));
  };
  midi.onChange = paintMidi;
  let blink = 0;
  midi.onActivity = () => {
    $('midiPill').classList.add('active');
    clearTimeout(blink);
    blink = setTimeout(() => $('midiPill').classList.remove('active'), 120);
  };
  $('midiPill').addEventListener('click', async () => { midiError = await midi.connect(); paintMidi(); });

  $('learn').addEventListener('click', () => {
    const on = !document.body.classList.contains('learning');
    document.body.classList.toggle('learning', on);
    $('learn').setAttribute('aria-pressed', String(on));
    midi.startLearn(null);
  });
  // While learning, clicking a control picks it instead of operating it.
  document.addEventListener('click', (e) => {
    if (!document.body.classList.contains('learning')) return;
    const target = e.target.closest('[data-learn]');
    if (!target) return;
    e.preventDefault();
    e.stopPropagation();
    midi.startLearn(target.dataset.learn);
  }, true);
  paintMidi();

  // ---- sound status -------------------------------------------------------

  const paintSound = (running) => {
    $('soundPill').dataset.state = running ? 'on' : 'off';
    $('soundPill').textContent = running ? 'Sound on' : 'Sound off: click or press a key';
  };
  $('soundPill').addEventListener('click', () => wake());

  // ---- repaint on anything that changes what the keys mean ------------------

  inst.on('chord', paintReadout);
  inst.on('layout', () => { paintKeys(); paintReadout(); });
  for (const path of ['tonic', 'minor', 'layout', 'view', 'ext', 'altLock', 'voicing']) {
    inst.on('change', (p) => { if (p === path) { paintKeys(); paintReadout(); } });
  }
  paintKeys();
  paintReadout();

  return { paintSound };
}
