/**
 * Background music, made on the spot like every other sound here: a slow, quiet tune that never
 * quite repeats. A soft held chord changes every few bars, and single notes from the same scale
 * are picked over it. It is off unless asked for, and stops when the page is hidden.
 */
const SCALE = [0, 2, 4, 7, 9];
/** Roots of the four chords it moves between, in semitones above the home note. */
const ROOTS = [0, -3, 5, 7];
const HOME = 196;
const BEAT = 0.5;
const BARS_PER_CHORD = 4;
const VOLUME = 0.045;

const pitch = (semitones: number) => HOME * 2 ** (semitones / 12);

export class Music {
  /** How many notes have been asked for (used by tests). */
  notes = 0;
  private wanted = false;
  private unlocked = false;
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private timer = 0;
  private beat = 0;
  private seed = 7;

  get playing(): boolean {
    return this.timer !== 0;
  }

  /** Call from a real click or key press: browsers allow no sound before one. */
  unlock(): void {
    this.unlocked = true;
    this.sync();
  }

  set enabled(on: boolean) {
    this.wanted = on;
    this.sync();
  }
  get enabled(): boolean {
    return this.wanted;
  }

  /** Stop while the page is out of sight, and carry on when it is back. */
  setHidden(hidden: boolean): void {
    this.hidden = hidden;
    this.sync();
  }
  private hidden = false;

  private rnd(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }

  private sync(): void {
    const on = this.wanted && this.unlocked && !this.hidden;
    if (on && !this.timer) {
      this.timer = window.setInterval(() => this.tick(), BEAT * 1000);
      this.tick();
    } else if (!on && this.timer) {
      clearInterval(this.timer);
      this.timer = 0;
      // Let what is sounding die away instead of cutting it off.
      if (this.ctx && this.out) this.out.gain.setTargetAtTime(0, this.ctx.currentTime, 0.3);
    }
  }

  private audio(): AudioContext | null {
    try {
      this.ctx ??= new AudioContext();
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      if (!this.out) {
        this.out = this.ctx.createGain();
        this.out.connect(this.ctx.destination);
      }
      this.out.gain.setTargetAtTime(VOLUME, this.ctx.currentTime, 0.4);
      return this.ctx;
    } catch {
      return null;
    }
  }

  private note(ac: AudioContext, hz: number, seconds: number, level: number, wave: OscillatorType): void {
    this.notes++;
    const t = ac.currentTime + 0.03;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = wave;
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(level, t + Math.min(0.4, seconds * 0.3));
    gain.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    osc.connect(gain).connect(this.out!);
    osc.start(t);
    osc.stop(t + seconds + 0.05);
  }

  private tick(): void {
    const ac = this.audio();
    const beat = this.beat++;
    if (!ac) return;
    const root = ROOTS[Math.floor(beat / (4 * BARS_PER_CHORD)) % ROOTS.length]!;
    // A held chord at the start of every bar.
    if (beat % 4 === 0) for (const step of [0, 7, 16]) this.note(ac, pitch(root + step - 12), BEAT * 4.5, 0.5, 'sine');
    // A note on most beats, sometimes a rest, wandering up and down the scale.
    if (this.rnd() < 0.72) {
      const step = SCALE[Math.floor(this.rnd() * SCALE.length)]! + (this.rnd() < 0.3 ? 12 : 0);
      this.note(ac, pitch(root + step + 12), BEAT * (this.rnd() < 0.25 ? 3 : 1.6), 0.7, 'triangle');
    }
  }
}
