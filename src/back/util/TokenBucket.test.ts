import { afterEach, describe, expect, it, vi } from 'vitest';
import { TokenBucket } from './TokenBucket';

describe('TokenBucket', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('does not wait when rate is unlimited', async () => {
    const bucket = new TokenBucket(0);
    await expect(bucket.acquire(1024)).resolves.toBeUndefined();
  });

  it('limits acquisition to the configured average rate', async () => {
    vi.useFakeTimers();
    const bucket = new TokenBucket(1000, 1000);
    await bucket.acquire(1000);

    let resolved = false;
    const pending = bucket.acquire(1000).then(() => { resolved = true; });

    await vi.advanceTimersByTimeAsync(999);
    expect(resolved).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(resolved).toBe(true);
  });

  it('handles chunks larger than the burst size', async () => {
    vi.useFakeTimers();
    const bucket = new TokenBucket(1000, 1000);

    let resolved = false;
    const pending = bucket.acquire(2500).then(() => { resolved = true; });

    await vi.advanceTimersByTimeAsync(1499);
    expect(resolved).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(resolved).toBe(true);
  });

  it('rejects waiting acquisitions when aborted', async () => {
    vi.useFakeTimers();
    const bucket = new TokenBucket(1000, 1000);
    await bucket.acquire(1000);

    const controller = new AbortController();
    const pending = bucket.acquire(1000, controller.signal);
    const expectation = expect(pending).rejects.toThrow('Aborted');
    controller.abort();
    await expectation;
  });

  it('wakes waiters when the rate is changed to unlimited', async () => {
    vi.useFakeTimers();
    const bucket = new TokenBucket(1000, 1000);
    await bucket.acquire(1000);

    let resolved = false;
    const pending = bucket.acquire(1000).then(() => { resolved = true; });
    bucket.setRate(0);
    await pending;
    expect(resolved).toBe(true);
  });
});
