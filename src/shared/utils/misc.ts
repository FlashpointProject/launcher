import { Content, Game, GameData } from 'flashpoint-launcher';

export function chunkArray<T>(array: T[], chunkSize: number): T[][] {
  const chunks: T[][] = [];

  for (let i = 0; i < array.length; i += chunkSize) {
    chunks.push(array.slice(i, i + chunkSize));
  }

  return chunks;
}

export function newGame(): Game {
  return {
    id: '',
    owner: 'local',
    library: '',
    title: '',
    alternateTitles: '',
    series: '',
    developer: '',
    publisher: '',
    primaryPlatform: '',
    platforms: [],
    dateAdded: (new Date()).toISOString(),
    dateModified: (new Date()).toISOString(),
    detailedPlatforms: [],
    playMode: '',
    status: '',
    notes: '',
    tags: [],
    detailedTags: [],
    source: '',
    legacyApplicationPath: '',
    legacyLaunchCommand: '',
    releaseDate: '',
    version: '',
    originalDescription: '',
    language: '',
    activeDataId: 0,
    activeDataOnDisk: false,
    lastPlayed: (new Date()).toISOString(),
    playtime: 0,
    playCounter: 0,
    activeGameConfigId: 0,
    activeGameConfigOwner: '',
    archiveState: 0,
    gameData: [],
    addApps: [],
    logoPath: '',
    screenshotPath: '',
    ruffleSupport: '',
  };
}

export function getGameDataFilename(data: GameData) {
  const cleanDate = data.dateAdded.includes('T') ? data.dateAdded : `${data.dateAdded} +0000 UTC`;
  return `${data.gameId}-${(new Date(cleanDate)).getTime()}.zip`;
}

export function mapRuffleSupportString(rs: string) {
  switch (rs) {
    case '':
      return 'None';
    case 'standalone':
      return 'Standalone';
    case 'launcher':
      return 'Launcher Embed';
    default:
      return 'Broken Value';
  }
}

export function isGame(content?: Content | Game): content is Game {
  return content !== undefined && 'legacyApplicationPath' in content;
}
