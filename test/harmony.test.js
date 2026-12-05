import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHORD_TYPES, LADDERS, EXT_LABELS, chordFor, degreeTable, voiceChord, strumNotes, bassNotes, mod,
} from '../js/harmony.js';

const C = { tonic: 0, minor: false, layout: 'static' };
const sym = (settings, key, opts) => chordFor(settings, key, opts).symbol;
const LEVELS = EXT_LABELS.length;

// The chord table from Nopia's video, one root's worth.
const TABLE = [
  'maj', 'maj7', 'maj9', 'maj13', 'maj7#11', 'maj9#11',
  'm', 'm#5', 'm6', 'm6maj7', 'm6/9', 'm6/11',
  'm7', 'm7b5', 'm7#5', 'm9', 'm11',
  '7', '9', '13', '7b9', '7#9', '7b9b13', '7#9b13', '9#11',
  'sus2', 'sus4', 'sus2/4', '7sus2', '7sus4', '7sus2/4',
];

test('the vocabulary is exactly the 31 chords of the table', () => {
  assert.equal(TABLE.length, 31);
  assert.deepEqual(Object.keys(CHORD_TYPES).sort(), [...TABLE].sort());
});

test('every ladder step is in the table', () => {
  for (const [family, steps] of Object.entries(LADDERS)) {
    assert.equal(steps.length, LEVELS, family);
    for (const type of steps) assert.ok(CHORD_TYPES[type], `${family}: ${type}`);
  }
});

test('every chord in the table can be played from some key', () => {
  const reached = new Set();
  for (const minor of [false, true]) {
    for (let key = 0; key < 12; key++) {
      for (const alt of [false, true]) {
        for (let level = 0; level < LEVELS; level++) {
          reached.add(chordFor({ tonic: 0, minor, layout: 'static' }, key, { level, alt }).type);
        }
      }
    }
  }
  assert.deepEqual(TABLE.filter((t) => !reached.has(t)), []);
});

test('diatonic sevenths in C major', () => {
  const sevenths = [0, 2, 4, 5, 7, 9, 11].map((k) => sym(C, k, { level: 1 }));
  assert.deepEqual(sevenths, ['Cmaj7', 'Dm7', 'Em7', 'Fmaj7', 'G7', 'Am7', 'Bm7♭5']);
});

test('diatonic triads in A minor', () => {
  const Am = { tonic: 9, minor: true, layout: 'static' };
  const triads = [0, 2, 3, 5, 7, 8, 10].map((k) => sym(Am, k, { level: 0 }));
  // The table has no diminished triad, so the second degree is half-diminished throughout.
  assert.deepEqual(triads, ['Am', 'Bm7♭5', 'C', 'Dm', 'E', 'F', 'G']);
});

test('chromatic keys in a major key are secondary dominants built under the key', () => {
  // G♯ in C major is the major third of E, the dominant of A minor.
  const e = chordFor(C, 8, { level: 1 });
  assert.equal(e.symbol, 'E7');
  assert.equal(e.roman, 'V/vi');
  assert.equal(mod(e.root + e.bassAltInterval, 12), 8);
  assert.equal(sym(C, 1, { level: 1 }), 'A7');
  assert.equal(sym(C, 3, { level: 1 }), 'B7');
  assert.equal(sym(C, 6, { level: 1 }), 'D7');
});

test('static layout transposes the same shapes, real layout follows the notes', () => {
  const G = { tonic: 7, minor: false };
  assert.equal(sym({ ...G, layout: 'static' }, 0, { level: 0 }), 'G');
  assert.equal(sym({ ...G, layout: 'static' }, 7, { level: 1 }), 'D7');
  assert.equal(sym({ ...G, layout: 'real' }, 7, { level: 0 }), 'G');
  assert.equal(sym({ ...G, layout: 'real' }, 2, { level: 1 }), 'D7');
  assert.equal(sym({ ...G, layout: 'real' }, 9, { level: 0 }), 'Am');
  for (let k = 0; k < 12; k++) {
    assert.equal(sym({ ...C, layout: 'real' }, k, { level: 2 }), sym(C, k, { level: 2 }));
  }
});

