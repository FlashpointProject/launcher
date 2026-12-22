import { contextBridge, ipcRenderer, OpenDialogOptions } from 'electron';

console.log('preloading');

// Register Electron API functions we might need later
contextBridge.exposeInMainWorld('electronAPI', {
  getInitData: () => {
    return ipcRenderer.sendSync('renderer-init');
  },
  fileExists: (path: string) => {
    path = fixPath(path);
    return ipcRenderer.invoke(CustomIPC.FILE_EXISTS, path);
  },
  openExternalUrl: (url: string) => {
    ipcRenderer.send(CustomIPC.OPEN_EXTERNAL, url);
  },
  showItemInFolder: (path: string) => {
    path = fixPath(path);
    ipcRenderer.send(CustomIPC.SHOW_FILE_IN_FOLDER, path);
  },
  showFolder: (path: string) => {
    path = fixPath(path);
    return ipcRenderer.invoke(CustomIPC.SHOW_FOLDER, path);
  },
  showOpenDialog: (opts: OpenDialogOptions) => {
    return ipcRenderer.invoke(CustomIPC.SELECT_FOLDER, opts) as Promise<string[] | undefined>;
  },
  writeClipboardText: (text: string) => {
    ipcRenderer.send(CustomIPC.WRITE_CLIPBOARD, text);
  },
  showMessageBox: (options: Electron.MessageBoxOptions) => {
    return ipcRenderer.invoke(CustomIPC.SHOW_MESSAGE_BOX, options) as Promise<Electron.MessageBoxReturnValue>;
  },
  openSaveDialog: (opts: Electron.SaveDialogOptions) => {
    return ipcRenderer.invoke(CustomIPC.SHOW_SAVE_DIALOG, opts) as Promise<Electron.SaveDialogReturnValue>;
  },
  openOpenDialog: (opts: Electron.OpenDialogOptions) => {
    return ipcRenderer.invoke(CustomIPC.SHOW_OPEN_DIALOG, opts) as Promise<Electron.OpenDialogReturnValue>;
  },
  relaunch: () => {
    ipcRenderer.send(CustomIPC.RELOAD_FULL);
  },
  protocolReady: () => {
    ipcRenderer.send(WindowIPC.PROTOCOL);
  },
  registerProtocol: async (enabled: boolean) => {
    const success = await ipcRenderer.invoke(CustomIPC.REGISTER_PROTOCOL, enabled);
    if (!success) {
      const regVerb = enabled ? 'add' : 'remove';
      alert('Failed to ' + regVerb + ' protocol registration');
    }
  },
  toggleDevTools: () => {
    ipcRenderer.send(CustomIPC.TOGGLE_DEVTOOLS);
  },
  minimize() {
    ipcRenderer.send(WindowIPC.WINDOW_MINIMIZE);
  },
  maximize() {
    ipcRenderer.send(WindowIPC.WINDOW_MAXIMIZE);
  },
  close() {
    ipcRenderer.send(WindowIPC.WINDOW_CLOSE);
  },
} satisfies typeof window.electronAPI);


/** IPC channels used to relay window events from main to renderer. */
enum WindowIPC {
  WINDOW_MINIMIZE = 'window-minimize',
  WINDOW_MAXIMIZE = 'window-maximize',
  WINDOW_MOVE     = 'window-move',
  WINDOW_RESIZE   = 'window-resize',
  WINDOW_CLOSE    = 'window-close',
  /** Sent whenever a flashpoint:// protocol is run */
  PROTOCOL        = 'protocol',
}

/** IPC channels for everything else */

enum CustomIPC {
  SHOW_MESSAGE_BOX = 'show-message-box',
  SHOW_SAVE_DIALOG = 'show-save-dialog',
  SHOW_OPEN_DIALOG = 'show-open-dialog',
  REGISTER_PROTOCOL = 'register-protocol',
  RELOAD_FULL = 'reload-full',
  RELOAD_WINDOW = 'reload-window',
  OPEN_EXTERNAL = 'open-external',
  SHOW_FILE_IN_FOLDER = 'show-file-in-folder',
  SHOW_FOLDER = 'show-folder',
  TOGGLE_DEVTOOLS = 'toggle-devtools',
  SELECT_FOLDER = 'select-folder',
  FILE_EXISTS = 'file-exists',
  WRITE_CLIPBOARD = 'write-clipboard',
}

function fixPath(path: string) {
  if (path.length >= 3) {
    if (path[0] === '/' && path[2] === ':') {
      path = path.substring(1);
    }
  }

  return path;
}
