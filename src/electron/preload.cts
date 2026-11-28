import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { FilmStackApi, ImportProgress } from '../shared/library';

ipcRenderer.on('window:focused', (_event, focused: boolean) => {
  document.documentElement?.toggleAttribute('data-window-focused', focused);
});

const { windowControlsOverlay } = navigator as Navigator & {
  windowControlsOverlay?: EventTarget & { readonly visible: boolean; getTitlebarAreaRect(): DOMRect };
};
let modalOpen = false;
windowControlsOverlay?.addEventListener('geometrychange', () => {
  if (!modalOpen) document.documentElement.style.removeProperty('--titlebar-right-reserve');
});
new MutationObserver(() => {
  const open = document.querySelector('dialog:modal') !== null;
  if (open === modalOpen) return;
  modalOpen = open;
  if (open && windowControlsOverlay?.visible) {
    const { right } = windowControlsOverlay.getTitlebarAreaRect();
    document.documentElement.style.setProperty('--titlebar-right-reserve', `${Math.max(0, window.innerWidth - right)}px`);
  }
  ipcRenderer.send('window:modal', open);
}).observe(document, { childList: true, subtree: true, attributeFilter: ['open'] });

const api: FilmStackApi = {
  listGear: () => ipcRenderer.invoke('gear:list'),
  addCamera: draft => ipcRenderer.invoke('gear:add-camera', draft),
  addLens: (camera, name) => ipcRenderer.invoke('gear:add-lens', camera, name),
  deleteCamera: camera => ipcRenderer.invoke('gear:delete-camera', camera),
  deleteLens: (camera, lens) => ipcRenderer.invoke('gear:delete-lens', camera, lens),
  chooseCameraCover: camera => ipcRenderer.invoke('gear:choose-cover', camera),
  listRolls: () => ipcRenderer.invoke('library:list'),
  saveRoll: (id, draft) => ipcRenderer.invoke('library:save', id, draft),
  deleteRoll: id => ipcRenderer.invoke('library:delete-roll', id),
  listDeletedRolls: () => ipcRenderer.invoke('library:deleted-rolls'),
  restoreRoll: id => ipcRenderer.invoke('library:restore-roll', id),
  listPhotos: roll => ipcRenderer.invoke('photos:list', roll),
  photoInfo: photo => ipcRenderer.invoke('photos:info', photo),
  setCover: (roll, photo) => ipcRenderer.invoke('photos:cover', roll, photo),
  setPhotoRating: (roll, photo, rating) => ipcRenderer.invoke('photos:rating', roll, photo, rating),
  setPhotoNote: (roll, photo, note) => ipcRenderer.invoke('photos:note', roll, photo, note),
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
