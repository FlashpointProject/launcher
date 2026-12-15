import { getDefaultConfigData } from '@shared/config/util';
import { deepCopy } from '@shared/Util';
import { AppConfigData } from 'flashpoint-launcher';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ConfigFile } from './ConfigFile';

describe('ConfigFile', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-config-test-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  function createNonDefaultConfig(): AppConfigData {
    const defaults = deepCopy(getDefaultConfigData(process.platform)) as Record<string, any>;
    const config: Record<string, any> = { ...defaults };
    for (const key of Object.keys(defaults)) {
      const value = defaults[key];
      if (typeof value === 'boolean') {
        config[key] = !value;
      } else if (typeof value === 'number') {
        config[key] = value + 1000;
      } else if (typeof value === 'string') {
        config[key] = `test-${key}`;
      } else {
        throw new Error(`No non-default test value defined for config field "${key}"`);
      }
    }
    return config as AppConfigData;
  }

  it('keeps the database in Data by default', () => {
    expect(getDefaultConfigData(process.platform).databaseInAppData).toBe(false);
  });

  it('round-trips every field through saveFile and readFile', async () => {
    const filePath = path.join(tempDir, 'config.json');
    const expected = createNonDefaultConfig();
    const defaults = getDefaultConfigData(process.platform) as Record<string, any>;
    for (const key of Object.keys(defaults)) {
      expect((expected as Record<string, any>)[key], `test value for ${key}`).not.toEqual(defaults[key]);
    }

    await ConfigFile.saveFile(filePath, expected);
    const loaded = await ConfigFile.readFile(filePath);

    expect(loaded).toEqual(expected);
  });
});
