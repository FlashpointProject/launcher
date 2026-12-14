export class SpeedTracker {
  private samples: Array<{ time: number; total: number }> = [];

  constructor(private windowMs = 2000) {}

  public add(bytes: number, now = Date.now()): void {
    if (bytes <= 0) {
      return;
    }
    this.prune(now);
    const lastTotal = this.samples.length > 0 ? this.samples[this.samples.length - 1].total : 0;
    this.samples.push({ time: now, total: lastTotal + bytes });
  }

  public reset(): void {
    this.samples = [];
  }

  public getRate(now = Date.now()): number {
    this.prune(now);
    if (this.samples.length < 2) {
      return 0;
    }
    const first = this.samples[0];
    const last = this.samples[this.samples.length - 1];
    const elapsed = (last.time - first.time) / 1000;
    if (elapsed <= 0) {
      return 0;
    }
    return (last.total - first.total) / elapsed;
  }

  private prune(now: number): void {
    while (this.samples.length > 0 && now - this.samples[0].time > this.windowMs) {
      this.samples.shift();
    }
  }
}
