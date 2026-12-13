import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockState } = vi.hoisted(() => ({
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
  onUpdateCurationFile: vi.fn(),
  onRemoveCurationFile: vi.fn(),
}));

import { startFileServer } from './FileServer';

describe('file server', () => {
  let root: string;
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
  });
});