test('the extensions dial climbs from triads to elevenths', () => {
  const climb = (key, alt = false) => [0, 1, 2, 3].map((level) => sym(C, key, { level, alt }));
  assert.deepEqual(climb(2), ['Dm', 'Dm7', 'Dm9', 'Dm11']);
  assert.deepEqual(climb(0), ['C', 'Cmaj7', 'Cmaj9', 'Cmaj13']);
  assert.deepEqual(climb(5), ['F', 'Fmaj7', 'Fmaj9', 'Fmaj9♯11']);
  assert.deepEqual(climb(7), ['G', 'G7', 'G9', 'G13']);
  assert.deepEqual(climb(8), ['E', 'E7', 'E7♭9', 'E7♭9♭13']);
  assert.deepEqual(climb(3), ['B', 'B7', 'B7♯9', 'B7♯9♭13']);
});

test('shift gives each degree a second chord', () => {
  assert.equal(sym(C, 0, { level: 1, alt: true }), 'C7');
  assert.equal(sym(C, 7, { level: 1, alt: true }), 'G7sus4');
  assert.equal(sym(C, 5, { level: 3, alt: true }), 'Fm6maj7');
  assert.equal(sym(C, 1, { level: 3, alt: true }), 'D♭9♯11');
  assert.equal(sym(C, 2, { level: 0, alt: true }), 'Dsus2');
  assert.equal(sym(C, 10, { level: 0 }), 'B♭');
});

test('shift on iii, vi and vii gives I, IV and V with the third in the bass', () => {
  for (const [key, root] of [[4, 0], [9, 5], [11, 7]]) {
    const chord = chordFor(C, key, { level: 0, alt: true });
    assert.equal(chord.type, 'm#5');
    assert.deepEqual([...chord.pcs].sort((a, b) => a - b), [root, mod(root + 4, 12), mod(root + 7, 12)].sort((a, b) => a - b));
    assert.equal(mod(chord.root + chord.bassAltInterval, 12), root);
  }
});

test('every key, mode, shift state and dial position yields a playable chord', () => {
  for (const minor of [false, true]) {
    assert.equal(degreeTable(minor).length, 12);
    for (let tonic = 0; tonic < 12; tonic++) {
      for (let key = 0; key < 12; key++) {
        for (const alt of [false, true]) {
          for (let level = 0; level < LEVELS; level++) {
            const chord = chordFor({ tonic, minor, layout: 'real' }, key, { level, alt });
            assert.ok(TABLE.includes(chord.type), chord.symbol);
            assert.ok(!/undefined/.test(chord.symbol));
            const notes = voiceChord(chord, { centre: 60, spread: 'wide' });
            assert.ok(notes.length >= 3 && notes.length <= 5, chord.symbol);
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
      const notes = voiceChord(chordFor(C, key, { level: 2 }), { centre, spread: 'close' });
      assert.ok(Math.min(...notes) >= centre - 6);
      assert.ok(Math.max(...notes) < centre + 6);
    }
  }
});

test('voicings keep their register when the home key moves', () => {
  const tops = [];
  for (let tonic = 0; tonic < 12; tonic++) {
    const chord = chordFor({ tonic, minor: false, layout: 'static' }, 0, { level: 1 });
    tops.push(Math.max(...voiceChord(chord, { centre: 60, spread: 'close' })));
  }
  assert.ok(Math.max(...tops) - Math.min(...tops) <= 4);
});

test('strum strings rise through the chord from its root', () => {
  const chord = chordFor(C, 0, { level: 1 });
  const strings = strumNotes(chord, { centre: 60, count: 12 });
  assert.equal(strings.length, 12);
  assert.equal(mod(strings[0], 12), 0);
  for (let i = 1; i < strings.length; i++) assert.ok(strings[i] > strings[i - 1]);
  for (const n of strings) assert.ok(chord.pcs.includes(mod(n, 12)));
});

test('bass sits in the low register with an alternate note above the root', () => {
  const { root, alt } = bassNotes(chordFor(C, 7, { level: 1 }));
  assert.ok(root >= 28 && root < 40);
  assert.equal(mod(root, 12), 7);
  assert.equal(alt - root, 7);
});
