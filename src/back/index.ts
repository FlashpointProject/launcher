import { BackIn, BackInit, BackInitArgs, BackOut, BackResParams, ComponentState, DownloadDetails } from '@shared/back/types';
import { getCurationFolder } from '@shared/curate/util';
import { LogoSet } from '@shared/extensions/interfaces';
import { RecursivePartial } from '@shared/interfaces';
import { getDefaultLocalization } from '@shared/lang';
import { LogLevel } from '@shared/Log/interface';
import { PreferencesFile } from '@shared/preferences/PreferencesFile';
import { defaultPreferencesData } from '@shared/preferences/util';
import { Theme } from '@shared/ThemeFile';
import {
  createErrorProxy, deepCopy,
  removeFileExtension,
  stringifyArray
} from '@shared/Util';
import { FPA_VERSION, VERSION } from '@shared/version';
import * as child_process from 'child_process';
import { EventEmitter } from 'events';
import * as flashpoint from 'flashpoint-launcher';
import * as fs from 'fs-extra';
import { Progress, add, extractFull } from 'node-7z';
import * as os from 'os';
import * as path from 'path';
import 'reflect-metadata';
import { genCurationWarnings, loadCurationFolder } from './curate/util';
// Required for the DB Models to function
import { FlashpointArchive, enableDebug, loggerSusbcribe } from '@fparchive/flashpoint-archive';
import { MultiZipReader } from '@fparchive/multi-zip-reader';
import {
  CURATIONS_FOLDER_EXPORTED,
  CURATIONS_FOLDER_EXTRACTING,
  CURATIONS_FOLDER_TEMP,
  CURATIONS_FOLDER_TEMPLATES,
  CURATIONS_FOLDER_WORKING,
  CURATION_META_FILENAMES
} from '@shared/constants';
import { formatString } from '@shared/utils/StringFormatter';
import { UnrecoverableError } from 'flashpoint-launcher-renderer';
import { parseArgs } from 'node:util';
import { Tail } from 'tail';
import { ConfigFile } from './ConfigFile';
import { CONFIG_FILENAME, DISCORD_LINK, EXT_CONFIG_FILENAME, PREFERENCES_FILENAME, SERVICES_SOURCE, WIKI_AV_TROUBLESHOOTING } from './constants';
import { saveCurationFpfssInfo } from './curate/fpfss';
import { loadCurationIndexImage } from './curate/parse';
import { readCurationMeta } from './curate/read';
import { getAllApplicationPaths, getAllLibraries, getAllPlayModes, getAllStatuses } from './DatabaseCache';
import { downloadGameData } from './download';
import { Downloader } from './Downloader';
import { loadExecMappingsFile } from './Execs';
import { ExtConfigFile } from './ExtConfigFile';
import { ApiEmitter } from './extensions/ApiEmitter';
import { ExtensionService } from './extensions/ExtensionService';
import {
  FPLNodeModuleFactory,
  INodeModuleFactory,
  registerInterceptor
} from './extensions/NodeInterceptor';
import { Command, RegisteredMiddleware } from './extensions/types';
import { loadExtension } from './extensions/util';
import { webgameContentRunner } from './flashpoint/WebgameContentRunner';
import { GameDataProviderRaw } from './GameDataProvider';
import { InstancedAbortController } from './InstancedAbortController';
import { ManagedChildProcess } from './ManagedChildProcess';
import { SystemEnvMiddleware } from './middleware';
import { PlaylistFile } from './PlaylistFile';
import { registerRequestCallbacks } from './responses';
import { ServicesFile } from './ServicesFile';
import { SocketServer } from './SocketServer';
import { newSystemThemeWatcher, newThemeWatcher } from './Themes';
import { BackState } from './types';
import { resolveDatabasePath } from './DatabaseStorage';
import { awaitDialog } from './util/dialog';
import { EventQueue } from './util/EventQueue';
import { onDidInstallGameData, onDidRemoveGame, onDidRemovePlaylistGame, onDidUninstallGameData, onDidUpdateGame, onDidUpdatePlaylist, onDidUpdatePlaylistGame, onServiceChange, onWillImportCuration, onWillUninstallGameData } from './util/events';
import { SimpleDownloader, startFileServer } from './util/FileServer';
import { FolderWatcher } from './util/FolderWatcher';
import { dispose } from './util/lifecycle';
import { LogFile } from './util/LogFile';
import { logFactory } from './util/logging';
import { createContainer, exit, getMacPATH, langFilesToInfo, runService } from './util/misc';
import { uuid } from './util/uuid';
import { ComponentStatus, IBackProcessInfo, ILogoSet, LangFileContent } from 'flashpoint-launcher';
import { AddressInfo } from 'node:net';

export const VERBOSE = {
  enabled: false
};

export const fpDatabase = new FlashpointArchive();

// Make sure the process.send function is available
type Required<T> = T extends undefined ? never : T;
const send: Required<typeof process.send> = process.send
  ? process.send.bind(process)
  : (val: any) => true;

export const state: BackState = {
  startTime: Date.now(),
  readyForInit: false,
  ignoreQuit: false,
  runInit: false,
  isExit: false,
  isDev: false,
  isElectron: false,
  verbose: false,
  updateInProgress: false,
  logFile: createErrorProxy('logFile'),
  socketServer: new SocketServer(),
  curationsReady: false,
  onDemandImageDownloader: new SimpleDownloader(),
  fileServerPort: -1,
  fileServerDownloads: {
    queue: [],
    current: [],
  },
  fileServer: createErrorProxy('fileServer'),
  downloader: createErrorProxy('downloader'),
  preferences: createErrorProxy('preferences'),
  config: createErrorProxy('config'),
  extConfig: createErrorProxy('extConfig'),
  configFolder: createErrorProxy('configFolder'),
  appDataPath: createErrorProxy('appDataPath'),
  exePath: createErrorProxy('exePath'),
  localeCode: createErrorProxy('countryCode'),
  suggestions: createErrorProxy('suggestions'),
  acceptRemote: createErrorProxy('acceptRemote'),
  rawFlashpointPath: createErrorProxy('rawFlashpointPath'),
  customVersion: undefined,
  messageQueue: [],
  isHandling: false,
  init: {
    [BackInit.SERVICES]: false,
    [BackInit.DATABASE_READY]: false,
    [BackInit.DATABASE]: false,
    [BackInit.PLAYLISTS]: false,
    [BackInit.EXEC_MAPPINGS]: false,
    [BackInit.EXTENSIONS]: false,
  },
  initEmitter: new EventEmitter() as any,
  log: [],
  serviceInfo: undefined,
  services: new Map<string, ManagedChildProcess>(),
  languageWatcher: new FolderWatcher(),
  languageQueue: new EventQueue(),
  languages: [],
  languageContainer: getDefaultLocalization(), // Cache of the latest lang container - used by back when it needs lang strings
  themeState: {
    watchers: [],
    queue: new EventQueue()
  },
  playlists: [],
  execMappings: [],
  lastLinkedCurationKey: '',
  moduleInterceptor: {
    alternatives: [],
    factories: new Map<string, INodeModuleFactory>(),
  },
  apiEmitters: {
    onDidInit: new ApiEmitter<void>(),
    onDidConnect: new ApiEmitter<void>(),
    onLog: new ApiEmitter<flashpoint.ILogEntry>(),
    games: {
      onWillLaunchGame: new ApiEmitter<flashpoint.GameLaunchInfo>(),
      onWillLaunchAddApp: new ApiEmitter<flashpoint.AdditionalApp>(),
      onWillLaunchCurationGame: new ApiEmitter<flashpoint.GameLaunchInfo>(),
      onWillLaunchCurationAddApp: new ApiEmitter<flashpoint.AdditionalApp>(),
      onWillUninstallGameData: onWillUninstallGameData,
      onDidLaunchGame: new ApiEmitter<flashpoint.Game>(),
      onDidLaunchAddApp: new ApiEmitter<flashpoint.AdditionalApp>(),
      onDidLaunchCurationGame: new ApiEmitter<flashpoint.Game>(),
      onDidLaunchCurationAddApp: new ApiEmitter<flashpoint.AdditionalApp>(),
      onDidUpdateGame: onDidUpdateGame,
      onDidRemoveGame: onDidRemoveGame,
      onDidUpdatePlaylist: onDidUpdatePlaylist,
      onDidUpdatePlaylistGame: onDidUpdatePlaylistGame,
      onDidRemovePlaylistGame: onDidRemovePlaylistGame,
      onDidInstallGameData: onDidInstallGameData,
      onDidUninstallGameData: onDidUninstallGameData,
      onWillImportCuration: onWillImportCuration,
      onInterceptGetGame: new ApiEmitter<flashpoint.Game>(),
    },
    curations: {
      onCurationsReady: new ApiEmitter(),
      onDidCurationListChange: new ApiEmitter(),
      onDidCurationChange: new ApiEmitter(),
      onWillGenCurationWarnings: new ApiEmitter()
    },
    gameData: {
      onDidImportGameData: new ApiEmitter<flashpoint.GameData>(),
    },
    services: {
      onServiceNew: new ApiEmitter<flashpoint.ManagedChildProcess>(),
      onServiceRemove: new ApiEmitter<flashpoint.ManagedChildProcess>(),
      onServiceChange: onServiceChange,
    },
    ext: {
      onExtConfigChange: new ApiEmitter()
    }
  },
  status: {
    devConsole: ''
  },
  registry: {
    commands: new Map<string, Command>(),
    logoSets: new Map<string, LogoSet>(),
    themes: new Map<string, Theme>(),
    middlewares: new Map<string, RegisteredMiddleware>(),
    contentRunners: new Map<string, flashpoint.ContentRunner>(),
    dataSources: new Map<string, flashpoint.GameDataProvider>,
  },
  extensionsService: createErrorProxy('extensionsService'),
  sevenZipPath: '',
  loadedCurations: [],
  curationTemplates: [],
  platformAppPaths: {},
  writeLocks: 0,
  prefsQueue: new EventQueue(),
  componentStatuses: [],
  newDialogEvents: new EventEmitter(),
  resolveDialogEvents: new EventEmitter(),
  downloadController: new InstancedAbortController(),
  shortcuts: {},
  archiveData: new MultiZipReader(),
};

