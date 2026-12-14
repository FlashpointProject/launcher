import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockState, mockOnUpdateCurationFile, mockOnRemoveCurationFile } = vi.hoisted(() => ({
  mockOnUpdateCurationFile: vi.fn(),
  mockOnRemoveCurationFile: vi.fn(),
  mockState: {
    config: { flashpointPath: '' },
    preferences: {
      imageFolderPath: 'Images',
      logoFolderPath: 'Logos',
      jsonFolderPath: 'JSON',
      onDemandImages: false,
      onDemandImagesCompressed: false,
      onDemandBaseUrl: 'http://images/',
      currentLogoSet: '',
      followFileServerSymlinks: false,
    },
    registry: {
      logoSets: new Map(),
      themes: new Map(),
    },
    extensionsService: {
      getExtension: vi.fn(async () => undefined),
    },
    loadedCurations: [] as any[],
    isDev: true,
    isElectron: false,
    exePath: '',
  },
}));

vi.mock('..', () => ({
  state: mockState,
  loadCurationArchive: vi.fn(),
  onUpdateCurationFile: mockOnUpdateCurationFile,
  onRemoveCurationFile: mockOnRemoveCurationFile,
}));

import { startFileServer } from './FileServer';

function canCreateSymlinks(): boolean {
  const probe = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-symlink-probe-'));
  try {
    const target = path.join(probe, 'target');
    fs.writeFileSync(target, '');
    fs.symlinkSync(target, path.join(probe, 'link'));
    return true;
  } catch {
    return false;
  } finally {
    fs.rmSync(probe, { recursive: true, force: true });
  }
}

const symlinksSupported = canCreateSymlinks();
const symlinkIt = symlinksSupported ? it : it.skip;

