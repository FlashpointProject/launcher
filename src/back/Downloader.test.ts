import { BackOut } from '@shared/back/types';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('.', () => ({
  fpDatabase: {},
}));

import { Downloader } from './Downloader';

function createDownloader(downloadRateLimit = 0) {
  const broadcast = vi.fn();
  const state = {
    preferences: {
      downloadRateLimit,
    },
    socketServer: {
      broadcast,
    },
  } as any;
  const downloader = new Downloader(
    '/flashpoint',
    'Data/Games',
    'Data/Images',
    'http://images.test/',
    [],
    state,
    2
  );
  return { broadcast, downloader };
}

describe('Downloader', () => {
  beforeEach(() => {
    vi.stubGlobal('log', {
      trace: vi.fn(),
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('initializes worker metric fields to zero', () => {
    const { downloader } = createDownloader();
    const workers = downloader.getWorkerStates();

    expect(workers).toHaveLength(2);
    for (const worker of workers) {
      expect(worker.bytesDownloaded).toBe(0);
      expect(worker.bytesTotal).toBe(0);
      expect(worker.bytesPerSecond).toBe(0);
    }
    expect(downloader.getTotalRate()).toBe(0);
  });

  it('applies the configured rate limit to the shared speed bucket', async () => {
    vi.useFakeTimers();
    const { downloader } = createDownloader(1);

    await downloader.speedBucket.acquire(1024);
    let resolved = false;
    const pending = downloader.speedBucket.acquire(1024).then(() => { resolved = true; });

    await vi.advanceTimersByTimeAsync(999);
    expect(resolved).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(resolved).toBe(true);
  });

  it('averages total download speed over a five second window', () => {
    vi.useFakeTimers();
    vi.setSystemTime(1000);
    const { downloader } = createDownloader();

    downloader.recordDownloadedBytes(3000);
    vi.setSystemTime(2500);
    downloader.recordDownloadedBytes(3000);
    expect(downloader.getTotalRate()).toBeCloseTo(2000);

    vi.setSystemTime(6000);
    expect(downloader.getTotalRate()).toBeCloseTo(2000);

    vi.setSystemTime(6001);
    expect(downloader.getTotalRate()).toBe(0);
  });

  it('resets the total speed average when stopped', () => {
    vi.useFakeTimers();
    vi.setSystemTime(1000);
    const { downloader } = createDownloader();

    downloader.recordDownloadedBytes(1000);
    vi.setSystemTime(2000);
    downloader.recordDownloadedBytes(1000);
    expect(downloader.getTotalRate()).toBe(1000);

    downloader.start();
    downloader.stop();
    expect(downloader.getTotalRate()).toBe(0);
  });

  it('updates the shared speed bucket when the rate limit changes', () => {
    const { broadcast, downloader } = createDownloader();
    const setRateSpy = vi.spyOn(downloader.speedBucket, 'setRate');

    downloader.setRateLimit(4096);

    expect(setRateSpy).toHaveBeenCalledWith(4096);
    expect(broadcast).toHaveBeenCalledWith(BackOut.UPDATE_DOWNLOADER_STATUS, expect.objectContaining({
      bytesPerSecond: 0,
    }));
  });
});
