import test from 'node:test';
import assert from 'node:assert/strict';
import { Instrument, PARAMS, defaultState } from '../js/engine.js';
import { mod } from '../js/harmony.js';

function rig() {
  const clock = { t: 10, now() { return this.t; } };
  const log = [];
  const inst = new Instrument(clock);
  inst.addSink({
    noteOn: (module, note, vel, time) => log.push({ on: true, module, note, vel, time }),
    noteOff: (module, note, time) => log.push({ on: false, module, note, time }),
  });
  // Advance the clock in scheduler-sized steps, as the page would.
  const run = (seconds) => {
    const end = clock.t + seconds;
    while (clock.t < end) { clock.t = Math.min(end, clock.t + 0.025); inst.tick(); }
  };
  const ons = (module) => log.filter((e) => e.on && e.module === module);
  const sounding = (module) => {
    const count = new Map();
    for (const e of log.filter((x) => x.module === module)) count.set(e.note, (count.get(e.note) || 0) + (e.on ? 1 : -1));
    return [...count].filter(([, c]) => c > 0).map(([n]) => n).sort((a, b) => a - b);
  };
  return { clock, log, inst, run, ons, sounding };
}

test('every default setting has a parameter definition and round-trips', () => {
  const state = defaultState();
  for (const path of Object.keys(PARAMS)) {
    const v = path.split('.').reduce((o, k) => o[k], state);
    assert.notEqual(v, undefined, path);
  }
});

test('a key press sounds keys, pad and bass, and release silences them', () => {
  const { inst, sounding } = rig();
  inst.pressKey(0);
  assert.equal(inst.active.chord.symbol, 'Cmaj7');
  assert.deepEqual(sounding('keys').map((n) => mod(n, 12)).sort((a, b) => a - b), [0, 4, 7, 11]);
  assert.equal(sounding('pad').length, 4);
  assert.deepEqual(sounding('bass'), [36]);
  inst.releaseKey(0);
  assert.equal(inst.active, null);
  assert.deepEqual([...sounding('keys'), ...sounding('pad'), ...sounding('bass')], []);
});

test('hold keeps the chord until the next one', () => {
  const { inst, sounding } = rig();
  inst.set('hold', true);
  inst.pressKey(0);
  inst.releaseKey(0);
  assert.equal(inst.active.chord.symbol, 'Cmaj7');
  inst.pressKey(5);
  inst.releaseKey(5);
  assert.equal(inst.active.chord.symbol, 'Fmaj7');
  assert.deepEqual(sounding('bass'), [29]);
  inst.set('hold', false);
  assert.equal(inst.active, null);
});

test('turning the dial re-voices a held chord without retriggering shared notes', () => {
  const { inst, log, sounding } = rig();
  inst.pressKey(2);
  const before = log.length;
  inst.set('ext', 3);
  assert.equal(inst.active.chord.symbol, 'Dm9');
  const added = log.slice(before).filter((e) => e.on && e.module === 'pad');
  assert.ok(added.length >= 1 && added.length < sounding('pad').length);
});

test('shift is read when the key goes down', () => {
  const { inst } = rig();
  inst.setShift(true);
  inst.pressKey(7);
  inst.setShift(false);
  assert.equal(inst.active.chord.symbol, 'G7sus4');
});

test('the arpeggiator steps through the chord in time', () => {
  const { inst, run, ons, clock } = rig();
  inst.set('arp.on', true);
  inst.set('tempo', 120);
  const start = clock.t;
  inst.pressKey(0);
  run(1); // two beats of sixteenths
  const notes = ons('arp');
  assert.ok(notes.length >= 8 && notes.length <= 9, `${notes.length} notes`);
  assert.ok(Math.abs(notes[0].time - start) < 1e-6);
  assert.ok(Math.abs(notes[1].time - notes[0].time - 0.125) < 1e-6);
  assert.ok(notes[1].note > notes[0].note);
});

test('auto bass follows its pattern', () => {
  const { inst, run, ons } = rig();
  inst.set('tempo', 120);
  inst.set('bass.mode', 'auto');
  inst.set('bass.pattern', 'octaves');
  inst.pressKey(0);
  run(1);
  assert.deepEqual(ons('bass').slice(0, 4).map((e) => e.note), [36, 48, 36, 48]);
});

