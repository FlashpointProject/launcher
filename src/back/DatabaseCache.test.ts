import { TagFilterGroup } from 'flashpoint-launcher';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockDatabaseReady, mockFpDatabase, mockGetTaggedSearch } = vi.hoisted(() => ({
  mockDatabaseReady: vi.fn(),
  mockFpDatabase: {
    findAllGameDevelopers: vi.fn(),
    findAllGamePublishers: vi.fn(),
    findAllGameSeries: vi.fn(),
    findAllGameLibraries: vi.fn(),
    findAllGameStatuses: vi.fn(),
    findAllGameApplicationPaths: vi.fn(),
    findAllGamePlayModes: vi.fn(),
  },
  mockGetTaggedSearch: vi.fn(),
}));

vi.mock('.', () => ({
  databaseReady: mockDatabaseReady,
  fpDatabase: mockFpDatabase,
}));

vi.mock('./util/search', () => ({
  getTaggedSearch: mockGetTaggedSearch,
}));


function tag(id: number, name: string, aliases: string[] = []) {
  return {
    id,
    name,
    aliases,
    category: 'genre',
    description: '',
    dateModified: '2020-01-01T00:00:00.000Z',
  } as any;
}

describe('DatabaseCache', () => {
  let fpPath: string;
  let db: {
    countTags: ReturnType<typeof vi.fn>;
    findAllTags: ReturnType<typeof vi.fn>;
    countGames: ReturnType<typeof vi.fn>;
  };
  let state: any;

  beforeEach(() => {
    vi.resetModules();
    fpPath = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-db-cache-'));
    db = {
      countTags: vi.fn(async () => 2),
      findAllTags: vi.fn(async () => [
        tag(1, 'Action', ['action-alias']),
        tag(2, 'Puzzle'),
      ]),
      countGames: vi.fn(async () => 10),
    };
    mockDatabaseReady.mockReset();
    mockDatabaseReady.mockResolvedValue(db);
    mockGetTaggedSearch.mockReset();
    mockGetTaggedSearch.mockReturnValue({});
    for (const fn of Object.values(mockFpDatabase)) {
      fn.mockReset();
    }
    mockFpDatabase.findAllGameDevelopers.mockResolvedValue(['Dev A']);
    mockFpDatabase.findAllGamePublishers.mockResolvedValue(['Pub A']);
    mockFpDatabase.findAllGameSeries.mockResolvedValue(['Series A']);
    mockFpDatabase.findAllGameLibraries.mockResolvedValue(['Lib A']);
    mockFpDatabase.findAllGameStatuses.mockResolvedValue(['Status A']);
    mockFpDatabase.findAllGameApplicationPaths.mockResolvedValue(['/path/a']);
    mockFpDatabase.findAllGamePlayModes.mockResolvedValue(['Play A']);
    state = { config: { flashpointPath: fpPath } };
    vi.stubGlobal('log', {
      trace: vi.fn(),
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    });
  });

  afterEach(() => {
    fs.rmSync(fpPath, { recursive: true, force: true });
    vi.unstubAllGlobals();
  });

  function filters(tags: string[] = []): TagFilterGroup[] {
    return [{
      name: 'Filter',
      description: '',
      enabled: true,
      extreme: false,
      tags,
      categories: [],
      childFilters: [],
      iconBase64: '',
    }];
  }

  it('loads tags, filters aliases and writes a cache file', async () => {
    const { getTags } = await import('./DatabaseCache');

    const tags = await getTags(state, filters(['action-alias']));

    expect(tags.map(t => t.name)).toEqual(['Puzzle']);
    expect(fs.existsSync(path.join(fpPath, 'Cache', 'tags.json'))).toBe(true);
  });

  it('uses the cache when the tag count and filter are unchanged', async () => {
    const { getTags } = await import('./DatabaseCache');

    await getTags(state, filters(['action-alias']));
    db.findAllTags.mockClear();

    const tags = await getTags(state, filters(['action-alias']));

    expect(tags.map(t => t.name)).toEqual(['Puzzle']);
    expect(db.findAllTags).not.toHaveBeenCalled();
  });

  it('refreshes the cache when the filter changes', async () => {
    const { getTags } = await import('./DatabaseCache');

    await getTags(state, filters(['action-alias']));
    db.findAllTags.mockClear();

    const tags = await getTags(state, filters([]));

    expect(tags.map(t => t.name)).toEqual(['Action', 'Puzzle']);
    expect(db.findAllTags).toHaveBeenCalledTimes(1);
  });

  it('refreshes the cache when the tag count changes', async () => {
    const { getTags } = await import('./DatabaseCache');

    await getTags(state, filters([]));
    db.countTags.mockResolvedValue(3);
    db.findAllTags.mockClear();

    await getTags(state, filters([]));

    expect(db.findAllTags).toHaveBeenCalledTimes(1);
  });

  it('ignores invalid cache data and recomputes', async () => {
    fs.mkdirSync(path.join(fpPath, 'Cache'), { recursive: true });
    fs.writeFileSync(path.join(fpPath, 'Cache', 'tags.json'), '{invalid');

    const { getTags } = await import('./DatabaseCache');
    const tags = await getTags(state, filters([]));

    expect(tags.map(t => t.name)).toEqual(['Action', 'Puzzle']);
    expect(db.findAllTags).toHaveBeenCalled();
  });

  it('ignores cache entries with an unexpected shape', async () => {
    fs.mkdirSync(path.join(fpPath, 'Cache'), { recursive: true });
    fs.writeFileSync(path.join(fpPath, 'Cache', 'tags.json'), JSON.stringify({
      tags: 'not-an-array',
      filterKey: 1,
      tagCount: 'two',
    }));

    const { getTags } = await import('./DatabaseCache');
    const tags = await getTags(state, filters([]));

    expect(tags.map(t => t.name)).toEqual(['Action', 'Puzzle']);
    expect(db.findAllTags).toHaveBeenCalled();
  });

  const taggedCaches = [
    { key: 'developers', exportName: 'getAllDevelopers', dbFn: 'findAllGameDevelopers', data: ['Dev A'] },
    { key: 'publishers', exportName: 'getAllPublishers', dbFn: 'findAllGamePublishers', data: ['Pub A'] },
    { key: 'series', exportName: 'getAllSeries', dbFn: 'findAllGameSeries', data: ['Series A'] },
  ] as const;

  const taglessCaches = [
    { key: 'libraries', exportName: 'getAllLibraries', dbFn: 'findAllGameLibraries', data: ['Lib A'] },
    { key: 'statuses', exportName: 'getAllStatuses', dbFn: 'findAllGameStatuses', data: ['Status A'] },
    { key: 'applicationPaths', exportName: 'getAllApplicationPaths', dbFn: 'findAllGameApplicationPaths', data: ['/path/a'] },
    { key: 'playModes', exportName: 'getAllPlayModes', dbFn: 'findAllGamePlayModes', data: ['Play A'] },
  ] as const;

  it.each(taggedCaches)('hits the cache on the second call for $key after populating it', async (cache) => {
    const mod = await import('./DatabaseCache') as any;

    const first = await mod[cache.exportName](state, filters(['action-alias']));
    const second = await mod[cache.exportName](state, filters(['action-alias']));

    expect(first).toEqual(cache.data);
    expect(second).toEqual(cache.data);
    expect(mockFpDatabase[cache.dbFn]).toHaveBeenCalledTimes(1);
    const cacheFile = path.join(fpPath, 'Cache', `${cache.key}.json`);
    expect(JSON.parse(fs.readFileSync(cacheFile, 'utf8'))).toEqual({
      gameCount: 10,
      filterKey: 'action-alias',
      data: cache.data,
    });
  });

  it.each(taglessCaches)('hits the cache on the second call for $key after populating it', async (cache) => {
    const mod = await import('./DatabaseCache') as any;

    const first = await mod[cache.exportName](state);
    const second = await mod[cache.exportName](state);

    expect(first).toEqual(cache.data);
    expect(second).toEqual(cache.data);
    expect(mockFpDatabase[cache.dbFn]).toHaveBeenCalledTimes(1);
    const cacheFile = path.join(fpPath, 'Cache', `${cache.key}.json`);
    expect(JSON.parse(fs.readFileSync(cacheFile, 'utf8'))).toEqual({
      gameCount: 10,
      filterKey: '',
      data: cache.data,
    });
  });

  it('refreshes a string cache when the tag filter changes', async () => {
    const { getAllDevelopers } = await import('./DatabaseCache');

    await getAllDevelopers(state, filters(['action-alias']));
    mockFpDatabase.findAllGameDevelopers.mockResolvedValue(['Dev B']);
    const result = await getAllDevelopers(state, filters([]));

    expect(result).toEqual(['Dev B']);
    expect(mockFpDatabase.findAllGameDevelopers).toHaveBeenCalledTimes(2);
  });

  it('reuses a previously saved string cache after a module reload', async () => {
    const first = await import('./DatabaseCache');
    await first.getAllLibraries(state);

    vi.resetModules();
    const reloaded = await import('./DatabaseCache');
    const result = await reloaded.getAllLibraries(state);

    expect(result).toEqual(['Lib A']);
    expect(mockFpDatabase.findAllGameLibraries).toHaveBeenCalledTimes(1);
  });

  it('invalidates string caches after marking a game save', async () => {
    const { getAllLibraries, markGameSave } = await import('./DatabaseCache');

    await getAllLibraries(state);
    markGameSave(fpPath);
    expect(fs.existsSync(path.join(fpPath, 'Cache', 'libraries.json'))).toBe(false);

    mockFpDatabase.findAllGameLibraries.mockResolvedValue(['Lib B']);
    expect(await getAllLibraries(state)).toEqual(['Lib B']);
    // Second call after the refresh should hit the newly saved cache again
    expect(await getAllLibraries(state)).toEqual(['Lib B']);
    expect(mockFpDatabase.findAllGameLibraries).toHaveBeenCalledTimes(2);
  });

  it('deduplicates concurrent cache misses for a tagged cache', async () => {
    let resolveSearch!: (value: string[]) => void;
    mockFpDatabase.findAllGameDevelopers.mockImplementation(
      () => new Promise<string[]>(res => { resolveSearch = res; })
    );

    const { getAllDevelopers } = await import('./DatabaseCache');
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const first = getAllDevelopers(state, filters(['action-alias']));
    const second = getAllDevelopers(state, filters(['action-alias']));

    await vi.waitFor(() => expect(mockFpDatabase.findAllGameDevelopers).toHaveBeenCalled());
    resolveSearch(['Dev A']);

    expect(await Promise.all([first, second])).toEqual([['Dev A'], ['Dev A']]);
    expect(mockFpDatabase.findAllGameDevelopers).toHaveBeenCalledTimes(1);
    expect(logSpy).toHaveBeenCalledTimes(1);
    logSpy.mockRestore();
  });

  it('deduplicates concurrent cache misses for a tagless cache', async () => {
    let resolveSearch!: (value: string[]) => void;
    mockFpDatabase.findAllGameLibraries.mockImplementation(
      () => new Promise<string[]>(res => { resolveSearch = res; })
    );

    const { getAllLibraries } = await import('./DatabaseCache');
    const first = getAllLibraries(state);
    const second = getAllLibraries(state);

    await vi.waitFor(() => expect(mockFpDatabase.findAllGameLibraries).toHaveBeenCalled());
    resolveSearch(['Lib A']);

    expect(await Promise.all([first, second])).toEqual([['Lib A'], ['Lib A']]);
    expect(mockFpDatabase.findAllGameLibraries).toHaveBeenCalledTimes(1);
  });
});
