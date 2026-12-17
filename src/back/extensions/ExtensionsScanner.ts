import { ExtensionType, IExtension } from '@shared/extensions/interfaces';
import { readJsonFile } from '@shared/Util';
import * as Coerce from '@shared/utils/Coerce';
import { IObjectParserProp, ObjectParser } from '@shared/utils/ObjectParser';
import { AppConfigData, Application, ButtonContext, ContextButton, Contributions, ExtConfiguration, ExtConfigurationProp, ExtTheme, IExtensionManifest, ILogoSet, ModuleContribution } from 'flashpoint-launcher';
import * as fs from 'node:fs';
import * as path from 'node:path';

const { str, num } = Coerce;
const fsPromises = fs.promises;

export async function scanSystemExtensions(isDev: boolean, isElectron: boolean, exePath: string): Promise<IExtension[]> {
  const extensionPath = (!isDev && isElectron) ? path.resolve(path.dirname(exePath), 'resources', 'extensions') : path.resolve('./extensions');

  const result = new Map<string, IExtension>();

  await fsPromises.readdir(extensionPath)
  .then(filenames => {
    // Each folder inside is an Extension
    return Promise.all(filenames.map(async filename => {
      // Make sure it is a folder, not a symlink, prevents fileserver escapes
      const stats = await fs.promises.lstat(path.join(extensionPath, filename));
      if (!stats.isDirectory()) { return; }
      // Read Manifest
      const manifestPath = path.join(extensionPath, filename, 'package.json');
      return fsPromises.stat(manifestPath)
      .then(async (stats) => {
        // Manifest file (package.json) exists, continue loading extension
        if (stats.isFile()) {
          await fsPromises.access(manifestPath);
          const ext = await parseExtension(manifestPath, ExtensionType.System, extensionPath);
          if (result.get(ext.id) !== undefined) {
            // An Extension with the same id has been registered earlier, latest read survives
            log.warn('Extensions', `Overriding Extension ${ext.id} with extension at "${path.join(extensionPath, filename)}"`);
          }
          result.set(ext.id, ext);
        }
      })
      .catch(err => log.error('Extensions', `Error loading System extension at "${filename}"\n${err}`));
    }));
  })
  .catch((error) => {
    log.warn('Launcher', `Failed to read System Extensions folder. This may be expected behaviour. ExtPath: ${extensionPath}, Error: ${error}`);
  });

  // Convert the map to an array and return
  const r: IExtension[] = [];
  result.forEach((ext) => {
    log.debug('Extensions', `System Extension Scanned "${ext.manifest.displayName || ext.manifest.name}" (${ext.id})`);
    r.push(ext);
  });
  return r;
}

// Hacky way to prevent loading extensions that have been replaced with system extensions
const UNSUPPORTED_EXTENSION_IDS = [
  'ruffle'
];

/**
 * Scans all extensions in System and User paths and returns them.
 *
 * @param configData Application Config
 * @param extensionPath Path to extensions folder
 */
export async function scanExtensions(configData: AppConfigData, extensionPath: string): Promise<IExtension[]> {
  const result = new Map<string, IExtension>();

  // TODO: System extensions (?)

  // User extensions
  const userExtPath = path.resolve(extensionPath);
  await fs.promises.access(userExtPath, fs.constants.F_OK | fs.constants.R_OK)
  .then(() => {/** Folder exists */})
  .catch(() => fs.promises.mkdir(userExtPath));
  await fsPromises.readdir(userExtPath)
  .then(filenames => {
    // Each folder inside is an Extension
    return Promise.all(filenames.map(async filename => {
      // Make sure it is a folder, not a symlink, prevents fileserver escapes
      const stats = await fs.promises.lstat(path.join(userExtPath, filename));
      if (!stats.isDirectory()) { return; }
      // Read Manifest
      const manifestPath = path.join(userExtPath, filename, 'package.json');
      return fsPromises.stat(manifestPath)
      .then(async (stats) => {
        // Manifest file (package.json) exists, continue loading extension
        if (stats.isFile()) {
          await fsPromises.access(manifestPath);
          const ext = await parseExtension(manifestPath, ExtensionType.User, userExtPath);
          if (UNSUPPORTED_EXTENSION_IDS.includes(ext.id)) {
            log.warn('Extensions', `Ignoring Extension ${ext.id} because of replacement with system extension.`);
            return;
          }
          if (result.get(ext.id) !== undefined) {
            // An Extension with the same id has been registered earlier, latest read survives
            log.warn('Extensions', `Overriding Extension ${ext.id} with extension at "${path.join(userExtPath, filename)}"`);
          }
          result.set(ext.id, ext);
        }
      })
      .catch(err => log.error('Extensions', `Error loading User extension at "${filename}"\n${err}`));
    }));
  });

  // Convert the map to an array and return
  const r: IExtension[] = [];
  result.forEach((ext) => {
    log.debug('Extensions', `Extension Scanned "${ext.manifest.displayName || ext.manifest.name}" (${ext.id})`);
    r.push(ext);
  });
  return r;
}

