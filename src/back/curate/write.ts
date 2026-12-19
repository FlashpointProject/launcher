import * as fs from 'node:fs';
import * as path from 'node:path';
import * as YAML from 'yaml';
import { saveCurationFpfssInfo } from './fpfss';
import { LoadedCuration } from 'flashpoint-launcher';

type CurationMetaFile = {
  'Application Path'?: string;
  'Developer'?: string;
  'Extreme'?: string;
  'Game Notes'?: string;
  'Languages'?: string;
  'Launch Command'?: string;
  'Original Description'?: string;
  'Play Mode'?: string;
  'Primary Platform'?: string;
  'Platforms'?: string;
  'Publisher'?: string;
  'Release Date'?: string;
  'Series'?: string;
  'Source'?: string;
  'Status'?: string;
  'Tags'?: string;
  'Tag Categories'?: string;
  'Title'?: string;
  'Alternate Titles'?: string;
  'Library'?: string;
  'Version'?: string;
  'Additional Applications'?: CurationFormatAddApps;
  'Curation Notes'?: string;
  'UUID'?: string;
  'Group'?: string;
  'Mount Parameters'?: string;
  'Ruffle Support'?: string;
};

type CurationFormatAddApps = {
  [key: string]: CurationFormatAddApp;
} & {
  'Extras'?: string;
  'Message'?: string;
};

type CurationFormatAddApp = {
  'Application Path'?: string;
  'Heading'?: string;
  'Launch Command'?: string;
};


export async function saveCuration(fullCurationPath: string, curation: LoadedCuration): Promise<void> {
  // Save Meta
  const metaPath = path.join(fullCurationPath, 'meta.yaml');
  const meta = YAML.stringify(convertEditToCurationMetaFile(curation));
  await fs.promises.writeFile(metaPath, meta);

  // Save FPFSS info
  if (curation.fpfssInfo) {
    await saveCurationFpfssInfo(fullCurationPath, curation.fpfssInfo);
  }
}

function trim(value: string | undefined): string | undefined {
  return value !== undefined ? value.trim() : undefined;
}

function convertEditToCurationMetaFile(curation: LoadedCuration): CurationMetaFile {
  const parsed: CurationMetaFile = {};
  const tagCategories = curation.game.tags ? curation.game.tags.map(() => {
    // @TODO Save Tag Category names
    return 'default';
  }) : [''];
  // Edit curation meta
  parsed['Title']                = trim(curation.game.title);
  parsed['Alternate Titles']     = trim(curation.game.alternateTitles);
  parsed['Library']              = trim(curation.game.library);
  parsed['Series']               = trim(curation.game.series);
  parsed['Developer']            = trim(curation.game.developer);
  parsed['Publisher']            = trim(curation.game.publisher);
  parsed['Play Mode']            = trim(curation.game.playMode);
  parsed['Release Date']         = trim(curation.game.releaseDate);
  parsed['Version']              = trim(curation.game.version);
  parsed['Languages']            = trim(curation.game.language);
  parsed['Tags']                 = curation.game.tags ? curation.game.tags.map(t => trim(t.name)).join('; ') : '';
  parsed['Tag Categories']       = tagCategories.join('; ');
  parsed['Source']               = trim(curation.game.source);
  parsed['Primary Platform']     = trim(curation.game.primaryPlatform);
  parsed['Platforms']            = curation.game.platforms ? curation.game.platforms.map(p => trim(p.name)).join('; ') : '';
  parsed['Status']               = trim(curation.game.status);
  parsed['Application Path']     = trim(curation.game.applicationPath);
  parsed['Launch Command']       = trim(curation.game.launchCommand);
  parsed['Game Notes']           = trim(curation.game.notes);
  parsed['Original Description'] = trim(curation.game.originalDescription);
  parsed['Curation Notes']       = trim(curation.game.curationNotes);
  parsed['UUID']                 = trim(curation.uuid);
  parsed['Mount Parameters']     = trim(curation.game.mountParameters);
  parsed['Group']                = trim(curation.group);
  parsed['Ruffle Support']       = trim(curation.game.ruffleSupport);
  // Add-apps meta
  const parsedAddApps: CurationFormatAddApps = {};
  const addApps = curation.addApps;
  if (addApps) {
    for (let i = 0; i < addApps.length; i++) {
      const addApp = addApps[i];
      if (addApp.applicationPath === ':extras:') {
        parsedAddApps['Extras'] = trim(addApp.launchCommand);
      } else if (addApp.applicationPath === ':message:') {
        parsedAddApps['Message'] = trim(addApp.launchCommand);
      } else {
        let heading = trim(addApp.heading);
        if (heading) {
          // Check if the property name is already in use
          if (parsedAddApps[heading] !== undefined) {
            // Look for an available name (by appending a number after it)
            let index = 2;
            while (true) {
              const testHeading = `${heading} (${index})`;
              if (parsedAddApps[testHeading] === undefined) {
                heading = testHeading;
                break;
              }
              index += 1;
            }
          }
          // Add add-app
          parsedAddApps[heading] = {
            'Heading': trim(addApp.heading),
            'Application Path': trim(addApp.applicationPath),
            'Launch Command': trim(addApp.launchCommand),
          };
        }
      }
    }
  }
  parsed['Additional Applications'] = parsedAddApps;
  // Return
  return parsed;
}
