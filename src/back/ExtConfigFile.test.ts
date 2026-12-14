import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ExtConfigFile } from './ExtConfigFile';

describe('ExtConfigFile', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-ext-config-test-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('round-trips every field through saveFile and readFile', async () => {
    const filePath = path.join(tempDir, 'extConfig.json');
    const expected = {
      enabled: true,
      label: 'test-label',
      nested: {
        count: 3,
        options: ['a', 'b'],
        deeper: { flag: false },
      },
      extensionStates: {
        extA: { bool: true, choice: 'option-b' },
        extB: { list: [1, 2, 3] },
      },
    };

    await ExtConfigFile.saveFile(filePath, expected);
    const loaded = await ExtConfigFile.readFile(filePath);

    expect(loaded).toEqual(expected);
  });
});