/**
 * Returns the extensions ID given its author and name from its manifest
 *
 * @param author Author of the extension
 * @param name Name of the extension
 */
function getExtensionID(author: string, name: string) {
  author = author ? author : 'system';
  const fAuthor = author.toLowerCase().replace(' ', '-');
  if (name.includes(' ') || name.toLowerCase() !== name) {
    throw new Error('Extension names may not include uppercase or space characters!');
  }
  return `${fAuthor}.${name}`;
}

/**
 * Parses an extension
 *
 * @param extFilePath Path to the Extension Manifest (package.json)
 * @param type System or User extension
 * @returns Fully formed Extension
 */
async function parseExtension(extFilePath: string, type: ExtensionType, rootExtPath: string): Promise<IExtension> {
  const data = await readJsonFile(extFilePath);
  const manifest = await parseExtensionManifest(data);
  const extensionPath = path.resolve(path.dirname(extFilePath));

  // Ensure extension path is within the extensions root (arguably always true by this point, but caution right?)
  if (!extensionPath.startsWith(rootExtPath + path.sep) && extensionPath !== rootExtPath) {
    throw new Error(`Extension path "${extensionPath}" is outside the extensions folder`);
  }

  return {
    id: getExtensionID(manifest.author, manifest.name),
    type: type,
    manifest: manifest,
    extensionPath,
  };
}

/**
 * Parses the manifest file
 *
 * @param data JSON data of manifest
 * @returns Parsed Manifest
 */
async function parseExtensionManifest(data: any) {
  const parsed: IExtensionManifest = {
    name: '',
    author: '',
    version: '',
    launcherVersion: ''
  };
  const parser = new ObjectParser({
    input: data
  });
  parser.prop('name',             v => parsed.name            = str(v));
  parser.prop('displayName',      v => parsed.displayName     = str(v), true);
  parser.prop('author',           v => parsed.author          = str(v));
  parser.prop('version',          v => parsed.version         = str(v));
  parser.prop('launcherVersion',  v => parsed.launcherVersion = str(v));
  parser.prop('description',      v => parsed.description     = str(v), true);
  parser.prop('icon',             v => parsed.icon            = str(v), true);
  parser.prop('main',             v => parsed.main            = str(v), true);
  // Don't change this to v. Probably happens because it's a map.
  parser.prop('contributes',      v => parsed.contributes     = parseContributions(parser.prop('contributes')), true);
  parser.prop('category',         v => parsed.category        = str(v), true);
  return parsed;
}

function parseContributions(parser: IObjectParserProp<Contributions>): Contributions {
  const contributes: Contributions = {
    logoSets: [],
    themes: [],
    contextButtons: [],
    applications: [],
    configuration: [],
    moduleFederation: [],
    themeFiles: [],
  };
  parser.prop('logoSets',          true).array(item => contributes.logoSets.push(parseLogoSet(item)));
  parser.prop('themes',            true).array(item => contributes.themes.push(parseTheme(item)));
  parser.prop('contextButtons',    true).array(item => contributes.contextButtons.push(parseContextButton(item)));
  parser.prop('applications',      true).array(item => contributes.applications.push(parseApplication(item)));
  parser.prop('configuration',     true).array(item => contributes.configuration.push(parseConfiguration(item)));
  parser.prop('moduleFederation',  true).array(item => contributes.moduleFederation.push(parseModuleContribution(item)));
  parser.prop('themeFiles',        true).arrayRaw(item => contributes.themeFiles.push(str(item)));
  return contributes;
}

