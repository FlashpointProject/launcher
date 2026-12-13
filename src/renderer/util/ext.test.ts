import { getDefaultAdvancedFilter } from '@shared/search/util';
import { describe, expect, it, vi } from 'vitest';
import {
  onBlacklistFactory,
  onClearFactory,
  onSetAndToggleFactory,
  onWhitelistFactory,
} from './ext';

function runWhitelist(filter = getDefaultAdvancedFilter(), value = 'Action') {
  const setFilter = vi.fn();
  onWhitelistFactory('my-extension', 'genre', filter, setFilter)(value);
  return setFilter.mock.calls[0][0];
}

function runBlacklist(filter = getDefaultAdvancedFilter(), value = 'Action') {
  const setFilter = vi.fn();
  onBlacklistFactory('my-extension', 'genre', filter, setFilter)(value);
  return setFilter.mock.calls[0][0];
}

describe('extension advanced filter helpers', () => {
  describe('onWhitelistFactory', () => {
    it('adds a whitelist value', () => {
      expect(runWhitelist().ext.toggles['my-extension'].genre).toEqual({ Action: 'whitelist' });
    });

    it('removes a value that is already whitelisted', () => {
      const filter = getDefaultAdvancedFilter();
      filter.ext.toggles['my-extension'] = { genre: { Action: 'whitelist' } };

      expect(runWhitelist(filter).ext.toggles['my-extension'].genre).toEqual({});
    });

    it('converts a blacklisted value to whitelisted', () => {
      const filter = getDefaultAdvancedFilter();
      filter.ext.toggles['my-extension'] = { genre: { Action: 'blacklist' } };

      expect(runWhitelist(filter).ext.toggles['my-extension'].genre).toEqual({ Action: 'whitelist' });
    });

    it('does not mutate the input filter', () => {
      const filter = getDefaultAdvancedFilter();
      const original = structuredClone(filter);

      runWhitelist(filter);

      expect(filter).toEqual(original);
    });
  });

  describe('onBlacklistFactory', () => {
    it('adds a blacklist value', () => {
      expect(runBlacklist().ext.toggles['my-extension'].genre).toEqual({ Action: 'blacklist' });
    });

    it('removes a value that is already blacklisted', () => {
      const filter = getDefaultAdvancedFilter();
      filter.ext.toggles['my-extension'] = { genre: { Action: 'blacklist' } };

      expect(runBlacklist(filter).ext.toggles['my-extension'].genre).toEqual({});
    });

    it('converts a whitelisted value to blacklisted', () => {
      const filter = getDefaultAdvancedFilter();
      filter.ext.toggles['my-extension'] = { genre: { Action: 'whitelist' } };

      expect(runBlacklist(filter).ext.toggles['my-extension'].genre).toEqual({ Action: 'blacklist' });
    });
  });

  describe('onClearFactory', () => {
    it('clears all values for an ext key while keeping other keys', () => {
      const filter = getDefaultAdvancedFilter();
      filter.ext.toggles['my-extension'] = {
        genre: { Action: 'whitelist' },
        platform: { Flash: 'blacklist' },
      };
      const setFilter = vi.fn();

      onClearFactory('my-extension', 'genre', filter, setFilter)();

      const updated = setFilter.mock.calls[0][0];
      expect(updated.ext.toggles['my-extension'].genre).toEqual({});
      expect(updated.ext.toggles['my-extension'].platform).toEqual({ Flash: 'blacklist' });
    });
  });

  describe('onSetAndToggleFactory', () => {
    it('sets and clears an ext and-toggle', () => {
      const filter = getDefaultAdvancedFilter();
      const setFilter = vi.fn();

      onSetAndToggleFactory('my-extension', 'genre', filter, setFilter)(true);
      expect(setFilter.mock.calls[0][0].andToggles.ext['my-extension'].genre).toBe(true);

      onSetAndToggleFactory('my-extension', 'genre', filter, setFilter)(false);
      expect(setFilter.mock.calls[1][0].andToggles.ext['my-extension'].genre).toBe(false);
    });

    it('keeps existing ext values and toggles', () => {
      const filter = getDefaultAdvancedFilter();
      filter.ext.toggles['my-extension'] = { genre: { Action: 'whitelist' } };
      filter.andToggles.ext['other-extension'] = { platform: true };
      const setFilter = vi.fn();

      onSetAndToggleFactory('my-extension', 'genre', filter, setFilter)(true);

      const updated = setFilter.mock.calls[0][0];
      expect(updated.ext).toEqual(filter.ext);
      expect(updated.andToggles.ext['other-extension']).toEqual({ platform: true });
    });
  });
});
