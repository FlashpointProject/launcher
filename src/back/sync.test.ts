import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockAxios, mockDb } = vi.hoisted(() => ({
  mockAxios: { get: vi.fn() },
  mockDb: {
    updateApplyCategories: vi.fn(),
    updateApplyTags: vi.fn(),
    updateApplyPlatforms: vi.fn(),
    updateApplyGames: vi.fn(),
    updateDeleteGames: vi.fn(),
    updateApplyRedirects: vi.fn(),
  },
}));

vi.mock('./dns', () => ({ axios: mockAxios }));
vi.mock('.', () => ({ fpDatabase: mockDb }));

import {
  getMetaUpdateInfo,
  syncGames,
  syncPlatforms,
  syncRedirects,
  syncTags,
} from './sync';

function source(overrides: Record<string, any> = {}) {
  return {
    id: 'source-id',
    name: 'My Source',
    baseUrl: 'http://metadata',
    tags: {
      actualUpdateTime: '1970-01-01',
      latestDeleteTime: '1970-01-01',
      latestUpdateTime: '2000-01-01T00:00:00.000Z',
    },
    games: {
      actualUpdateTime: '1970-01-01',
      latestDeleteTime: '1970-01-01',
      latestUpdateTime: '2001-01-01T00:00:00.000Z',
    },
    ...overrides,
  } as any;
}