function parseLogoSet(parser: IObjectParserProp<ILogoSet>): ILogoSet {
  const logoSet: ILogoSet = {
    id: '',
    name: '',
    path: '',
  };
  parser.prop('id',   v => logoSet.id   = str(v));
  parser.prop('name', v => logoSet.name = str(v));
  parser.prop('path', v => logoSet.path = str(v));
  return logoSet;
}

function parseTheme(parser: IObjectParserProp<ExtTheme>): ExtTheme {
  const theme: ExtTheme = {
    id: '',
    path: ''
  };
  parser.prop('id',      v => theme.id      = str(v));
  parser.prop('path',    v => theme.path    = str(v));
  parser.prop('logoSet', v => theme.logoSet = str(v), true);
  return theme;
}

function parseContextButton(parser: IObjectParserProp<ContextButton>): ContextButton {
  const contextButton: ContextButton = {
    context: 'game',
    name: '',
    command: ''
  };
  parser.prop('context',           v => contextButton.context           = parseButtonContext(v));
  parser.prop('name',              v => contextButton.name              = str(v));
  parser.prop('command',           v => contextButton.command           = str(v));
  parser.prop('runWithNoCuration', v => contextButton.runWithNoCuration = !!v, true);
  return contextButton;
}

function parseButtonContext(value: any): ButtonContext {
  // TODO : Validate
  return value;
}

function parseApplication(parser: IObjectParserProp<Application>): Application {
  const application: Application = {
    provides: [],
    arguments: [],
    name: '',
  };
  parser.prop('provides').arrayRaw((item) => application.provides.push(str(item)));
  parser.prop('name',    v => application.name    = str(v));
  parser.prop('command', v => application.command = str(v), true);
  parser.prop('arguments', true).arrayRaw(v => application.arguments.push(str(v)));
  parser.prop('path',    v => application.path    = str(v), true);
  parser.prop('url',     v => application.url    = str(v), true);
  const numDefined = num(!!application.command) + num(!!application.path) + num(!!application.url);
  if (numDefined !== 1) { throw new Error('Exactly one "path", "url" or "command" variable must be defined for an application, not both.'); }
  if (application.provides.length === 0) { throw new Error('Application must provide something. (Empty provides array)'); }
  return application;
}

function parseConfiguration(parser: IObjectParserProp<ExtConfiguration>): ExtConfiguration {
  const configuration: ExtConfiguration = {
    title: '',
    properties: {}
  };

  parser.prop('title', v => configuration.title = str(v));
  parser.prop('properties').map((item, key) => configuration.properties[key] = parseConfigurationProperty(item));

  return configuration;
}

function parseModuleContribution(parser: IObjectParserProp<ModuleContribution>): ModuleContribution {
  const mc: ModuleContribution = {
    scope: '',
    path: ''
  };

  parser.prop('scope', v => mc.scope = str(v));
  parser.prop('path', v => mc.path = str(v));

  return mc;
}

function parseConfigurationProperty(parser: IObjectParserProp<ExtConfigurationProp>): ExtConfigurationProp {
  const prop: ExtConfigurationProp = {
    title: '',
    type: 'object',
    default: {},
    enum: [],
    description: '',
  };

  parser.prop('title',       v => prop.title       = str(v));
  parser.prop('type',        v => prop.type        = toPropType(v));
  parser.prop('description', v => prop.description = str(v));
  parser.prop('default',     v => prop.default     = v, true);
  parser.prop('command',     v => prop.command     = str(v), true);
  parser.prop('enum', true).arrayRaw(item => prop.enum.push(item));

  return prop;
}

function toPropType(v: any): ExtConfigurationProp['type'] {
  if (v === 'object' || v === 'string' || v === 'boolean' || v === 'number' || v === 'button') {
    return v;
  } else {
    throw new Error('Configuration prop type is not valid. (string, object, number or boolean)');
  }
}
