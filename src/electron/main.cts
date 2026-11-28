import { app, BrowserWindow, dialog, ipcMain, net, protocol, shell, type IpcMainInvokeEvent } from 'electron';
import { existsSync } from 'node:fs';
import { rename, unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { Archive, extensions, scanSelection, type Scan } from './archive';
import { readLosslessTiff } from './tiff';
import { productIcon, productName } from '../shared/branding';
import type { GearCameraDraft } from '../shared/gear';
import type { ImportMode, RollDraft } from '../shared/library';

const photoScheme = 'filmstack-photo';
protocol.registerSchemesAsPrivileged([{ scheme: photoScheme, privileges: { standard: true, secure: true, corsEnabled: true } }]);
const page = path.resolve(__dirname, '../../view/index.html');
const pageUrl = pathToFileURL(page).href;
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
let mainWindow: BrowserWindow | null = null;
let activeScan: Scan | null = null;
interface ActiveImport {
  manifest: string;
  controller: AbortController;
  exit?: 'window' | 'app';
}
let activeImport: ActiveImport | null = null;
let archive: Archive | undefined;

app.setName(productName);
if (!process.env.FILMSTACK_DATA_DIR && !app.commandLine.hasSwitch('user-data-dir')) {
  const dataPath = app.getPath('userData');
  const legacyPath = path.join(app.getPath('appData'), 'FilmStack');
  if (!existsSync(path.join(dataPath, 'filmstack.sqlite3')) && existsSync(path.join(legacyPath, 'filmstack.sqlite3'))) {
    app.setPath('userData', legacyPath);
  }
}

function createWindow() {
  const isMac = process.platform === 'darwin';
  const supportsAcrylic = process.platform === 'win32' && Number(process.getSystemVersion().split('.')[2]) >= 22621;
  const window = new BrowserWindow({
    width: 1280,
    height: 850,
    minWidth: 780,
    minHeight: 580,
    backgroundColor: isMac || supportsAcrylic ? '#00000000' : '#edf3f8',
    show: false,
    title: productName,
    icon: path.join(path.dirname(page), productIcon),
    titleBarStyle: 'hidden',
    ...(isMac
      ? { titleBarOverlay: true, trafficLightPosition: { x: 16, y: 18 }, vibrancy: 'sidebar' }
      : {
          titleBarOverlay: { color: '#00000000', symbolColor: '#232427', height: 50 },
          ...(supportsAcrylic ? { backgroundMaterial: 'acrylic' } : {}),
        }),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  mainWindow = window;
  let modalOpen = false;
  const controls = {
    minimize: window.isMinimizable(),
    maximize: window.isMaximizable(),
    close: window.isClosable(),
  };
  function setModalOpen(open: boolean) {
    if (modalOpen === open) return;
    modalOpen = open;
    window.setMinimizable(!open && controls.minimize);
    window.setMaximizable(!open && controls.maximize);
    window.setClosable(!open && controls.close);
  }
  window.webContents.ipc.on('window:modal', (event, open: unknown) => {
    if (event.senderFrame === window.webContents.mainFrame && event.senderFrame.url === pageUrl && typeof open === 'boolean') {
      setModalOpen(open);
    }
  });
  window.webContents.on('did-start-navigation', ({ isMainFrame, isSameDocument }) => {
    if (isMainFrame && !isSameDocument) setModalOpen(false);
  });
  window.webContents.on('render-process-gone', () => setModalOpen(false));
  const sendFocus = () => window.webContents.send('window:focused', window.isFocused());
  window.on('focus', sendFocus);
  window.on('blur', sendFocus);
  window.webContents.on('did-finish-load', sendFocus);
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', event => event.preventDefault());
  window.webContents.on('will-attach-webview', event => event.preventDefault());
  window.webContents.session.setPermissionRequestHandler((contents, permission, callback, details) => {
    callback(contents === window.webContents && permission === 'fullscreen' &&
      details.isMainFrame && details.requestingUrl === pageUrl);
  });
  window.once('ready-to-show', () => window.show());
  window.on('close', event => {
    if (modalOpen) {
      event.preventDefault();
      return;
    }
    if (!activeImport) return;
    event.preventDefault();
    activeImport.exit ??= 'window';
    activeImport.controller.abort();
  });
  window.on('closed', () => { mainWindow = null; });
  void window.loadFile(page);
}

function registerHandlers(root: string, library: Archive) {
  function handle<Args extends unknown[], Result>(channel: string, action: (...args: Args) => Result) {
    ipcMain.handle(channel, (event: IpcMainInvokeEvent, ...args: Args) => {
      if (event.sender !== mainWindow?.webContents || event.senderFrame?.url !== pageUrl) {
        throw new Error('无法验证操作来源。');
      }
      return action(...args);
    });
  }

  handle('library:list', () => library.listRolls());
  handle('library:save', (id: string | null, draft: RollDraft) => library.saveRoll(id, draft));
  handle('library:delete-roll', (id: string) => {
    if (activeImport) throw new Error('请等当前导入结束后再删除胶卷。');
    return library.deleteRoll(id);
  });
  handle('library:deleted-rolls', () => library.listDeletedRolls());
  handle('library:restore-roll', (id: string) => library.restoreRoll(id));
  handle('photos:list', (roll: string) => library.listPhotos(roll));
  handle('photos:info', (photo: string) => typeof photo === 'string' && /^[a-f0-9-]{36}$/i.test(photo) ? library.photoInfo(photo) : null);
  handle('photos:cover', (roll: string, photo: string) => library.setCover(roll, photo));
  handle('photos:rating', (roll: string, photo: string, rating: unknown) => library.setPhotoRating(roll, photo, rating));
  handle('photos:note', (roll: string, photo: string, note: unknown) => library.setPhotoNote(roll, photo, note));
  handle('photos:move', (roll: string, photo: string, direction: -1 | 1) => library.movePhoto(roll, photo, direction));
  handle('import:select', async (kind: 'folder' | 'files') => {
    if (!mainWindow || activeImport || (kind !== 'folder' && kind !== 'files')) return null;
    const result = await dialog.showOpenDialog(mainWindow, kind === 'folder'
      ? { title: '选择成片文件夹', properties: ['openDirectory'] }
      : { title: '选择这卷的照片', properties: ['openFile', 'multiSelections'], filters: [{ name: '扫描成片', extensions }] });
    if (result.canceled || !result.filePaths.length) return null;
    activeScan = await scanSelection(result.filePaths, kind);
    return activeScan.manifest;
  });
  handle('import:run', async (roll: string, id: string, groups: string[], mode: ImportMode) => {
    if (activeImport) throw new Error('正在导入另一批照片。');
    if (!activeScan || activeScan.manifest.id !== id) throw new Error('导入清单已失效，请重新选择来源。');
    const scan = activeScan;
    const job: ActiveImport = { manifest: id, controller: new AbortController() };
    const window = mainWindow;
    activeScan = null;
    activeImport = job;
    try {
      return await library.importPhotos(roll, scan, groups, mode, job.controller.signal, progress => {
        if (window && !window.isDestroyed()) window.webContents.send('import:progress', progress);
      });
    } finally {
      activeImport = null;
      if (job.exit === 'app') app.quit();
      if (job.exit === 'window' && window && !window.isDestroyed()) window.close();
    }
  });
  handle('import:stop', (id: string) => {
    if (activeImport?.manifest === id) activeImport.controller.abort();
  });
  handle('index:save', async (filename: string, bytes: Uint8Array) => {
    if (!mainWindow || typeof filename !== 'string' || !(bytes instanceof Uint8Array) || bytes.byteLength > 100_000_000) {
      throw new Error('索引图数据无效或过大。');
    }
    const png = Buffer.from(bytes);
    if (!png.subarray(0, 8).equals(pngSignature)) throw new Error('索引图文件格式不正确。');
    const safeName = filename.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').slice(0, 100).trim();
    const result = await dialog.showSaveDialog(mainWindow, {
      title: '保存索引图',
      defaultPath: path.join(app.getPath('documents'), `${safeName || productName + ' 索引图'}.png`),
      filters: [{ name: 'PNG 图片', extensions: ['png'] }],
    });
    if (result.canceled || !result.filePath) return null;
    const output = /\.png$/i.test(result.filePath) ? result.filePath : `${result.filePath}.png`;
    const temporary = `${output}.${randomUUID()}.tmp`;
    try {
      await sharp(png).withMetadata({ density: 300 }).png().toFile(temporary);
      await rename(temporary, output);
      return output;
    } finally {
      await unlink(temporary).catch(() => {});
    }
  });
  handle('library:open', async () => {
    const error = await shell.openPath(root);
    if (error) throw new Error('无法打开资料目录。');
  });
  handle('settings:get', () => ({ preferences: library.readPreferences(), dataDirectory: root, version: app.getVersion() }));
  handle('settings:save', (preferences: unknown) => library.savePreferences(preferences));
  handle('gear:list', () => library.listGear());
  handle('gear:add-camera', (draft: GearCameraDraft) => library.addCamera(draft));
  handle('gear:add-lens', (camera: string, name: string) => library.addLens(camera, name));
  handle('gear:delete-camera', (camera: string) => library.deleteCamera(camera));
  handle('gear:delete-lens', (camera: string, lens: string) => library.deleteLens(camera, lens));
  handle('gear:choose-cover', async (camera: string) => {
    if (!mainWindow) return null;
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '选择机身封面插图', properties: ['openFile'],
      filters: [{ name: '图像', extensions: ['jpg', 'jpeg', 'png', 'webp', 'avif'] }],
    });
    if (result.canceled || !result.filePaths.length) return null;
    let cover: Buffer;
    try {
      cover = await sharp(result.filePaths[0], { limitInputPixels: 40_000_000 })
        .autoOrient().resize(600, 600, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 88 }).toBuffer();
    } catch {
      throw new Error('无法读取这张封面插图。');
    }
    return library.setCameraCover(camera, cover);
  });
}

