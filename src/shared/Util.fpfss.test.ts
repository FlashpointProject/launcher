import { mapFpfssGameToLocal, mapLocalToFpfssGame } from './Util';
import { Game } from 'flashpoint-launcher';
import { describe, expect, it } from 'vitest';

function fpfssGame(overrides: Record<string, any> = {}) {
  return {
    id: 'game-1',
    title: 'Game',
    alternate_titles: 'Alternate',
    series: 'Series',
    developer: 'Developer',
    publisher: 'Publisher',
    platform_name: 'Flash',
    platforms_str: 'Flash; Java',
    date_added: '2020-01-01T00:00:00.000Z',
    date_modified: '2021-01-01T00:00:00.000Z',
    play_mode: 'Single Player',
    status: 'Playable',
    notes: 'Notes',
    tags_str: 'Action; Puzzle',
    source: 'Source',
    application_path: 'app.exe',
    launch_command: 'game.html',
    release_date: '2000-01-01',
    version: '1.0',
    original_description: 'Description',
    language: 'en',
    library: 'arcade',
    archive_state: 1,
    action: '',
    reason: '',
    Deleted: false,
    UserID: 0,
    tags: [{
      id: 1,
      name: 'Action',
      category: 'genre',
      description: 'Fast',
      date_modified: '2020-02-01T00:00:00.000Z',
    }, {
      id: 3,
      name: 'Puzzle',
      category: 'genre',
      description: 'Think',
      date_modified: '2020-02-02T00:00:00.000Z',
    }],
    platforms: [{
      id: 2,
      name: 'Flash',
      description: 'Flash platform',
      date_modified: '2020-03-01T00:00:00.000Z',
    }, {
      id: 4,
      name: 'Java',
      description: 'Java platform',
      date_modified: '2020-03-02T00:00:00.000Z',
    }],
    add_apps: [{
      id: 'add-app-1',
      application_path: 'extras.exe',
      auto_run_before: true,
      launch_command: 'extras',
      name: 'Extras',
      wait_for_exit: true,
      parent_game_id: 'game-1',
    }],
    ruffle_support: 'standalone',
    logo_path: 'logo.png',
    screenshot_path: 'screenshot.png',
    ...overrides,
  };
}

function game(overrides: Partial<Game> = {}): Game {
  return {
    id: 'game-1',
    title: 'Game',
    alternateTitles: 'Alternate',
    series: 'Series',
    developer: 'Developer',
    publisher: 'Publisher',
    primaryPlatform: 'Flash',
    platforms: ['Flash', 'Java'],
    dateAdded: '2020-01-01T00:00:00.000Z',
    dateModified: '2021-01-01T00:00:00.000Z',
    playMode: 'Single Player',
    status: 'Playable',
    notes: 'Notes',
    tags: ['Action', 'Puzzle'],
    source: 'Source',
    legacyApplicationPath: 'app.exe',
    legacyLaunchCommand: 'game.html',
    releaseDate: '2000-01-01',
    version: '1.0',
    originalDescription: 'Description',
    language: 'en',
    library: 'arcade',
    archiveState: 1,
    activeDataOnDisk: false,
    activeDataId: -1,
    playCounter: 0,
    playtime: 0,
    detailedTags: [{
      id: 1,
      name: 'Action',
      category: 'genre',
      description: 'Fast',
      dateModified: '2020-02-01T00:00:00.000Z',
      aliases: [],
    } as any, {
      id: 3,
      name: 'Puzzle',
      category: 'genre',
      description: 'Think',
      dateModified: '2020-02-02T00:00:00.000Z',
      aliases: [],
    } as any],
    detailedPlatforms: [{
      id: 2,
      name: 'Flash',
      description: 'Flash platform',
      dateModified: '2020-03-01T00:00:00.000Z',
      aliases: [],
    } as any, {
      id: 4,
      name: 'Java',
      description: 'Java platform',
      dateModified: '2020-03-02T00:00:00.000Z',
      aliases: [],
    } as any],
    addApps: [{
      id: 'add-app-1',
      applicationPath: 'extras.exe',
      autoRunBefore: true,
      launchCommand: 'extras',
      name: 'Extras',
      waitForExit: true,
      parentGameId: 'game-1',
    } as any],
    ruffleSupport: 'standalone',
    logoPath: 'logo.png',
    screenshotPath: 'screenshot.png',
    owner: 'source-id',
    ...overrides,
  } as Game;
}

