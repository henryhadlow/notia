# Notia

A harmony instrument that runs in the browser. Pick a home key, and each of the
twelve keys plays a whole chord that belongs to it. A dial adds sevenths,
ninths, elevenths and thirteenths. Five sound modules (Keys, Bass, Arp, Pad, Lead)
follow whatever chord you play, and a strum plate lets you pick through its
notes one at a time.

It works with the mouse, a touch screen, the computer keyboard, or a USB MIDI
controller. It can also send each module to other synths or a DAW over MIDI.

Notia is an independent project. The workflow is inspired by the Nopia MK1
hardware instrument as described in public coverage; it shares no code, sounds
or artwork with it, and the chord tables below are this project's own.

## Run it

There is no build step and nothing to install.

```bash
python3 -m http.server 8080
```

Then open <http://localhost:8080> in Chrome, Edge or Firefox. (Opening
`index.html` straight from disk does not work, because browsers will not load
JavaScript modules from `file://`.)

To host it, turn on GitHub Pages for this repository: Settings, Pages, deploy
from the `main` branch, root folder. MIDI needs `https://` or `localhost`.

```bash
npm test
```

runs the tests for the chord logic and the instrument (Node 20 or later, no
dependencies).

## How the chords are chosen

**Home key.** Twelve buttons plus a major/minor switch.

**Layout.**

- *Static*: the first key is always the home chord, whatever the home key is,
  like moving a capo. Learn one shape and it works in all twelve keys.
- *Real*: each key is its own note. In G major the home chord is on the G key.

**The seven notes of the scale** play the seven chords of the key.

**The five notes outside the scale** play the chord that note most often
belongs to. In a major key, four of them are the major third of a secondary
dominant: in C major, G♯ plays E7, which leads to A minor.

**Shift** gives every key a second chord. Shift is read at the moment the key
goes down; Lock keeps it on.

Major home key, shown in C:

| Key | Chord | Shift |
|---|---|---|
| 1 | C (I) | C7, leads to F |
| ♭2 | A7, leads to Dm | D♭7, tritone substitute |
| 2 | Dm (ii) | Dsus2 |
| ♭3 | B7, leads to Em | E♭, borrowed |
| 3 | Em (iii) | C with E in the bass (written Em♯5) |
| 4 | F (IV) | Fm6, borrowed |
| ♯4 | D7, leads to G | F♯°7, passing chord to G |
| 5 | G (V) | Gsus4 |
| ♭6 | E7, leads to Am | A♭, borrowed |
| 6 | Am (vi) | F with A in the bass (Am♯5) |
| ♭7 | B♭, borrowed | B♭7, backdoor dominant |
| 7 | B° (vii) | G with B in the bass (Bm♯5) |

Minor home key, shown in C minor:

| Key | Chord | Shift |
|---|---|---|
| 1 | Cm (i) | Cm6 |
| ♭2 | D♭, Neapolitan | D♭7, tritone substitute |
| 2 | D° (ii) | D7, leads to G |
| ♭3 | E♭ (III) | E♭7, leads to A♭ |
| 3 | C7, leads to Fm | C major |
| 4 | Fm (iv) | F7 |
| ♯4 | D7, leads to G | F♯°7, passing chord to G |
| 5 | G (V) | Gm |
| ♭6 | A♭ (VI) | A♭7 |
| 6 | A° | F with A in the bass (Am♯5) |
| ♭7 | B♭ (VII) | B♭sus4 |
| 7 | B°7 | G with B in the bass (Bm♯5) |

**Chord vocabulary.** Notia plays all 31 chord types in the chord table shown
in Nopia's original video, on all twelve roots:

- major: maj, maj7, maj9, maj13, maj7♯11, maj9♯11
- minor: m, m♯5, m6, m6maj7, m6/9, m6/11, m7, m7♭5, m7♯5, m9, m11
- dominant: 7, 9, 13, 7♭9, 7♯9, 7♭9♭13, 7♯9♭13, 9♯11
- suspended: sus2, sus4, sus2/4, 7sus2, 7sus4, 7sus2/4

It adds eleven of its own so the dial can go further in both directions: bare
fifths, diminished triads and sevenths, three richer half-diminished chords,
and full thirteenths (m13, maj13♯11, 13♯11, 13sus4).

The Nopia table says which chords exist, not which key and dial position
produce each one. The mapping here is this project's own. Every one of the 31
can be reached in a major home key; four (maj7♯11 and the three sus2 chords)
have no place in a minor one.

**Chord size dial.** Six positions: 5, 3, 7, 9, 11, 13 (musicians call the
notes it adds extensions). What gets added depends
on the chord's job, so the result stays in key where it can. A natural 11th
clashes with a major third, so major chords take the sharp 11th there and
plain dominants become the 11 chord, which the table writes 7sus2/4.

