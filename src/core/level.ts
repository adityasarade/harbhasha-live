/** Keeps the speaker's usual level, so "loud" means loud for this person on this microphone. */
export class UsualLevel {
  private recent: number[] = [];

  /** How many dB this line is above the usual, or undefined until three lines have been heard. */
  add(rms: number): number | undefined {
    if (!(rms > 0)) return undefined;
    const db = 20 * Math.log10(rms);
    const sorted = [...this.recent].sort((a, b) => a - b);
    const usual = sorted[Math.floor(sorted.length / 2)];
    this.recent = [...this.recent, db].slice(-12);
    return sorted.length < 3 ? undefined : Number((db - usual).toFixed(1));
  }
}
