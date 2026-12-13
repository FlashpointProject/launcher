import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('..', () => ({
  fpDatabase: {},
  checkAndDownloadGameData: vi.fn(),
  extractFullPromise: vi.fn(),
}));

vi.mock('@back/rust', () => ({
  genContentTree: vi.fn(),
  copyFolder: vi.fn(),
}));

vi.mock('@back/dns', () => ({
  axios: { get: vi.fn() },
}));

vi.mock('./fpfss', () => ({
  getCurationFpfssInfo: vi.fn(),
}));

vi.mock('./parse', () => ({
  loadCurationIndexImage: vi.fn(),
}));

vi.mock('./read', () => ({
  readCurationMeta: vi.fn(),
}));

vi.mock('./write', () => ({
  saveCuration: vi.fn(),
}));

import { genCurationWarnings } from './util';

const FOLDER = 'test-curation';

function tag(id: number, name: string) {
  return {
    id,
    name,
    category: 'genre',
    description: '',
    dateModified: '2020-01-01T00:00:00.000Z',
    aliases: [],
  } as any;
}

function curation(overrides: Record<string, any> = {}) {
  return {
    folder: FOLDER,
    uuid: 'uuid',
    group: '',
    game: {
      title: 'Test Game',
      applicationPath: ':app:',
      platforms: [{ id: 1, name: 'Flash' }],
      launchCommand: 'http://example.com/game.html',
      source: 'Source',
      tags: [tag(1, 'Action')],
      library: 'arcade',
      status: 'Playable',
      notes: '',
      releaseDate: '2000-01-01',
    },
    addApps: [],
    thumbnail: { exists: true, version: 0 },
    screenshot: { exists: true, version: 0 },
    ...overrides,
  } as any;
}

function suggestions() {
  return {
    library: ['arcade', 'themed'],
    platforms: ['Flash'],
    playMode: [],
    status: [],
    applicationPath: [],
    tags: [],
  } as any;
}

function createEmitter() {
  return { fire: vi.fn(async () => {}) } as any;
}

describe('genCurationWarnings', () => {
  let fpPath: string;

  beforeEach(() => {
    fpPath = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-curation-warnings-'));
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

  function createContentFile(relativePath: string) {
    const filePath = path.join(fpPath, 'Curations', 'Working', FOLDER, 'content', relativePath);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, 'content');
  }

  function warningsFor(overrides: Record<string, any> = {}, emit?: any) {
    return genCurationWarnings(
      curation(overrides),
      fpPath,
      suggestions(),
      {} as any,
      emit || createEmitter(),
    );
  }

  it('reports no warnings for a complete curation', async () => {
    createContentFile('example.com/game.html');

    await expect(warningsFor()).resolves.toEqual({
      fieldWarnings: [],
      writtenWarnings: [],
    });
  });

  it('reports missing required fields', async () => {
    const result = await warningsFor({
      game: {},
      thumbnail: { exists: false, version: 0 },
      screenshot: { exists: false, version: 0 },
    });

    expect(result.writtenWarnings).toEqual(expect.arrayContaining([
      'noTitle',
      'noApplicationPath',
      'noPlatforms',
      'noLaunchCommand',
      'noSource',
      'nonExistingLibrary',
      'noTags',
      'noLogo',
      'noScreenshot',
    ]));
    expect(result.fieldWarnings).toEqual(expect.arrayContaining([
      'title',
      'applicationPath',
      'platforms',
      'source',
      'library',
      'tags',
    ]));
  });

  it('requires notes for Hacked and Partial statuses', async () => {
    const hacked = await warningsFor({
      game: { ...curation().game, status: 'Hacked', notes: '' },
    });
    expect(hacked.writtenWarnings).toContain('documentStatus');

    const documented = await warningsFor({
      game: { ...curation().game, status: 'Hacked', notes: 'Documented' },
    });
    expect(documented.writtenWarnings).not.toContain('documentStatus');
  });

  it('maps documentStatus to the notes field', async () => {
    const result = await warningsFor({
      game: { ...curation().game, status: 'Hacked', notes: '' },
    });

    expect(result.fieldWarnings).toContain('notes');
  });

  it('rejects an invalid release date', async () => {
    const result = await warningsFor({
      game: { ...curation().game, releaseDate: '2000-13-45' },
    });

    expect(result.writtenWarnings).toContain('releaseDateInvalid');
    expect(result.fieldWarnings).toContain('releaseDate');
  });

  it('warns when an application path does not exist', async () => {
    const result = await warningsFor({
      game: { ...curation().game, applicationPath: 'missing/path.exe' },
    });

    expect(result.writtenWarnings).toContain('unusedApplicationPath');
    expect(result.fieldWarnings).toContain('applicationPath');
  });

  it('does not warn for application paths that exist', async () => {
    const appPath = path.join(fpPath, 'app.exe');
    fs.writeFileSync(appPath, 'app');

    const result = await warningsFor({
      game: { ...curation().game, applicationPath: 'app.exe' },
    });

    expect(result.writtenWarnings).not.toContain('unusedApplicationPath');
  });

  it('warns when the library does not exist in suggestions', async () => {
    const result = await warningsFor({
      game: { ...curation().game, library: 'unknown' },
    });

    expect(result.writtenWarnings).toContain('nonExistingLibrary');
    expect(result.fieldWarnings).toContain('library');
  });

  it('warns when the launch command uses a non-HTTP protocol', async () => {
    createContentFile('example.com/game.html');
    const result = await warningsFor({
      game: { ...curation().game, launchCommand: 'ftp://example.com/game.html' },
    });

    expect(result.writtenWarnings).toContain('ilc_notHttp');
    expect(result.writtenWarnings).not.toContain('ilc_nonExistant');
    expect(result.fieldWarnings).toContain('launchCommand');
  });

  it('warns when the launch command target does not exist', async () => {
    const result = await warningsFor({
      game: { ...curation().game, launchCommand: 'http://example.com/missing.html' },
    });

    expect(result.writtenWarnings).toContain('ilc_nonExistant');
    expect(result.fieldWarnings).toContain('launchCommand');
  });

  it('deduplicates field warnings', async () => {
    const result = await warningsFor({
      game: { ...curation().game, launchCommand: 'ftp://example.com/missing.html' },
    });

    expect(result.writtenWarnings).toEqual(expect.arrayContaining(['ilc_notHttp', 'ilc_nonExistant']));
    expect(result.fieldWarnings.filter(w => w === 'launchCommand')).toHaveLength(1);
  });

  it('lets extensions add and change warnings', async () => {
    createContentFile('example.com/game.html');
    const emitter = {
      fire: vi.fn(async (mutable: any) => {
        mutable.warnings.writtenWarnings.push('extensionWarning');
        mutable.warnings.fieldWarnings.push('title', 'extensionField');
      }),
    } as any;

    const result = await warningsFor({}, emitter);

    expect(result.writtenWarnings).toEqual(['extensionWarning']);
    expect(result.fieldWarnings).toEqual(expect.arrayContaining(['extensionField']));
    expect(result.fieldWarnings.filter(w => w === 'extensionField')).toHaveLength(1);
  });
});
