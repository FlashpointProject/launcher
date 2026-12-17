import { deepCopy } from '@shared/Util';
import { AppPreferencesData } from 'flashpoint-launcher';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDefaultAdvancedFilter } from '../search/util';
import { PreferencesFile } from './PreferencesFile';
import { defaultPreferencesData, overwritePreferenceData } from './util';

vi.mock('@back/util/misc', async () => {
  const crypto = await import('node:crypto');
  const osModule = await import('node:os');
  const pathModule = await import('node:path');
  return {
    getTempFilename: async (ext = 'tmp') => pathModule.join(osModule.tmpdir(), `fp-prefs-${crypto.randomUUID()}.${ext}`),
  };
});

describe('PreferencesFile', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-prefs-test-'));
    vi.stubGlobal('log', {
      trace: vi.fn(),
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    });
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
    vi.unstubAllGlobals();
  });

  function createAdvancedFilter() {
    const filter: any = getDefaultAdvancedFilter();
    filter.installed = true;
    filter.legacy = true;
    filter.playlistOrder = false;
    filter.library = { arcade: 'blacklist' };
    filter.playMode = { game: 'blacklist' };
    filter.platform = { Flash: 'blacklist' };
    filter.tags = { Action: 'blacklist' };
    filter.developer = { Developer: 'blacklist' };
    filter.publisher = { Publisher: 'blacklist' };
    filter.series = { Series: 'blacklist' };
    filter.ruffleSupport = { Yes: 'blacklist' };
    filter.ext = {
      bools: { extA: { flag: true } },
      toggles: { extB: { genre: { Action: 'blacklist' } } },
    };
    filter.andToggles = {
      library: true,
      playMode: true,
      platform: true,
      tags: true,
      developer: true,
      publisher: true,
      series: true,
      ruffleSupport: true,
      ext: { extA: { flag: true } },
    };
    return filter;
  }

  function createNonDefaultPreferences(): AppPreferencesData {
    const defaults = deepCopy(defaultPreferencesData) as Record<string, any>;
    const prefs = deepCopy(defaultPreferencesData) as Record<string, any>;

    const showLogLevel = Object.fromEntries(
      Object.entries(defaultPreferencesData.showLogLevel).map(([level, shown]) => [level, !shown])
    );

    const shortcuts = deepCopy(defaultPreferencesData.shortcuts);
    for (const key of Object.keys(shortcuts.curate)) {
      shortcuts.curate[key as keyof typeof shortcuts.curate] = [`test-${key}-1`, `test-${key}-2`];
    }

    const special: Record<string, any> = {
      gamesOrderBy: 'developer',
      gamesOrder: 'DESC',
      mainWindow: { x: 11, y: 22, width: 333, height: 444, maximized: true },
      showLogSource: { 'test-source': true },
      showLogLevel,
      appPathOverrides: [{ path: 'test/path', override: 'test/override', enabled: false }],
      tagFilters: [{
        name: 'Test Filter',
        description: 'Test Description',
        enabled: true,
        tags: ['Action'],
        categories: ['genre'],
        childFilters: ['child'],
        extreme: true,
        iconBase64: 'aWNvbg==',
      }],
      curateGroups: [{ name: 'Test Group', icon: 'icon-base64' }],
      shortcuts,
      gameDataSources: [{ type: 'custom', name: 'Test Data Source', arguments: '--one --two' }],
      gameMetadataSources: [{
        id: 'test-source',
        name: 'Test Metadata Source',
        baseUrl: 'http://example.test',
        fpfssUrl: 'http://fpfss.test',
        games: {
          actualUpdateTime: 'games-actual',
          latestUpdateTime: 'games-latest',
          latestDeleteTime: 'games-delete',
        },
        tags: {
          actualUpdateTime: 'tags-actual',
          latestUpdateTime: 'tags-latest',
          latestDeleteTime: 'tags-delete',
        },
      }],
      automaticMetadataUpdates: 'monthly',
      singleUsePrompt: { badAntiVirus: true },
      storedViews: [{
        view: 'test-view',
        text: 'test-text',
        advancedFilter: createAdvancedFilter(),
        orderBy: 'dateAdded',
        orderReverse: 'DESC',
        extOrder: { extId: 'test-ext', key: 'test-key', default: 'test-default' },
        selectedPlaylistId: 'test-playlist',
        selectedGameId: 'test-game',
        expanded: false,
      }],
      scaleValues: { browse: 0.11, logs: 0.22, menuItem: 0.33 },
    };

    for (const key of Object.keys(defaults)) {
      if (key in special) {
        const value = special[key];
        prefs[key] = value !== null && typeof value === 'object' ? deepCopy(value) : value;
        continue;
      }
      const value = defaults[key];
      if (typeof value === 'boolean') {
        prefs[key] = !value;
      } else if (typeof value === 'number') {
        prefs[key] = value + 1;
      } else if (typeof value === 'string' || value === undefined) {
        prefs[key] = `test-${key}`;
      } else if (Array.isArray(value)) {
        prefs[key] = [`test-${key}-1`, `test-${key}-2`];
      } else {
        throw new Error(`No non-default test value defined for preference field "${key}"`);
      }
    }

    return prefs as AppPreferencesData;
  }

  it('round-trips every field through saveFile and readFile', async () => {
    const filePath = path.join(tempDir, 'preferences.json');
    const expected = createNonDefaultPreferences();
    const defaults = defaultPreferencesData as Record<string, any>;
    for (const key of Object.keys(defaults)) {
      expect((expected as Record<string, any>)[key], `test value for ${key}`).not.toEqual(defaults[key]);
    }

    await PreferencesFile.saveFile(filePath, expected, {} as any);
    const loaded = await PreferencesFile.readFile(filePath, tempDir);

    expect(loaded).toEqual(expected);
  });

  it('clamps the download worker count to the supported range', () => {
    const preferences = deepCopy(defaultPreferencesData);

    expect(preferences.downloadWorkerCount).toBe(4);

    overwritePreferenceData(preferences, { downloadWorkerCount: 0 });
    expect(preferences.downloadWorkerCount).toBe(1);

    overwritePreferenceData(preferences, { downloadWorkerCount: 20 });
    expect(preferences.downloadWorkerCount).toBe(12);
  });
});
