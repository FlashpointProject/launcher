import searchReducer, {
  addData,
  createViews,
  deleteView,
  duplicateView,
  forceSearch,
  GENERAL_VIEW_ID,
  renameView,
  RequestState,
  requestRange,
  resetDropdownData,
  selectGame,
  selectPlaylist,
  setDropdownData,
  setEditing,
  setFilter,
  setSearchId,
  updateEditGame,
  updateGame,
} from './slice';
import { VIEW_PAGE_SIZE } from '@shared/constants';
import { BackIn } from '@shared/back/types';
import { getDefaultGameSearch } from '@shared/search/util';
import { Game, Playlist } from 'flashpoint-launcher';
import { RootState } from '../store';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const TEST_VIEW = 'test-view';

function newState() {
  return searchReducer(undefined as any, { type: '@@INIT' });
}

function withView() {
  return searchReducer(newState(), createViews({
    views: [TEST_VIEW],
    areLibraries: false,
    loadViewsText: false,
    playlists: [],
  }));
}

function game(id: string): Game {
  return { id, title: id } as Game;
}

function playlist(): Playlist {
  return {
    id: 'playlist-1',
    title: 'Playlist',
    description: '',
    author: '',
    library: 'arcade',
    icon: '',
    extreme: false,
    filePath: '',
    games: [
      { gameId: 'a', notes: '' },
      { gameId: 'b', notes: '' },
      { gameId: 'c', notes: '' },
    ],
  } as Playlist;
}

function contentIds(state: ReturnType<typeof newState>) {
  return Object.keys(state.views[TEST_VIEW].data.content)
  .sort((a, b) => Number(a) - Number(b))
  .map(key => state.views[TEST_VIEW].data.content[Number(key)].id);
}

