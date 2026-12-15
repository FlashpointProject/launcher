import { APP_TITLE } from '@shared/constants';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resolveDatabasePath } from './DatabaseStorage';

describe('resolveDatabasePath', () => {
  let tempDir: string;
  let launcherPath: string;
  let dataDatabasePath: string;
  let appDataPath: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-database-storage-test-'));
    launcherPath = path.join(tempDir, 'Launcher');
    dataDatabasePath = path.join(tempDir, 'Data', 'flashpoint.sqlite');
    appDataPath = path.join(tempDir, 'AppData');
    fs.mkdirSync(launcherPath, { recursive: true });
    fs.mkdirSync(path.dirname(dataDatabasePath), { recursive: true });
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('moves the database to and from a per-install application-data folder', async () => {
    fs.writeFileSync(dataDatabasePath, 'database contents');
    fs.writeFileSync(`${dataDatabasePath}-wal`, 'wal contents');
    const migrationStatuses: boolean[] = [];

    const appDataDatabasePath = await resolveDatabasePath(
      dataDatabasePath,
      appDataPath,
      launcherPath,
      true,
      inProgress => migrationStatuses.push(inProgress)
    );
    const marker = JSON.parse(fs.readFileSync(path.join(launcherPath, '.database-storage.json'), 'utf8'));

    expect(migrationStatuses).toEqual([true, false]);
    expect(path.dirname(appDataDatabasePath)).toBe(path.join(appDataPath, APP_TITLE, marker.instanceKey));
    expect(marker.location).toBe('appData');
    expect(fs.readFileSync(appDataDatabasePath, 'utf8')).toBe('database contents');
    expect(fs.readFileSync(`${appDataDatabasePath}-wal`, 'utf8')).toBe('wal contents');
    expect(fs.existsSync(dataDatabasePath)).toBe(false);
    expect(fs.existsSync(`${dataDatabasePath}-wal`)).toBe(false);

    const restoredDatabasePath = await resolveDatabasePath(dataDatabasePath, appDataPath, launcherPath, false);

    expect(restoredDatabasePath).toBe(dataDatabasePath);
    expect(fs.readFileSync(dataDatabasePath, 'utf8')).toBe('database contents');
    expect(fs.readFileSync(`${dataDatabasePath}-wal`, 'utf8')).toBe('wal contents');
    expect(fs.existsSync(appDataDatabasePath)).toBe(false);
  });

  it('keeps using Data by default without creating an installation key', async () => {
    fs.writeFileSync(dataDatabasePath, 'database contents');

    const result = await resolveDatabasePath(dataDatabasePath, appDataPath, launcherPath, false);

    expect(result).toBe(dataDatabasePath);
    expect(fs.existsSync(path.join(launcherPath, '.database-storage.json'))).toBe(false);
  });
});
