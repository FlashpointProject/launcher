import { ContentTree, CurationState } from 'flashpoint-launcher';
import { BackIn } from '@shared/back/types';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import curateReducer, {
  addPlatform,
  addTag,
  changeGroup,
  createAddApp,
  createGroup,
  deleteCurations,
  editAddApp,
  editCurationMeta,
  modifyCurations,
  regenUuid,
  removeAddApp,
  removePlatform,
  removeTag,
  replaceCurations,
  setContentTree,
  setCurationTemplates,
  setCurateLoaded,
  setCurrentCuration,
  setCurrentCurationGroup,
  setLock,
  setPrimaryPlatform,
  setSelectedCurations,
  setWarnings,
  toggleContentNodeView,
  toggleGroupCollapse,
  toggleGroupPin,
} from './slice';

function curation(folder: string, overrides: Record<string, any> = {}): CurationState {
  return {
    folder,
    uuid: 'uuid-' + folder,
    group: 'None',
    contentRequested: false,
    alreadyImported: false,
    warnings: { fieldWarnings: [], writtenWarnings: [] },
    game: {
      title: folder,
      tags: [],
      platforms: [],
    },
    addApps: [],
    thumbnail: { exists: false, version: 0 },
    screenshot: { exists: false, version: 0 },
    fpfssInfo: null,
    ...overrides,
  } as any;
}

function stateWithCurations(...curations: CurationState[]) {
  return curateReducer(
    curateReducer(undefined as any, { type: '@@INIT' }),
    replaceCurations(curations),
  );
}

function selectedState() {
  let state = stateWithCurations(curation('a'), curation('b'), curation('c'));
  state = curateReducer(state, setSelectedCurations(['a', 'b', 'c']));
  return state;
}