let initStartTime = performance.now();
function initTimestamp() {
  return `[+${Math.round(performance.now() - initStartTime)}ms]`;
}

main();

async function main() {
  registerRequestCallbacks(state, initialize);

  // Database manipulation
  // Anything that reads from the database and then writes to it (or a file) should go in this queue!
  // (Since it can cause rare race conditions that corrupts data permanently)
  state.socketServer.addQueue([
    // Settings
    BackIn.UPDATE_CONFIG,
    BackIn.UPDATE_PREFERENCES,
    // Game
    BackIn.SAVE_GAME,
    BackIn.DELETE_GAME,
    BackIn.DUPLICATE_GAME,
    BackIn.EXPORT_GAME,
    // Playlist
    BackIn.DUPLICATE_PLAYLIST,
    BackIn.IMPORT_PLAYLIST,
    BackIn.EXPORT_PLAYLIST,
    BackIn.GET_PLAYLISTS,
    BackIn.GET_PLAYLIST,
    BackIn.SAVE_PLAYLIST,
    BackIn.DELETE_PLAYLIST,
    BackIn.DELETE_ALL_PLAYLISTS,
    BackIn.ADD_PLAYLIST_GAME,
    BackIn.SAVE_PLAYLIST_GAME,
    BackIn.DELETE_PLAYLIST_GAME,
    BackIn.SAVE_LEGACY_PLATFORM,
    // Tags
    BackIn.GET_OR_CREATE_TAG,
    BackIn.SAVE_TAG,
    BackIn.DELETE_TAG,
    BackIn.MERGE_TAGS,
    BackIn.EXPORT_TAGS,
    BackIn.IMPORT_TAGS,
    // Tag Categories
    BackIn.SAVE_TAG_CATEGORY,
    BackIn.GET_TAG_CATEGORY_BY_ID,
    BackIn.DELETE_TAG_CATEGORY,
    // Curation
    BackIn.LAUNCH_CURATION,
    BackIn.LAUNCH_CURATION_ADDAPP,
    BackIn.CURATE_SYNC_CURATIONS,
    BackIn.CURATE_IMPORT,
    // ?
    BackIn.SYNC_TAGGED,
    // Meta Edits
    BackIn.EXPORT_META_EDIT,
    BackIn.IMPORT_META_EDITS,
  ]);

  const args = getArgs();
  const config: BackInitArgs = {
    configFolder: args['config-folder'],
    isDev: args.dev,
    verbose: args.verbose,
    // On windows you have to wait for app to be ready before you call app.getLocale() (so it will be sent later)
    localeCode: 'en',
    exePath: args['exe-path'],
    appDataPath: args['app-data-path'],
    acceptRemote: args['accept-remote'],
  };
  state.isElectron = args.electron;

  prepForInit(config);
  process.on('SIGTERM', () => { exit(state); });
  process.on('SIGINT', () => { exit(state); });
  process.on('disconnect', () => { exit(state); }); // (Exit when the main process does)
}

