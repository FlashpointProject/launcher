import { InitRendererData } from '@shared/IPC';
import { OpenDialogOptions } from 'electron';
import { IMainWindowExternal } from '../src/shared/interfaces';

/** Custom modifications made by this project */

declare global {
  type ElectronAPI = {
    getInitData: () => InitRendererData;
    fileExists: (path: string) => Promise<boolean>;
    openExternalUrl: (url: string) => void;
    showItemInFolder: (path: string) => void;
    showFolder: (path: string) => void;
    showOpenDialog: (opts: OpenDialogOptions) => Promise<string[] | undefined>;
    writeClipboardText: (text: string) => void;
    showMessageBox: (options: Electron.MessageBoxOptions) => Promise<Electron.MessageBoxReturnValue>;
    openSaveDialog: (opts: Electron.SaveDialogOptions) => Promise<Electron.SaveDialogReturnValue>;
    openOpenDialog: (opts: Electron.OpenDialogOptions) => Promise<Electron.OpenDialogReturnValue>;
    relaunch: () => void;
    protocolReady: () => void;
    registerProtocol: (enabled: boolean) => Promise<void>;
    toggleDevTools: () => void;
    minimize: () => void;
    maximize: () => void;
    close: () => void;
  };

  interface Window {
    Shared: IMainWindowExternal;
    electronAPI?: ElectronAPI;
  }
}

declare module 'react' {
  interface InputHTMLAttributes<T> extends HTMLAttributes<T> {
    // extends React's HTMLAttributes
    directory?: string;
    webkitdirectory?: string;
  }
}
