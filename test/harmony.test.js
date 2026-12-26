import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHORD_TYPES, NOPIA_TABLE, LADDERS, EXT_LABELS, chordFor, nextDegrees, scaleFor, snapNote, scaleSpelling, LEAD_SCALES, degreeTable, voiceChord, strumNotes, bassNotes, mod,
} from '../js/harmony.js';

const C = { tonic: 0, minor: false, layout: 'static' };
const sym = (settings, key, opts) => chordFor(settings, key, opts).symbol;
const LEVELS = EXT_LABELS.length;

function reachable(minor) {
  const reached = new Set();
  for (let key = 0; key < 12; key++) {
    for (const alt of [false, true]) {
      for (let level = 0; level < LEVELS; level++) {
        reached.add(chordFor({ tonic: 0, minor, layout: 'static' }, key, { level, alt }).type);
      }
    }
  }
  return reached;
}

test('the vocabulary holds all 31 chords of the Nopia table', () => {
  assert.equal(NOPIA_TABLE.length, 31);
  for (const type of NOPIA_TABLE) assert.ok(CHORD_TYPES[type], type);
});

test('every ladder has six steps of known chord types', () => {
  assert.equal(LEVELS, 6);
  for (const [family, steps] of Object.entries(LADDERS)) {
    assert.equal(steps.length, LEVELS, family);
    for (const type of steps) assert.ok(CHORD_TYPES[type], `${family}: ${type}`);
  }
});

test('every chord in the Nopia table can be played in a major key, and in a minor key', () => {
  assert.deepEqual(NOPIA_TABLE.filter((t) => !reachable(false).has(t)), []);
  const minorOnly = reachable(true);
  // Three colours belong to major keys only.
  assert.deepEqual(NOPIA_TABLE.filter((t) => !minorOnly.has(t)), ['maj7#11', 'sus2', 'sus2/4', '7sus2']);
});

test('every chord type defined is used somewhere', () => {
  const used = new Set([...reachable(false), ...reachable(true)]);
  assert.deepEqual(Object.keys(CHORD_TYPES).filter((t) => !used.has(t)), []);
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
  const climb = (key, alt = false) => [0, 1, 2, 3, 4, 5].map((level) => sym(C, key, { level, alt }));
  assert.deepEqual(climb(2), ['D5', 'Dm', 'Dm7', 'Dm9', 'Dm11', 'Dm13']);
  assert.deepEqual(climb(0), ['C5', 'C', 'Cmaj7', 'Cmaj9', 'Cmaj9♯11', 'Cmaj13']);
  assert.deepEqual(climb(5), ['F5', 'F', 'Fmaj7', 'Fmaj9', 'Fmaj9♯11', 'Fmaj13♯11']);
  assert.deepEqual(climb(7), ['G5', 'G', 'G7', 'G9', 'G7sus2/4', 'G13']);
  assert.deepEqual(climb(8), ['E5', 'E', 'E7', 'E7♭9', 'E7♯9', 'E7♭9♭13']);
  assert.deepEqual(climb(3), ['B5', 'B', 'B7', 'B7♯9', 'B7♯9♭13', 'B7♭9♭13']);
  assert.deepEqual(climb(11), ['B(♭5)', 'B°', 'Bm7♭5', 'Bm7♭5(11)', 'Bm11♭5', 'Bm7♭5♭13']);
  assert.deepEqual(climb(5, true), ['F5', 'Fm', 'Fm6', 'Fm6/9', 'Fm6/11', 'Fm6maj7']);
});

test('shift gives each degree a second chord', () => {
  assert.equal(sym(C, 0, { level: 2, alt: true }), 'C7');
  assert.equal(sym(C, 7, { level: 2, alt: true }), 'G7sus4');
  assert.equal(sym(C, 6, { level: 2, alt: true }), 'F♯°7');
  assert.equal(sym(C, 1, { level: 4, alt: true }), 'D♭9♯11');
  assert.equal(sym({ ...C, minor: true }, 11, { level: 2 }), 'B°7');
  assert.equal(sym(C, 2, { level: 1, alt: true }), 'Dsus2');
  assert.equal(sym(C, 10, { level: 1 }), 'B♭');
});

