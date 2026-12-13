import { describe, expect, it } from 'vitest';
import {
  getDefaultAdvancedFilter,
  getDefaultGameFilter,
  getDefaultGameSearch,
  isAdvFilterEmpty,
  parseAdvancedFilter,
} from './util';

describe('search util', () => {
  describe('defaults', () => {
    it('creates an empty game filter', () => {
      const filter = getDefaultGameFilter();

      expect(filter.matchAny).toBe(false);
      expect(filter.subfilters).toEqual([]);
      expect(filter.whitelist).toEqual({});
      expect(filter.blacklist).toEqual({});
      expect(filter.exactWhitelist).toEqual({});
      expect(filter.exactBlacklist).toEqual({});
      expect(filter.boolComp).toEqual({});
    });

    it('creates a game search with relations and order defaults', () => {
      const search = getDefaultGameSearch();

      expect(search.order).toEqual({ column: 0, direction: 0 });
      expect(search.loadRelations).toEqual({
        tags: false,
        platforms: false,
        gameData: false,
        addApps: false,
        extData: true,
      });
    });

    it('creates an advanced filter with an optional library whitelist', () => {
      expect(getDefaultAdvancedFilter().library).toEqual({});
      expect(getDefaultAdvancedFilter('arcade').library).toEqual({ arcade: 'whitelist' });
    });
  });

  describe('isAdvFilterEmpty', () => {
    it('returns true for the default filter', () => {
      expect(isAdvFilterEmpty(getDefaultAdvancedFilter())).toBe(true);
    });

    it('returns false when installed or legacy is set', () => {
      const installed = getDefaultAdvancedFilter();
      installed.installed = true;
      expect(isAdvFilterEmpty(installed)).toBe(false);

      const legacy = getDefaultAdvancedFilter();
      legacy.legacy = false;
      expect(isAdvFilterEmpty(legacy)).toBe(false);
    });

    it.each([
      ['library', { arcade: 'whitelist' as const }],
      ['playMode', { 'Single Player': 'whitelist' as const }],
      ['platform', { Flash: 'blacklist' as const }],
      ['tags', { Action: 'whitelist' as const }],
      ['developer', { 'Some Dev': 'whitelist' as const }],
      ['publisher', { 'Some Pub': 'whitelist' as const }],
      ['series', { 'Some Series': 'whitelist' as const }],
      ['ruffleSupport', { standalone: 'whitelist' as const }],
    ])('returns false when %s has a value', (key, value) => {
      const filter = getDefaultAdvancedFilter();
      (filter as any)[key] = value;

      expect(isAdvFilterEmpty(filter)).toBe(false);
    });

    it('returns false when only ext toggles are set', () => {
      const filter = getDefaultAdvancedFilter();
      filter.ext.toggles['my-extension'] = {
        genre: { Action: 'whitelist' },
      };

      expect(isAdvFilterEmpty(filter)).toBe(false);
    });
  });

  describe('parseAdvancedFilter', () => {
    it('adds whitelisted tags as an any-match subfilter by default', () => {
      const filter = getDefaultAdvancedFilter();
      filter.tags = { Action: 'whitelist', Puzzle: 'whitelist' };

      const parsed = parseAdvancedFilter(filter);

      expect(parsed.subfilters).toContainEqual({
        ...getDefaultGameFilter(),
        matchAny: true,
        exactWhitelist: { tags: ['Action', 'Puzzle'] },
      });
    });

    it('uses an all-match subfilter when the and-toggle is enabled', () => {
      const filter = getDefaultAdvancedFilter();
      filter.tags = { Action: 'whitelist', Puzzle: 'whitelist' };
      filter.andToggles.tags = true;

      const parsed = parseAdvancedFilter(filter);

      expect(parsed.subfilters).toContainEqual({
        ...getDefaultGameFilter(),
        matchAny: false,
        exactWhitelist: { tags: ['Action', 'Puzzle'] },
      });
    });

    it('adds blacklisted developers as a partial-match subfilter', () => {
      const filter = getDefaultAdvancedFilter();
      filter.developer = { 'Bad Dev': 'blacklist' };

      const parsed = parseAdvancedFilter(filter);

      expect(parsed.subfilters).toContainEqual({
        ...getDefaultGameFilter(),
        matchAny: true,
        blacklist: { developer: ['Bad Dev'] },
      });
    });

    it('treats an empty developer whitelist as an exact empty match', () => {
      const filter = getDefaultAdvancedFilter();
      filter.developer = { '': 'whitelist' };

      const parsed = parseAdvancedFilter(filter);

      expect(parsed.subfilters).toContainEqual({
        ...getDefaultGameFilter(),
        matchAny: true,
        exactWhitelist: { developer: [''] },
      });
    });

    it('treats an empty developer blacklist as an exact empty blacklist', () => {
      const filter = getDefaultAdvancedFilter();
      filter.developer = { '': 'blacklist' };

      const parsed = parseAdvancedFilter(filter);

      expect(parsed.subfilters).toContainEqual({
        ...getDefaultGameFilter(),
        matchAny: true,
        exactBlacklist: { developer: [''] },
      });
      expect(parsed.subfilters).not.toContainEqual(expect.objectContaining({
        exactWhitelist: { developer: [''] },
      }));
    });

    it('maps installed and legacy toggles', () => {
      const filter = getDefaultAdvancedFilter();
      filter.installed = true;
      filter.legacy = true;

      expect(parseAdvancedFilter(filter).boolComp.installed).toBe(true);
      expect(parseAdvancedFilter(filter).equalTo.gameData).toBe(0);

      filter.legacy = false;
      expect(parseAdvancedFilter(filter).higherThan.gameData).toBe(0);
    });

    it('adds ext whitelist and blacklist subfilters', () => {
      const filter = getDefaultAdvancedFilter();
      filter.ext.toggles['my-extension'] = {
        genre: { Action: 'whitelist', Puzzle: 'blacklist' },
      };

      const parsed = parseAdvancedFilter(filter);

      expect(parsed.subfilters).toContainEqual({
        ...getDefaultGameFilter(),
        matchAny: true,
        whitelist: { ext: { 'my-extension': { genre: ['Action'] } } },
      });
      expect(parsed.subfilters).toContainEqual({
        ...getDefaultGameFilter(),
        matchAny: true,
        blacklist: { ext: { 'my-extension': { genre: ['Puzzle'] } } },
      });
    });

    it('treats an empty ext blacklist as an exact empty blacklist', () => {
      const filter = getDefaultAdvancedFilter();
      filter.ext.toggles['my-extension'] = {
        genre: { '': 'blacklist' },
      };

      const parsed = parseAdvancedFilter(filter);

      expect(parsed.subfilters).toContainEqual({
        ...getDefaultGameFilter(),
        matchAny: true,
        exactBlacklist: { ext: { 'my-extension': { genre: [''] } } },
      });
      expect(parsed.subfilters).not.toContainEqual(expect.objectContaining({
        exactWhitelist: { ext: { 'my-extension': { genre: [''] } } },
      }));
    });

    it('honors ext and-toggles', () => {
      const filter = getDefaultAdvancedFilter();
      filter.ext.toggles['my-extension'] = {
        genre: { Action: 'whitelist' },
      };
      filter.andToggles.ext['my-extension'] = { genre: true };

      const parsed = parseAdvancedFilter(filter);

      expect(parsed.subfilters).toContainEqual({
        ...getDefaultGameFilter(),
        matchAny: false,
        whitelist: { ext: { 'my-extension': { genre: ['Action'] } } },
      });
    });
  });
});
