import test from 'node:test';
import assert from 'node:assert/strict';
import { Instrument } from '../js/engine.js';
import { Midi } from '../js/midi.js';

test('a button flips a module on each press and ignores the release', () => {
  const inst = new Instrument({ now: () => 0 });
  const midi = new Midi(inst);
  midi.setProfile('minilab3');
  const modules = ['keys', 'bass', 'arp', 'pad', 'lead'];
  modules.forEach((m, i) => {
    const cc = 105 + i;
    const before = inst.state[m].on;
    const others = () => modules.filter((x) => x !== m).map((x) => inst.state[x].on).join();
    const rest = others();
    midi.receive([0xb0, cc, 127]);
    assert.equal(inst.state[m].on, !before, `${m} flips on press`);
    midi.receive([0xb0, cc, 0]);
    assert.equal(inst.state[m].on, !before, `${m} stays after release`);
    midi.receive([0xb0, cc, 127]);
    midi.receive([0xb0, cc, 127]); // a repeat while still held is not a second press
    midi.receive([0xb0, cc, 0]);
    assert.equal(inst.state[m].on, before, `${m} flips back`);
    assert.equal(others(), rest);
  });
});

test('a button learned for a switch is not flipped by the press that assigned it', () => {
  const inst = new Instrument({ now: () => 0 });
  const midi = new Midi(inst);
  const before = inst.state.arp.on;
  midi.startLearn('arp.on');
  midi.receive([0xb0, 50, 127]);
  midi.receive([0xb0, 50, 0]);
  assert.equal(inst.state.arp.on, before);
  midi.receive([0xb0, 50, 127]);
  assert.equal(inst.state.arp.on, !before);
});