describe('file server', () => {
  let root: string;
  let outside: string;
  let escapeImageUrl: string;
  let escapeCurationUrl: string;
  let app: Awaited<ReturnType<typeof startFileServer>>;

  beforeAll(async () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-file-server-'));
    mockState.config.flashpointPath = root;
    fs.mkdirSync(path.join(root, 'Images'), { recursive: true });
    fs.writeFileSync(path.join(root, 'Images', 'logo.png'), 'logo-content');
    fs.mkdirSync(path.join(root, 'Images-backup'), { recursive: true });
    fs.writeFileSync(path.join(root, 'Images-backup', 'secret.txt'), 'outside-content');
    fs.mkdirSync(path.join(root, 'JSON'), { recursive: true });
    fs.writeFileSync(path.join(root, 'JSON', 'credits.json'), '{"credits":true}');
    fs.mkdirSync(path.join(root, 'Curations', 'Working', 'c1', 'content'), { recursive: true });
    fs.writeFileSync(path.join(root, 'Curations', 'Working', 'c1', 'logo.png'), 'curation-logo');
    fs.writeFileSync(path.join(root, 'Curations', 'Working', 'c1', 'content', 'game.html'), 'game');
    fs.writeFileSync(path.join(root, 'Curations', 'Working', 'c1', 'secret.txt'), 'curation-secret');
    fs.mkdirSync(path.join(root, 'Curations', 'Working', 'c1-evil'), { recursive: true });
    fs.writeFileSync(path.join(root, 'Curations', 'Working', 'c1-evil', 'secret.txt'), 'curation-outside');
    fs.mkdirSync(path.join(root, 'Themes', 'Eddsworld', 'fonts'), { recursive: true });
    fs.writeFileSync(path.join(root, 'Themes', 'Eddsworld', 'fonts', 'eddsfont.ttf'), 'font-content');
    mockState.registry.themes.set('Eddsworld', {
      id: 'Eddsworld',
      basePath: path.join(root, 'Themes'),
      themePath: 'Eddsworld',
      entryPath: 'theme.css',
      files: [],
      meta: {},
    } as any);

    // A folder next to the Flashpoint root, only reachable by leaving it with ".."
    outside = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-file-server-outside-'));
    fs.writeFileSync(path.join(outside, 'secret.txt'), 'outside-root-content');
    const outsideName = encodeURIComponent(path.basename(outside));
    escapeImageUrl = `/images/%2e%2e%2f%2e%2e%2f${outsideName}%2fsecret.txt`;
    escapeCurationUrl = `/curations/c1/content/%2e%2e%2f%2e%2e%2f%2e%2e%2f%2e%2e%2f%2e%2e%2f${outsideName}%2fsecret.txt`;

    if (symlinksSupported) {
      const imageFolder = path.join(root, 'Images');
      fs.symlinkSync(path.join(outside, 'secret.txt'), path.join(imageFolder, 'link.txt'));
      fs.symlinkSync(outside, path.join(imageFolder, 'linkdir'));
      fs.symlinkSync(path.join(imageFolder, 'logo.png'), path.join(imageFolder, 'inner-link.png'));
      fs.symlinkSync(path.join(outside, 'secret.txt'), path.join(root, 'Curations', 'Working', 'c1', 'content', 'link.html'));
    }

    mockState.loadedCurations = [{ folder: 'c1' }];

    app = await startFileServer();
  });

  beforeEach(() => {
    vi.stubGlobal('log', {
      trace: vi.fn(),
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    });
  });

  afterAll(async () => {
    await app.close();
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(outside, { recursive: true, force: true });
    vi.unstubAllGlobals();
  });

  describe('images', () => {
    it('serves an existing image', async () => {
      const res = await app.inject({ method: 'GET', url: '/images/logo.png' });

      expect(res.statusCode).toBe(200);
      expect(res.body).toBe('logo-content');
    });

    it('returns 404 for a missing image when on-demand images are off', async () => {
      const res = await app.inject({ method: 'GET', url: '/images/missing.png' });

      expect(res.statusCode).toBe(404);
    });

    it('stores an uploaded image', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/images/uploaded.png',
        headers: { 'content-type': 'application/octet-stream' },
        payload: Buffer.from('uploaded-content'),
      });

      expect(res.statusCode).toBe(200);
      expect(fs.readFileSync(path.join(root, 'Images', 'uploaded.png'), 'utf-8')).toBe('uploaded-content');
    });

    it('rejects an encoded traversal into a sibling folder', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/images/%2e%2e%2fImages-backup%2fsecret.txt',
      });

      expect(res.statusCode).toBe(403);
      expect(res.body).not.toBe('outside-content');
    });

    it('rejects a request that escapes the flashpoint path', async () => {
      const res = await app.inject({ method: 'GET', url: escapeImageUrl });

      expect(res.statusCode).toBe(403);
      expect(res.body).not.toBe('outside-root-content');
    });

    symlinkIt('does not follow symlinks by default', async () => {
      const file = await app.inject({ method: 'GET', url: '/images/link.txt' });
      expect(file.statusCode).toBe(403);
      expect(file.body).not.toBe('outside-root-content');

      const dir = await app.inject({ method: 'GET', url: '/images/linkdir/secret.txt' });
      expect(dir.statusCode).toBe(403);
      expect(dir.body).not.toBe('outside-root-content');

      const inner = await app.inject({ method: 'GET', url: '/images/inner-link.png' });
      expect(inner.statusCode).toBe(403);
      expect(inner.body).not.toBe('logo-content');
    });

    symlinkIt('does not write through symlinks by default', async () => {
      mockOnUpdateCurationFile.mockClear();

      const image = await app.inject({
        method: 'POST',
        url: '/images/link.txt',
        headers: { 'content-type': 'application/octet-stream' },
        payload: Buffer.from('overwritten'),
      });
      expect(image.statusCode).toBe(403);
      expect(fs.readFileSync(path.join(outside, 'secret.txt'), 'utf-8')).toBe('outside-root-content');

      const update = await app.inject({
        method: 'POST',
        url: '/curations/c1/content/link.html',
        headers: { 'content-type': 'application/octet-stream' },
        payload: Buffer.from('overwritten'),
      });
      expect(update.statusCode).toBe(403);
      expect(mockOnUpdateCurationFile).not.toHaveBeenCalled();

      mockOnRemoveCurationFile.mockClear();
      const remove = await app.inject({ method: 'DELETE', url: '/curations/c1/content/link.html' });
      expect(remove.statusCode).toBe(403);
      expect(mockOnRemoveCurationFile).not.toHaveBeenCalled();
    });
  });

  describe('themes', () => {
    it('serves theme fonts with CORS headers', async () => {
      const res = await app.inject({ method: 'GET', url: '/Themes/Eddsworld/fonts/eddsfont.ttf' });

      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toBe('font/ttf');
      expect(res.headers['access-control-allow-origin']).toBe('*');
      expect(res.body).toBe('font-content');
    });
  });

  describe('cors', () => {
    it('answers preflight requests for file uploads', async () => {
      const res = await app.inject({
        method: 'OPTIONS',
        url: '/curations/c1/logo.png',
        headers: {
          origin: 'http://localhost:9000',
          'access-control-request-method': 'POST',
          'access-control-request-headers': 'content-type, x-launcher-version',
        },
      });

      expect(res.statusCode).toBe(204);
      expect(res.headers['access-control-allow-origin']).toBe('*');
      expect(res.headers['access-control-allow-methods']).toContain('POST');
      expect(res.headers['access-control-allow-headers']).toBe('content-type, x-launcher-version');
    });

    it('includes CORS headers on file uploads', async () => {
      mockOnUpdateCurationFile.mockResolvedValue(undefined);
      const res = await app.inject({
        method: 'POST',
        url: '/curations/c1/logo.png',
        headers: {
          origin: 'http://localhost:9000',
          'content-type': 'application/octet-stream',
        },
        payload: Buffer.from('uploaded-logo'),
      });

      expect(res.statusCode).toBe(200);
      expect(res.headers['access-control-allow-origin']).toBe('*');
    });
  });

  describe('credits', () => {
    it('serves credits.json', async () => {
      const res = await app.inject({ method: 'GET', url: '/credits.json' });

      expect(res.statusCode).toBe(200);
      expect(res.body).toBe('{"credits":true}');
    });

    it('returns 404 for missing credits', async () => {
      fs.renameSync(path.join(root, 'JSON', 'credits.json'), path.join(root, 'JSON', 'credits.bak'));
      try {
        const res = await app.inject({ method: 'GET', url: '/credits.json' });
        expect(res.statusCode).toBe(404);
      } finally {
        fs.renameSync(path.join(root, 'JSON', 'credits.bak'), path.join(root, 'JSON', 'credits.json'));
      }
    });
  });

  describe('curations', () => {
    it('serves whitelisted curation files and content', async () => {
      const logo = await app.inject({ method: 'GET', url: '/curations/c1/logo.png' });
      expect(logo.statusCode).toBe(200);
      expect(logo.body).toBe('curation-logo');

      const content = await app.inject({ method: 'GET', url: '/curations/c1/content/game.html' });
      expect(content.statusCode).toBe(200);
      expect(content.body).toBe('game');
    });

    it('rejects non-whitelisted curation files', async () => {
      const res = await app.inject({ method: 'GET', url: '/curations/c1/secret.txt' });

      expect(res.statusCode).toBe(403);
    });

    it('rejects unknown curations', async () => {
      const res = await app.inject({ method: 'GET', url: '/curations/unknown/logo.png' });

      expect(res.statusCode).toBe(403);
    });

    it('rejects a traversal into a sibling curation folder', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/curations/c1/content/%2e%2e%2f%2e%2e%2fc1-evil%2fsecret.txt',
      });

      expect(res.statusCode).toBe(403);
      expect(res.body).not.toBe('curation-outside');
    });

    it('rejects a request that escapes the flashpoint path', async () => {
      const res = await app.inject({ method: 'GET', url: escapeCurationUrl });

      expect(res.statusCode).toBe(403);
      expect(res.body).not.toBe('outside-root-content');
    });

    symlinkIt('does not follow symlinked curation content by default', async () => {
      const res = await app.inject({ method: 'GET', url: '/curations/c1/content/link.html' });

      expect(res.statusCode).toBe(403);
      expect(res.body).not.toBe('outside-root-content');
    });
  });

  describe('when following symlinks is enabled', () => {
    beforeEach(() => {
      mockState.preferences.followFileServerSymlinks = true;
    });

    afterEach(() => {
      mockState.preferences.followFileServerSymlinks = false;
    });

    symlinkIt('serves files through symlinks', async () => {
      const file = await app.inject({ method: 'GET', url: '/images/link.txt' });
      expect(file.statusCode).toBe(200);
      expect(file.body).toBe('outside-root-content');

      const dir = await app.inject({ method: 'GET', url: '/images/linkdir/secret.txt' });
      expect(dir.statusCode).toBe(200);
      expect(dir.body).toBe('outside-root-content');

      const inner = await app.inject({ method: 'GET', url: '/images/inner-link.png' });
      expect(inner.statusCode).toBe(200);
      expect(inner.body).toBe('logo-content');

      const curation = await app.inject({ method: 'GET', url: '/curations/c1/content/link.html' });
      expect(curation.statusCode).toBe(200);
      expect(curation.body).toBe('outside-root-content');
    });
  });
});
