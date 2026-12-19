import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as YAML from 'yaml';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { saveCuration } from './write';

describe('saveCuration', () => {
  let folder: string;

  beforeEach(() => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-curation-write-'));
  });

  afterEach(() => {
    fs.rmSync(folder, { recursive: true, force: true });
  });

  it('trims whitespace from saved meta fields without mutating the curation', async () => {
    const curation: any = {
      folder: 'test-curation',
      uuid: '  uuid  ',
      group: '  group  ',
      fpfssInfo: null,
      game: {
        title: '  Title  ',
        developer: '\tDev\n',
        source: '  Source  ',
        tags: [{ name: '  Tag  ' }],
        platforms: [{ name: '  Flash  ' }],
      },
      addApps: [
        { heading: '  Ignored  ', applicationPath: ':extras:', launchCommand: '  extras.cmd  ' },
        { heading: '  My App  ', applicationPath: '  app.exe  ', launchCommand: '  run  ' },
      ],
    };

    await saveCuration(folder, curation);

    const meta = YAML.parse(fs.readFileSync(path.join(folder, 'meta.yaml'), 'utf-8'));
    expect(meta['Title']).toBe('Title');
    expect(meta['Developer']).toBe('Dev');
    expect(meta['Source']).toBe('Source');
    expect(meta['Tags']).toBe('Tag');
    expect(meta['Platforms']).toBe('Flash');
    expect(meta['UUID']).toBe('uuid');
    expect(meta['Group']).toBe('group');
    expect(meta['Additional Applications']['Extras']).toBe('extras.cmd');
    expect(meta['Additional Applications']['My App']).toEqual({
      'Heading': 'My App',
      'Application Path': 'app.exe',
      'Launch Command': 'run',
    });

    // In-memory curation is left untouched
    expect(curation.game.title).toBe('  Title  ');
    expect(curation.game.source).toBe('  Source  ');
  });
});
