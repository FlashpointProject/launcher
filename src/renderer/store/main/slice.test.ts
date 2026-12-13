import { BackIn, BackInit } from '@shared/back/types';
import { Game, IService, Playlist } from 'flashpoint-launcher';
import { EventEmitter } from 'events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import mainReducer, {
  addCustomRoute,
  addGameSidebarComponent,
  addLoaded,
  addNewExtension,
  addRandomGames,
  cancelDialog,
  changeService,
  createDialog,
  markGameBusy,
  removeCustomRoute,
  removeExtension,
  removeGameSidebarComponent,
  removePlaylistGame,
  removeService,
  resolveDialog,
  setDisplaySettingsFromCallback,
  setExtConfigValue,
  setExtOrderablesFromCallback,
  setMainState,
  setUpdateInfo,
  shiftRandomGames,
  unmarkGameBusy,
  updateDialog,
  updateDialogField,
  updateMetadataSource,
  updatePlaylist,
  updateSystemThemeCss,
  updateThemeCss,
} from './slice';

function newState() {
  return mainReducer(undefined as any, { type: '@@INIT' });
}

function dialog(id = 'dialog-1') {
  return {
    id,
    message: 'Dialog',
    buttons: ['OK'],
    cancelId: 2,
    fields: [{ name: 'field-1', value: 'old' }],
  } as any;
}

