import { getDefaultAdvancedFilter, getDefaultGameSearch } from '@shared/search/util';
import { BackIn } from '@shared/back/types';
import { Game, Playlist } from 'flashpoint-launcher';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

type Listener = {
  matcher: (action: any) => boolean;
  effect: (action: any, api: any) => any;
};

const { listeners, mockStore } = vi.hoisted(() => ({
  listeners: [] as Listener[],
  mockStore: {
    dispatch: vi.fn(),
    getState: vi.fn(),
  },
}));

vi.mock('../listenerMiddleware', () => ({
  startAppListening: (listener: Listener) => {
    listeners.push(listener);
  },
}));

vi.mock('../store', () => ({
  default: mockStore,
}));

// Import after the mocks so the middleware registers against the mocked store/listener.
import {
  addSearchMiddleware,
} from './middleware';
import {
  createViews,
  RequestState,
  selectGame,
  setFilter,
  setSearchId,
} from './slice';

function viewState(overrides: Record<string, any> = {}) {
  const selectedPlaylist: Playlist = {
    id: 'playlist-1',
    title: 'Playlist',
    description: '',
    author: '',
    library: 'arcade',
    icon: '',
    extreme: false,
    filePath: '',
    games: [],
  };

  return {
    id: 'view-1',
    data: {
      searchId: 4,
      metaState: RequestState.RECEIVED,
      keyset: [],
      content: {},
      pages: {},
    },
    advancedFilter: getDefaultAdvancedFilter(),
    text: 'search text',
    orderBy: 'title',
    orderReverse: 'ASC',
    extOrder: { extId: '', key: '', default: '' },
    selectedPlaylist,
    isCustom: false,
    ...overrides,
  };
}

function stateWithView(view: any = viewState(), preferences: any = {}) {
  return {
    search: {
      views: { 'view-1': view },
      dropdowns: { key: '', tags: null, developers: null, publishers: null, series: null },
    },
    preferences: {
      tagFilters: [],
      browsePageShowExtreme: false,
      storedViews: [],
      ...preferences,
    },
    main: { extOrderables: [] },
  };
}

function listenerFor(action: any) {
  const listener = listeners.find(l => l.matcher(action));
  if (!listener) {
    throw new Error(`No listener matched action ${action.type}`);
  }
  return listener;
}

async function fire(action: any, state: any, originalState = state) {
  await listenerFor(action).effect(action, {
    getState: () => state,
    getOriginalState: () => originalState,
  });
}

function dispatched(actionType: string) {
  return mockStore.dispatch.mock.calls
  .map(([action]) => action)
  .find(action => action && typeof action === 'object' && action.type === actionType);
}