describe('metadata sync', () => {
  beforeEach(() => {
    Object.values(mockDb).forEach(fn => fn.mockReset());
    mockAxios.get.mockReset();
    vi.stubGlobal('log', {
      trace: vi.fn(),
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('syncs tags and categories', async () => {
    mockAxios.get.mockResolvedValue({
      data: {
        tags: [{
          id: 1,
          name: 'Action',
          description: 'Fast',
          category: 'genre',
          date_modified: '2020-01-01T00:00:00.000Z',
          aliases: 'a; b',
          Deleted: false,
        }],
        categories: [{ id: 1, name: 'genre' }],
      },
    });

    const date = await syncTags(source(), []);

    expect(mockAxios.get).toHaveBeenCalledWith(
      'http://metadata/api/tags?after=2000-01-01T00:00:00.000Z',
    );
    expect(mockDb.updateApplyCategories).toHaveBeenCalledWith([{ id: 1, name: 'genre' }]);
    expect(mockDb.updateApplyTags).toHaveBeenCalledWith([expect.objectContaining({
      id: 1,
      name: 'Action',
      aliases: ['a', 'b'],
      dateModified: '2020-01-01T00:00:00.000Z',
      deleted: false,
    })]);
    expect(date).toEqual(new Date('2020-01-01T00:00:00.000Z'));
  });

  it('skips banned tags but keeps the newest date before filtering', async () => {
    mockAxios.get.mockResolvedValue({
      data: {
        tags: [
          {
            id: 1,
            name: 'Action',
            description: 'Fast',
            category: 'genre',
            date_modified: '2020-01-01T00:00:00.000Z',
            aliases: 'a',
            Deleted: false,
          },
          {
            id: 2,
            name: 'Banned',
            description: 'Not allowed',
            category: 'genre',
            date_modified: '2021-06-01T00:00:00.000Z',
            aliases: 'b',
            Deleted: false,
          },
        ],
        categories: [{ id: 1, name: 'genre' }],
      },
    });

    const date = await syncTags(source(), ['Banned']);

    expect(mockDb.updateApplyTags).toHaveBeenCalledWith([expect.objectContaining({
      id: 1,
      name: 'Action',
    })]);
    expect(mockDb.updateApplyTags.mock.calls[0][0]).toHaveLength(1);
    expect(date).toEqual(new Date('2021-06-01T00:00:00.000Z'));
  });

  it('syncs platforms', async () => {
    mockAxios.get.mockResolvedValue({
      data: [{
        id: 2,
        name: 'Flash',
        description: 'Flash',
        date_modified: '2020-03-01T00:00:00.000Z',
        aliases: 'f; flash',
        Deleted: false,
      }],
    });

    const date = await syncPlatforms(source());

    expect(mockAxios.get).toHaveBeenCalledWith(
      'http://metadata/api/platforms?after=2000-01-01T00:00:00.000Z',
    );
    expect(mockDb.updateApplyPlatforms).toHaveBeenCalledWith([expect.objectContaining({
      id: 2,
      name: 'Flash',
      aliases: ['f', 'flash'],
    })]);
    expect(date).toEqual(new Date('2020-03-01T00:00:00.000Z'));
  });

  it('pages through games until an empty batch and then syncs deletes', async () => {
    const beforeChunk = vi.fn();
    mockAxios.get.mockImplementation(async (url: string) => {
      if (url.includes('/api/games/deleted')) {
        return { data: { games: [{ id: 'deleted-1' }] } };
      }
      if (url.includes('afterId=g1')) {
        return { data: { games: [] } };
      }
      return {
        data: {
          games: [{
            id: 'g1',
            title: 'Game 1',
            date_modified: '2020-01-01T00:00:00.000Z',
          }],
        },
      };
    });

    const date = await syncGames(source(), '/data-packs', [], beforeChunk);

    expect(beforeChunk).toHaveBeenCalledTimes(1);
    expect(mockDb.updateApplyGames).toHaveBeenCalledTimes(1);
    expect(mockDb.updateApplyGames).toHaveBeenCalledWith({
      games: [{
        id: 'g1',
        title: 'Game 1',
        dateModified: '2020-01-01T00:00:00.000Z',
        ruffleSupport: '',
      }],
    }, 'my-source');
    expect(mockDb.updateDeleteGames).toHaveBeenCalledWith({ games: [{ id: 'deleted-1' }] });
    expect(date).toEqual(new Date('2020-01-01T00:00:00.000Z'));

    const urls = mockAxios.get.mock.calls.map(([url]) => url as string);
    expect(urls[0]).toContain('after=2001-01-01T00:00:00.000Z');
    expect(urls[1]).toContain('afterId=g1');
    expect(urls[2]).toBe('http://metadata/api/games/deleted');
  });

  it('skips games with banned tag relations but keeps the newest date before filtering', async () => {
    mockAxios.get.mockImplementation(async (url: string) => {
      if (url.includes('/api/games/deleted')) {
        return { data: { games: [] } };
      }
      if (url.includes('afterId=g1')) {
        return { data: { games: [], tagRelations: {} } };
      }
      return {
        data: {
          games: [
            {
              id: 'g1',
              title: 'Allowed Game',
              date_modified: '2020-01-01T00:00:00.000Z',
            },
            {
              id: 'g2',
              title: 'Banned Game',
              date_modified: '2021-06-01T00:00:00.000Z',
            },
          ],
          tagRelations: {
            g1: ['Action'],
            g2: ['Banned'],
          },
        },
      };
    });

    const date = await syncGames(source(), '/data-packs', ['Banned']);

    expect(mockDb.updateApplyGames).toHaveBeenCalledTimes(1);
    const [applied] = mockDb.updateApplyGames.mock.calls[0];
    expect(applied.games.map((g: any) => g.id)).toEqual(['g1']);
    expect(date).toEqual(new Date('2021-06-01T00:00:00.000Z'));
  });

  it('syncs game redirects', async () => {
    mockAxios.get.mockResolvedValue({
      data: [{ source_id: 'source', id: 'dest' }],
    });

    await syncRedirects(source());

    expect(mockAxios.get).toHaveBeenCalledWith('http://metadata/api/game-redirects');
    expect(mockDb.updateApplyRedirects).toHaveBeenCalledWith([{ sourceId: 'source', destId: 'dest' }]);
  });

  describe('getMetaUpdateInfo', () => {
    it('adds a two second buffer for approximate updates', async () => {
      mockAxios.get.mockResolvedValue({ data: { total: 12 } });

      const total = await getMetaUpdateInfo(source());

      expect(total).toBe(12);
      expect(mockAxios.get).toHaveBeenCalledWith(
        'http://metadata/api/games/updates?after=2001-01-01T00:00:02.000Z',
      );
    });

    it('does not add the buffer for accurate updates', async () => {
      mockAxios.get.mockResolvedValue({ data: { total: 12 } });

      await getMetaUpdateInfo(source(), true);

      expect(mockAxios.get).toHaveBeenCalledWith(
        'http://metadata/api/games/updates?after=2001-01-01T00:00:00.000Z',
      );
    });

    it('uses the epoch for from-scratch counts', async () => {
      mockAxios.get.mockResolvedValue({ data: { total: 12 } });

      await getMetaUpdateInfo(source(), false, true);

      expect(mockAxios.get).toHaveBeenCalledWith(
        'http://metadata/api/games/updates?after=1970-01-01',
      );
    });

    it('returns -1 when the count request fails', async () => {
      mockAxios.get.mockRejectedValue(new Error('offline'));

      await expect(getMetaUpdateInfo(source())).resolves.toBe(-1);
    });
  });
});