describe('main slice', () => {
  beforeEach(() => {
    vi.stubGlobal('log', {
      trace: vi.fn(),
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    });
    window.Shared.dialogResEvent = new EventEmitter();
    window.Shared.back = {
      send: vi.fn(),
      request: vi.fn(),
    } as any;
  });

  afterEach(() => {
    delete (window as any).electronAPI;
    window.Shared.dialogResEvent = undefined as any;
    window.Shared.back = null as any;
    vi.unstubAllGlobals();
  });

  describe('initial state and loaded flags', () => {
    it('starts with loading flags unset', () => {
      const state = newState();

      expect(state.loadedAll).toBe(false);
      expect(state.loaded[BackInit.DATABASE]).toBe(false);
      expect(state.socketOpen).toBe(true);
    });

    it('marks all loaded once every init stage is done', () => {
      const state = mainReducer(newState(), addLoaded([
        BackInit.DATABASE_READY,
        BackInit.SERVICES,
        BackInit.DATABASE,
        BackInit.PLAYLISTS,
        BackInit.EXEC_MAPPINGS,
        BackInit.EXTENSIONS,
      ]));

      expect(state.loadedAll).toBe(true);
    });

    it('stays unloaded while any init stage is missing', () => {
      const state = mainReducer(newState(), addLoaded([
        BackInit.DATABASE_READY,
        BackInit.SERVICES,
      ]));

      expect(state.loadedAll).toBe(false);
    });

    it('signals protocol readiness in electron once everything is loaded', () => {
      const protocolReady = vi.fn();
      (window as any).electronAPI = { protocolReady };
      vi.mocked(window.Shared.back.request).mockResolvedValue(0);

      mainReducer(newState(), addLoaded([
        BackInit.DATABASE_READY,
        BackInit.SERVICES,
        BackInit.DATABASE,
        BackInit.PLAYLISTS,
        BackInit.EXEC_MAPPINGS,
        BackInit.EXTENSIONS,
      ]));

      expect(protocolReady).toHaveBeenCalled();
    });
  });

  describe('random games', () => {
    function randomGame(id: string) {
      return { id, title: id } as Game;
    }

    it('marks a shift when there are not enough random games to rotate', () => {
      const state = mainReducer(newState(), shiftRandomGames());

      expect(state.shiftRandomGames).toBe(true);
    });

    it('drops the first row when there are enough random games', () => {
      const games = Array.from({ length: 12 }, (_, i) => randomGame('g' + i));
      let state = mainReducer(newState(), setMainState({ randomGames: games }));
      state = mainReducer(state, shiftRandomGames());

      expect(state.randomGames).toHaveLength(6);
      expect(state.randomGames[0].id).toBe('g6');
    });

    it('appends new random games and clears request flags', () => {
      const existing = Array.from({ length: 12 }, (_, i) => randomGame('g' + i));
      const incoming = [randomGame('new-1'), randomGame('new-2')];
      let state = mainReducer(newState(), setMainState({
        randomGames: existing,
        shiftRandomGames: true,
        requestingRandomGames: true,
      }));
      state = mainReducer(state, addRandomGames(incoming));

      expect(state.randomGames.map(g => g.id)).toEqual([
        'g6', 'g7', 'g8', 'g9', 'g10', 'g11', 'new-1', 'new-2',
      ]);
      expect(state.requestingRandomGames).toBe(false);
      expect(state.shiftRandomGames).toBe(false);
      expect(state.gamesDoneLoading).toBe(true);
    });
  });

  describe('busy games', () => {
    it('marks and unmarks a game without duplicating it', () => {
      let state = mainReducer(newState(), markGameBusy('game-1'));
      state = mainReducer(state, markGameBusy('game-1'));
      expect(state.busyGames).toEqual(['game-1']);

      state = mainReducer(state, unmarkGameBusy('game-1'));
      expect(state.busyGames).toEqual([]);
    });

    it('ignores unmarking a game that is not busy', () => {
      const state = mainReducer(newState(), unmarkGameBusy('missing'));
      expect(state.busyGames).toEqual([]);
    });
  });

  describe('dialogs', () => {
    it('creates, updates and resolves a dialog', () => {
      let state = mainReducer(newState(), createDialog(dialog()));
      expect(state.openDialogs).toHaveLength(1);

      state = mainReducer(state, updateDialog({ id: 'dialog-1', message: 'Updated' }));
      expect(state.openDialogs[0].message).toBe('Updated');

      state = mainReducer(state, updateDialogField({
        id: 'dialog-1',
        field: { name: 'field-1', value: 'new' },
      }));
      expect(state.openDialogs[0].fields?.[0].value).toBe('new');

      state = mainReducer(state, resolveDialog({ id: 'dialog-1', button: 0 }));
      expect(state.openDialogs).toHaveLength(0);
      expect(state.lastResolvedDialog?.id).toBe('dialog-1');
    });

    it('ignores updates for unknown dialogs and fields', () => {
      let state = mainReducer(newState(), createDialog(dialog()));
      state = mainReducer(state, updateDialog({ id: 'missing', message: 'Nope' }));
      state = mainReducer(state, updateDialogField({
        id: 'missing',
        field: { name: 'field-1', value: 'new' },
      }));
      state = mainReducer(state, updateDialogField({
        id: 'dialog-1',
        field: { name: 'missing-field', value: 'new' },
      }));

      expect(state.openDialogs[0].message).toBe('Dialog');
      expect(state.openDialogs[0].fields?.[0].value).toBe('old');
    });

    it('sends a cancel response and removes the dialog', () => {
      vi.useFakeTimers();
      const state = mainReducer(
        mainReducer(newState(), createDialog(dialog())),
        cancelDialog('dialog-1'),
      );

      expect(state.openDialogs).toHaveLength(0);
      const sendCall = vi.mocked(window.Shared.back.send).mock.calls.find(
        ([type]) => type === BackIn.DIALOG_RESPONSE,
      );
      expect(sendCall?.[2]).toBe(2);
      vi.useRealTimers();
    });

    it('emits the dialog response after cancellation', () => {
      vi.useFakeTimers();
      const emit = vi.spyOn(window.Shared.dialogResEvent, 'emit');
      mainReducer(
        mainReducer(newState(), createDialog(dialog())),
        cancelDialog('dialog-1'),
      );

      vi.runAllTimers();

      expect(emit.mock.calls[0][0]).toBe('dialog-1');
      expect(emit.mock.calls[0][2]).toBe(2);
      vi.useRealTimers();
    });
  });

  describe('playlists', () => {
    it('removes a game from a playlist', () => {
      const playlist = {
        id: 'playlist-1',
        games: [{ gameId: 'a' }, { gameId: 'b' }],
      } as Playlist;
      let state = mainReducer(newState(), setMainState({ playlists: [playlist] }));
      state = mainReducer(state, removePlaylistGame({
        viewId: 'view-1',
        playlistId: 'playlist-1',
        gameId: 'a',
      }));

      expect(state.playlists[0].games.map(g => g.gameId)).toEqual(['b']);
    });

    it('updates an existing playlist without reordering', () => {
      const first = { id: 'p1', title: 'First', games: [] } as any;
      const second = { id: 'p2', title: 'Second', games: [] } as any;
      let state = mainReducer(newState(), setMainState({ playlists: [first, second] }));
      state = mainReducer(state, updatePlaylist({ ...second, title: 'Updated' } as any));

      expect(state.playlists.map(p => p.title)).toEqual(['First', 'Updated']);
    });
  });

  describe('services', () => {
    it('inserts a new service filled from defaults', () => {
      const state = mainReducer(newState(), changeService({ id: 'service-1', name: 'Service' } as IService));

      expect(state.services).toHaveLength(1);
      expect(state.services[0]).toMatchObject({
        id: 'service-1',
        name: 'Service',
        pid: -1,
        info: {
          path: '',
          filename: '',
          arguments: [],
          kill: false,
        },
      });
    });

    it('deep merges changes into an existing service', () => {
      let state = mainReducer(newState(), changeService({
        id: 'service-1',
        name: 'Service',
        state: 1,
        info: { path: 'a', filename: 'f', arguments: ['--x'], kill: false },
      } as IService));
      state = mainReducer(state, changeService({ id: 'service-1', state: 2 } as IService));

      expect(state.services[0].state).toBe(2);
      expect(state.services[0].name).toBe('Service');
      expect(state.services[0].info).toMatchObject({ path: 'a', filename: 'f' });
    });

    it('preserves service argument changes', () => {
      let state = mainReducer(newState(), changeService({
        id: 'service-1',
        name: 'Service',
        info: { path: 'a', filename: 'f', arguments: [], kill: false },
      } as unknown as IService));
      state = mainReducer(state, changeService({
        id: 'service-1',
        info: { arguments: ['--x'] },
      } as unknown as IService));

      expect(state.services[0].info.arguments).toEqual(['--x']);
    });

    it('removes a service', () => {
      let state = mainReducer(newState(), changeService({ id: 'service-1' } as IService));
      state = mainReducer(state, removeService('service-1'));

      expect(state.services).toEqual([]);
    });
  });

  describe('display settings', () => {
    it('adds and removes custom routes', () => {
      const routeA = { path: '/a', component: 'A' } as any;
      const routeB = { path: '/b', component: 'B' } as any;
      let state = mainReducer(newState(), addCustomRoute(routeA));
      state = mainReducer(state, addCustomRoute(routeA));
      state = mainReducer(state, addCustomRoute(routeB));

      expect(state.displaySettings.customRoutes.map(r => r.path)).toEqual(['/a', '/b']);

      state = mainReducer(state, removeCustomRoute(routeB));
      expect(state.displaySettings.customRoutes.map(r => r.path)).toEqual(['/a']);
    });

    it('removes only the matching custom route', () => {
      const routes = [
        { path: '/a', component: 'A' },
        { path: '/b', component: 'B' },
        { path: '/c', component: 'C' },
      ] as any[];
      let state = mainReducer(newState(), setMainState({
        displaySettings: { ...newState().displaySettings, customRoutes: routes },
      }));
      state = mainReducer(state, removeCustomRoute(routes[1]));

      expect(state.displaySettings.customRoutes.map(r => r.path)).toEqual(['/a', '/c']);
    });

    it('adds and removes game sidebar components without duplicates', () => {
      let state = mainReducer(newState(), addGameSidebarComponent({ section: 'middle', name: 'component' }));
      state = mainReducer(state, addGameSidebarComponent({ section: 'middle', name: 'component' }));
      expect(state.displaySettings.gameSidebar.middle.filter(c => c === 'component')).toHaveLength(1);

      state = mainReducer(state, removeGameSidebarComponent({ section: 'middle', name: 'component' }));
      expect(state.displaySettings.gameSidebar.middle).not.toContain('component');
    });

    it('applies display settings from an extension callback', () => {
      const state = mainReducer(newState(), setDisplaySettingsFromCallback(prev => ({
        ...prev,
        gameList: { ...prev.gameList, columns: [] },
      })));

      expect(state.displaySettings.gameList.columns).toEqual([]);
    });

    it('applies ext orderables from an extension callback', () => {
      const state = mainReducer(newState(), setExtOrderablesFromCallback(() => ([
        { extId: 'ext', key: 'key', title: 'Title' },
      ] as any)));

      expect(state.extOrderables).toHaveLength(1);
    });
  });

  describe('metadata updates', () => {
    it('stores and resets per-source update info', () => {
      let state = mainReducer(newState(), setUpdateInfo({ id: 'source-1', total: 10 }));
      expect(state.metadataUpdate['source-1']).toEqual({ total: 10 });

      state = mainReducer(state, updateMetadataSource({ id: 'source-1' } as any));
      expect(state.metadataUpdate['source-1']).toEqual({ total: 0 });
    });
  });

  describe('extensions', () => {
    it('adds a new extension and replaces an existing one', () => {
      let state = mainReducer(newState(), addNewExtension({ id: 'ext', name: 'Ext' } as any));
      expect(state.extensions).toHaveLength(1);

      state = mainReducer(state, addNewExtension({ id: 'ext', name: 'Updated' } as any));
      expect(state.extensions).toHaveLength(1);
      expect(state.extensions[0].name).toBe('Updated');
    });

    it('removes an extension', () => {
      let state = mainReducer(newState(), setMainState({
        extensions: [
          { id: 'ext-a', name: 'A' },
          { id: 'ext-b', name: 'B' },
        ] as any,
      }));
      state = mainReducer(state, removeExtension('ext-b'));

      expect(state.extensions.map(e => e.id)).toEqual(['ext-a']);
    });

    it('removes only the matching extension', () => {
      let state = mainReducer(newState(), setMainState({
        extensions: [
          { id: 'ext-a', name: 'A' },
          { id: 'ext-b', name: 'B' },
          { id: 'ext-c', name: 'C' },
        ] as any,
      }));
      state = mainReducer(state, removeExtension('ext-b'));

      expect(state.extensions.map(e => e.id)).toEqual(['ext-a', 'ext-c']);
    });
  });

  describe('theme and extension config', () => {
    it('bumps theme versions', () => {
      const initial = newState();
      const state = mainReducer(mainReducer(initial, updateThemeCss()), updateSystemThemeCss());

      expect(state.themeVersion).not.toBe(initial.themeVersion);
      expect(state.systemThemeVersion).not.toBeNull();
      expect(state.systemThemeVersion).not.toBe(initial.systemThemeVersion);
    });

    it('stores extension config values', () => {
      const state = mainReducer(newState(), setExtConfigValue({ key: 'ext.key', value: 123 } as any));
      expect(state.extConfig['ext.key']).toBe(123);
    });
  });
});
