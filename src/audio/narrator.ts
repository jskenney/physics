/**
 * Reads instructions aloud with the browser's own voice, where it has one. Nothing is sent
 * anywhere: the speaking is done on the device. Off unless asked for.
 */
export class Narrator {
  enabled = false;
  /** What was last said (used by tests). */
  last = '';

  get supported(): boolean {
    return typeof window !== 'undefined' && !!window.speechSynthesis && typeof SpeechSynthesisUtterance !== 'undefined';
  }

  /** Say this, in place of whatever was being said. */
  say(text: string): void {
    if (!this.enabled || !this.supported || !text) return;
    this.last = text;
    try {
      window.speechSynthesis.cancel();
      const words = new SpeechSynthesisUtterance(text);
      words.rate = 0.95;
      words.lang = document.documentElement.lang || 'en';
      window.speechSynthesis.speak(words);
    } catch {
      /* a browser that cannot speak after all */
    }
  }

  stop(): void {
    if (!this.supported) return;
    try {
      window.speechSynthesis.cancel();
    } catch {
      /* nothing to stop */
    }
  }
}
