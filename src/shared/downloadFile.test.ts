import type { AxiosInstance } from 'axios';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { downloadFile } from './Util';

describe('downloadFile', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-download-test-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('reports progress details and sends each chunk through the speed bucket', async () => {
    const filePath = path.join(tempDir, 'file.bin');
    const chunks = [Buffer.from('hello '), Buffer.from('world')];
    const axiosMock = {
      get: vi.fn(async () => ({
        status: 200,
        headers: { 'content-length': '11' },
        data: Readable.from(chunks),
      })),
    } as unknown as AxiosInstance;
    const details: Array<{ downloadSize: number; downloadedSize?: number }> = [];
    const progress: number[] = [];
    const speedBucket = { acquire: vi.fn(async () => undefined) };

    const status = await downloadFile(
      axiosMock,
      'http://example.test/file.bin',
      filePath,
      undefined,
      (percent) => progress.push(percent),
      (info) => details.push({ ...info }),
      undefined,
      speedBucket as any
    );

    expect(status).toBe(200);
    expect(fs.readFileSync(filePath, 'utf-8')).toBe('hello world');
    expect(speedBucket.acquire).toHaveBeenCalledTimes(2);
    expect(speedBucket.acquire.mock.calls.map(call => call[0])).toEqual([6, 5]);
    expect(details[0]).toEqual({ downloadSize: 11, downloadedSize: 0 });
    expect(details[details.length - 1]).toEqual({ downloadSize: 11, downloadedSize: 11 });
    expect(progress[progress.length - 1]).toBe(100);
  });

  it('removes partial files when the download fails', async () => {
    const filePath = path.join(tempDir, 'failed.bin');
    const stream = new Readable({
      read() {
        this.push(Buffer.from('partial'));
        this.destroy(new Error('stream failed'));
      },
    });
    const axiosMock = {
      get: vi.fn(async () => ({
        status: 200,
        headers: { 'content-length': '100' },
        data: stream,
      })),
    } as unknown as AxiosInstance;

    await expect(downloadFile(axiosMock, 'http://example.test/fail.bin', filePath)).rejects.toThrow('stream failed');
    expect(fs.existsSync(filePath)).toBe(false);
  });
});