describe('search middleware', () => {
  beforeAll(() => {
    addSearchMiddleware();
  });

  beforeEach(() => {
    mockStore.dispatch.mockReset();
    mockStore.getState.mockReset();
    window.Shared.back = {
      request: vi.fn(),
      send: vi.fn(),
    } as any;
  });

  afterAll(() => {
    window.Shared.back = null as any;
  });

  it('builds a new search when the selected playlist changes', async () => {
    const view = viewState();
    const state = stateWithView(view);
    mockStore.getState.mockReturnValue(state);
    const filter = {
      ...getDefaultGameSearch(),
      viewId: 'view-1',
      searchId: 5,
      page: 0,
    };
    vi.mocked(window.Shared.back.request).mockResolvedValue(filter);

    await fire({
      type: 'search/selectPlaylist',
      payload: { view: 'view-1', playlist: view.selectedPlaylist },
    }, state);

    const parseCall = vi.mocked(window.Shared.back.request).mock.calls.find(
      ([type]) => type === BackIn.PARSE_QUERY_DATA,
    );
    expect(parseCall).toBeDefined();
    expect(parseCall?.[1]).toMatchObject({
      viewId: 'view-1',
      searchId: 5,
      text: 'search text',
      orderBy: 'title',
      orderDirection: 'ASC',
      playlist: view.selectedPlaylist,
    });
    expect((parseCall?.[1] as any).advancedFilter.library).toEqual({});

    expect(dispatched('search/setSearchId')).toEqual(setSearchId({ view: 'view-1', searchId: 5 }));
    expect(dispatched('search/setFilter')).toEqual(setFilter({ filter: filter as any }));
  });

  it('keeps the default library filter when no playlist is selected', async () => {
    const view = viewState({ selectedPlaylist: undefined });
    const state = stateWithView(view);
    mockStore.getState.mockReturnValue(state);
    vi.mocked(window.Shared.back.request).mockResolvedValue({
      ...getDefaultGameSearch(),
      viewId: 'view-1',
      searchId: 5,
      page: 0,
    });

    await fire({
      type: 'search/selectPlaylist',
      payload: { view: 'view-1', playlist: undefined },
    }, state);

    const parseCall = vi.mocked(window.Shared.back.request).mock.calls.find(
      ([type]) => type === BackIn.PARSE_QUERY_DATA,
    );
    expect(parseCall).toBeDefined();
    expect((parseCall?.[1] as any).advancedFilter.library).toEqual({ 'view-1': 'whitelist' });
  });

  it('does not rebuild a search while the view is still waiting', async () => {
    const view = viewState({ data: { ...viewState().data, metaState: RequestState.WAITING } });
    const state = stateWithView(view);
    mockStore.getState.mockReturnValue(state);

    await fire({ type: 'search/setOrderBy', payload: { view: 'view-1', value: 'developer' } }, state);

    expect(window.Shared.back.request).not.toHaveBeenCalled();
    expect(mockStore.dispatch).not.toHaveBeenCalled();
  });

  it('requests the first page and keyset after a filter is set', async () => {
    const filter = {
      ...getDefaultGameSearch(),
      viewId: 'view-1',
      searchId: 5,
      page: 0,
    };
    const view = viewState({ searchFilter: filter });
    const state = stateWithView(view);
    mockStore.getState.mockReturnValue(state);
    const games: Game[] = [{ id: 'a', title: 'A' } as Game];

    vi.mocked(window.Shared.back.request).mockImplementation((async (type: any) => {
      if (type === BackIn.BROWSE_VIEW_FIRST_PAGE) {
        return { games };
      }
      return undefined;
    }) as any);

    await fire({ type: 'search/setFilter', payload: { filter } }, state);

    expect(window.Shared.back.request).toHaveBeenCalledWith(BackIn.BROWSE_VIEW_FIRST_PAGE, filter);
    expect(dispatched('search/addData')).toMatchObject({
      payload: {
        view: 'view-1',
        data: { searchId: 5, page: 0, games },
      },
    });
    // The keyset thunk is dispatched after the first page comes back.
    expect(mockStore.dispatch.mock.calls.some(
      ([action]) => typeof action === 'function',
    )).toBe(true);
  });

  it('refreshes dropdown data when the dropdown key changes', async () => {
    const state = stateWithView(undefined, {
      tagFilters: [
        { enabled: true, tags: ['tag-a'], extreme: false },
        { enabled: false, tags: ['tag-b'], extreme: false },
      ],
    });
    mockStore.getState.mockReturnValue(state);
    vi.mocked(window.Shared.back.request).mockImplementation((async (type: any) => {
      switch (type) {
        case BackIn.GET_TAGS: return [{ id: 1, name: 'Tag' }];
        case BackIn.GET_DISTINCT_DEVELOPERS: return ['Dev'];
        case BackIn.GET_DISTINCT_PUBLISHERS: return ['Pub'];
        case BackIn.GET_DISTINCT_SERIES: return ['Series'];
        default: return undefined;
      }
    }) as any);

    await fire({ type: 'search/resetDropdownData', payload: 'new-key' }, state);

    await vi.waitFor(() => {
      expect(window.Shared.back.request).toHaveBeenCalledTimes(4);
    });
    expect(window.Shared.back.request).toHaveBeenCalledWith(BackIn.GET_TAGS, expect.any(Array));
    // Only enabled tag filters are sent.
    expect(vi.mocked(window.Shared.back.request).mock.calls[0][1]).toEqual([
      expect.objectContaining({ tags: ['tag-a'] }),
    ]);
    await vi.waitFor(() => {
      const calls = mockStore.dispatch.mock.calls
      .map(([action]) => action)
      .filter(action => action?.type === 'search/setDropdownData');
      expect(calls).toHaveLength(4);
      expect(calls[0].payload.key).toBe('new-key');
    });
  });

  it('does not refresh dropdown data when the key is unchanged', async () => {
    const state = stateWithView(undefined, {});
    state.search.dropdowns.key = 'same-key';
    mockStore.getState.mockReturnValue(state);

    await fire({ type: 'search/resetDropdownData', payload: 'same-key' }, state);

    expect(window.Shared.back.request).not.toHaveBeenCalled();
  });

  it('stores view settings after the text changes', async () => {
    const state = stateWithView(viewState({ text: 'new text' }));
    mockStore.getState.mockReturnValue(state);

    await fire({ type: 'search/setSearchText', payload: { view: 'view-1', text: 'new text' } }, state);

    const update = dispatched('preferences/updatePreferences');
    expect(update).toBeDefined();
    expect(update.payload.storedViews).toHaveLength(1);
    expect(update.payload.storedViews[0]).toMatchObject({
      view: 'view-1',
      text: 'new text',
      orderBy: 'title',
      orderReverse: 'ASC',
      selectedPlaylistId: 'playlist-1',
    });
  });

  it('updates an existing stored view instead of adding a duplicate', async () => {
    const state = stateWithView(viewState({ text: 'new text' }), {
      storedViews: [{ view: 'view-1', text: 'old text' }],
    });
    mockStore.getState.mockReturnValue(state);

    await fire({ type: 'search/setSearchText', payload: { view: 'view-1', text: 'new text' } }, state);

    const update = dispatched('preferences/updatePreferences');
    expect(update.payload.storedViews).toHaveLength(1);
    expect(update.payload.storedViews[0].text).toBe('new text');
  });

  it('does not store settings for the general view', async () => {
    const view = viewState({ id: '!general!' });
    const state = {
      ...stateWithView(view),
      search: { ...stateWithView(view).search, views: { '!general!': view } },
    };
    mockStore.getState.mockReturnValue(state);

    await fire({ type: 'search/setSearchText', payload: { view: '!general!', text: 'new text' } }, state);

    expect(mockStore.dispatch).not.toHaveBeenCalled();
  });

  it('restores the selected game for stored views', async () => {
    const state = stateWithView();
    mockStore.getState.mockReturnValue(state);
    const game = { id: 'game-1', title: 'Game' } as Game;
    vi.mocked(window.Shared.back.request).mockResolvedValue(game);

    await fire(createViews({
      views: [],
      areLibraries: false,
      loadViewsText: false,
      storedViews: [{ view: 'view-1', selectedGameId: 'game-1' }] as any,
      playlists: [],
    }), state);

    await vi.waitFor(() => {
      expect(window.Shared.back.request).toHaveBeenCalledWith(BackIn.GET_GAME, 'game-1');
      expect(dispatched('search/selectGame')).toEqual(selectGame({ view: 'view-1', game }));
    });
  });

  it('ignores restored games for the general view', async () => {
    const view = viewState({ id: '!general!' });
    const state = {
      ...stateWithView(view),
      search: { ...stateWithView(view).search, views: { '!general!': view } },
    };
    mockStore.getState.mockReturnValue(state);

    await fire(createViews({
      views: [],
      areLibraries: false,
      loadViewsText: false,
      storedViews: [{ view: '!general!', selectedGameId: 'game-1' }] as any,
      playlists: [],
    }), state);

    expect(window.Shared.back.request).not.toHaveBeenCalled();
  });
});
