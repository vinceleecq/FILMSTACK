import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { FilmStackApi, ImportProgress } from '../shared/library';

const api: FilmStackApi = {
  listGear: () => ipcRenderer.invoke('gear:list'),
  addCamera: draft => ipcRenderer.invoke('gear:add-camera', draft),
  addLens: (camera, name) => ipcRenderer.invoke('gear:add-lens', camera, name),
  chooseCameraCover: camera => ipcRenderer.invoke('gear:choose-cover', camera),
  listRolls: () => ipcRenderer.invoke('library:list'),
  saveRoll: (id, draft) => ipcRenderer.invoke('library:save', id, draft),
  deleteRoll: id => ipcRenderer.invoke('library:delete-roll', id),
  listDeletedRolls: () => ipcRenderer.invoke('library:deleted-rolls'),
  restoreRoll: id => ipcRenderer.invoke('library:restore-roll', id),
  listPhotos: roll => ipcRenderer.invoke('photos:list', roll),
  photoInfo: photo => ipcRenderer.invoke('photos:info', photo),
  setCover: (roll, photo) => ipcRenderer.invoke('photos:cover', roll, photo),
  movePhoto: (roll, photo, direction) => ipcRenderer.invoke('photos:move', roll, photo, direction),
  selectSource: kind => ipcRenderer.invoke('import:select', kind),
  importPhotos: (roll, manifest, groups, mode) => ipcRenderer.invoke('import:run', roll, manifest, groups, mode),
  stopImport: manifest => ipcRenderer.invoke('import:stop', manifest),
  onImportProgress: listener => {
    const receive = (_event: IpcRendererEvent, progress: ImportProgress) => listener(progress);
    ipcRenderer.on('import:progress', receive);
    return () => { ipcRenderer.removeListener('import:progress', receive); };
  },
  saveIndex: (filename, bytes) => ipcRenderer.invoke('index:save', filename, bytes),
  openLibrary: () => ipcRenderer.invoke('library:open'),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (preferences) => ipcRenderer.invoke('settings:save', preferences),
};

contextBridge.exposeInMainWorld('filmstack', api);
