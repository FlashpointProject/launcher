import { getDefaultConfigData, overwriteConfigData } from '@shared/config/util';
import { deepCopy, readJsonFile, readJsonFileSync, stringifyJsonDataFile } from '@shared/Util';
import { AppConfigData } from 'flashpoint-launcher';
import * as fs from 'node:fs';
import * as path from 'node:path';

export namespace ConfigFile {
  function getDefaultConfigDataForFile(filePath: string): AppConfigData {
    const data = deepCopy(getDefaultConfigData(process.platform));
    // Kind of a stupid fix, but means you can drop in replacement it to Launcher even if you nuked the config
    if (path.basename(path.dirname(filePath)).toLowerCase() === 'launcher') {
      data.flashpointPath = '../';
    }
    return data;
  }

  export function readFile(filePath: string, onError?: (error: string) => void): Promise<AppConfigData> {
    return new Promise((resolve, reject) => {
      readJsonFile(filePath, { encoding: 'utf8' })
      .then(json => resolve(parse(json, filePath, onError)))
      .catch(reject);
    });
  }

  export function readFileSync(filePath: string, onError?: (error: string) => void): AppConfigData {
    return parse(readJsonFileSync(filePath), filePath, onError);
  }

  export async function readOrCreateFile(filePath: string, onError?: (error: string) => void): Promise<AppConfigData> {
    let error: Error | undefined;
    let data: AppConfigData | undefined;

    try {
      data = await readFile(filePath, onError);
    } catch (e: any) {
      error = e;
    }

    if (error || !data) {
      data = getDefaultConfigDataForFile(filePath);
      saveFile(filePath, data).catch(() => console.log('Failed to save default config file!'));
    }

    return data;
  }

  export function readOrCreateFileSync(filePath: string, onError?: (error: string) => void): AppConfigData {
    let error: Error | undefined;
    let data: AppConfigData | undefined;

    try {
      data = readFileSync(filePath, onError);
    } catch (e: any) {
      error = e;
    }

    if (error || !data) {
      data = getDefaultConfigDataForFile(filePath);
      saveFile(filePath, data).catch(() => console.log('Failed to save default config file!'));
    }

    return data;
  }

  export function saveFile(filePath: string, data: AppConfigData): Promise<void> {
    return new Promise((resolve, reject) => {
      // Convert config to json string
      const json: string = stringifyJsonDataFile(data);
      // Save the config file
      fs.writeFile(filePath, json, function(error) {
        if (error) { return reject(error); }
        else       { return resolve();     }
      });
    });
  }

  function parse(json: any, filePath: string, onError?: (error: string) => void): AppConfigData {
    return overwriteConfigData(getDefaultConfigDataForFile(filePath), json, onError);
  }
}