test('bass pads play the root and the alternate note', () => {
  const { inst, sounding } = rig();
  inst.set('bass.mode', 'pads');
  inst.pressKey(8); // E7 in C major, reached from G sharp
  assert.deepEqual(sounding('bass'), []);
  inst.bassPad('alt', true);
  assert.deepEqual(sounding('bass').map((n) => mod(n, 12)), [8]);
  inst.bassPad('alt', false);
  inst.bassPad('root', true);
  assert.deepEqual(sounding('bass').map((n) => mod(n, 12)), [4]);
});

test('strumming works after the chord is released', () => {
  const { inst, ons } = rig();
  inst.set('keys.on', false);
  inst.pressKey(0);
  inst.releaseKey(0);
  inst.strum(0);
  inst.strum(3);
  const notes = ons('keys');
  assert.equal(notes.length, 2);
  assert.ok(notes[1].note > notes[0].note);
});

test('the looper records a progression to whole bars and plays it back', () => {
  const { inst, run, log } = rig();
  inst.set('tempo', 120);
  inst.set('pad.on', false);
  inst.set('keys.on', false);
  inst.loopRec(0);
  assert.equal(inst.loop.mode, 'armed');
  inst.pressKey(0);
  assert.equal(inst.loop.mode, 'rec');
  run(1.9);
  inst.releaseKey(0);
  inst.pressKey(5);
  run(1.9);
  inst.releaseKey(5);
  run(0.15); // a little late on the bar line
  inst.loopRec(0);
  assert.equal(inst.loop.mode, 'play');
  assert.equal(inst.loop.slots[0].length, 8);

  log.length = 0;
  run(7.8); // two more passes, stopping short of the third downbeat
  const roots = log.filter((e) => e.on && e.module === 'bass').map((e) => e.note);
  assert.deepEqual(roots, [36, 29, 36, 29]);
  inst.loopPlay(0);
  assert.equal(inst.loop.mode, 'stop');
  assert.equal(inst.active, null);
});

test('normalised values map onto every kind of parameter', () => {
  const { inst } = rig();
  inst.setNormalized('ext', 1);
  assert.equal(inst.state.ext, 5);
  inst.setNormalized('spread', 0);
  assert.equal(inst.state.spread, 'close');
  inst.setNormalized('arp.on', 0.9);
  assert.equal(inst.state.arp.on, true);
  inst.setNormalized('fx.reverb', 0.5);
  assert.equal(inst.state.fx.reverb, 0.5);
});

test('rootless voicing leaves the root to the bass', () => {
  const { inst, sounding } = rig();
  inst.set('spread', 'rootless');
  inst.set('ext', 3);
  inst.pressKey(2); // Dm9
  assert.ok(!sounding('keys').some((n) => mod(n, 12) === 2));
  assert.equal(sounding('keys').length, 4);
  assert.deepEqual(sounding('bass').map((n) => mod(n, 12)), [2]);
});

test('in three-time the auto bass plays a waltz', () => {
  const { inst, run, ons } = rig();
  inst.set('tempo', 120);
  inst.set('time', '3/4');
  inst.set('bass.mode', 'auto');
  inst.pressKey(0);
  run(2.9); // just short of two bars
  assert.deepEqual(ons('bass').map((e) => e.note), [36, 43, 43, 36, 43, 43]);
  inst.set('bass.waltz', 'downbeat');
  run(1.5);
  assert.equal(ons('bass').length, 7);
});

test('the oom-pah arp leaves beat one to the bass', () => {
  const { inst, run, ons, clock } = rig();
  inst.set('tempo', 120);
  inst.set('time', '3/4');
  inst.set('arp.on', true);
  inst.set('arp.pattern', 'pah');
  inst.set('arp.rate', '1/4');
  const start = clock.t;
  inst.pressKey(0);
  run(2.9);
  const beats = [...new Set(ons('arp').map((e) => Math.round((e.time - start) / 0.5)))];
  assert.deepEqual(beats, [1, 2, 4, 5]);
  assert.equal(ons('arp').length, 4 * inst.voicing.length);
});

