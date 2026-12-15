import { BackOut } from '@shared/back/types';
import * as fs from 'fs-extra';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('.', () => ({
  fpDatabase: {
    findGame: vi.fn(),
    findGameData: vi.fn(),
  },
}));

vi.mock('fs-extra', async (importOriginal) => {
  const actual = await importOriginal<typeof import('fs-extra')>();
  return {
    ...actual,
    existsSync: vi.fn(() => false),
  };
});

import { fpDatabase } from '.';
import { Downloader } from './Downloader';

function createDownloader(downloadRateLimit = 0, downloadWorkerCount = 2) {
  const broadcast = vi.fn();
  const state = {
    preferences: {
      downloadRateLimit,
      downloadWorkerCount,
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
    state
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
    vi.restoreAllMocks();
    vi.mocked(fs.existsSync).mockReset().mockReturnValue(false);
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

  it('returns the number of new tasks added', () => {
    const { downloader } = createDownloader();
    const games = [
      { id: 'game-1', title: 'Game One' },
      { id: 'game-1', title: 'Duplicate Game' },
      { id: 'game-2', title: 'Game Two' },
    ] as any;

    expect(downloader.addTasks(games)).toBe(2);
    expect(downloader.addTasks(games)).toBe(0);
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

  it('resizes the worker pool within the supported limits', () => {
    const { broadcast, downloader } = createDownloader();

    downloader.setWorkerCount(6);
    expect(downloader.getWorkerStates()).toHaveLength(6);

    downloader.setWorkerCount(0);
    expect(downloader.getWorkerStates()).toHaveLength(1);

    downloader.setWorkerCount(13);
    const workers = downloader.getWorkerStates();
    expect(workers).toHaveLength(12);
    expect(new Set(workers.map(worker => worker.id)).size).toBe(12);
    expect(broadcast).toHaveBeenLastCalledWith(BackOut.UPDATE_DOWNLOADER_WHOLE_STATE, expect.objectContaining({
      workers: expect.arrayContaining([expect.objectContaining({ id: 12 })]),
    }));
  });

  it('lets active workers finish before reducing the worker count', async () => {
    vi.mocked(fs.existsSync).mockReturnValue(true);
    vi.mocked(fpDatabase.findGame).mockResolvedValue({
      id: 'game',
      logoPath: 'logo.png',
      screenshotPath: 'screenshot.png',
    } as any);
    vi.mocked(fpDatabase.findGameData).mockResolvedValue([]);

    const { downloader } = createDownloader();
    downloader.start();
    downloader.addTasks([
      { id: 'game-1', title: 'Game One' },
      { id: 'game-2', title: 'Game Two' },
    ] as any);

    downloader.setWorkerCount(1);
    expect(downloader.getWorkerStates()).toHaveLength(2);

    await vi.waitFor(() => {
      expect(downloader.getDone()).toBe(2);
    });

    expect(downloader.getFailures()).toBe(0);
    expect(downloader.getWorkerStates()).toHaveLength(1);
  });
});
