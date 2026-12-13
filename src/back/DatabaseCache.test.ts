import { TagFilterGroup } from 'flashpoint-launcher';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockDatabaseReady } = vi.hoisted(() => ({
  mockDatabaseReady: vi.fn(),
}));

vi.mock('.', () => ({
  databaseReady: mockDatabaseReady,
  fpDatabase: {
    findAllGameDevelopers: vi.fn(),
    findAllGamePublishers: vi.fn(),
    findAllGameSeries: vi.fn(),
    findAllGameLibraries: vi.fn(),
    findAllGameStatuses: vi.fn(),
    findAllGameApplicationPaths: vi.fn(),
    findAllGamePlayModes: vi.fn(),
  },
}));

vi.mock('./util/search', () => ({
  getTaggedSearch: vi.fn(),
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
});