function getArgs() {
  // Parse command line arguments
  const { values: args } = parseArgs({
    args: process.argv.slice(2),
    options: {
      'electron': {
        type: 'boolean',
        default: false
      },
      'config-folder': {
        type: 'string',
        short: 'c',
        default: process.cwd()
      },
      'dev': {
        type: 'boolean',
        short: 'd',
        default: process.env.NODE_ENV === 'development'
      },
      'verbose': {
        type: 'boolean',
        short: 'v',
        default: false
      },
      'locale': {
        type: 'string',
        short: 'l',
        default: 'en'
      },
      'exe-path': {
        type: 'string',
        short: 'e',
        default: process.cwd()
      },
      'app-data-path': {
        type: 'string',
        default: process.env.APPDATA || (process.platform === 'win32'
          ? path.join(os.homedir(), 'AppData', 'Roaming')
          : process.platform === 'darwin'
            ? path.join(os.homedir(), 'Library', 'Application Support')
            : process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'))
      },
      'accept-remote': {
        type: 'boolean',
        short: 'r',
        default: false
      },
      'help': {
        type: 'boolean',
        short: 'h'
      }
    },
    allowPositionals: false
  });

  // Show help if requested
  if (args.help) {
    console.log(`
  Usage: node index.js [options]
  
  Options:
    --electron                  Running in Electron
    -c, --config-folder <path>  Configuration folder path (default: current directory)
    -d, --dev                   Enable development mode
    -v, --verbose               Enable verbose logging
    -l, --locale <code>         Locale code (default: en)
    -e, --exe-path <path>       Executable path (default: current directory)
    --app-data-path <path>      System application data folder
    -r, --accept-remote         Accept remote connections
    -h, --help                  Show this help message
      `);
    process.exit(0);
  }

  return args;
}

function registerExceptionCatchers() {
  const excepted = (error: UnrecoverableError) => {
    state.socketServer.broadcast(BackOut.UNRECOVERABLE_ERROR, error);
  };

  process.stdout.on('error', error => {
    // This can happen during shutdown and throw a frontend error. Still not really sure why, when it's in browser?
    if ((error as NodeJS.ErrnoException).code !== 'EPIPE') {
      throw error;
    }
  });

  process.on('uncaughtException', (error, origin) => {
    if (error instanceof Error) {
      excepted({
        header: origin === 'uncaughtException' ?  'Uncaught Exception' : 'Unhandled Rejection',
        message: error.message,
        type: error.name,
        stackTrace: error.stack
      });
    } else {
      excepted({
        header: 'Uncaught Exception',
        message: `${error}`,
      });
    }
  });
}

async function prepForInit(initConfig: BackInitArgs): Promise<void> {
  initStartTime = performance.now();
  console.log(`--- Build Version: ${VERSION} ---`);
  console.log(`Back - Initializing... ${initTimestamp()}`);

  state.isDev = initConfig.isDev;
  state.verbose = initConfig.verbose;
  state.configFolder = initConfig.configFolder;
  state.appDataPath = initConfig.appDataPath;
  state.localeCode = initConfig.localeCode;
  state.exePath = initConfig.exePath;
  state.acceptRemote = initConfig.acceptRemote;
  state.logFile = new LogFile(
    state.isDev ?
      path.join(process.cwd(), 'launcher.log')
      : path.join(process.platform == 'darwin' ? state.configFolder : path.dirname(initConfig.exePath), 'launcher.log'));

  const addLog = (entry: flashpoint.ILogEntry): number => { return state.log.push(entry) - 1; };
  // Typescript get supset here despite it working globally elsewhere :(
  (global as any).log = {
    trace: logFactory(LogLevel.TRACE, state.socketServer, addLog, state.logFile, state.verbose, state.apiEmitters.onLog),
    debug: logFactory(LogLevel.DEBUG, state.socketServer, addLog, state.logFile, state.verbose, state.apiEmitters.onLog),
    info:  logFactory(LogLevel.INFO,  state.socketServer, addLog, state.logFile, state.verbose, state.apiEmitters.onLog),
    warn:  logFactory(LogLevel.WARN,  state.socketServer, addLog, state.logFile, state.verbose, state.apiEmitters.onLog),
    error: logFactory(LogLevel.ERROR, state.socketServer, addLog, state.logFile, state.verbose, state.apiEmitters.onLog)
  };

  log.info('Launcher', `Build Version: ${VERSION}`);
  log.info('Launcher', `FPA Version: ${FPA_VERSION}`);

  state.socketServer.secret = 'flashpoint-launcher';
  state.socketServer.register(BackIn.GET_START_TIME, () => {
    return state.startTime;
  });
  registerExceptionCatchers();

  log.info('Launcher', 'Starting Flashpoint Launcher');

  // Set SevenZip binary path
  {
    const basePath = (!state.isDev && state.isElectron) ? path.dirname(state.exePath) : process.cwd();
    switch (process.platform) {
      case 'darwin': state.sevenZipPath = path.join(basePath, 'extern/7zip-bin/mac', '7zz'); break;
      case 'win32':  state.sevenZipPath = path.join(basePath, 'extern/7zip-bin/win', process.arch, '7z'); break;
      case 'linux':  state.sevenZipPath = path.join(basePath, 'extern/7zip-bin/linux', process.arch, '7zz'); break;
      default:       state.sevenZipPath = '7zz'; break;
    }
  }

  // Read configs & preferences
  // readOrCreateFile can throw errors, let's wrap it in try-catch each time.
  try {
    state.config = await ConfigFile.readOrCreateFile(path.join(state.configFolder, CONFIG_FILENAME));
  } catch (e) {
    console.log(e);
    // Fatal, quit.
    send({ quit: true, errorMessage: 'Invalid config.json!' });
    return;
  }
  state.rawFlashpointPath = state.config.flashpointPath;
  state.config.flashpointPath = path.resolve(state.configFolder, state.config.flashpointPath);

  console.log(`Back - Loaded Config ${initTimestamp()}`);

  if (process.platform === 'darwin') {
    process.chdir(state.configFolder);
  }

  const loadPrefs = async (): Promise<void> => {
    // @TODO Figure out why async loading isn't always working?
    const prefsFilePath = path.join(state.config.flashpointPath, PREFERENCES_FILENAME);
    try {
      state.preferences = await PreferencesFile.readOrCreateFile(prefsFilePath, state, state.config.flashpointPath);
    } catch (e) {
      console.log('Failed to load preferences, prompting for defaults');
      const res = await new Promise<number>((resolve) => {
        process.once('message', (msg) => {
          resolve(Number(msg));
        });
        send({ preferencesRefresh: true });
      });
      console.log('Response - ' + res);

      if (res === 1) {
        throw 'User cancelled.';
      }

      // Check for custom default file
      const overridePath = path.join(state.config.flashpointPath, '.preferences.defaults.json');
      console.log('Checking for prefs override at ' + overridePath);
      try {
        await fs.promises.copyFile(overridePath, prefsFilePath);
        console.log('Copied default preferences (override)');
        // File copied, try loading again
        return loadPrefs();
      } catch (err) {
        console.log(err);
        // Failed to copy overrides, use defaults
        const defaultPrefs = deepCopy(defaultPreferencesData);
        state.preferences = defaultPrefs;
        try {
          await PreferencesFile.saveFile(prefsFilePath, state.preferences, state);
          console.log('Copied default preferences');
          return loadPrefs();
        } catch (err) {
          send({ quit: true, errorMessage: 'Failed to save default preferences file? Quitting...' });
          return;
        }
      }
    }
  };

  try {
    await loadPrefs();
  } catch (err: any) {
    send({ quit: true, errorMessage: err.toString() });
    return;
  }

  VERBOSE.enabled = state.preferences.enableVerboseLogging;

  console.log(`Back - Loaded Preferences ${initTimestamp()}`);

  // Load archive data
  console.log(`Back - Indexing Archive Data ${initTimestamp()}`);
  const startTimeArchivedData = performance.now();
  const archiveDataPath = path.join(state.config.flashpointPath, 'Data', 'ArchiveData');
  state.archiveData = new MultiZipReader();
  if (await fs.pathExists(archiveDataPath)) {
    await state.archiveData.loadDirectory(archiveDataPath)
    .catch((err) => {
      console.log(err);
    });

    const endTimeArchivedData = performance.now();

    let indexTotal = 0;
    for (const source of Object.values(state.archiveData.sources)) {
      indexTotal += source.fileCount;
    }

    log.debug('Launcher', `Indexed ${indexTotal.toLocaleString()} Archived Data Files in ${Math.floor(endTimeArchivedData - startTimeArchivedData)}ms`);
  } else {
    console.log(`Archive data path does not exist, skipping: ${archiveDataPath}`);
  }

  state.fileServer = await startFileServer();
  // Needs forced since a unix socket can be a string?
  state.fileServerPort = (state.fileServer.addresses()[0] as AddressInfo).port;

  console.log(`Back - Started File Server ${initTimestamp()}`);

  // Hook into stdout for logging
  const realWrite = process.stdout.write.bind(process.stdout);
  process.stdout.write = ((string: any, encodingOrCb: any, cb: any) => {
    if (typeof encodingOrCb === 'function') {
      realWrite(string, encodingOrCb, cb);
    } else {
      realWrite(string, cb);
    }

    if (typeof string !== 'string') {
      const enc = typeof encodingOrCb === 'function' ? encodingOrCb : undefined;
      const decodder = new TextDecoder(enc);
      string = decodder.decode(string);
    }

    log.debug('Main', string.trim());
  }) as any;

  // Ensure all directory structures exist
  try {
    await fs.ensureDir(path.join(state.config.flashpointPath, state.preferences.dataPacksFolderPath));
    await fs.ensureDir(path.join(state.config.flashpointPath, state.preferences.extensionsPath));
    await fs.ensureDir(path.join(state.config.flashpointPath, state.preferences.jsonFolderPath));
    await fs.ensureDir(path.join(state.config.flashpointPath, state.preferences.logoFolderPath));
    await fs.ensureDir(path.join(state.config.flashpointPath, state.preferences.imageFolderPath));
    await fs.ensureDir(path.join(state.config.flashpointPath, state.preferences.themeFolderPath));
    await fs.ensureDir(path.join(state.config.flashpointPath, state.preferences.logoSetsFolderPath));
    await fs.ensureDir(path.join(state.config.flashpointPath, state.preferences.metaEditsFolderPath));
    await fs.ensureDir(path.join(state.config.flashpointPath, state.preferences.playlistFolderPath));
    await fs.ensureDir(path.join(state.config.flashpointPath, CURATIONS_FOLDER_EXTRACTING));
    await fs.ensureDir(path.join(state.config.flashpointPath, CURATIONS_FOLDER_TEMP));
    await fs.ensureDir(path.join(state.config.flashpointPath, CURATIONS_FOLDER_WORKING));
    await fs.ensureDir(path.join(state.config.flashpointPath, CURATIONS_FOLDER_EXPORTED));
  } catch (err: any) {
    console.error('Failed to create a required directory - ' + err.toString());
  }

  // Check for custom version to report
  const versionFilePath = state.isDev ? path.join(process.cwd(), 'version.txt') : path.join(state.config.flashpointPath, 'version.txt');
  const customVersion = await fs.access(versionFilePath, fs.constants.F_OK)
  .then(async () => {
    return fs.readFile(versionFilePath, 'utf8');
  })
  .catch(() => { /** File doesn't exist */ });
  if (customVersion) {
    state.customVersion = customVersion;
    log.info('Launcher', `Data Version Detected: ${state.customVersion}`);
  }

  // Init language
  state.languageWatcher.on('ready', () => {
    // Add event listeners
    state.languageWatcher.on('add', onLangAddOrChange);
    state.languageWatcher.on('change', onLangAddOrChange);
    state.languageWatcher.on('remove', (filename: string, stats: fs.Stats, offsetPath: string) => {
      state.languageQueue.push(() => {
        const filePath = path.join(state.languageWatcher.getFolder() || '', offsetPath, filename);
        const index = state.languages.findIndex(l => l.filename === filePath);
        if (index >= 0) { state.languages.splice(index, 1); }
      });
    });
    // Add initial files
    for (const filename of state.languageWatcher.filenames) {
      onLangAddOrChange(filename, '');
    }
    // Functions
    function onLangAddOrChange(filename: string, offsetPath: string) {
      state.languageQueue.push(async () => {
        const filePath = path.join(state.languageWatcher.getFolder() || '', offsetPath, filename);
        const langFile = await readLangFile(filePath);
        let lang = state.languages.find(l => l.filename === filePath);
        if (lang) {
          lang.data = langFile;
        } else {
          lang = {
            filename: filePath,
            code: removeFileExtension(filename),
            data: langFile,
          };
          state.languages.push(lang);
        }

        state.socketServer.broadcast(BackOut.LANGUAGE_LIST_CHANGE, langFilesToInfo(state.languages));

        if (lang.code === state.preferences.currentLanguage ||
            lang.code === state.localeCode ||
            lang.code === state.preferences.fallbackLanguage) {
          state.languageContainer = createContainer(
            state.languages,
            state.preferences.currentLanguage,
            state.localeCode,
            state.preferences.fallbackLanguage
          );
          state.socketServer.broadcast(BackOut.LANGUAGE_CHANGE, state.languageContainer);
        }
      });
    }
  });
  state.languageWatcher.on('error', console.error);
  // On mac, exePath is Flashpoint.app/Contents/MacOS/flashpoint, and lang is at Flashpoint.app/Contents/lang.
  const langFolder = path.join((!state.isDev && state.isElectron) ?
    process.platform == 'darwin' ? path.resolve(path.dirname(state.exePath), '..') : path.dirname(state.exePath) :
    process.cwd(),
  'lang');
  fs.stat(langFolder, (error) => {
    if (!error) { state.languageWatcher.watch(langFolder); }
    else {
      log.info('Back', (typeof error.toString === 'function') ? error.toString() : (error + ''));
      if (error.code === 'ENOENT') {
        log.info('Back', `Failed to watch language folder. Folder does not exist (Path: "${langFolder}")`);
      } else {
        log.info('Back', (typeof error.toString === 'function') ? error.toString() : (error + ''));
      }
    }
  });

  console.log(`Back - Initialized Languages ${initTimestamp()}`);

  // Create downloader instance
  state.downloader = new Downloader(
    state.config.flashpointPath,
    state.preferences.dataPacksFolderPath,
    state.preferences.imageFolderPath,
    state.preferences.onDemandBaseUrl,
    state.preferences.gameDataSources,
    state
  );

  // Load Playlists

  const playlistDir = path.join(state.config.flashpointPath, state.preferences.playlistFolderPath);
  const playlistFiles = await fs.promises.readdir(playlistDir, { withFileTypes: true });
  for (const file of playlistFiles.filter(f => f.isFile() && f.name.endsWith('.json'))) {
    try {
      const playlist = await PlaylistFile.readFile(path.join(playlistDir, file.name));
      // Check for ID collision
      const collisionIdx = state.playlists.findIndex(p => p.id === playlist.id);
      if (collisionIdx > -1) {
        const oldId = playlist.id;
        playlist.id = uuid();
        log.warn('Launcher', `Playlist ID Collision - Renamed ID for ${playlist.title} (${oldId}) to ${playlist.id}`);
      }
      state.playlists.push(playlist);
    } catch (err) {
      log.error('Launcher', `Failed to load Playlist ${file.name}, ERROR:\n${err}`);
    }
  }
  console.log(`Back - Parsed Playlists ${initTimestamp()}`);

  // Register sources

  state.registry.dataSources.set(GameDataProviderRaw.id, GameDataProviderRaw);

  // Load Extensions

  await fs.ensureDir(path.join(state.config.flashpointPath, state.preferences.extensionsPath));
  state.extensionsService = new ExtensionService(
    state.config,
    path.join(state.config.flashpointPath, state.preferences.extensionsPath),
    state.isDev,
    state.isElectron,
    state.exePath,
  );
  await state.extensionsService.installedExtensionsReady.wait();

  console.log(`Back - Parsed Extensions ${initTimestamp()}`);

  // Init themes
  const dataThemeFolder = path.join(state.config.flashpointPath, state.preferences.themeFolderPath);
  try {
    await fs.ensureDir(dataThemeFolder);
    await fs.promises.readdir(dataThemeFolder, { withFileTypes: true })
    .then(async (files) => {
      for (const file of files) {
        if (file.isDirectory()) {
          await newThemeWatcher(`${file.name}`, dataThemeFolder, path.join(dataThemeFolder, file.name), state.themeState, state.registry, state.socketServer);
        }
      }
    });
  } catch (error: any) {
    log.error('Launcher', `Error loading default Themes folder\n${error.message}`);
  }
  const themeContributions = await state.extensionsService.getEnabledContributions('themes', state.preferences.disabledExtensions);
  for (const c of themeContributions) {
    for (const theme of c.value) {
      const ext = await state.extensionsService.getExtension(c.extId);
      if (ext) {
        const basePath = path.resolve(ext.extensionPath, 'static');
        const realPath = path.resolve(basePath, theme.path);
        if (!realPath.startsWith(basePath)) {
          log.error('Extensions', `[${ext.manifest.displayName || ext.manifest.name}] Error loading theme, it must be inside the 'static' directory "${theme.id}"\n`);
          continue;
        }
        try {
          await newThemeWatcher(theme.id, basePath, realPath, state.themeState, state.registry, state.socketServer, ext.manifest.displayName || ext.manifest.name, theme.logoSet);
        } catch (error) {
          log.error('Extensions', `[${ext.manifest.displayName || ext.manifest.name}] Error loading theme "${theme.id}"\n${error}`);
        }
      }
    }
  }

  // Setup system theme listener for dev
  if (state.isDev) {
    try {
      newSystemThemeWatcher('./build/window/styles', state);
    } catch (error) {
      log.error('Laucher', 'Failed to start System theme watcher despite being in dev mode');
    }
  }

  console.log(`Back - Initialized Themes ${initTimestamp()}`);

  const sysEnvMiddleware = new SystemEnvMiddleware();
  state.registry.middlewares.set(sysEnvMiddleware.id, sysEnvMiddleware);

  console.log(`Back - Registered System Middleware ${initTimestamp()}`);

  // Find the first available port in the range
  // state.fileServerPort = await new Promise(resolve => {
  //   const minPort = state.config.imagesPortMin;
  //   const maxPort = state.config.imagesPortMax;

  //   let port = minPort - 1;
  //   state.fileServer.server.once('listening', onceListening);
  //   state.fileServer.server.on('error', onError);
  //   tryListen();

  //   function onceListening() {
  //     console.log('Back - Opened File Server');
  //     done(undefined);
  //   }
  //   function onError(error: Error) {
  //     if ((error as any).code === 'EADDRINUSE') {
  //       tryListen();
  //     } else {
  //       done(error);
  //     }
  //   }
  //   function tryListen() {
  //     if (port++ < maxPort) {
  //       const hostname = state.acceptRemote ? undefined : 'localhost';
  //       state.fileServer.server.listen(port, hostname);
  //     } else {
  //       done(new Error(`All attempted ports are already in use (Ports: ${minPort} - ${maxPort}).`));
  //     }
  //   }
  //   function done(error: Error | undefined) {
  //     state.fileServer.server.off('listening', onceListening);
  //     state.fileServer.server.off('error', onError);
  //     if (error) {
  //       log.info('Back', 'Failed to open HTTP server.\n' + error);
  //       resolve(-1);
  //     } else {
  //       resolve(port);
  //     }
  //   }
  // });

  const hostname = state.acceptRemote ? undefined : 'localhost';

  // Find the first available port in the range
  await state.socketServer.listen(state.config.backPortMin, state.config.backPortMax, hostname);

  // Exit if it failed to open the server
  if (state.socketServer.port < 0) {
    console.log(`Back - Failed to open Socket Server, Exiting... ${initTimestamp()}`);
    setImmediate(() => exit(state));
    return;
  }

  console.log(`Back - Opened Websocket ${initTimestamp()}`);

  // Set up general Main message handler now
  process.on('message', onProcessMessage);
  state.readyForInit = true;

  // There used to be a 3 second sleep here. Maybe for language loading? No idea

  // Respond
  if (process.send) {
    process.send({ port: state.socketServer.port, config: state.config, prefs: state.preferences }, undefined, undefined,
      () => {
        console.log(`Back - Ready for Init ${initTimestamp()}`);
        state.apiEmitters.onDidInit.fire();
      });
  }

}

async function onProcessMessage(message: any): Promise<void> {
  console.warn(`Back - Received Message from Main, not handled - ${message} ${initTimestamp()}`);
}

async function whenReady(): Promise<void> {
  return new Promise<void>((resolve) => {
    const wait = () => {
      if (state.readyForInit) {
        resolve();
      } else {
        setTimeout(wait, 1000);
      }
    };
    wait();
  });
}

async function initialize() {
  await whenReady();

  if (process.platform === 'darwin') {
    state.pathVar = await getMacPATH();
    console.log(`Back - Started Mac PATH-reading ${initTimestamp()}`);
  }

  try {
    const [extConf] = await (Promise.all([
      ExtConfigFile.readOrCreateFile(path.join(state.config.flashpointPath, EXT_CONFIG_FILENAME))
    ]));
    state.extConfig = extConf;
  } catch (e) {
    console.log(e);
    // Non-fatal, don't quit.
  }

  console.log(`Back - Loaded Extension Config ${initTimestamp()}`);

  // Register middleware

  state.socketServer.registerMiddlewareBackRes((ctx, next) => {
    // Fire events for adding / removal of curations
    if (ctx.type === BackOut.CURATE_LIST_CHANGE) {
      const args = ctx.args as BackResParams<typeof ctx.type>;
      state.apiEmitters.curations.onDidCurationListChange.fire( {
        added: args[0],
        removed: args[1]
      });
    }
    return next();
  });

  // Create Game Data Directory and clean up temp files
  const fullDataPacksFolderPath = path.join(state.config.flashpointPath, state.preferences.dataPacksFolderPath);
  try {
    fs.promises.readdir(fullDataPacksFolderPath)
    .then((files) => {
      for (const f of files) {
        if (f.endsWith('.temp')) {
          fs.promises.unlink(path.join(fullDataPacksFolderPath, f));
        }
      }
    });
  } catch (error) {
    console.log('Failed to create default Data Packs folder!');
    // Non-fatal, don't quit.
  }

  if (state.preferences.enableVerboseLogging) {
    loggerSusbcribe((err, line) => {
      if (err) {
        log.error('Rust Library', 'Logging error - ' + err);
      } else {
        try {
          const output = line.toString().trim();
          if (output) {
            log.debug('Rust Library', line);
          }
        } catch {
          log.error('Rust Library', 'Failed to convert output to string');
        }
      }
    });
    enableDebug();
  }

  const dataDatabasePath = path.resolve(state.config.flashpointPath, 'Data', 'flashpoint.sqlite');
  const databasePath = await resolveDatabasePath(
    dataDatabasePath,
    state.appDataPath,
    state.configFolder,
    state.config.databaseInAppData,
    inProgress => state.socketServer.broadcast(BackOut.DATABASE_MIGRATION_STATUS, inProgress)
  );
  log.info('Launcher', `Loading Flashpoint database from "${databasePath}"`);
  try {
    fpDatabase.loadDatabase(databasePath);
  } catch (e) {
    state.socketServer.broadcast(BackOut.OPEN_ALERT, 'Failed to open database: ' + e);
  }

  state.init[BackInit.DATABASE_READY] = true;

  // Populate unique values
  state.suggestions = {
    tags: [],
    playMode: await getAllPlayModes(state),
    platforms: (await fpDatabase.findAllPlatforms()).map(p => p.name),
    status: await getAllStatuses(state),
    applicationPath: await getAllApplicationPaths(state),
    library: await getAllLibraries(state),
  };

  state.initEmitter.emit(BackInit.DATABASE_READY);

  // Check for Flashpoint Manager Updates

  const cwd = path.join(state.config.flashpointPath, 'Manager');
  const fpmPath = 'fpm.exe';
  if (fs.existsSync(path.join(cwd, fpmPath))) {
    // FPM exists, make sure path is correct, then check for updates
    new Promise<ComponentStatus[]>((resolve, reject) => {
      child_process.execFile(fpmPath, ['list', 'verbose'], { cwd }, (error, stdout, stderr) => {
        if (error) {
          reject(error);
        } else {
          const statuses = [];
          for (const line of stdout.split('\n').filter(line => line !== '')) {
            try {
              let state: ComponentState;
              // ! comp-id (Comp Name)
              const nameIdx = line.indexOf('(');
              const id = line.substring(1, nameIdx - 1).trim();
              const name = line.substring(nameIdx + 1, line.length - 2);
              switch (line.charAt(0)) {
                case '*':
                  state = ComponentState.UP_TO_DATE;
                  break;
                case '!':
                  state = ComponentState.NEEDS_UPDATE;
                  break;
                default:
                  state = ComponentState.UNINSTALLED;
                  break;
              }
              // Ignore updates for core-database
              if (id === 'core-database' && state === ComponentState.NEEDS_UPDATE) {
                state = ComponentState.UP_TO_DATE;
              }
              const status: ComponentStatus = {
                id,
                name,
                state
              };
              statuses.push(status);
            } catch (err) {
              log.error('Launcher', `Failed to parse component entry: ${line}\nERROR: ${err}`);
            }
          }
          resolve(statuses);
        }
      });
    })
    .then((statuses) => {
      state.componentStatuses = statuses;
      const updatesReady = statuses.filter(s => s.state === ComponentState.NEEDS_UPDATE);
      if (updatesReady.length > 0) {
        log.info('Launcher', `Found ${updatesReady.length} component updates.\n${updatesReady.map(s => s.id).join('\n')}`);
      } else {
        log.info('Launcher', 'All components up to update');
      }
      state.socketServer.broadcast(BackOut.UPDATE_COMPONENT_STATUSES, state.componentStatuses);
      return statuses;
    })
    .catch((error) => {
      log.error('Launcher', `Error checking for component updates: ${error}`);
      return [];
    })
    .finally(() => {
      console.log(`Back - Checked Component Updates ${initTimestamp()}`);
    });
  } else {
    log.info('Launcher', 'Flashpoint Manager not found, skipping component update check');
    console.log(`Back - Checked Component Updates ${initTimestamp()}`);
  }

  const loadServices = async () => {
    // Init services
    try {
      state.serviceInfo = await ServicesFile.readFile(
        path.join(state.config.flashpointPath, state.preferences.jsonFolderPath),
        state.config,
        error => { log.info(SERVICES_SOURCE, error.toString()); }
      );
    } catch (error: any) {
      log.error('Back', 'Error loading services - ' + error.toString());
      state.socketServer.broadcast(BackOut.OPEN_ALERT, state.languageContainer.app.errorLoadingServices);
    }
    if (state.serviceInfo) {
      // Run start commands
      for (let i = 0; i < state.serviceInfo.start.length; i++) {
        await execProcess(state.serviceInfo.start[i]);
      }
      // Run processes
      if (state.serviceInfo.server.length > 0) {
        let chosenServer = state.serviceInfo.server.find(i => i.name === state.preferences.server);
        if (!chosenServer) {
          chosenServer = state.serviceInfo.server[0];
        }
        runService(state, 'server', 'Server', state.config.flashpointPath, { detached: !chosenServer.kill, noshell: !!chosenServer.kill }, chosenServer);
      }
      // Start daemons
      for (let i = 0; i < state.serviceInfo.daemon.length; i++) {
        const service = state.serviceInfo.daemon[i];
        const id = 'daemon_' + i;
        runService(state, id, service.name || id, state.config.flashpointPath, { detached: !service.kill, noshell: !!service.kill }, service);
      }
      // Start file watchers
      for (let i = 0; i < state.serviceInfo.watch.length; i++) {
        const filePath = state.serviceInfo.watch[i];
        try {
          // Windows requires fs.watchFile to properly update
          const tail = new Tail(filePath, { follow: true, useWatchFile: true });
          tail.on('line', (data) => {
            log.info('Log Watcher', data);
          });
          tail.on('error', (error) => {
            log.info('Log Watcher', `Error while watching file "${filePath}" - ${error}`);
          });
          log.info('Log Watcher', `Watching file "${filePath}"`);
        } catch (error) {
          log.info('Log Watcher', `Failed to watch file "${filePath}" - ${error}`);
        }
      }
    }
    state.init[BackInit.SERVICES] = true;
    state.initEmitter.emit(BackInit.SERVICES);

    console.log(`Back - Initialized Services ${initTimestamp()}`);
  };

  // Check if we need to delay service startup because of antivirus
  let delayServices = false;
  if (!state.preferences.singleUsePrompt.badAntiVirus && os.platform() === 'win32') {
    try {
      const output = child_process.execSync('powershell.exe -Command "Get-CimInstance -Namespace root/SecurityCenter2 -ClassName AntivirusProduct | Format-Wide -Property displayName"').toString().trim();
      if (output.toLowerCase().includes('avast antivirus') || output.toLowerCase().includes('avg antivirus')) {
        console.log(`Back - Delaying Services until Antivirus warning resolved ${initTimestamp()}`);
        delayServices = true;
        // Add a listener so we can open the prompt when the user connects
        const disposable = state.apiEmitters.onDidConnect.event(async () => {
          // Frontend connected
          console.log(`Back - Opening Antivirus warning on connected client ${initTimestamp()}`);
          let stayOpen = true;
          while (stayOpen) {
            const msg = formatString(state.languageContainer.dialog.badAntiVirus, output.trim()) as string;
            const client = state.socketServer.clients.clients[state.socketServer.clients.clients.length - 1]; // Latest client
            const func = state.socketServer.showMessageBoxBack(state, client);
            const dialogId = func({
              message: msg,
              largeMessage: true,
              buttons: [state.languageContainer.dialog.openWiki, state.languageContainer.dialog.openDiscord, state.languageContainer.dialog.doNotShowAgain],
            });
            const res = await awaitDialog(state, dialogId);
            switch (res.buttonIdx) {
              case 0:
                // wiki
                child_process.execSync(`start ${WIKI_AV_TROUBLESHOOTING}`);
                break;
              case 1:
                // discord
                child_process.execSync(`start ${DISCORD_LINK}`);
                break;
              case 2:
                console.log(`Back - Antivirus warning has been resolved, continuing with services loading... ${initTimestamp()}`);
                stayOpen = false;
                state.preferences.singleUsePrompt.badAntiVirus = true;
                PreferencesFile.saveFile(path.join(state.config.flashpointPath, PREFERENCES_FILENAME), state.preferences, state);
                state.socketServer.broadcast(BackOut.UPDATE_PREFERENCES_RESPONSE, state.preferences);
                loadServices();
                break;
              default:
                stayOpen = false;
                break;
            }
          }

          dispose(disposable);
        });
      }
    } catch {
      // Failed to determine AV, ignore
      delayServices = false;
    }
  }

  if (!delayServices) {
    await loadServices();
  } else {
    // Ugly hack to prevent splash screen getting stuck while services is delayed (dialog should prevent issues anyway)
    state.init[BackInit.SERVICES] = true;
    state.initEmitter.emit(BackInit.SERVICES);
  }

  // Load Exec Mappings
  loadExecMappingsFile(path.join(state.config.flashpointPath, state.preferences.jsonFolderPath), content => log.info('Launcher', content))
  .then(data => {
    state.execMappings = data;
  })
  .catch(error => {
    log.info('Launcher', `Failed to load exec mappings file. Ignore if on Windows. - ${error}`);
  })
  .finally(() => {
    state.init[BackInit.EXEC_MAPPINGS] = true;
    state.initEmitter.emit(BackInit.EXEC_MAPPINGS);
  });

  console.log(`Back - Loaded Exec Mappings ${initTimestamp()}`);

  state.init[BackInit.DATABASE] = true;
  state.initEmitter.emit(BackInit.DATABASE);

  console.log(`Back - Initialized Database ${initTimestamp()}`);

  // Read curation template filenames
  const templatesPath = path.join(state.config.flashpointPath, CURATIONS_FOLDER_TEMPLATES);
  await fs.ensureDir(templatesPath);
  state.curationTemplates = (await fs.promises.readdir(templatesPath, { withFileTypes: true }))
  .filter(f => f.isFile())
  .map(f => f.name);

  // Load curations asynchronously

  const rootPath = path.resolve(state.config.flashpointPath, CURATIONS_FOLDER_WORKING);
  fs.promises.readdir(rootPath)
  .then(async (folders) => {
    for (const folderName of folders) {
      await loadCurationFolder(rootPath, folderName, state);
    }
  })
  .then(() => {
    console.log(`Back - Initialized Curations ${initTimestamp()}`);
    state.curationsReady = true;
    state.apiEmitters.curations.onCurationsReady.fire();
    state.socketServer.broadcast(BackOut.CURATE_LOADED);
  })
  .catch((error: any) => {
    log.error('Launcher', `Failed to load curations\n${error.toString()}`);
    exit(state);
  });

  // Add built in providers
  state.registry.contentRunners.set(webgameContentRunner.id, webgameContentRunner);

  // Init extensions
  const addExtLogFactory = (extId: string) => (entry: flashpoint.ILogEntry) => {
    state.extensionsService.logExtension(extId, entry);
  };

  // Create module interceptor
  registerInterceptor(new FPLNodeModuleFactory(
    await state.extensionsService.getExtensionPathIndex(),
    addExtLogFactory,
    '',
    state,
  ),
  state.moduleInterceptor);
  state.extensionsService.installInterceptor(state.moduleInterceptor)
  .then(async () => {
    // Load each extension
    await state.extensionsService.getExtensions()
    .then(async (exts) => {
      // Set any ext config defaults
      for (const contrib of (await state.extensionsService.getEnabledContributions('configuration', state.preferences.disabledExtensions))) {
        for (const extConfig of contrib.value) {
          for (const key in extConfig.properties) {
            // Value not set, use default
            if (!(key in state.extConfig)) {
              state.extConfig[key] = extConfig.properties[key].default;
            } else {
              const prop = extConfig.properties[key];
              // If type is different, reset it
              if (typeof state.extConfig[key] !== prop.type) {
                log.debug('Extensions', `Invalid value type for "${key}", resetting to default`);
                state.extConfig[key] = prop.default;
              }
              if (prop.enum.length > 0 && !(prop.enum.includes(state.extConfig[key]))) {
                log.debug('Extensions', `Invalid value for "${key}", not in enum, resetting to default`);
                state.extConfig[key] = prop.default;
              }
            }
          }
        }
      }

      // Init System Logo Sets
      const dataLogoSetsFolder = path.join(state.config.flashpointPath, state.preferences.logoSetsFolderPath);
      try {
        await fs.ensureDir(dataLogoSetsFolder);
        await fs.promises.readdir(dataLogoSetsFolder, { withFileTypes: true })
        .then(async (files) => {
          for (const file of files) {
            if (file.isDirectory()) {
              const logoSet: ILogoSet = {
                id: `${file.name.replace(' ', '-')}`,
                name: `${file.name}`,
                path: file.name
              };
              const realPath = path.join(dataLogoSetsFolder, logoSet.path);
              try {
                if (state.registry.logoSets.has(logoSet.id)) {
                  throw new Error(`Logo set "${logoSet.id}" already registered!`);
                }
                const files = (await fs.promises.readdir(realPath, { withFileTypes: true }))
                .filter(f => f.isFile())
                .map(f => f.name);
                state.registry.logoSets.set(logoSet.id, {
                  ...logoSet,
                  fullPath: realPath,
                  files: files
                });
              } catch (error) {
                log.error('Extensions', `[SYSTEM] Error loading logo set "${logoSet.id}"\n${error}`);
              }
            }
          }
        });
      } catch (error: any) {
        log.error('Launcher', `Error loading default Logo Sets folder\n${error.message}`);
      }

      // Init Ext Logo Sets
      await state.extensionsService.getEnabledContributions('logoSets', state.preferences.disabledExtensions)
      .then(async (logoSetContributions) => {
        for (const c of logoSetContributions) {
          for (const logoSet of c.value) {
            const ext = await state.extensionsService.getExtension(c.extId);
            if (ext) {
              const realPath = path.join(ext.extensionPath, logoSet.path);
              try {
                if (state.registry.logoSets.has(logoSet.id)) {
                  throw new Error(`Logo set "${logoSet.id}" already registered!`);
                }
                const files = (await fs.promises.readdir(realPath, { withFileTypes: true }))
                .filter(f => f.isFile())
                .map(f => f.name);
                state.registry.logoSets.set(logoSet.id, {
                  ...logoSet,
                  fullPath: realPath,
                  files: files
                });
                log.debug('Extensions', `[${ext.manifest.displayName || ext.manifest.name}] Registered Logo Set "${logoSet.id}"`);
              } catch (error) {
                log.error('Extensions', `[${ext.manifest.displayName || ext.manifest.name}] Error loading logo set "${logoSet.id}"\n${error}`);
              }
            }
          }
        }
        console.log(`Back - Initialized Logo Sets ${initTimestamp()}`);
      });

      await ExtConfigFile.saveFile(path.join(state.config.flashpointPath, EXT_CONFIG_FILENAME), state.extConfig);
      for (const ext of exts) {
        await loadExtension(state, ext)
        .catch((error: any) => {
          log.error('Extensions', `[${ext.manifest.displayName || ext.manifest.name}] Error loading extension\n${error}`);
        });
      }
    });
  })
  .then(() => {
    console.log('Back - Initialized Extensions');
    state.init[BackInit.EXTENSIONS] = true;
    state.initEmitter.emit(BackInit.EXTENSIONS);
  })
  .catch((error: any) => {
    log.error('Launcher', `Failed to load extensions\n${error.toString()}`);
    exit(state);
  });
}

function getCurationFilePath(folder: string, relativePath: string) {
  return path.resolve(state.config.flashpointPath, CURATIONS_FOLDER_WORKING, folder, relativePath);
}

export async function onUpdateCurationFile(folder: string, relativePath: string, data: Buffer) {
  const filePath = getCurationFilePath(folder, relativePath);
  await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
  await fs.promises.writeFile(filePath, data);
  // Send updates for image changes
  const curationIdx = state.loadedCurations.findIndex(c => c.folder === folder);
  if (curationIdx !== -1) {
    const curation = state.loadedCurations[curationIdx];
    if (relativePath === 'logo.png') {
      curation.thumbnail.exists = true;
      curation.thumbnail.version += 1;
      curation.thumbnail.fileName = 'logo.png';
      curation.thumbnail.filePath = filePath;
      state.socketServer.broadcast(BackOut.CURATE_LIST_CHANGE, [curation]);
    } else if (relativePath === 'ss.png') {
      curation.screenshot.exists = true;
      curation.screenshot.version += 1;
      curation.screenshot.fileName = 'ss.png';
      curation.screenshot.filePath = filePath;
      state.socketServer.broadcast(BackOut.CURATE_LIST_CHANGE, [curation]);
    }
  }
}

export async function onRemoveCurationFile(folder: string, relativePath: string) {
  const filePath = getCurationFilePath(folder, relativePath);
  await fs.remove(filePath);
  // Send updates for image changes
  const curationIdx = state.loadedCurations.findIndex(c => c.folder === folder);
  if (curationIdx !== -1) {
    const curation = state.loadedCurations[curationIdx];
    if (relativePath === 'logo.png') {
      curation.thumbnail.exists = false;
      curation.thumbnail.version += 1;
      state.socketServer.broadcast(BackOut.CURATE_LIST_CHANGE, [curation]);
    } else if (relativePath === 'ss.png') {
      curation.screenshot.exists = false;
      curation.screenshot.version += 1;
      state.socketServer.broadcast(BackOut.CURATE_LIST_CHANGE, [curation]);
    }
  }
}

// async function onFileServerRequestRuffle(pathname: string, url: URL, req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
//   const ruffleFolder = path.join(state.config.flashpointPath, 'Data', 'Ruffle');
//   const filePath = path.join(ruffleFolder, pathname);
//   if (filePath.startsWith(ruffleFolder)) {
//     if (req.method === 'GET' || req.method === 'HEAD') {
//       req.on('error', (err) => {
//         log.error('Launcher', `Error serving Game file - ${err}`);
//         if (!res.writableEnded) {
//           res.writeHead(500);
//           res.end();
//         }
//       });
//       const stats = await fs.promises.stat(filePath)
//       .catch(() => {
//         res.writeHead(404);
//         res.end();
//       });
//       if (stats) {
//         // Respond with file
//         res.writeHead(200, {
//           'Content-Type': mime.getType(path.extname(filePath)) || '',
//           'Content-Length': stats.size,
//         });
//         if (req.method === 'GET') {
//           const stream = fs.createReadStream(filePath);
//           stream.on('error', error => {
//             console.warn(`File server failed to stream file. ${error}`);
//             stream.destroy(); // Calling "destroy" inside the "error" event seems like it could case an endless loop (although it hasn't thus far)
//             if (!res.writableEnded) { res.end(); }
//           });
//           stream.pipe(res);
//         } else {
//           res.end();
//         }
//       } else {
//         res.writeHead(404);
//         res.end();
//       }
//     } else {
//       res.writeHead(404);
//       res.end();
//     }
//   }
// }

/**
 * Execute a back process (a)synchronously.
 *
 * @param proc Back process to run.
 * @param sync If the process should run synchronously (block this thread until it exits).
 */
async function execProcess(proc: IBackProcessInfo, sync?: boolean): Promise<void> {
  const cwd: string = path.join(state.config.flashpointPath, proc.path);
  log.info(SERVICES_SOURCE, `Executing "${proc.filename}" ${stringifyArray(proc.arguments)} in "${proc.path}"`);
  try {
    if (sync) {
      child_process.execFileSync(proc.filename, proc.arguments, { cwd: cwd });
    } else {
      const childProc = child_process.execFile(proc.filename, proc.arguments, { cwd: cwd });
      await awaitEvents(childProc, ['exit', 'error']);
    }
  } catch (error) {
    log.info(SERVICES_SOURCE, `An unexpected error occurred while executing a command:\n  "${error}"`);
  }
}

function readLangFile(filepath: string): Promise<RecursivePartial<LangFileContent>> {
  return new Promise(function(resolve, reject) {
    fs.readFile(filepath, 'utf8', function(error, data) {
      if (error) {
        reject(error);
      } else {
        // @TODO Verify that the file is properly formatted (type-wise)
        try { resolve(JSON.parse(data)); }
        catch (error) { reject(error); }
      }
    });
  });
}

/**
 * Create a promise that resolves when the emitter emits one of the given events.
 *
 * @param emitter Emitter to listen on.
 * @param events Events that causes the promise to resolve.
 */
function awaitEvents(emitter: EventEmitter, events: string[]): Promise<void> {
  return new Promise((resolve) => {
    // @TODO Maybe add a timeout that rejects it?
    const safeEvents = [ ...events ]; // This is a copy in case another function edits the events array after calling this

    let isResolved = false;
    const listener = () => {
      if (!isResolved) {
        isResolved = true;

        for (const event of safeEvents) {
          emitter.off(event, listener);
        }

        resolve();
      }
    };

    for (const event of safeEvents) {
      emitter.on(event, listener);
    }
  });
}

export async function loadCurationArchive(filePath: string, clearUuid?: boolean, fpfssInfo?: flashpoint.CurationFpfssInfo, onProgress?: (progress: Progress) => void): Promise<flashpoint.CurationState> {
  const key = uuid();
  const extractPath = path.resolve(state.config.flashpointPath, CURATIONS_FOLDER_EXTRACTING, key);
  // Extract to temp folder
  await fs.ensureDir(extractPath);
  await new Promise<void>((resolve, reject) => {
    const e = extractFull(filePath, extractPath, { $bin: state.sevenZipPath, $progress: true })
    .once('end', () => resolve())
    .once('error', err => reject(err));
    if (onProgress) {
      e.on('progress', onProgress);
    }
  });

  // Find the "root" path of the curation
  // (Sometimes curations are not at the root of the archive, but instead nested one or more folders deep)
  const rootPath = await getRootPath(extractPath);
  if (!rootPath) { throw new Error('Meta.yaml/yml/txt not found in extracted archive'); }

  // Move all files from the root folder to the curation folder
  const curationPath = path.resolve(state.config.flashpointPath, CURATIONS_FOLDER_WORKING, key);
  await fs.ensureDir(curationPath);
  for (const file of await fs.promises.readdir(rootPath)) {
    await fs.move(path.join(rootPath, file), path.join(curationPath, file));
  }

  // Delete extract folder
  await fs.remove(extractPath);

  // Load curation
  const parsedMeta = await readCurationMeta(curationPath, state.platformAppPaths);
  if (!parsedMeta) { throw new Error('Fail'); }
  if (clearUuid) {
    parsedMeta.uuid = uuid();
  }

  const loadedCuration: flashpoint.LoadedCuration = {
    folder: key,
    uuid: parsedMeta.uuid || uuid(),
    group: parsedMeta.group,
    game: parsedMeta.game,
    addApps: parsedMeta.addApps,
    fpfssInfo: fpfssInfo || null,
    thumbnail: await loadCurationIndexImage(path.join(state.config.flashpointPath, CURATIONS_FOLDER_WORKING, key, 'logo.png')),
    screenshot: await loadCurationIndexImage(path.join(state.config.flashpointPath, CURATIONS_FOLDER_WORKING, key, 'ss.png')),
  };
  const alreadyImported = await fpDatabase.findGame(loadedCuration.uuid) !== null;
  const curation: flashpoint.CurationState = {
    ...loadedCuration,
    contentRequested: false,
    alreadyImported,
    warnings: await genCurationWarnings(loadedCuration, state.config.flashpointPath, state.suggestions, state.languageContainer.curate, state.apiEmitters.curations.onWillGenCurationWarnings)
  };
  if (fpfssInfo) {
    await saveCurationFpfssInfo(getCurationFolder(curation, state.config.flashpointPath), fpfssInfo);
  }

  state.loadedCurations.push({
    ...curation,
  });
  state.socketServer.broadcast(BackOut.CURATE_LIST_CHANGE, [ curation ]);
  return curation;
}

/**
 * Return the first path containing any valid meta name (undefined if none found)
 *
 * @param dir Path to search
 */
async function getRootPath(dir: string): Promise<string | undefined> {
  const files = await fs.readdir(dir);
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const fullPath = path.join(dir, file);
    const stats = await fs.lstat(fullPath);
    // Found root, pass back
    if (stats.isFile() && endsWithList(file.toLowerCase(), CURATION_META_FILENAMES)) {
      return dir;
    } else if (stats.isDirectory()) {
      const foundRoot = await getRootPath(fullPath);
      if (foundRoot) {
        return foundRoot;
      }
    }
  }
}

