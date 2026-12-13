import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { FPFSS_INFO_FILENAME } from '@shared/curate/fpfss';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  getCurationFpfssInfo,
  parseCurationFpfssInfo,
  saveCurationFpfssInfo,
} from './fpfss';

describe('curation FPFSS info', () => {
  let folder: string;

  beforeEach(() => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-fpfss-info-'));
  });

  afterEach(() => {
    fs.rmSync(folder, { recursive: true, force: true });
  });

  describe('parseCurationFpfssInfo', () => {
    it('parses id and source id', () => {
      expect(parseCurationFpfssInfo({ id: 'game-id', sourceId: 'source-id' })).toEqual({
        id: 'game-id',
        sourceId: 'source-id',
      });
    });

    it('defaults the id when it is missing', () => {
      expect(parseCurationFpfssInfo({})).toEqual({
        id: 'flashpoint-archive',
        sourceId: '',
      });
    });

    it('coerces values to strings', () => {
      expect(parseCurationFpfssInfo({ id: 123 })).toEqual({
        id: '123',
        sourceId: '',
      });
    });
  });

  describe('file persistence', () => {
    it('returns null when the info file is missing', async () => {
      await expect(getCurationFpfssInfo(folder)).resolves.toBeNull();
    });

    it('saves and loads info', async () => {
      await saveCurationFpfssInfo(folder, { id: 'game-id', sourceId: '' });

      await expect(getCurationFpfssInfo(folder)).resolves.toEqual({
        id: 'game-id',
        sourceId: '',
      });
    });

    it('writes a valid info file', async () => {
      await saveCurationFpfssInfo(folder, { id: 'game-id', sourceId: '' });

      const infoPath = path.join(folder, FPFSS_INFO_FILENAME);
      expect(fs.existsSync(infoPath)).toBe(true);
      expect(JSON.parse(fs.readFileSync(infoPath, 'utf-8'))).toEqual(expect.objectContaining({
        sourceId: expect.any(String),
      }));
    });

    it('returns null for malformed info files', async () => {
      fs.writeFileSync(path.join(folder, FPFSS_INFO_FILENAME), '{not json');

      await expect(getCurationFpfssInfo(folder)).resolves.toBeNull();
    });

    it('preserves a non-default sourceId through save and load', async () => {
      await saveCurationFpfssInfo(folder, { id: 'game-id', sourceId: 'source-id' });

      await expect(getCurationFpfssInfo(folder)).resolves.toEqual({
        id: 'game-id',
        sourceId: 'source-id',
      });
    });
  });
});
