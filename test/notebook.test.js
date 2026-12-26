import test from 'node:test';
import assert from 'node:assert/strict';
import { Notebook } from '../js/notebook.js';
import { Instrument } from '../js/engine.js';

test('the notebook groups chords into lines by silence and by key', () => {
  const nb = new Notebook();
  nb.add('C', 'C major', 0);
  nb.add('C', 'C major', 0.5); // the same chord again adds nothing
  nb.add('Am7', 'C major', 1);
  nb.rest(2);
  nb.add('F', 'C major', 3); // a short gap stays on the line
  nb.add('G7', 'C major', 30); // a long chord held into the next one is not silence
  nb.rest(31);
  nb.add('C', 'C major', 40); // a long silence starts a new line
  nb.rest(41);
  nb.add('Fm', 'F minor', 42); // a new key starts a new section
  assert.equal(nb.text(), 'C major\nC  Am7  F  G7\nC\n\nF minor\nFm');
});

test('turning the dial on a held chord corrects the entry', () => {
  const nb = new Notebook();
  nb.add('C', 'C major', 0);
  nb.add('Cmaj7', 'C major', 1, true);
  nb.add('Cmaj9', 'C major', 2, true);
  assert.equal(nb.text(), 'C major\nCmaj9');
});

test('the notebook survives being saved and loaded, and ignores rubbish', () => {
  const nb = new Notebook();
  nb.add('Dm7', 'C major', 0);
  const back = new Notebook(JSON.parse(JSON.stringify(nb.lines)));
  assert.equal(back.text(), 'C major\nDm7');
  assert.equal(new Notebook('nonsense').text(), '');
  assert.equal(new Notebook([null, { key: 3 }]).text(), '');
});

test('the instrument reports chords played by hand, not by the looper', () => {
  const clock = { t: 0, now() { return this.t; } };
  const inst = new Instrument(clock);
  const seen = [];
  inst.on('played', (chord, revised) => seen.push(`${chord.symbol}${revised ? ' (revised)' : ''}`));
  inst.set('ext', 1);
  inst.pressKey(0);
  inst.set('ext', 2);
  inst.releaseKey(0);
  inst.setChord(inst.chordForKey(5, false), 0.8, 1, { fromLoop: true });
  assert.deepEqual(seen, ['C', 'Cmaj7 (revised)']);
});
