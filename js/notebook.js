// The notebook: a running list of the chords played, so a progression you
// stumble on is still there afterwards. Chords are grouped into lines, with a
// new line after a few seconds of silence or a change of home key.

const PAUSE = 4; // seconds of silence that end a line
const MAX_LINES = 300;

export class Notebook {
  constructor(lines = []) {
    this.lines = Array.isArray(lines) ? lines.filter((l) => l && typeof l.key === 'string' && Array.isArray(l.chords)) : [];
    this.sounding = false;
    this.quietSince = -Infinity;
    this.onChange = () => {};
  }

  // `revised` means the chord that is still sounding changed (the dial was
  // turned while it was held), so the last entry is corrected, not added to.
  add(symbol, key, time, revised = false) {
    let line = this.lines[this.lines.length - 1];
    if (revised && this.sounding && line?.chords.length) {
      line.chords[line.chords.length - 1] = symbol;
    } else {
      if (!line || line.key !== key || (!this.sounding && time - this.quietSince > PAUSE)) {
        line = { key, chords: [] };
        this.lines.push(line);
        if (this.lines.length > MAX_LINES) this.lines.shift();
      }
      // Playing the same chord again, as a rhythm, is not news.
      if (line.chords[line.chords.length - 1] !== symbol) line.chords.push(symbol);
    }
    this.sounding = true;
    this.onChange();
  }

  // The chord stopped: silence is counted from here.
  rest(time) {
    this.sounding = false;
    this.quietSince = time;
  }

  clear() {
    this.lines = [];
    this.sounding = false;
    this.onChange();
  }

  get empty() {
    return !this.lines.length;
  }

  // Plain text, with the home key as a heading wherever it changes.
  text() {
    const out = [];
    let key = null;
    for (const line of this.lines) {
      if (line.key !== key) {
        if (out.length) out.push('');
        out.push(line.key);
        key = line.key;
      }
      out.push(line.chords.join('  '));
    }
    return out.join('\n');
  }
}
