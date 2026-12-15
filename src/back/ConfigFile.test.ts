import { getDefaultConfigData, overwriteConfigData, parseBrowserModePort } from '@shared/config/util';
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

  it('defaults the browser mode port to 9000', () => {
    expect(getDefaultConfigData(process.platform).browserModePort).toBe(9000);
  });

  it.each([
    ['../', 'Launcher'],
    ['', 'Other'],
  ])('defaults flashpointPath to "%s" when config is in %s', async (expected, folder) => {
    const configDir = path.join(tempDir, folder);
    fs.mkdirSync(configDir);

    const config = await ConfigFile.readOrCreateFile(path.join(configDir, 'config.json'));

    expect(config.flashpointPath).toBe(expected);
  });

  it('uses the Launcher default when flashpointPath is missing from config', async () => {
    const configDir = path.join(tempDir, 'Launcher');
    fs.mkdirSync(configDir);
    const filePath = path.join(configDir, 'config.json');
    fs.writeFileSync(filePath, '{}');

    const config = await ConfigFile.readFile(filePath);

    expect(config.flashpointPath).toBe('../');
  });

  it('uses the default for config files without a browser mode port', () => {
    const oldConfig: Record<string, any> = { ...getDefaultConfigData(process.platform) };
    delete oldConfig.browserModePort;
    const errors: string[] = [];
    const config = overwriteConfigData(
      deepCopy(getDefaultConfigData(process.platform)),
      oldConfig,
      error => errors.push(error)
    );

    expect(config.browserModePort).toBe(9000);
    expect(errors).toHaveLength(0);
  });

  it.each([
    ['9000', 9000],
    ['65535', 65535],
    [8080, 8080],
  ])('parses valid browser mode port %s', (value, expected) => {
    expect(parseBrowserModePort(value)).toBe(expected);
  });

  it.each(['', '0', '65536', '80.5', 'not-a-port', ' 80 '])(
    'rejects invalid browser mode port %s',
    value => {
      expect(parseBrowserModePort(value)).toBeUndefined();
    }
  );

  it.each(['1', '256', '1023'])(
    'rejects out of bounds browser mode port %s',
    value => {
      expect(parseBrowserModePort(value)).toBeUndefined();
    }
  );

  it('keeps the default port and reports an invalid saved port', () => {
    const errors: string[] = [];
    const config = overwriteConfigData(
      deepCopy(getDefaultConfigData(process.platform)),
      { ...getDefaultConfigData(process.platform), browserModePort: 70000 },
      error => errors.push(error)
    );

    expect(config.browserModePort).toBe(9000);
    expect(errors).toHaveLength(1);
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