describe('curate slice reducers', () => {
  beforeEach(() => {
    window.Shared.back = { send: vi.fn() } as any;
  });

  describe('curation selection', () => {
    it('requests content only once when a curation becomes current', () => {
      let state = stateWithCurations(curation('a'), curation('b'));
      state = curateReducer(state, setCurrentCuration({ folder: 'a' }));
      state = curateReducer(state, setCurrentCuration({ folder: 'b' }));
      curateReducer(state, setCurrentCuration({ folder: 'a' }));

      expect(window.Shared.back.send).toHaveBeenCalledTimes(2);
      expect(window.Shared.back.send).toHaveBeenCalledWith(BackIn.CURATE_REQUEST_CONTENT, 'a');
      expect(window.Shared.back.send).toHaveBeenCalledWith(BackIn.CURATE_REQUEST_CONTENT, 'b');
    });

    it('selects a known set of curations and ignores unknown folders', () => {
      const state = curateReducer(
        stateWithCurations(curation('a'), curation('b')),
        setSelectedCurations(['b', 'missing']),
      );

      expect(state.selected).toEqual(['b']);
      expect(state.current).toBe('b');
      expect(state.lastSelected).toBe('b');
    });

    it('selects all curations in a group', () => {
      let state = stateWithCurations(
        curation('a', { group: 'G' }),
        curation('b', { group: 'G' }),
        curation('c', { group: 'Other' }),
      );
      state = curateReducer(state, setCurrentCurationGroup('G'));

      expect(state.selected).toEqual(['a', 'b']);
      expect(state.current).toBe('a');
    });
  });

  describe('locking', () => {
    it('prevents edits while locked', () => {
      let state = stateWithCurations(curation('a', { locked: true }));
      state = curateReducer(state, editCurationMeta({ folder: 'a', property: 'title', value: 'Changed' }));
      state = curateReducer(state, addTag({ folder: 'a', tag: { id: 1, name: 'Tag' } as any }));
      state = curateReducer(state, createAddApp({ folder: 'a', addAppType: 'normal' }));

      expect(state.curations[0].game.title).toBe('a');
      expect(state.curations[0].game.tags).toEqual([]);
      expect(state.curations[0].addApps).toEqual([]);
    });

    it('allows edits after unlocking', () => {
      let state = stateWithCurations(curation('a', { locked: true }));
      state = curateReducer(state, setLock({ folder: 'a', locked: false }));
      state = curateReducer(state, editCurationMeta({ folder: 'a', property: 'title', value: 'Changed' }));

      expect(state.curations[0].locked).toBe(false);
      expect(state.curations[0].game.title).toBe('Changed');
    });
  });

  describe('tags', () => {
    it('adds tags without duplicates and removes by id', () => {
      let state = stateWithCurations(curation('a'));
      const tag = { id: 1, name: 'Action', category: 'genre' } as any;

      state = curateReducer(state, addTag({ folder: 'a', tag }));
      state = curateReducer(state, addTag({ folder: 'a', tag: { ...tag, name: 'Action Again' } }));
      expect(state.curations[0].game.tags).toEqual([tag]);

      state = curateReducer(state, removeTag({ folder: 'a', tagId: 1 }));
      expect(state.curations[0].game.tags).toEqual([]);
    });

    it('ignores removing an unknown tag', () => {
      let state = stateWithCurations(curation('a'));
      state = curateReducer(state, addTag({ folder: 'a', tag: { id: 1, name: 'Action' } as any }));
      state = curateReducer(state, removeTag({ folder: 'a', tagId: 99 }));

      expect(state.curations[0].game.tags).toHaveLength(1);
    });
  });

  describe('platforms', () => {
    const appPaths = { Flash: [{ appPath: 'C:/Flash' }], Java: [{ appPath: 'C:/Java' }] } as any;

    it('sets the primary platform and matching application path', () => {
      let state = stateWithCurations(curation('a'));
      state = curateReducer(state, setPrimaryPlatform({
        folder: 'a',
        value: 'Java',
        platformAppPaths: appPaths,
      }));

      expect(state.curations[0].game.primaryPlatform).toBe('Java');
      expect(state.curations[0].game.applicationPath).toBe('C:/Java');
    });

    it('does not change the application path for an unknown platform', () => {
      let state = stateWithCurations(curation('a'));
      state = curateReducer(state, setPrimaryPlatform({
        folder: 'a',
        value: 'Unknown',
        platformAppPaths: appPaths,
      }));

      expect(state.curations[0].game.primaryPlatform).toBe('Unknown');
      expect(state.curations[0].game.applicationPath).toBeUndefined();
    });

    it('sets the primary platform and application path for the first platform', () => {
      let state = stateWithCurations(curation('a'));
      state = curateReducer(state, addPlatform({
        folder: 'a',
        platform: { id: 1, name: 'Flash' } as any,
        platformAppPaths: appPaths,
      }));

      expect(state.curations[0].game.platforms).toEqual([{ id: 1, name: 'Flash' }]);
      expect(state.curations[0].game.primaryPlatform).toBe('Flash');
      expect(state.curations[0].game.applicationPath).toBe('C:/Flash');
    });

    it('does not duplicate platforms or change the primary for later platforms', () => {
      let state = stateWithCurations(curation('a'));
      state = curateReducer(state, addPlatform({
        folder: 'a',
        platform: { id: 1, name: 'Flash' } as any,
        platformAppPaths: appPaths,
      }));
      state = curateReducer(state, addPlatform({
        folder: 'a',
        platform: { id: 1, name: 'Flash' } as any,
        platformAppPaths: appPaths,
      }));
      state = curateReducer(state, addPlatform({
        folder: 'a',
        platform: { id: 2, name: 'Java' } as any,
        platformAppPaths: appPaths,
      }));

      expect(state.curations[0].game.platforms).toHaveLength(2);
      expect(state.curations[0].game.primaryPlatform).toBe('Flash');
    });

    it('clears the primary platform when the last platform is removed', () => {
      let state = stateWithCurations(curation('a'));
      state = curateReducer(state, addPlatform({
        folder: 'a',
        platform: { id: 1, name: 'Flash' } as any,
        platformAppPaths: appPaths,
      }));
      state = curateReducer(state, removePlatform({
        folder: 'a',
        platformId: 1,
        platformAppPaths: appPaths,
      }));

      expect(state.curations[0].game.platforms).toEqual([]);
      expect(state.curations[0].game.primaryPlatform).toBeUndefined();
    });

    it('promotes the first remaining platform when the primary is removed', () => {
      let state = stateWithCurations(curation('a'));
      state = curateReducer(state, addPlatform({
        folder: 'a',
        platform: { id: 1, name: 'Flash' } as any,
        platformAppPaths: appPaths,
      }));
      state = curateReducer(state, addPlatform({
        folder: 'a',
        platform: { id: 2, name: 'Java' } as any,
        platformAppPaths: appPaths,
      }));
      state = curateReducer(state, removePlatform({
        folder: 'a',
        platformId: 1,
        platformAppPaths: appPaths,
      }));

      expect(state.curations[0].game.platforms).toEqual([{ id: 2, name: 'Java' }]);
      expect(state.curations[0].game.primaryPlatform).toBe('Java');
      expect(state.curations[0].game.applicationPath).toBe('C:/Java');
    });
  });

  describe('additional applications', () => {
    it('creates normal, extras and message add-apps', () => {
      let state = stateWithCurations(curation('a'));
      state = curateReducer(state, createAddApp({ folder: 'a', addAppType: 'normal' }));
      state = curateReducer(state, createAddApp({ folder: 'a', addAppType: 'extras' }));
      state = curateReducer(state, createAddApp({ folder: 'a', addAppType: 'message' }));

      expect(state.curations[0].addApps).toHaveLength(3);
      expect(state.curations[0].addApps[0]).toMatchObject({ heading: '', applicationPath: '' });
      expect(state.curations[0].addApps[1]).toMatchObject({ heading: 'Extras', applicationPath: ':extras:' });
      expect(state.curations[0].addApps[2]).toMatchObject({ heading: 'Message', applicationPath: ':message:' });
    });

    it('edits and removes an add-app by key', () => {
      let state = stateWithCurations(curation('a'));
      state = curateReducer(state, createAddApp({ folder: 'a', addAppType: 'normal' }));
      const key = state.curations[0].addApps[0].key;

      state = curateReducer(state, editAddApp({
        folder: 'a',
        key,
        property: 'heading',
        value: 'Extras App',
      }));
      expect(state.curations[0].addApps[0].heading).toBe('Extras App');

      state = curateReducer(state, removeAddApp({ folder: 'a', key }));
      expect(state.curations[0].addApps).toEqual([]);
    });

    it('ignores edits and removals for unknown add-app keys', () => {
      let state = stateWithCurations(curation('a'));
      state = curateReducer(state, createAddApp({ folder: 'a', addAppType: 'normal' }));
      state = curateReducer(state, editAddApp({
        folder: 'a',
        key: 'missing',
        property: 'heading',
        value: 'Nope',
      }));
      state = curateReducer(state, removeAddApp({ folder: 'a', key: 'missing' }));

      expect(state.curations[0].addApps).toHaveLength(1);
      expect(state.curations[0].addApps[0].heading).toBe('');
    });
  });

  describe('content tree', () => {
    const tree: ContentTree = {
      root: {
        name: '',
        expanded: true,
        nodeType: 'directory',
        count: 2,
        children: [{
          name: 'dir',
          expanded: false,
          nodeType: 'directory',
          count: 1,
          children: [{
            name: 'file.txt',
            expanded: false,
            nodeType: 'file',
            count: 0,
            children: [],
          }],
        }],
      },
    };

    it('toggles a nested content node', () => {
      let state = stateWithCurations(curation('a'));
      state = curateReducer(state, setContentTree({ folder: 'a', contentTree: tree }));
      state = curateReducer(state, toggleContentNodeView({ folder: 'a', tree: ['dir'] }));

      expect(state.curations[0].contents?.root.children[0].expanded).toBe(true);
    });

    it('does nothing for an unknown content path', () => {
      let state = stateWithCurations(curation('a'));
      state = curateReducer(state, setContentTree({ folder: 'a', contentTree: tree }));
      state = curateReducer(state, toggleContentNodeView({ folder: 'a', tree: ['missing'] }));

      expect(state.curations[0].contents?.root.children[0].expanded).toBe(false);
    });
  });

  describe('warnings and uuid', () => {
    it('syncs warnings without sending the content tree', () => {
      let state = stateWithCurations(curation('a', {
        contents: { root: { name: 'root', children: [], expanded: true, nodeType: 'directory', count: 0 } },
      }));
      const warnings = { fieldWarnings: ['title'], writtenWarnings: ['noTitle'] };
      state = curateReducer(state, setWarnings({ folder: 'a', warnings }));

      expect(state.curations[0].warnings).toEqual(warnings);
      expect(window.Shared.back.send).toHaveBeenCalledWith(BackIn.CURATE_SYNC_CURATIONS, [
        expect.objectContaining({ folder: 'a', contents: undefined }),
      ]);
    });

    it('regenerates the curation uuid', () => {
      let state = stateWithCurations(curation('a'));
      state = curateReducer(state, regenUuid({ folder: 'a' }));

      expect(state.curations[0].uuid).not.toBe('uuid-a');
      expect(state.curations[0].uuid).toHaveLength(36);
    });
  });

  describe('curation list updates', () => {
    it('replaces the whole curation list', () => {
      const state = stateWithCurations(curation('a'), curation('b'));
      expect(state.curations.map(c => c.folder)).toEqual(['a', 'b']);
    });

    it('adds, replaces and removes curations', () => {
      let state = stateWithCurations(curation('a'), curation('b'));
      state = curateReducer(state, modifyCurations({
        added: [curation('b', { game: { title: 'B Updated' } }), curation('c')],
      }));
      expect(state.curations.map(c => c.folder)).toEqual(['a', 'b', 'c']);
      expect(state.curations[1].game.title).toBe('B Updated');

      state = curateReducer(state, modifyCurations({ removed: ['b'] }));
      expect(state.curations.map(c => c.folder)).toEqual(['a', 'c']);
    });

    it('cleans up selection when a curation is removed', () => {
      let state = selectedState();
      state = curateReducer(state, modifyCurations({ removed: ['b'] }));

      expect(state.selected).not.toContain('b');
      expect(state.current).not.toBe('b');
    });

    it('locks and sends selected unlocked curations for deletion', () => {
      let state = stateWithCurations(
        curation('a'),
        curation('b', { locked: true }),
        curation('c'),
      );
      state = curateReducer(state, setSelectedCurations(['a', 'b', 'c']));
      state = curateReducer(state, deleteCurations({ taskId: 'task-1' }));

      expect(state.curations.find(c => c.folder === 'a')?.locked).toBe(true);
      expect(state.curations.find(c => c.folder === 'b')?.locked).toBe(true);
      expect(state.curations.find(c => c.folder === 'c')?.locked).toBe(true);
      expect(window.Shared.back.send).toHaveBeenCalledWith(
        BackIn.CURATE_DELETE,
        ['a', 'c'],
        'task-1',
      );
    });
  });

  describe('groups', () => {
    it('creates groups without duplicates', () => {
      let state = curateReducer(undefined as any, { type: '@@INIT' });
      state = curateReducer(state, createGroup({ name: 'G', icon: 'icon' }));
      state = curateReducer(state, createGroup({ name: 'G', icon: 'other' }));

      expect(state.groups).toEqual([{ name: 'G', icon: 'icon' }]);
    });

    it('collapses a group and unselects its curations', () => {
      let state = stateWithCurations(
        curation('a', { group: 'G' }),
        curation('b', { group: 'G' }),
        curation('c', { group: 'Other' }),
      );
      state = curateReducer(state, setSelectedCurations(['a', 'b', 'c']));
      state = curateReducer(state, toggleGroupCollapse('G'));

      expect(state.collapsedGroups).toEqual(['G']);
      expect(state.selected).toEqual(['c']);
    });

    it('expands a collapsed group without changing the selection', () => {
      let state = curateReducer(undefined as any, { type: '@@INIT' });
      state = curateReducer(state, toggleGroupCollapse('G'));
      state = curateReducer(state, toggleGroupCollapse('G'));

      expect(state.collapsedGroups).toEqual([]);
    });

    it('pins and unpins a group', () => {
      let state = curateReducer(undefined as any, { type: '@@INIT' });
      state = curateReducer(state, toggleGroupPin({ name: 'G', icon: 'icon' } as any));
      expect(state.groups).toHaveLength(1);

      state = curateReducer(state, toggleGroupPin({ name: 'G', icon: 'icon' } as any));
      expect(state.groups).toHaveLength(0);
    });

    it('changes the group for the whole selection when the target is selected', () => {
      let state = selectedState();
      state = curateReducer(state, changeGroup({ folder: 'b', group: 'G' }));

      expect(state.curations.map(c => c.group)).toEqual(['G', 'G', 'G']);
    });

    it('changes only one curation when it is outside the selection', () => {
      let state = stateWithCurations(curation('a'), curation('b'), curation('c'));
      state = curateReducer(state, setSelectedCurations(['b']));
      state = curateReducer(state, changeGroup({ folder: 'a', group: 'G' }));

      expect(state.curations.find(c => c.folder === 'a')?.group).toBe('G');
      expect(state.curations.find(c => c.folder === 'b')?.group).toBe('None');
    });
  });

  describe('meta state', () => {
    it('sets loaded and templates', () => {
      let state = curateReducer(undefined as any, { type: '@@INIT' });
      state = curateReducer(state, setCurateLoaded());
      state = curateReducer(state, setCurationTemplates(['template']));

      expect(state.loaded).toBe(true);
      expect(state.curationTemplates).toEqual(['template']);
    });
  });
});
