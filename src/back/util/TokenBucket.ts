export class TokenBucket {
  private tokens: number;
  private lastRefill: number = Date.now();
  private waiters = new Set<() => void>();

  constructor(
    private bytesPerSecond: number,
    private burstSize?: number
  ) {
    this.bytesPerSecond = Math.max(0, bytesPerSecond);
    this.tokens = this.getBurstSize();
  }

  public setRate(bytesPerSecond: number): void {
    this.refill();
    this.bytesPerSecond = Math.max(0, bytesPerSecond);
    this.tokens = Math.min(this.tokens, this.getBurstSize());
    this.refreshWaiters();
  }

  /** Wait for X tokens available */
  public async acquire(bytes: number, signal?: AbortSignal): Promise<void> {
    if (bytes <= 0) {
      return;
    }
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    if (bytes > this.getBurstSize()) {
      // Allow the chunk immediately and wait for the resulting debt to be paid off
      this.refill();
      this.tokens -= bytes;
      while (this.tokens < 0) {
        if (this.bytesPerSecond <= 0) {
          return;
        }
        const msNeeded = Math.ceil((-this.tokens / this.bytesPerSecond) * 1000);
        await this.waitFor(msNeeded, signal);
        if (signal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        this.refill();
      }
      return;
    }

    while (true) {
      if (this.bytesPerSecond <= 0) {
        // Unlimited if 0
        return;
      }

      this.refill();
      if (this.tokens >= bytes) {
        this.tokens -= bytes;
        return;
      }

      const msNeeded = Math.ceil(((bytes - this.tokens) / this.bytesPerSecond) * 1000);
      await this.waitFor(msNeeded, signal);

      if (signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
    }
  }

  private getBurstSize(): number {
    return Math.max(0, this.burstSize ?? this.bytesPerSecond);
  }

  // Add any newly available tokens based on time
  private refill(): void {
    const now = Date.now();
    const elapsed = Math.max(0, (now - this.lastRefill) / 1000);
    this.lastRefill = now;
    if (this.bytesPerSecond <= 0) {
      return;
    }
    const burst = this.getBurstSize();
    this.tokens = Math.min(burst, this.tokens + elapsed * this.bytesPerSecond);
  }

  private waitFor(ms: number, signal?: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(new DOMException('Aborted', 'AbortError'));
        return;
      }

      let settled = false;
      const cleanup = () => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        this.waiters.delete(wake);
      };
      const wake = () => {
        if (settled) { return; }
        settled = true;
        cleanup();
        resolve();
      };
      const onAbort = () => {
        if (settled) { return; }
        settled = true;
        cleanup();
        reject(new DOMException('Aborted', 'AbortError'));
      };

      const timer = setTimeout(wake, Math.max(0, ms));
      this.waiters.add(wake);
      signal?.addEventListener('abort', onAbort, { once: true });
    });
  }

  // Force a recheck for waiters (e.g. rate changed)
  private refreshWaiters(): void {
    const waiters = [...this.waiters];
    this.waiters.clear();
    waiters.forEach(fn => fn());
  }
}