| Chord kind | 5 | 3 | 7 | 9 | 11 | 13 |
|---|---|---|---|---|---|---|
| Major (I) | 5 | maj | maj7 | maj9 | maj9♯11 | maj13 |
| Major where the ♯11 is in key (IV) | 5 | maj | maj7 | maj9 | maj9♯11 | maj13♯11 |
| Borrowed ♭VI in a major key | 5 | maj | maj7 | maj7♯11 | maj9♯11 | maj13♯11 |
| Minor | 5 | m | m7 | m9 | m11 | m13 |
| Minor 6 (i with Shift, borrowed iv) | 5 | m | m6 | m6/9 | m6/11 | m6maj7 |
| Major chord with its third in the bass | m♯5 | m♯5 | m7♯5 | m7♯5 | m7♯5 | m7♯5 |
| Half-diminished | ♭5 | ° | m7♭5 | m7♭5(11) | m11♭5 | m7♭5♭13 |
| Diminished | ♭5 | ° | °7 | °7 | °7 | °7 |
| Dominant going to a major chord | 5 | maj | 7 | 9 | 7sus2/4 | 13 |
| Dominant going to a minor chord | 5 | maj | 7 | 7♭9 | 7♯9 | 7♭9♭13 |
| Dominant of iii, and of iv in minor | 5 | maj | 7 | 7♯9 | 7♯9♭13 | 7♭9♭13 |
| Tritone substitute, backdoor | 5 | maj | 7 | 9 | 9♯11 | 13♯11 |
| Suspended 4th | 5 | sus4 | 7sus4 | 7sus2/4 | 7sus2/4 | 13sus4 |
| Suspended 2nd | 5 | sus2 | sus2/4 | 7sus2 | 7sus2/4 | 13sus4 |

**Voicing.** The fader sets the register. Every chord is placed in the octave
around that point, so changing chord or home key picks the nearest inversion
instead of jumping the whole shape. Close, Open and Wide set how spread out
the notes are. Rootless is a close voicing that leaves the root to the bass
in any chord of four notes or more, as a jazz pianist's left hand does: Dm9
becomes F A C E. Keep the Bass module on, or the chords lose their anchor.

**Colours** show each chord's job, and the fold-out under the keys shows how
they flow: home (tonic, blue) moves away (subdominant, yellow), which builds
tension (dominant, red), which goes home. Orange keys are signposts
(secondary dominants) that lead to the key on their right; purple chords are
borrowed from the parallel key; teal ones sit outside it.

After each chord, a **next** mark appears on the keys it usually moves to,
and the readout names them. The marks follow that colour flow, plus the
cycle of fifths (any chord in the key can fall a fifth). They are the common
moves, not the only ones.

## Modules

| Module | What it does | MIDI channel |
|---|---|---|
| Keys | Plays the chord when a key goes down. The strum plate also plays through it. | 1 |
| Bass | Root of the chord. Linked follows the chord, Pads plays only from the two bass pads (root and alternate), Auto plays a pattern in time. | 2 |
| Arp | Steps through the chord in time: up, down, up and down, random, pulse (the whole chord on every step), or oom-pah (the same, but silent on beat one). | 3 |
| Pad | Sustains the chord. Notes shared between two chords keep ringing. | 4 |
| Lead | A melody keyboard over the chords, with wrong notes pulled into line. | 5 |

**Lead.** Switch the plate from Strum to Lead and it becomes a two-octave
keyboard. Notes sound for as long as you hold them, and each key shows the
note it will play over the current chord. The Lead module chooses how much
help you get:

- *Real*: every key plays its own note.
- *Static*: every key works, but the keyboard is shifted so that C is always
  the root of the chord. One lick played on the same keys follows the chords
  round. Only the root moves, so over a minor chord play E♭ for the third.
- *Scale*: keys move to the nearest note of the scale that fits the chord.
  A chord from the home key uses the home scale; a chord from outside it
  brings its own (over E7 in C major the G key plays G♯).
- *Chord*: keys move to the nearest chord tone.

In Scale, the Scale menu chooses which scale. *Follow the chord* is the
behaviour above. Every other choice is a fixed scale counted from the home
note, which stays put while the chords change, the way a blues scale is
played over a whole tune:

| Group | Scales |
|---|---|
| Everyday | major pentatonic, minor pentatonic, blues, major blues |
| Modes | dorian, phrygian, lydian, mixolydian |
| Ethiopian | tizita minor, bati major, ambassel, anchihoye (tizita major and bati minor are the two pentatonics above) |
| Further afield | lydian dominant, harmonic minor, freygish, double harmonic, in-sen, whole tone, diminished, Messiaen's third mode |

The Ethiopian scales are the usual equal-tempered spellings; the real
tunings sit between the piano's notes. A mode of the home key is rarely
needed: with *Follow the chord*, a tune that sits on Dm in C major is already
in D dorian.

The looper records lead notes along with the chords.