describe('search slice', () => {
  beforeEach(() => {
    window.Shared.back = { send: vi.fn() } as any;
  });

  describe('createViews', () => {
    it('keeps the general view and adds custom views', () => {
      const state = withView();

      expect(state.views[GENERAL_VIEW_ID]).toBeDefined();
      expect(state.views[TEST_VIEW]).toMatchObject({
        id: TEST_VIEW,
        loaded: false,
        expanded: true,
        orderBy: 'title',
        orderReverse: 'ASC',
        text: '',
        isCustom: true,
      });
    });

    it('clears custom views but keeps FPFSS views', () => {
      let state = withView();
      state = searchReducer(state, {
        type: 'search/addFpfssView',
        payload: {
          ...state.views[TEST_VIEW],
          id: '!fpfss-game-1',
        },
      });

      state = searchReducer(state, createViews({ views: ['new-view'], areLibraries: true, loadViewsText: false, playlists: [] }));

      expect(state.views[TEST_VIEW]).toBeUndefined();
      expect(state.views['!fpfss-game-1']).toBeDefined();
      expect(state.views['new-view']).toBeDefined();
      expect(state.views['new-view'].isCustom).toBe(false);
    });

    it('restores stored view settings and optionally the text', () => {
      const state = searchReducer(newState(), createViews({
        views: [TEST_VIEW],
        areLibraries: false,
        loadViewsText: true,
        playlists: [playlist()],
        storedViews: [{
          view: TEST_VIEW,
          text: 'restored text',
          orderBy: 'developer',
          orderReverse: 'DESC',
          expanded: false,
          advancedFilter: { ...newState().views[GENERAL_VIEW_ID].advancedFilter, installed: true },
          extOrder: { extId: '', key: '', default: '' },
          selectedPlaylistId: 'playlist-1',
        }] as any,
      }));

      const view = state.views[TEST_VIEW];
      expect(view.text).toBe('restored text');
      expect(view.orderBy).toBe('developer');
      expect(view.orderReverse).toBe('DESC');
      expect(view.expanded).toBe(false);
      expect(view.advancedFilter.installed).toBe(true);
      expect(view.selectedPlaylist?.id).toBe('playlist-1');
    });

    it('does not restore stored text when loadViewsText is false', () => {
      const state = searchReducer(newState(), createViews({
        views: [TEST_VIEW],
        areLibraries: false,
        loadViewsText: false,
        storedViews: [{ view: TEST_VIEW, text: 'restored text' }] as any,
        playlists: [],
      }));

      expect(state.views[TEST_VIEW].text).toBe('');
    });
  });

  it('does not apply the library-tab filter to a playlist on initial search', async () => {
    let state = searchReducer(newState(), createViews({
      views: ['arcade'],
      areLibraries: true,
      loadViewsText: false,
      playlists: [playlist()],
    }));
    state = searchReducer(state, selectPlaylist({
      view: 'arcade',
      playlist: playlist(),
    }));

    const filter = {
      ...getDefaultGameSearch(),
      viewId: 'arcade',
      searchId: 1,
      page: 0,
    };
    const request = vi.fn().mockResolvedValue(filter);
    window.Shared.back = { request, send: vi.fn() } as any;

    await forceSearch({ view: 'arcade', useCustomViews: false })(
      vi.fn(),
      () => ({ search: state, main: { extOrderables: [] } } as RootState),
      undefined
    );

    const parseCall = request.mock.calls.find(([type]) => type === BackIn.PARSE_QUERY_DATA);
    expect(parseCall).toBeDefined();
    expect((parseCall?.[1] as any).advancedFilter.library).toEqual({});
    expect((parseCall?.[1] as any).playlist).toEqual(playlist());
  });

  describe('addData', () => {
    it('discards results from an older search', () => {
      let state = withView();
      state = searchReducer(state, addData({
        view: TEST_VIEW,
        data: { searchId: 2, page: 0, games: [game('new')] },
      }));

      const afterStale = searchReducer(state, addData({
        view: TEST_VIEW,
        data: { searchId: 1, page: 0, games: [game('old')] },
      }));

      expect(afterStale.views[TEST_VIEW].data.content[0].id).toBe('new');
    });

    it('replaces existing results when the search id increases', () => {
      let state = withView();
      state = searchReducer(state, addData({
        view: TEST_VIEW,
        data: { searchId: 1, page: 0, games: [game('first')] },
      }));
      state = searchReducer(state, addData({
        view: TEST_VIEW,
        data: { searchId: 2, page: 0, games: [game('second')] },
      }));

      expect(state.views[TEST_VIEW].data.content).toEqual({ 0: game('second') });
      expect(state.views[TEST_VIEW].data.searchId).toBe(2);
    });

    it('places page results using VIEW_PAGE_SIZE offsets', () => {
      let state = withView();
      state = searchReducer(state, addData({
        view: TEST_VIEW,
        data: { searchId: 1, page: 0, games: [game('page0')] },
      }));
      state = searchReducer(state, addData({
        view: TEST_VIEW,
        data: { searchId: 1, page: 1, games: [game('page1')] },
      }));

      expect(state.views[TEST_VIEW].data.content[0].id).toBe('page0');
      expect(state.views[TEST_VIEW].data.content[VIEW_PAGE_SIZE].id).toBe('page1');
      expect(state.views[TEST_VIEW].data.pages[1]).toBe(RequestState.RECEIVED);
    });

    it('sets total to zero for an empty first page', () => {
      const state = searchReducer(withView(), addData({
        view: TEST_VIEW,
        data: { searchId: 1, page: 0, games: [] },
      }));

      expect(state.views[TEST_VIEW].data.total).toBe(0);
      expect(state.views[TEST_VIEW].data.metaState).toBe(RequestState.RECEIVED);
    });

    it('sets up page states from a keyset', () => {
      const state = searchReducer(withView(), addData({
        view: TEST_VIEW,
        data: { searchId: 1, keyset: ['key-1', 'key-2'] as any, total: 100 },
      }));

      expect(state.views[TEST_VIEW].data.total).toBe(100);
      expect(state.views[TEST_VIEW].data.pages).toEqual({
        0: RequestState.RECEIVED,
        1: RequestState.WAITING,
        2: RequestState.WAITING,
      });
    });
  });

  describe('requestRange', () => {
    it('requests waiting pages that have a keyset', () => {
      let state = withView();
      state = searchReducer(state, addData({
        view: TEST_VIEW,
        data: { searchId: 1, keyset: ['key-1', 'key-2'] as any },
      }));

      state = searchReducer(state, requestRange({
        view: TEST_VIEW,
        searchId: 1,
        start: 1,
        count: 2,
      }));

      expect(state.views[TEST_VIEW].data.pages[1]).toBe(RequestState.REQUESTED);
      expect(state.views[TEST_VIEW].data.pages[2]).toBe(RequestState.REQUESTED);
      expect(window.Shared.back.send).toHaveBeenCalledTimes(2);
      expect(window.Shared.back.send).toHaveBeenCalledWith(
        BackIn.BROWSE_VIEW_PAGE,
        expect.objectContaining({ offset: 'key-1', page: 1 }),
      );
      expect(window.Shared.back.send).toHaveBeenCalledWith(
        BackIn.BROWSE_VIEW_PAGE,
        expect.objectContaining({ offset: 'key-2', page: 2 }),
      );
    });

    it('ignores requests for an outdated search id', () => {
      let state = withView();
      state = searchReducer(state, addData({
        view: TEST_VIEW,
        data: { searchId: 2, keyset: ['key-1'] as any },
      }));

      searchReducer(state, requestRange({
        view: TEST_VIEW,
        searchId: 1,
        start: 1,
        count: 1,
      }));

      expect(window.Shared.back.send).not.toHaveBeenCalled();
    });

    it('does not request pages that are not waiting', () => {
      let state = withView();
      state = searchReducer(state, addData({
        view: TEST_VIEW,
        data: { searchId: 1, keyset: ['key-1'] as any, page: 0, games: [game('a')] },
      }));
      state = searchReducer(state, requestRange({
        view: TEST_VIEW,
        searchId: 1,
        start: 1,
        count: 1,
      }));
      const callsAfterFirstRequest = vi.mocked(window.Shared.back.send).mock.calls.length;

      searchReducer(state, requestRange({
        view: TEST_VIEW,
        searchId: 1,
        start: 1,
        count: 1,
      }));

      expect(vi.mocked(window.Shared.back.send).mock.calls).toHaveLength(callsAfterFirstRequest);
    });
  });

  describe('movePlaylistGame', () => {
    function playlistState() {
      let state = withView();
      state = searchReducer(state, selectPlaylist({ view: TEST_VIEW, playlist: playlist() }));
      state = searchReducer(state, addData({
        view: TEST_VIEW,
        data: { searchId: 1, page: 0, games: [game('a'), game('b'), game('c')] },
      }));
      return state;
    }

    it('moves a game down and updates result indices', () => {
      let state = playlistState();

      state = searchReducer(state, {
        type: 'search/movePlaylistGame',
        payload: { view: TEST_VIEW, sourceGameId: 'a', destGameId: 'c' },
      });

      expect(state.views[TEST_VIEW].selectedPlaylist?.games.map(g => g.gameId)).toEqual(['b', 'c', 'a']);
      expect(contentIds(state)).toEqual(['b', 'c', 'a']);
      expect(vi.mocked(window.Shared.back.send).mock.calls.map(([type]) => type))
      .toContain(BackIn.SAVE_PLAYLIST);
    });

    it('moves a game up and updates result indices', () => {
      let state = playlistState();

      state = searchReducer(state, {
        type: 'search/movePlaylistGame',
        payload: { view: TEST_VIEW, sourceGameId: 'c', destGameId: 'a' },
      });

      expect(state.views[TEST_VIEW].selectedPlaylist?.games.map(g => g.gameId)).toEqual(['c', 'a', 'b']);
      expect(contentIds(state)).toEqual(['c', 'a', 'b']);
    });

    it('does nothing when the playlist or games are missing', () => {
      const withoutPlaylist = searchReducer(withView(), {
        type: 'search/movePlaylistGame',
        payload: { view: TEST_VIEW, sourceGameId: 'a', destGameId: 'b' },
      });
      expect(window.Shared.back.send).not.toHaveBeenCalled();

      let state = playlistState();
      state = searchReducer(state, {
        type: 'search/movePlaylistGame',
        payload: { view: TEST_VIEW, sourceGameId: 'missing', destGameId: 'b' },
      });
      expect(state.views[TEST_VIEW].selectedPlaylist?.games.map(g => g.gameId)).toEqual(['a', 'b', 'c']);
      expect(withoutPlaylist.views[TEST_VIEW].selectedPlaylist).toBeUndefined();
    });
  });

  describe('views', () => {
    it('duplicates a view without copying results', () => {
      let state = withView();
      state = searchReducer(state, addData({
        view: TEST_VIEW,
        data: { searchId: 1, page: 0, games: [game('a')] },
      }));

      state = searchReducer(state, duplicateView({ oldView: TEST_VIEW, view: 'copy' }));

      expect(state.views.copy).toMatchObject({
        id: 'copy',
        loaded: false,
      });
      expect(state.views.copy.data.content).toEqual([]);
      expect(state.views.copy.data.searchId).toBe(0);
    });

    it('does not overwrite an existing view when duplicating', () => {
      let state = withView();
      state = searchReducer(state, createViews({ views: [TEST_VIEW, 'copy'], areLibraries: false, loadViewsText: false, playlists: [] }));
      const existingCopy = state.views.copy;
      state = searchReducer(state, duplicateView({ oldView: TEST_VIEW, view: 'copy' }));

      expect(state.views.copy).toBe(existingCopy);
    });

    it('renames a view and moves its state', () => {
      let state = withView();
      state = searchReducer(state, renameView({ old: TEST_VIEW, new: 'renamed' }));

      expect(state.views[TEST_VIEW]).toBeUndefined();
      expect(state.views.renamed.id).toBe('renamed');
    });

    it('adds a Browse view when the last custom view is deleted', () => {
      let state = withView();
      state = searchReducer(state, deleteView({ view: TEST_VIEW }));

      expect(state.views[TEST_VIEW]).toBeUndefined();
      expect(state.views.Browse).toBeDefined();
    });

    it('does not add a Browse view when other views remain', () => {
      let state = withView();
      state = searchReducer(state, createViews({ views: [TEST_VIEW, 'other'], areLibraries: false, loadViewsText: false, playlists: [] }));
      state = searchReducer(state, deleteView({ view: TEST_VIEW }));

      expect(state.views.other).toBeDefined();
      expect(state.views.Browse).toBeUndefined();
    });
  });

  describe('selected game, filter and search id', () => {
    it('deep copies the selected game', () => {
      const selected = game('a');
      const state = searchReducer(withView(), selectGame({ view: TEST_VIEW, game: selected }));

      selected.title = 'mutated';

      expect(state.views[TEST_VIEW].selectedGame?.title).toBe('a');
    });

    it('updates a game in the selection and all loaded result pages', () => {
      let state = withView();
      state = searchReducer(state, selectGame({ view: TEST_VIEW, game: game('a') }));
      state = searchReducer(state, addData({
        view: TEST_VIEW,
        data: { searchId: 1, page: 0, games: [game('a'), game('b')] },
      }));

      const updated = { ...game('a'), title: 'Updated' };
      state = searchReducer(state, updateGame(updated));

      expect(state.views[TEST_VIEW].selectedGame?.title).toBe('Updated');
      expect(state.views[TEST_VIEW].data.content[0].title).toBe('Updated');
      expect(state.views[TEST_VIEW].data.content[1].title).toBe('b');
    });

    it('accepts a newer filter and resets results', () => {
      const state = searchReducer(withView(), setFilter({
        filter: { viewId: TEST_VIEW, searchId: 1 } as any,
      }));

      expect(state.views[TEST_VIEW].searchFilter.searchId).toBe(1);
      expect(state.views[TEST_VIEW].data.content).toEqual({});
      expect(state.views[TEST_VIEW].data.metaState).toBe(RequestState.REQUESTED);
    });

    it('ignores an older or equal filter', () => {
      let state = searchReducer(withView(), setFilter({
        filter: { viewId: TEST_VIEW, searchId: 2 } as any,
      }));
      state = searchReducer(state, setFilter({
        filter: { viewId: TEST_VIEW, searchId: 1 } as any,
      }));

      expect(state.views[TEST_VIEW].searchFilter.searchId).toBe(2);
    });

    it('accepts a newer search id and resets results', () => {
      const state = searchReducer(withView(), setSearchId({ view: TEST_VIEW, searchId: 1 }));

      expect(state.views[TEST_VIEW].data.searchId).toBe(1);
      expect(state.views[TEST_VIEW].data.metaState).toBe(RequestState.REQUESTED);
    });

    it('ignores an older or equal search id', () => {
      let state = searchReducer(withView(), setSearchId({ view: TEST_VIEW, searchId: 2 }));
      state = searchReducer(state, setSearchId({ view: TEST_VIEW, searchId: 2 }));

      expect(state.views[TEST_VIEW].data.searchId).toBe(2);
    });
  });

  describe('editing', () => {
    it('starts editing from the selected game and applies partial updates', () => {
      let state = searchReducer(withView(), selectGame({ view: TEST_VIEW, game: game('a') }));
      state = searchReducer(state, setEditing({ view: TEST_VIEW, editing: true }));

      expect(state.views[TEST_VIEW].isEditing).toBe(true);
      expect(state.views[TEST_VIEW].editingGame?.id).toBe('a');

      state = searchReducer(state, updateEditGame({ view: TEST_VIEW, game: { title: 'Changed' } }));
      expect(state.views[TEST_VIEW].editingGame?.title).toBe('Changed');

      state = searchReducer(state, setEditing({ view: TEST_VIEW, editing: false }));
      expect(state.views[TEST_VIEW].isEditing).toBe(false);
      expect(state.views[TEST_VIEW].editingGame).toBeUndefined();
    });

    it('does not start editing without a selected game', () => {
      const state = searchReducer(withView(), setEditing({ view: TEST_VIEW, editing: true }));

      expect(state.views[TEST_VIEW].isEditing).toBe(false);
    });
  });

  describe('dropdown data', () => {
    it('resets data only when the key changes', () => {
      let state = searchReducer(newState(), resetDropdownData('new-key'));
      state = searchReducer(state, setDropdownData({ key: 'new-key', tags: [{} as any] }));

      state = searchReducer(state, resetDropdownData('new-key'));
      expect(state.dropdowns.tags).toHaveLength(1);

      state = searchReducer(state, resetDropdownData('other-key'));
      expect(state.dropdowns.tags).toBeNull();
    });

    it('ignores data from a stale key', () => {
      let state = searchReducer(newState(), resetDropdownData('new-key'));
      state = searchReducer(state, setDropdownData({ key: 'old-key', tags: [{} as any] }));

      expect(state.dropdowns.tags).toBeNull();

      state = searchReducer(state, setDropdownData({ key: 'new-key', series: ['S'] }));
      expect(state.dropdowns.series).toEqual(['S']);
    });
  });
});