describe('FPFSS game mapping', () => {
  describe('mapFpfssGameToLocal', () => {
    it('maps all fields', () => {
      const local = mapFpfssGameToLocal(fpfssGame(), 'owner');

      expect(local).toMatchObject({
        id: 'game-1',
        title: 'Game',
        alternateTitles: 'Alternate',
        series: 'Series',
        developer: 'Developer',
        publisher: 'Publisher',
        primaryPlatform: 'Flash',
        platforms: ['Flash', 'Java'],
        tags: ['Action', 'Puzzle'],
        legacyApplicationPath: 'app.exe',
        legacyLaunchCommand: 'game.html',
        releaseDate: '2000-01-01',
        version: '1.0',
        originalDescription: 'Description',
        language: 'en',
        library: 'arcade',
        archiveState: 1,
        activeDataOnDisk: false,
        activeDataId: -1,
        playCounter: 0,
        playtime: 0,
        ruffleSupport: 'standalone',
        logoPath: 'logo.png',
        screenshotPath: 'screenshot.png',
        owner: 'owner',
      });
      expect(local.detailedTags).toEqual([{
        id: 1,
        name: 'Action',
        dateModified: '2020-02-01T00:00:00.000Z',
        aliases: [],
        description: 'Fast',
        category: 'genre',
      }, {
        id: 3,
        name: 'Puzzle',
        dateModified: '2020-02-02T00:00:00.000Z',
        aliases: [],
        description: 'Think',
        category: 'genre',
      }]);
      expect(local.detailedPlatforms).toEqual([{
        id: 2,
        name: 'Flash',
        dateModified: '2020-03-01T00:00:00.000Z',
        aliases: [],
        description: 'Flash platform',
      }, {
        id: 4,
        name: 'Java',
        dateModified: '2020-03-02T00:00:00.000Z',
        aliases: [],
        description: 'Java platform',
      }]);
      expect(local.addApps).toEqual([{
        id: 'add-app-1',
        applicationPath: 'extras.exe',
        autoRunBefore: true,
        waitForExit: true,
        launchCommand: 'extras',
        name: 'Extras',
        parentGameId: 'game-1',
      }]);
    });

    it('defaults optional arrays and strings', () => {
      const local = mapFpfssGameToLocal({
        id: 'game-2',
        title: 'Game 2',
        platforms_str: '',
        tags_str: '',
      });

      expect(local.platforms).toEqual(['']);
      expect(local.tags).toEqual(['']);
      expect(local.detailedTags).toEqual([]);
      expect(local.detailedPlatforms).toEqual([]);
      expect(local.addApps).toEqual([]);
      expect(local.ruffleSupport).toBe('');
      expect(local.logoPath).toBe('');
      expect(local.screenshotPath).toBe('');
      expect(local.owner).toBe('');
    });

    it('splits semicolon separated values and trims them', () => {
      const local = mapFpfssGameToLocal(fpfssGame({
        platforms_str: 'Flash ;  Java ',
        tags_str: 'Action ; Puzzle ',
      }));

      expect(local.platforms).toEqual(['Flash', 'Java']);
      expect(local.tags).toEqual(['Action', 'Puzzle']);
    });
  });

  describe('mapLocalToFpfssGame', () => {
    it('maps all fields', () => {
      const fpfss = mapLocalToFpfssGame(game());

      expect(fpfss).toMatchObject({
        id: 'game-1',
        title: 'Game',
        alternate_titles: 'Alternate',
        series: 'Series',
        developer: 'Developer',
        publisher: 'Publisher',
        platform_name: 'Flash',
        platforms_str: 'Flash; Java',
        date_added: '2020-01-01T00:00:00.000Z',
        date_modified: '2021-01-01T00:00:00.000Z',
        play_mode: 'Single Player',
        status: 'Playable',
        notes: 'Notes',
        tags_str: 'Action; Puzzle',
        source: 'Source',
        application_path: 'app.exe',
        launch_command: 'game.html',
        release_date: '2000-01-01',
        version: '1.0',
        original_description: 'Description',
        language: 'en',
        library: 'arcade',
        archive_state: 1,
        action: '',
        reason: '',
        Deleted: false,
        UserID: 0,
        ruffle_support: 'standalone',
        logo_path: 'logo.png',
        screenshot_path: 'screenshot.png',
      });
      expect(fpfss.tags).toEqual([{
        id: 1,
        name: 'Action',
        description: 'Fast',
        date_modified: '2020-02-01T00:00:00.000Z',
        category: 'genre',
      }, {
        id: 3,
        name: 'Puzzle',
        description: 'Think',
        date_modified: '2020-02-02T00:00:00.000Z',
        category: 'genre',
      }]);
      expect(fpfss.platforms).toEqual([{
        id: 2,
        name: 'Flash',
        description: 'Flash platform',
        date_modified: '2020-03-01T00:00:00.000Z',
      }, {
        id: 4,
        name: 'Java',
        description: 'Java platform',
        date_modified: '2020-03-02T00:00:00.000Z',
      }]);
      expect(fpfss.add_apps).toEqual([{
        id: 'add-app-1',
        application_path: 'extras.exe',
        auto_run_before: true,
        wait_for_exit: true,
        launch_command: 'extras',
        name: 'Extras',
        parent_game_id: 'game-1',
      }]);
    });

    it('defaults optional arrays and strings', () => {
      const fpfss = mapLocalToFpfssGame(game({
        detailedTags: undefined,
        detailedPlatforms: undefined,
        addApps: undefined,
      }));

      expect(fpfss.tags).toEqual([]);
      expect(fpfss.platforms).toEqual([]);
      expect(fpfss.add_apps).toEqual([]);
      expect(fpfss.tags_str).toBe('');
      expect(fpfss.platforms_str).toBe('');
    });

    it('defaults a missing tag category', () => {
      const fpfss = mapLocalToFpfssGame(game({
        detailedTags: [{ id: 1, name: 'Action', dateModified: '2020-02-01T00:00:00.000Z' } as any],
      }));

      expect(fpfss.tags?.[0].category).toBe('default');
    });
  });

  describe('round trips', () => {
    it('preserves FPFSS data through local mapping', () => {
      const original = fpfssGame();
      const local = mapFpfssGameToLocal(original, 'owner');
      const result = mapLocalToFpfssGame(local);

      expect(result).toMatchObject({
        id: original.id,
        title: original.title,
        platforms_str: original.platforms_str,
        tags_str: original.tags_str,
        date_added: original.date_added,
        date_modified: original.date_modified,
        ruffle_support: original.ruffle_support,
        logo_path: original.logo_path,
        screenshot_path: original.screenshot_path,
      });
      expect(result.tags).toEqual(original.tags);
      expect(result.platforms).toEqual(original.platforms);
      expect(result.add_apps).toEqual(original.add_apps);
    });

    it('preserves local data through FPFSS mapping', () => {
      const original = game();
      const fpfss = mapLocalToFpfssGame(original);
      const result = mapFpfssGameToLocal(fpfss, original.owner);

      expect(result).toMatchObject({
        id: original.id,
        title: original.title,
        platforms: original.platforms,
        tags: original.tags,
        owner: original.owner,
        ruffleSupport: original.ruffleSupport,
        logoPath: original.logoPath,
        screenshotPath: original.screenshotPath,
      });
      expect(result.detailedTags).toEqual(original.detailedTags);
      expect(result.detailedPlatforms).toEqual(original.detailedPlatforms);
      expect(result.addApps).toEqual(original.addApps);
    });
  });
});
