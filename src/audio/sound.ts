type Wave = OscillatorType;

/**
 * Every sound is synthesized on the spot with Web Audio: there are no audio
 * files. Browsers only allow sound after the player has clicked or pressed a
 * key, so nothing is created until then.
 */
export class Sound {
  enabled = true;
  /** How many times each sound has been asked for while enabled (used by tests). */
  readonly played: Record<string, number> = {};
  private ctx: AudioContext | null = null;
  private unlocked = false;
  private lastKnock = 0;

  /** Call from a real click or key press. */
  unlock(): void {
    this.unlocked = true;
  }

  private audio(name: string): AudioContext | null {
    if (!this.enabled) return null;
    this.played[name] = (this.played[name] ?? 0) + 1;
    if (!this.unlocked) return null;
    try {
      this.ctx ??= new AudioContext();
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return this.ctx;
    } catch {
      return null;
    }
  }

  private tone(ac: AudioContext, from: number, to: number, seconds: number, volume: number, wave: Wave = 'sine', delay = 0): void {
    const t = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + seconds);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(volume, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    osc.connect(gain).connect(ac.destination);
    osc.start(t);
    osc.stop(t + seconds + 0.02);
  }

  /** A drawing became an object. */
  place(): void {
    const ac = this.audio('place');
    if (ac) this.tone(ac, 520, 780, 0.09, 0.07, 'triangle');
  }

  /** A scribble was thrown away, or something was erased. */
  erase(): void {
    const ac = this.audio('erase');
    if (ac) this.tone(ac, 420, 180, 0.12, 0.06, 'triangle');
  }

  /** Two things knocked together. `speed` is their closing speed in m/s. */
  knock(speed: number, now: number): void {
    if (speed < 1.2 || now - this.lastKnock < 60) return;
    this.lastKnock = now;
    const ac = this.audio('knock');
    if (!ac) return;
    const hard = Math.min(1, speed / 12);
    this.tone(ac, 150 + 90 * (1 - hard), 60, 0.07 + 0.06 * hard, 0.04 + 0.12 * hard, 'sine');
  }

  /** Something snapped or shattered. */
  crack(glassy = false): void {
    const ac = this.audio('crack');
    if (!ac) return;
    if (glassy) [2100, 2900, 3700].forEach((f, i) => this.tone(ac, f, f * 0.7, 0.09, 0.05, 'triangle', i * 0.025));
    else {
      this.tone(ac, 320, 90, 0.07, 0.12, 'square');
      this.tone(ac, 210, 70, 0.1, 0.08, 'sawtooth', 0.03);
    }
  }

  /** A switch, sensor, timer or trapdoor did its thing. */
  click(): void {
    const ac = this.audio('click');
    if (!ac) return;
    this.tone(ac, 1500, 900, 0.035, 0.08, 'square');
    this.tone(ac, 700, 500, 0.05, 0.06, 'triangle', 0.03);
  }

  /** A launcher fired or a trampoline threw something back. */
  boing(): void {
    const ac = this.audio('boing');
    if (ac) this.tone(ac, 180, 520, 0.16, 0.09, 'sine');
  }

  /** Something caught fire. */
  crackle(): void {
    const ac = this.audio('crackle');
    if (!ac) return;
    [0, 0.05, 0.11, 0.2].forEach((d, i) => this.tone(ac, 900 - i * 150, 200, 0.04, 0.05, 'square', d));
    this.tone(ac, 140, 90, 0.35, 0.05, 'sawtooth', 0.02);
  }

  /** Something dropped into water. */
  splash(): void {
    const ac = this.audio('splash');
    if (!ac) return;
    this.tone(ac, 520, 140, 0.16, 0.07, 'sine');
    this.tone(ac, 900, 300, 0.1, 0.04, 'triangle', 0.02);
  }

  /** An attempt went wrong. */
  oops(): void {
    const ac = this.audio('oops');
    if (!ac) return;
    this.tone(ac, 330, 247, 0.18, 0.08, 'triangle');
    this.tone(ac, 247, 185, 0.26, 0.08, 'triangle', 0.16);
  }

  /** One goal was met. */
  star(): void {
    const ac = this.audio('star');
    if (!ac) return;
    this.tone(ac, 880, 880, 0.12, 0.08, 'triangle');
    this.tone(ac, 1320, 1320, 0.22, 0.08, 'triangle', 0.09);
  }

  /** The whole puzzle was solved. */
  win(): void {
    const ac = this.audio('win');
    if (!ac) return;
    [523, 659, 784, 1047].forEach((f, i) => this.tone(ac, f, f, 0.28, 0.08, 'triangle', 0.2 + i * 0.11));
  }
}