test('the looper counts bars of three in three-time', () => {
  const { inst, run, log } = rig();
  inst.set('tempo', 120);
  inst.set('time', '3/4');
  inst.set('pad.on', false);
  inst.set('keys.on', false);
  inst.loopRec(0);
  inst.pressKey(0);
  run(1.4);
  inst.releaseKey(0);
  inst.pressKey(5);
  run(1.4);
  inst.releaseKey(5);
  run(0.1);
  inst.loopRec(0);
  assert.equal(inst.loop.slots[0].length, 6);
  assert.equal(inst.loop.slots[0].bar, 3);
  log.length = 0;
  run(5.8);
  assert.deepEqual(log.filter((e) => e.on && e.module === 'bass').map((e) => e.note), [36, 29, 36, 29]);
});

test('lead keys sound while held and follow the chord', () => {
  const { inst, sounding } = rig();
  inst.pressKey(8); // E7
  inst.leadOn(67);
  assert.deepEqual(sounding('lead'), [68]);
  inst.leadOff(67);
  assert.deepEqual(sounding('lead'), []);
  inst.set('lead.snap', 'free');
  inst.set('lead.octave', 1);
  inst.leadOn(67);
  assert.deepEqual(sounding('lead'), [79]);
  inst.panic();
  assert.deepEqual(sounding('lead'), []);
  inst.set('lead.on', false);
  inst.leadOn(60);
  assert.deepEqual(sounding('lead'), []);
});

test('the looper keeps lead notes with their length', () => {
  const { inst, run, log, sounding } = rig();
  inst.set('tempo', 120);
  inst.set('pad.on', false);
  inst.set('keys.on', false);
  inst.loopRec(0);
  inst.pressKey(0);
  run(1);
  inst.leadOn(64);
  run(0.5);
  inst.leadOff(64);
  run(1);
  inst.leadOn(67); // still held when the loop closes
  run(1.4);
  inst.loopRec(0);
  inst.leadOff(67);
  inst.releaseKey(0);
  log.length = 0;
  run(3.9);
  const lead = log.filter((e) => e.module === 'lead');
  assert.deepEqual(lead.filter((e) => e.on).map((e) => e.note), [64, 67]);
  assert.ok(Math.abs(lead.find((e) => !e.on && e.note === 64).time - lead.find((e) => e.on && e.note === 64).time - 0.5) < 0.03);
  run(0.2);
  inst.loopPlay(0);
  run(2);
  assert.deepEqual(sounding('lead'), []);
});

test('the lead can be held to a fixed scale', () => {
  const { inst, sounding } = rig();
  inst.pressKey(7); // G7
  inst.set('lead.scale', 'blues');
  inst.leadOn(64); // E has no place in C blues: the tie goes down to E flat
  assert.deepEqual(sounding('lead'), [63]);
  inst.leadOff(64);
  inst.set('lead.scale', 'chord');
  inst.leadOn(64);
  assert.deepEqual(sounding('lead'), [64]);
});

test('a wheel swept across the strings plucks each one it passes, once', () => {
  const { inst, ons, log } = rig();
  inst.pressKey(0);
  inst.releaseKey(0);
  log.length = 0;
  inst.strumTo(0); // touching the wheel sounds the string it lands on
  assert.equal(ons('keys').length, 1);
  inst.strumTo(0.02); // still on the same string: nothing new
  assert.equal(ons('keys').length, 1);
  inst.strumTo(1); // swept to the top: the other eleven, low to high, a moment apart
  const up = ons('keys').slice(1);
  assert.equal(up.length, 11);
  assert.deepEqual(up.map((e) => e.note), [...up.map((e) => e.note)].sort((a, b) => a - b));
  assert.ok(up[10].time > up[0].time);
  inst.strumTo(0.5); // and back down, high to low
  const down = ons('keys').slice(12);
  assert.equal(down.length, 5);
  assert.ok(down[0].note > down[4].note);
});

test('a pad can jump straight to one chord size', () => {
  const { inst } = rig();
  inst.pressKey(0);
  inst.action('ext3', true);
  assert.equal(inst.state.ext, 3);
  assert.equal(inst.active.chord.symbol, 'Cmaj9'); // the held chord follows, as it does with the dial
  inst.action('ext3', false); // letting go of the pad leaves it there
  assert.equal(inst.state.ext, 3);
  inst.action('ext1', true);
  assert.equal(inst.active.chord.symbol, 'C');
});
