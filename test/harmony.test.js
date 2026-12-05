import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHORD_TYPES, LADDERS, chordFor, degreeTable, voiceChord, strumNotes, bassNotes, mod,
} from '../js/harmony.js';

const C = { tonic: 0, minor: false, layout: 'static' };
const sym = (settings, key, opts) => chordFor(settings, key, opts).symbol;

test('every ladder step is a known chord type', () => {
  for (const [family, steps] of Object.entries(LADDERS)) {
    assert.equal(steps.length, 6, family);
    for (const type of steps) assert.ok(CHORD_TYPES[type], `${family}: ${type}`);
  }
});

test('diatonic sevenths in C major', () => {
  const sevenths = [0, 2, 4, 5, 7, 9, 11].map((k) => sym(C, k, { level: 2 }));
  assert.deepEqual(sevenths, ['Cmaj7', 'Dm7', 'Em7', 'Fmaj7', 'G7', 'Am7', 'Bm7♭5']);
});

test('diatonic triads in A minor', () => {
  const Am = { tonic: 9, minor: true, layout: 'static' };
  const triads = [0, 2, 3, 5, 7, 8, 10].map((k) => sym(Am, k, { level: 1 }));
  assert.deepEqual(triads, ['Am', 'B°', 'C', 'Dm', 'E', 'F', 'G']);
});

test('chromatic keys in a major key are secondary dominants built under the key', () => {
  // G♯ in C major is the major third of E, the dominant of A minor.
  const e = chordFor(C, 8, { level: 2 });
  assert.equal(e.symbol, 'E7');
  assert.equal(e.roman, 'V/vi');
  assert.equal(mod(e.root + e.bassAltInterval, 12), 8);
  assert.equal(sym(C, 1, { level: 2 }), 'A7');
  assert.equal(sym(C, 3, { level: 2 }), 'B7');
  assert.equal(sym(C, 6, { level: 2 }), 'D7');
});

test('static layout transposes the same shapes, real layout follows the notes', () => {
  const G = { tonic: 7, minor: false };
  assert.equal(sym({ ...G, layout: 'static' }, 0, { level: 1 }), 'G');
  assert.equal(sym({ ...G, layout: 'static' }, 7, { level: 2 }), 'D7');
  assert.equal(sym({ ...G, layout: 'real' }, 7, { level: 1 }), 'G');
  assert.equal(sym({ ...G, layout: 'real' }, 2, { level: 2 }), 'D7');
  assert.equal(sym({ ...G, layout: 'real' }, 9, { level: 1 }), 'Am');
  for (let k = 0; k < 12; k++) {
    assert.equal(sym({ ...C, layout: 'real' }, k, { level: 3 }), sym(C, k, { level: 3 }));
  }
});

test('the extensions dial climbs from fifths to thirteenths', () => {
  const ladder = [0, 1, 2, 3, 4, 5].map((level) => sym(C, 2, { level }));
  assert.deepEqual(ladder, ['D5', 'Dm', 'Dm7', 'Dm9', 'Dm11', 'Dm13']);
  assert.equal(sym(C, 0, { level: 4 }), 'Cmaj9♯11');
  assert.equal(sym(C, 8, { level: 3 }), 'E7♭9');
});

test('shift gives each degree a second chord', () => {
  assert.equal(sym(C, 0, { level: 2, alt: true }), 'C7');
  assert.equal(sym(C, 7, { level: 2, alt: true }), 'G7sus4');
  assert.equal(sym(C, 5, { level: 1, alt: true }), 'Fm');
  assert.equal(sym(C, 1, { level: 2, alt: true }), 'D♭7');
  assert.equal(sym(C, 10, { level: 1 }), 'B♭');
});

test('every key, mode, shift state and dial position yields a playable chord', () => {
  for (const minor of [false, true]) {
    assert.equal(degreeTable(minor).length, 12);
    for (let tonic = 0; tonic < 12; tonic++) {
      for (let key = 0; key < 12; key++) {
        for (const alt of [false, true]) {
          for (let level = 0; level < 6; level++) {
            const chord = chordFor({ tonic, minor, layout: 'real' }, key, { level, alt });
            assert.ok(chord.intervals.length >= 2);
            assert.ok(!/undefined/.test(chord.symbol));
            const notes = voiceChord(chord, { centre: 60, spread: 'wide' });
            assert.ok(notes.length >= 2 && notes.length <= 6, chord.symbol);
            assert.equal(new Set(notes).size, notes.length, chord.symbol);
          }
        }
      }
    }
  }
});

test('close voicings stay inside one octave around the centre', () => {
  for (let key = 0; key < 12; key++) {
    for (const centre of [48, 55, 60, 67, 72]) {
      const notes = voiceChord(chordFor(C, key, { level: 3 }), { centre, spread: 'close' });
      assert.ok(Math.min(...notes) >= centre - 6);
      assert.ok(Math.max(...notes) < centre + 6);
    }
  }
});

test('voicings keep their register when the home key moves', () => {
  const tops = [];
  for (let tonic = 0; tonic < 12; tonic++) {
    const chord = chordFor({ tonic, minor: false, layout: 'static' }, 0, { level: 2 });
    tops.push(Math.max(...voiceChord(chord, { centre: 60, spread: 'close' })));
  }
  assert.ok(Math.max(...tops) - Math.min(...tops) <= 4);
});

test('strum strings rise through the chord from its root', () => {
  const chord = chordFor(C, 0, { level: 2 });
  const strings = strumNotes(chord, { centre: 60, count: 12 });
  assert.equal(strings.length, 12);
  assert.equal(mod(strings[0], 12), 0);
  for (let i = 1; i < strings.length; i++) assert.ok(strings[i] > strings[i - 1]);
  for (const n of strings) assert.ok(chord.pcs.includes(mod(n, 12)));
});

test('bass sits in the low register with an alternate note above the root', () => {
  const { root, alt } = bassNotes(chordFor(C, 7, { level: 2 }));
  assert.ok(root >= 28 && root < 40);
  assert.equal(mod(root, 12), 7);
  assert.equal(alt - root, 7);
});