function endsWithList(str: string, list: string[]): boolean {
  for (const s of list) {
    if (str.endsWith(s)) {
      return true;
    }
  }
  return false;
}

export function extractFullPromise(args: Parameters<typeof extractFull>) : Promise<void> {
  return new Promise<void>((resolve, reject) => {
    extractFull(...args)
    .once(('end'), () => {
      resolve();
    })
    .once(('error'), (error) => {
      reject(error);
    });
  });
}

export function addPromise(...args: Parameters<typeof add>): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    add(...args)
    .once(('end'), () => {
      resolve();
    })
    .once(('error'), (error) => {
      reject(error);
    });
  });
}

export async function checkAndDownloadGameData(activeDataId: number) {
  const gameData = await fpDatabase.findGameDataById(activeDataId);
  if (gameData && !gameData.presentOnDisk) {
    // Download GameData
    const onDetails = (details: DownloadDetails) => {
      state.socketServer.broadcast(BackOut.SET_PLACEHOLDER_DOWNLOAD_DETAILS, details);
    };
    const onProgress = (percent: number) => {
      // Sent to PLACEHOLDER download dialog on client
      state.socketServer.broadcast(BackOut.SET_PLACEHOLDER_DOWNLOAD_PERCENT, percent);
    };
    state.socketServer.broadcast(BackOut.OPEN_PLACEHOLDER_DOWNLOAD_DIALOG);
    await downloadGameData(gameData.id, state, state.downloadController.signal(), onProgress, onDetails)
    .finally(() => {
      // Close PLACEHOLDER download dialog on client, cosmetic delay to look nice
      setTimeout(() => {
        state.socketServer.broadcast(BackOut.CLOSE_PLACEHOLDER_DOWNLOAD_DIALOG);
      }, 250);
    });
  }
}

export async function databaseReady(): Promise<FlashpointArchive> {
  return new Promise<FlashpointArchive>((resolve) => {
    const waitForDb = () => {
      if (state.init[BackInit.DATABASE_READY]) {
        resolve(fpDatabase);
      } else {
        state.initEmitter.once(BackInit.DATABASE_READY, () => {
          resolve(fpDatabase);
        });
      }
    };
    waitForDb();
  });
}
