import { defaultPreferencesData, overwritePreferenceData } from '@shared/preferences/util';
import { ScreenshotPreviewMode } from '@shared/BrowsePageLayout';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import prefsReducer, {
  deleteStoredView,
  initialPreferencesState,
  newAppPathOverride,
  newTagFilterGroup,
  removeAppPathOverride,
  removeTagFilterGroup,
  renameStoredView,
  setExtState,
  setHomePageBoxOpen,
  setUseCustomViews,
  setUseStoredViews,
  toggleExcludedLibrary,
  toggleNativePlatform,
  updateAppPathOverride,
  updatePreferences,
  updateTagFilterGroup,
} from './slice';

function newState() {
  return prefsReducer(undefined as any, { type: '@@INIT' });
}

describe('preferences slice', () => {
  beforeEach(() => {
    vi.spyOn(window, 'alert').mockImplementation(() => {});
  });

  describe('overwritePreferenceData', () => {
    it('applies known values and ignores unknown properties', () => {
      const prefs = overwritePreferenceData(initialPreferencesState(), {
        browsePageShowExtreme: true,
        searchLimit: 10,
        currentLanguage: 'fr-FR',
        unknownProperty: 'ignored',
      } as any);

      expect(prefs.browsePageShowExtreme).toBe(true);
      expect(prefs.searchLimit).toBe(10);
      expect(prefs.currentLanguage).toBe('fr-FR');
      expect((prefs as any).unknownProperty).toBeUndefined();
    });

    it('clamps a negative screenshot preview delay to zero', () => {
      const prefs = overwritePreferenceData(initialPreferencesState(), {
        screenshotPreviewDelay: -100,
      });

      expect(prefs.screenshotPreviewDelay).toBe(0);
    });

    it('parses screenshot preview mode values', () => {
      expect(overwritePreferenceData(initialPreferencesState(), {
        screenshotPreviewMode: 2,
      }).screenshotPreviewMode).toBe(ScreenshotPreviewMode.ALWAYS);

      expect(overwritePreferenceData(initialPreferencesState(), {
        screenshotPreviewMode: 99,
      } as any).screenshotPreviewMode).toBe(ScreenshotPreviewMode.OFF);
    });

    it('defaults to not following file server symlinks', () => {
      expect(initialPreferencesState().followFileServerSymlinks).toBe(false);
      expect(overwritePreferenceData(initialPreferencesState(), {
        followFileServerSymlinks: true,
      }).followFileServerSymlinks).toBe(true);
    });

    it('migrates the old on-demand image base URL', () => {
      const prefs = overwritePreferenceData(initialPreferencesState(), {
        onDemandBaseUrl: 'https://infinity.unstable.life/Flashpoint/Data/Images/',
      });

      expect(prefs.onDemandBaseUrl).toBe('https://infinity.unstable.life/images/');
    });

    it('falls back to valid game order values', () => {
      const prefs = overwritePreferenceData(initialPreferencesState(), {
        gamesOrderBy: 'not-an-order' as any,
        gamesOrder: 'SIDEWAYS' as any,
      });

      expect(prefs.gamesOrderBy).toBe('title');
      expect(prefs.gamesOrder).toBe('ASC');
    });

    it('parses scale values and fills unspecified scales with defaults', () => {
      const prefs = overwritePreferenceData(initialPreferencesState(), {
        scaleValues: { browse: 0.9 },
      } as any);

      expect(prefs.scaleValues).toEqual({
        browse: 0.9,
        logs: 0.5,
        menuItem: 0.5,
      });
    });

    it('parses main window and single-use prompt data', () => {
      const prefs = overwritePreferenceData(initialPreferencesState(), {
        mainWindow: { x: 10, y: 20, width: 800, height: 600, maximized: true },
        singleUsePrompt: { badAntiVirus: true },
      } as any);

      expect(prefs.mainWindow).toEqual({ x: 10, y: 20, width: 800, height: 600, maximized: true });
      expect(prefs.singleUsePrompt.badAntiVirus).toBe(true);
    });

    it('parses app path overrides and game sources', () => {
      const prefs = overwritePreferenceData(initialPreferencesState(), {
        appPathOverrides: [{ path: 'a', override: 'b', enabled: true }],
        gameDataSources: [{ type: 'raw', name: 'Source', arguments: ['one', 'two'] }],
        gameMetadataSources: [{ id: 'flashpoint-archive', name: 'FP', baseUrl: 'http://example' }],
      } as any);

      expect(prefs.appPathOverrides).toEqual([{ path: 'a', override: 'b', enabled: true }]);
      expect(prefs.gameDataSources[0].arguments).toBe('one two');
      // The default archive source gets a default FPFSS URL.
      expect(prefs.gameMetadataSources[0].fpfssUrl).toBe('https://fpfss.unstable.life');
    });
  });

  describe('updatePreferences', () => {
    it('merges updates into the preferences state', () => {
      const state = prefsReducer(newState(), updatePreferences({
        hideExtremeScreenshots: true,
        searchLimit: 25,
      }));

      expect(state.hideExtremeScreenshots).toBe(true);
      expect(state.searchLimit).toBe(25);
      expect(state.browsePageGameScale).toBe(defaultPreferencesData.browsePageGameScale);
    });
  });

  describe('home page boxes and views', () => {
    it('toggles a home page box', () => {
      let state = prefsReducer(newState(), setHomePageBoxOpen({ box: 'homePage_notes', open: false }));
      expect(state.minimizedHomePageBoxes).toContain('homePage_notes');

      state = prefsReducer(state, setHomePageBoxOpen({ box: 'homePage_notes', open: true }));
      expect(state.minimizedHomePageBoxes).not.toContain('homePage_notes');
    });

    it('clears stored views when they are disabled', () => {
      let state = prefsReducer(newState(), updatePreferences({
        storedViews: [{ view: 'v', text: '' } as any],
      }));
      state = prefsReducer(state, setUseStoredViews(false));

      expect(state.storedViews).toEqual([]);
    });

    it('adds a default custom view and resets the opening page when enabled', () => {
      const state = prefsReducer(newState(), setUseCustomViews(true));

      expect(state.customViews).toContain('Browse');
      expect(state.defaultOpeningPage).toBe('/');
    });
  });

  describe('app path overrides and tag filter groups', () => {
    it('adds, updates and removes app path overrides', () => {
      let state = prefsReducer(newState(), newAppPathOverride());
      expect(state.appPathOverrides).toEqual([{ path: '', override: '', enabled: true }]);

      state = prefsReducer(state, updateAppPathOverride({
        index: 0,
        data: { path: 'a', override: 'b' },
      }));
      expect(state.appPathOverrides[0]).toMatchObject({ path: 'a', override: 'b' });

      state = prefsReducer(state, removeAppPathOverride(0));
      expect(state.appPathOverrides).toEqual([]);
    });

    it('ignores out-of-range app path override updates', () => {
      const state = prefsReducer(newState(), updateAppPathOverride({
        index: 3,
        data: { path: 'a' },
      }));
      expect(state.appPathOverrides).toEqual([]);

      expect(prefsReducer(state, removeAppPathOverride(3)).appPathOverrides).toEqual([]);
    });

    it('adds, updates and removes tag filter groups', () => {
      let state = prefsReducer(newState(), newTagFilterGroup(undefined));
      expect(state.tagFilters[0].name).toBe('New Group');

      state = prefsReducer(state, updateTagFilterGroup({
        index: 0,
        data: { name: 'Renamed' },
      }));
      expect(state.tagFilters[0].name).toBe('Renamed');

      state = prefsReducer(state, removeTagFilterGroup(0));
      expect(state.tagFilters).toEqual([]);
    });

    it('ignores out-of-range tag filter group updates', () => {
      const state = prefsReducer(newState(), updateTagFilterGroup({
        index: 0,
        data: { name: 'Nope' },
      }));
      expect(state.tagFilters).toEqual([]);

      expect(prefsReducer(state, removeTagFilterGroup(0)).tagFilters).toEqual([]);
    });
  });

  describe('native platform and excluded library toggles', () => {
    it('removes a platform that is already selected', () => {
      let state = prefsReducer(newState(), updatePreferences({ nativePlatforms: ['Flash'] }));
      state = prefsReducer(state, toggleNativePlatform('Flash'));

      expect(state.nativePlatforms).toEqual([]);
    });

    it('adds a new native platform', () => {
      let state = prefsReducer(newState(), updatePreferences({ nativePlatforms: ['Flash'] }));
      state = prefsReducer(state, toggleNativePlatform('Java'));

      expect(state.nativePlatforms).toEqual(['Flash', 'Java']);
    });

    it('removes a native platform at index 1', () => {
      let state = prefsReducer(newState(), updatePreferences({ nativePlatforms: ['Flash', 'Java'] }));
      state = prefsReducer(state, toggleNativePlatform('Java'));

      expect(state.nativePlatforms).toEqual(['Flash']);
    });

    it('adds an excluded library', () => {
      const state = prefsReducer(newState(), toggleExcludedLibrary('arcade'));

      expect(state.excludedRandomLibraries).toEqual(['arcade']);
    });

    it('removes an excluded library at index 1', () => {
      let state = prefsReducer(newState(), updatePreferences({
        excludedRandomLibraries: ['arcade', 'themed'],
      }));
      state = prefsReducer(state, toggleExcludedLibrary('themed'));

      expect(state.excludedRandomLibraries).toEqual(['arcade']);
    });
  });

  describe('stored views', () => {
    it('renames a stored view', () => {
      let state = prefsReducer(newState(), updatePreferences({
        storedViews: [{ view: 'one', text: '' }, { view: 'two', text: '' }] as any,
      }));
      state = prefsReducer(state, renameStoredView({ old: 'two', new: 'renamed' }));

      expect(state.storedViews.map(v => v.view)).toEqual(['one', 'renamed']);
    });

    it('renames the first stored view', () => {
      let state = prefsReducer(newState(), updatePreferences({
        storedViews: [{ view: 'one', text: '' }, { view: 'two', text: '' }] as any,
      }));
      state = prefsReducer(state, renameStoredView({ old: 'one', new: 'renamed' }));

      expect(state.storedViews.map(v => v.view)).toEqual(['renamed', 'two']);
    });

    it('does not rename onto an existing view', () => {
      let state = prefsReducer(newState(), updatePreferences({
        storedViews: [{ view: 'one', text: '' }, { view: 'two', text: '' }] as any,
      }));
      state = prefsReducer(state, renameStoredView({ old: 'one', new: 'two' }));

      expect(state.storedViews.map(v => v.view)).toEqual(['one', 'two']);
      expect(window.alert).toHaveBeenCalled();
    });

    it('deletes a stored view', () => {
      let state = prefsReducer(newState(), updatePreferences({
        storedViews: [{ view: 'one', text: '' }, { view: 'two', text: '' }] as any,
      }));
      state = prefsReducer(state, deleteStoredView('one'));

      expect(state.storedViews.map(v => v.view)).toEqual(['two']);
    });
  });

  describe('extension state', () => {
    it('disables an extension', () => {
      const state = prefsReducer(newState(), setExtState({ extId: 'ext', enabled: false }));
      expect(state.disabledExtensions).toEqual(['ext']);
    });

    it('enables an extension', () => {
      let state = prefsReducer(newState(), updatePreferences({ disabledExtensions: ['ext'] }));
      state = prefsReducer(state, setExtState({ extId: 'ext', enabled: true }));

      expect(state.disabledExtensions).toEqual([]);
    });

    it('enabling one extension preserves the other disabled extensions', () => {
      let state = prefsReducer(newState(), updatePreferences({ disabledExtensions: ['ext-a', 'ext-b'] }));
      state = prefsReducer(state, setExtState({ extId: 'ext-a', enabled: true }));

      expect(state.disabledExtensions).toEqual(['ext-b']);
    });
  });
});
