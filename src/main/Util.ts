import * as child_process from 'child_process';
import { app } from 'electron';
import * as path from 'node:path';
import * as util from 'util';

const execFile = util.promisify(child_process.execFile);

/**
 * Check if an application is installed
 *
 * @param binaryName The command you would use the run an application command
 * @param argument An argument to pass the command. This argument should not cause any side effects. By default --version
 */
export async function isInstalled(binaryName: string, argument = '--version'): Promise<boolean> {
  try {
    await execFile(binaryName, [argument]);
  } catch (e) {
    return false;
  }
  return true;
}

export const isDev: boolean = !app.isPackaged;

/**
 * Get the path of the folder containing the config and preferences files.
 */
export function getMainFolderPath(): string {
  return isDev
    ? process.cwd() // Dev
    : process.platform == 'darwin'
      ? path.resolve(path.dirname(app.getPath('exe')), '../../..')
      : path.dirname(app.getPath('exe')); // Portable
}