app.whenReady().then(async () => {
  const root = process.env.FILMSTACK_DATA_DIR || app.getPath('userData');
  const library = await Archive.open(root);
  archive = library;
  protocol.handle(photoScheme, async request => {
    const url = new URL(request.url);
    const id = url.pathname.slice(1);
    if (request.method !== 'GET' || !['thumbnail', 'detail', 'gear-cover'].includes(url.hostname) || !/^[a-f0-9-]{36}$/i.test(id)) {
      return new Response(null, { status: 404 });
    }
    if (url.hostname === 'gear-cover') {
      const cover = library.cameraCover(id);
      return cover ? new Response(new Uint8Array(cover), { headers: {
        'Content-Type': 'image/webp', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': 'null',
      } })
        : new Response(null, { status: 404 });
    }
    const headers = { 'Content-Type': 'image/jpeg', 'Access-Control-Allow-Origin': '*' };
    if (url.hostname === 'detail') {
      const detail = library.photoDetail(id);
      if (!detail) return new Response(null, { status: 404 });
      const originalHeaders = { ...headers, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
      try {
        if (detail.mimeType === 'image/tiff') {
          const body = await readLosslessTiff(detail.source, request.signal);
          return body
            ? new Response(body, { headers: { ...originalHeaders, 'Content-Type': 'image/png' } })
            : new Response(null, { status: 415 });
        }
        const source = await net.fetch(pathToFileURL(detail.source).href);
        return new Response(source.body, {
          status: source.status,
          headers: { ...originalHeaders, 'Content-Type': detail.mimeType },
        });
      } catch {
        return new Response(null, { status: 404 });
      }
    }
    const filename = await library.photoPath(id);
    if (!filename) return new Response(null, { status: 404 });
    const source = await net.fetch(pathToFileURL(filename).href);
    return new Response(source.body, {
      status: source.status,
      headers,
    });
  });
  registerHandlers(root, library);
  createWindow();
  app.on('activate', () => { if (!mainWindow) createWindow(); });
}).catch(error => {
  dialog.showErrorBox(productName + ' 无法启动', error instanceof Error ? error.message : String(error));
  app.quit();
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('before-quit', event => {
  if (!activeImport) return;
  event.preventDefault();
  activeImport.exit = 'app';
  activeImport.controller.abort();
});
app.on('will-quit', () => archive?.close());