test('shift on iii, vi and vii gives I, IV and V with the third in the bass', () => {
  for (const [key, root] of [[4, 0], [9, 5], [11, 7]]) {
    const chord = chordFor(C, key, { level: 1, alt: true });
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

test('rootless voicings leave the root out of chords with four notes or more', () => {
  const pcs = (key, level) => voiceChord(chordFor(C, key, { level }), { centre: 60, spread: 'rootless' }).map((n) => mod(n, 12)).sort((a, b) => a - b);
  assert.deepEqual(pcs(2, 3), [0, 4, 5, 9]); // Dm9: F A C E
  assert.deepEqual(pcs(7, 5), [4, 5, 9, 11]); // G13: B F A E
  assert.deepEqual(pcs(7, 2), [2, 5, 11]); // G7: B D F
  assert.deepEqual(pcs(0, 1), [0, 4, 7]); // a triad keeps its root
  const notes = voiceChord(chordFor(C, 2, { level: 3 }), { centre: 60, spread: 'rootless' });
  assert.ok(Math.max(...notes) - Math.min(...notes) < 12);
});

test('a chord in the home key takes the home scale, one outside it brings its own', () => {
  const sorted = (a) => [...a].sort((x, y) => x - y);
  assert.deepEqual(sorted(scaleFor(chordFor(C, 2, { level: 2 }), C)), [0, 2, 4, 5, 7, 9, 11]); // Dm7
  assert.deepEqual(sorted(scaleFor(chordFor(C, 8, { level: 2 }), C)), [0, 2, 4, 5, 8, 9, 11]); // E7: A harmonic minor
  assert.deepEqual(sorted(scaleFor(chordFor(C, 10, { level: 2 }), C)), [0, 2, 4, 5, 7, 9, 10]); // B flat maj7: lydian
  assert.deepEqual(sorted(scaleFor(chordFor(C, 0, { level: 4 }), C)), [0, 2, 4, 6, 7, 9, 11]); // Cmaj9 sharp 11 loses its F
  assert.deepEqual(sorted(scaleFor(null, { tonic: 9, minor: true })), [0, 2, 4, 5, 7, 9, 11]);
  for (const minor of [false, true]) {
    for (let key = 0; key < 12; key++) {
      for (const alt of [false, true]) {
        for (let level = 0; level < LEVELS; level++) {
          const s = { tonic: 0, minor, layout: 'static' };
          const chord = chordFor(s, key, { level, alt });
          const scale = scaleFor(chord, s);
          for (const pc of chord.pcs) assert.ok(scale.includes(pc), chord.symbol);
          assert.ok(scale.length >= 5 && scale.length <= 9, `${chord.symbol}: ${scale.length} notes`);
        }
      }
    }
  }
});

test('lead notes snap to the nearest note that fits', () => {
  const e7 = chordFor(C, 8, { level: 2 });
  assert.equal(snapNote(67, e7, C, 'scale'), 68); // G becomes G sharp over E7
  assert.equal(snapNote(67, e7, C, 'free'), 67);
  assert.equal(snapNote(69, e7, C, 'chord'), 68); // A falls to G sharp
  const cmaj7 = chordFor(C, 0, { level: 2 });
  assert.equal(snapNote(61, cmaj7, C, 'scale'), 60);
  assert.equal(snapNote(62, cmaj7, C, 'scale'), 62);
  assert.equal(snapNote(62, cmaj7, C, 'chord'), 60);
  assert.equal(snapNote(65, null, C, 'chord'), 64); // no chord yet: the home triad
});

test('each chord points at the chords it usually moves to', () => {
  const next = (settings, key, opts) => nextDegrees(chordFor(settings, key, { level: 2, ...opts }), settings);
  assert.deepEqual(next(C, 0), [2, 5]); // home moves away: ii or IV
  assert.deepEqual(next(C, 2), [7, 11]); // away builds tension: V or vii
  assert.deepEqual(next(C, 5), [7, 11]);
  assert.deepEqual(next(C, 7), [0]); // tension goes home
  assert.deepEqual(next(C, 4), [2, 5, 9]); // iii can also fall a fifth to vi
  assert.deepEqual(next(C, 9), [2, 5]);
  assert.deepEqual(next(C, 8), [9]); // E7 is a signpost to vi, the key on its right
  assert.deepEqual(next(C, 1), [2]);
  assert.deepEqual(next(C, 1, { alt: true }), [0]); // the tritone substitute goes home
  const Cm = { tonic: 0, minor: true, layout: 'static' };
  assert.deepEqual(next(Cm, 0), [2, 5, 8]);
  assert.deepEqual(next(Cm, 5), [7, 10]);
  assert.deepEqual(next(Cm, 10), [3]);
  assert.deepEqual(next(Cm, 7), [0]);
  assert.deepEqual(nextDegrees(null, C), []);
  // The marks are relative to the home note, so they move with it.
  const G = { tonic: 7, minor: false, layout: 'real' };
  assert.deepEqual(next(G, 2), [0]); // D7 in G goes home
});

test('an inversion is named for the notes it has', () => {
  assert.equal(chordFor(C, 4, { level: 1, alt: true }).alias, 'C/E');      // E G C
  assert.equal(chordFor(C, 4, { level: 2, alt: true }).alias, 'Cadd9/E');  // E G C D
});

test('a fixed lead scale is counted from the home note and ignores the chord', () => {
  const g7 = chordFor(C, 7, { level: 2 });
  const run = (settings, scale, chord = g7) => [...new Set(Array.from({ length: 13 }, (_, i) => snapNote(60 + i, chord, settings, 'scale', scale)))];
  assert.deepEqual(run(C, 'blues'), [60, 63, 65, 66, 67, 70, 72]);       // C E♭ F G♭ G B♭
  assert.deepEqual(run(C, 'blues', null), run(C, 'blues'));
  assert.deepEqual(run(C, 'ambassel'), [60, 61, 65, 67, 68, 72]);        // C D♭ F G A♭
  assert.deepEqual([...new Set(run({ ...C, tonic: 2 }, 'majPent').map((n) => mod(n, 12)))].sort((a, b) => a - b), [2, 4, 6, 9, 11]); // D E F♯ A B
  assert.deepEqual(run(C, 'chord'), [60, 62, 64, 65, 67, 69, 71, 72]);   // unchanged: the scale that fits G7
  assert.equal(snapNote(66, g7, C, 'chord', 'blues'), 65);               // chord mode takes no notice of the scale
  assert.equal(snapNote(61, g7, C, 'free', 'blues'), 61);
  for (const [name, s] of Object.entries(LEAD_SCALES)) {
    assert.equal(s.steps[0], 0, name);
    assert.deepEqual([...s.steps].sort((a, b) => a - b), s.steps, name);
    assert.ok(s.steps.every((i) => Number.isInteger(i) && i >= 0 && i < 12), name);
  }
});

test('a fixed scale spells its own notes', () => {
  const spell = (tonic, name) => [...scaleSpelling(tonic, name).values()].join(' ');
  assert.equal(spell(0, 'blues'), 'C E♭ F G♭ G B♭');
  assert.equal(spell(4, 'dorian'), 'E F♯ G A B C♯ D');
  assert.equal(spell(11, 'minPent'), 'B D E F♯ A');
  assert.equal(spell(2, 'anchihoye'), 'D E♭ G A♭ B');
  assert.equal(spell(0, 'lydian'), 'C D E F♯ G A B');
  assert.equal(spell(0, 'diminished'), 'C D♭ E♭ E F♯ G A B♭');
  assert.equal(spell(8, 'minPent'), 'A♭ B D♭ E♭ G♭'); // C flat goes by its plain name
  assert.equal(scaleSpelling(0, 'chord').size, 0);
  // Never a wrong note: every name given belongs to its pitch class.
  const pcOf = (n) => (['C', 'D', 'E', 'F', 'G', 'A', 'B'].indexOf(n[0]) >= 0 ? [0, 2, 4, 5, 7, 9, 11]['CDEFGAB'.indexOf(n[0])] : NaN) + (n[1] === '♯' ? 1 : n[1] === '♭' ? -1 : 0);
  for (let tonic = 0; tonic < 12; tonic++) {
    for (const name of Object.keys(LEAD_SCALES)) {
      for (const [pc, n] of scaleSpelling(tonic, name)) assert.equal(mod(pcOf(n), 12), pc, `${tonic} ${name} ${n}`);
    }
  }
});

test('static lead makes C the root of whatever chord is playing', () => {
  for (let key = 0; key < 12; key++) {
    const chord = chordFor(C, key, { level: 2 });
    const shift = snapNote(60, chord, C, 'static') - 60;
    assert.equal(mod(60 + shift, 12), chord.root);
    assert.ok(shift >= -5 && shift <= 6);
    // Every key keeps its own note, and all of them move together.
    for (let n = 48; n <= 84; n++) assert.equal(snapNote(n, chord, C, 'static'), n + shift);
  }
  assert.equal(snapNote(60, null, { ...C, tonic: 5 }, 'static'), 65); // no chord yet: the home note
});
