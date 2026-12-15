import { APP_TITLE } from '@shared/constants';
import * as fs from 'fs-extra';
import * as path from 'node:path';
import { uuid } from './util/uuid';

type DatabaseLocation = 'data' | 'appData';

type DatabaseStorageMarker = {
  instanceKey: string;
  location: DatabaseLocation;
};

const MARKER_FILENAME = '.database-storage.json';
const DATABASE_SUFFIXES = ['-wal', '-shm', ''] as const;
const UUID_PATTERN = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export async function resolveDatabasePath(
  dataDatabasePath: string,
  appDataPath: string,
  launcherPath: string,
  useAppData: boolean,
  onMigrationStatus?: (inProgress: boolean) => void
): Promise<string> {
  const markerPath = path.join(launcherPath, MARKER_FILENAME);
  let marker = await readMarker(markerPath);

  if (!marker && !useAppData) {
    return dataDatabasePath;
  }

  if (!marker) {
    marker = {
      instanceKey: uuid(),
      location: 'data',
    };
    await writeMarker(markerPath, marker);
  }

  const targetLocation: DatabaseLocation = useAppData ? 'appData' : 'data';
  const appDataDatabasePath = path.join(appDataPath, APP_TITLE, marker.instanceKey, 'flashpoint.sqlite');
  const targetPath = targetLocation === 'data' ? dataDatabasePath : appDataDatabasePath;
  const sourcePath = marker.location === 'data' ? dataDatabasePath : appDataDatabasePath;
  const migrate = async (source: string, target: string) => {
    onMigrationStatus?.(true);
    try {
      await copyDatabaseFiles(source, target);
      marker.location = targetLocation;
      await writeMarker(markerPath, marker);
      await removeDatabaseFiles(source);
    } finally {
      onMigrationStatus?.(false);
    }
  };

  if (sourcePath !== targetPath && await fs.pathExists(sourcePath)) {
    await migrate(sourcePath, targetPath);
  } else if (!(await fs.pathExists(targetPath))) {
    const alternatePath = targetPath === dataDatabasePath ? appDataDatabasePath : dataDatabasePath;
    if (await fs.pathExists(alternatePath)) {
      await migrate(alternatePath, targetPath);
    } else if (marker.location !== targetLocation) {
      marker.location = targetLocation;
      await writeMarker(markerPath, marker);
    }
  } else if (marker.location !== targetLocation) {
    marker.location = targetLocation;
    await writeMarker(markerPath, marker);
  }

  return targetPath;
}

async function readMarker(markerPath: string): Promise<DatabaseStorageMarker | undefined> {
  if (!(await fs.pathExists(markerPath))) {
    return undefined;
  }

  let marker: unknown;
  try {
    marker = JSON.parse(await fs.readFile(markerPath, 'utf8'));
  } catch (error) {
    throw new Error(`Failed to read database storage marker "${markerPath}": ${error}`);
  }

  if (!isDatabaseStorageMarker(marker)) {
    throw new Error(`Invalid database storage marker "${markerPath}"`);
  }

  return marker;
}

function isDatabaseStorageMarker(value: unknown): value is DatabaseStorageMarker {
  return typeof value === 'object' &&
    value !== null &&
    'instanceKey' in value &&
    typeof value.instanceKey === 'string' &&
    UUID_PATTERN.test(value.instanceKey) &&
    'location' in value &&
    (value.location === 'data' || value.location === 'appData');
}

async function writeMarker(markerPath: string, marker: DatabaseStorageMarker): Promise<void> {
  await fs.ensureDir(path.dirname(markerPath));
  const tempPath = `${markerPath}.${uuid()}.tmp`;
  try {
    await fs.writeFile(tempPath, JSON.stringify(marker, null, 2));
    await fs.rename(tempPath, markerPath);
  } catch (error) {
    await fs.remove(tempPath);
    throw new Error(`Failed to write database storage marker "${markerPath}": ${error}`);
  }
}

async function copyDatabaseFiles(sourcePath: string, targetPath: string): Promise<void> {
  await fs.ensureDir(path.dirname(targetPath));
  const transferId = uuid();
  const stagedFiles: Array<{ source: string; target: string; temp?: string }> = [];

  try {
    for (const suffix of DATABASE_SUFFIXES) {
      const source = `${sourcePath}${suffix}`;
      const target = `${targetPath}${suffix}`;
      if (await fs.pathExists(source)) {
        const temp = `${target}.${transferId}.tmp`;
        stagedFiles.push({ source, target, temp });
        await fs.copyFile(source, temp);
      } else {
        stagedFiles.push({ source, target });
      }
    }

    for (const { target, temp } of stagedFiles) {
      if (await fs.pathExists(target)) {
        await fs.unlink(target);
      }
      if (temp) {
        await fs.rename(temp, target);
      }
    }
  } catch (error) {
    await Promise.all(stagedFiles.map(({ temp }) => temp ? fs.remove(temp) : Promise.resolve()));
    throw new Error(`Failed to copy database from "${sourcePath}" to "${targetPath}": ${error}`);
  }
}

async function removeDatabaseFiles(databasePath: string): Promise<void> {
  for (const suffix of DATABASE_SUFFIXES) {
    const filePath = `${databasePath}${suffix}`;
    if (await fs.pathExists(filePath)) {
      await fs.unlink(filePath);
    }
  }
}