Effects: filter, drive, tape wobble, delay, reverb, and a beat repeat you hold.

**Time.** 4/4 or 3/4, next to the tempo. In 3/4 the Auto bass offers waltz
patterns (root-fifth-fifth, downbeat only, a lilt with the fifth on three, a
dotted jazz waltz, a walk and a pulse) and the looper counts bars of three.
For an oom-pah-pah, set Bass to Auto with *Downbeat only* and the Arp to
*Oom-pah* at a rate of 1/4: the bass takes beat one and the chord answers on
two and three.

Looper: three slots. Press Record, then play; recording starts on your first
chord and its length rounds to whole bars when you press Finish. Press Add
while it plays to layer more on top. Play on another slot switches at the next
bar line.

Notebook: writes down each chord you play, in order, so a progression you
stumble on is still there afterwards. A few seconds of silence starts a new
line and a change of home key starts a new section. Repeating a chord adds
nothing, and changing the chord size while a chord is held corrects the entry.
Copy puts it on the clipboard as plain text. It is kept in the browser until
you press Clear. Chords replayed by the looper are not written down.

## Using a MIDI controller

Press **Connect MIDI** and allow access. Any class-compliant USB controller
works. Out of the box:

| On the controller | Does |
|---|---|
| Twelve keys from C3 | Chord keys |
| Every key above | Lead: a melody over the chords |
| The octave below | Sets the home key |
| Mod wheel or strip | Strums: sweep it and it plucks each string it passes, so a fast sweep is a strum and a slow one picks the chord out |
| Pitch bend | Bends everything |
| Sustain pedal | Hold |
| Pads 1 to 8 (notes 36 to 43, channel 10) | Shift, bass root, bass alternate, then a pad each for chord size 13, 3, 7, 9 and 11 |
| Knobs 1 to 8 (Arturia map) | Filter, Drive, Tape, Delay, Reverb, Voicing, Tempo, Swing |
| Faders 1 to 4 (Arturia map) | Keys, Bass, Arp and Pad volume |
| Shift with pads 4 to 8 (CC 105 to 109, Arturia map) | Keys, Bass, Arp, Pad and Lead on or off |

Change where the chord octave starts under Controller. For everything else,
turn on **Learn**, click any outlined control, then move a knob or hit a pad.
Click a number on the chord size dial to give that one size its own pad.
Assignments are remembered in the browser, so a change to the starting maps
only reaches you after **Reset to the starting map** under Current
assignments.

If the controller does something unexpected, open **What the controller is
sending** under Controller. It lists each message as it arrives and what
Notia did with it.

To drive other instruments, choose an output under **Send notes to**. Each
module sends on its own channel.

### Which controller

A 25-key controller covers a chord octave plus an octave of lead, with the
strum on the mod wheel or strip. A 37-key one gives two octaves of lead, or
one plus the home-key octave below.

- **Arturia MiniLab 37** is the best fit: three octaves give chords at the
  bottom and two octaves of lead above, once *Chord keys start at* matches
  its lowest key. It has the same knobs, faders and pads as the MiniLab 3.

- **Arturia MiniLab 3** is the 25-key version: 25 keys, 8 knobs, 4 faders, 8 pads
  and touch strips for bend and modulation. Faders for
  the volumes, a pad for each chord size and a strip to strum map well onto
  this instrument. There is a starting map for it, based on its factory preset; it has not been checked against
  the hardware, so use Learn to correct anything that is off.
- **Novation Launchkey Mini 37** if you want a third octave, so the home-key
  selector, chord keys and an octave of lead are all reachable at once. No faders.
- **Akai MPK mini** if you want the cheapest option with real wheels.

## Computer keyboard

| Keys | Does |
|---|---|
| A W S E D F T G Y H U J | The twelve chord keys |
| 1 to 6 | Chord size dial |
| Shift | Second chord |
| 7 8 9 0 - (held) | Major, minor, dominant, sus or dim chord on any key |
| Space | Hold on or off |
| Z X C V B N M , . / | Strum strings 1 to 10, or ten lead notes from C4 when the plate is set to Lead |
| K, L | Bass root, bass alternate |
| [ and ] | Home key down, up |
| Q, R | Major/minor, Static/Real |
| O, P | Voicing lower, higher |
| Esc | All notes off |

## Code

| File | Contents |
|---|---|
| `js/harmony.js` | Chord vocabulary, the degree tables, voicing. Pure functions. |
| `js/engine.js` | The instrument: settings, modules, scheduler, looper. No browser APIs. |
| `js/notebook.js` | The notebook: the running list of chords played. |
| `js/audio.js` | Web Audio synth and effects. |
| `js/midi.js` | Web MIDI in and out, mappings, Learn. |
| `js/ui.js`, `js/main.js` | The page and its wiring. |

`window.notia` in the browser console gives you the instrument, synth and MIDI
objects.
