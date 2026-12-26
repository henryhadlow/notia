import test from 'node:test';
import assert from 'node:assert/strict';
import { Instrument } from '../js/engine.js';
import { Midi, PROFILES } from '../js/midi.js';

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

test('the MiniLab knobs and faders each move their own setting', () => {
  const inst = new Instrument({ now: () => 0 });
  const midi = new Midi(inst);
  midi.setProfile('minilab3');
  const expected = {
    74: 'fx.filter', 71: 'fx.drive', 76: 'fx.tape', 77: 'fx.delay', 93: 'fx.reverb', 18: 'voicing', 19: 'tempo', 16: 'swing',
    82: 'keys.vol', 83: 'bass.vol', 85: 'arp.vol', 17: 'pad.vol',
  };
  for (const [cc, path] of Object.entries(expected)) {
    midi.receive([0xb0, Number(cc), 0]);
    const low = inst.get(path);
    midi.receive([0xb0, Number(cc), 127]);
    assert.ok(inst.get(path) > low, `CC ${cc} moves ${path}`);
  }
});

test('no starting map puts one setting on two controls', () => {
  for (const [name, { map }] of Object.entries(PROFILES)) {
    const targets = Object.values(map);
    assert.equal(new Set(targets).size, targets.length, name);
  }
});
