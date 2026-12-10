/* PDEX Desk – Windows app (Electron)
 *
 * The window shows PDEX Desk from https://desk.pdex.me, so every website update reaches the app at once
 * (the site's own service worker keeps it working offline after the first start).
 * The app adds what a website cannot do:
 *  - .psheet / .pdoc / .pslides files get the PDEX logos and open with a double-click (set up by the installer)
 *  - real Windows Save / Save As / Open dialogs (window.pdexNative, see preload.js)
 *  - "Save as PDF" straight to a file
 *  - safe updates from GitHub Releases (asks first, SHA-512 checked by electron-updater)
 * Files are only ever read or written on this computer, and only where the user chose them.
 */
'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, Menu, session } = require('electron');
const path = require('path');
const fs = require('fs');

const DESK = 'https://desk.pdex.me';
const START = DESK + '/index.html?source=windows-app';
const OPEN_EXT = /\.(pdoc|psheet|pslides|pdexdoc|pdexsheet|pdexslide|docx|xlsx|csv|tsv|pptx|txt|md)$/i;

app.setAppUserModelId('me.pdex.desk');

// ---------- one PDEX Desk window; a double-clicked file goes to the running app ----------
if (!app.requestSingleInstanceLock()) { app.quit(); }

let win = null;
let pendingFiles = [];           // files from a double-click, waiting until the page is ready for them
const allowed = new Set();       // paths the user chose (dialogs / double-click) – the only ones we read or write
const key = (p) => path.resolve(p).toLowerCase();
const allow = (p) => { allowed.add(key(p)); return p; };
const isAllowed = (p) => typeof p === 'string' && p.length > 0 && allowed.has(key(p));

function filesFromArgs(argv) {
  return argv.slice(1).filter((a) => a && !a.startsWith('-') && OPEN_EXT.test(a) && fs.existsSync(a)).map((a) => allow(path.resolve(a)));
}
function readForPage(p) {
  const st = fs.statSync(p);
  return { path: p, name: path.basename(p), data: fs.readFileSync(p), mtime: st.mtimeMs };
}
function deliverFiles() {
  if (!win || !pendingFiles.length) return;
  const list = [];
  for (const p of pendingFiles.splice(0)) { try { list.push(readForPage(p)); } catch (e) { dialog.showErrorBox('PDEX Desk', 'Could not open "' + path.basename(p) + '":\n' + e.message); } }
  if (list.length) win.webContents.send('pdex:open-files', list);
}
let pageWantsFiles = false;

app.on('second-instance', (_e, argv) => {
  const f = filesFromArgs(argv);
  if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  if (f.length) {
    pendingFiles.push(...f);
    // the page is ready: deliver now; otherwise the page asks for them when it is ready
    if (pageWantsFiles) deliverFiles(); else if (win) win.loadURL(START);
  }
});

function isDesk(u) { try { return new URL(u).origin === DESK; } catch (e) { return false; } }
function openOutside(u) {
  try { const x = new URL(u); if (x.protocol === 'https:' || x.protocol === 'http:' || x.protocol === 'mailto:') shell.openExternal(u); } catch (e) {}
}

function createWindow() {
  win = new BrowserWindow({
    width: 1360, height: 860, minWidth: 900, minHeight: 600,
    title: 'PDEX Desk', icon: path.join(__dirname, 'build', 'icon.ico'),
    backgroundColor: '#F4F3FB', show: false, autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true }
  });
  win.once('ready-to-show', () => win.show());

  // PDEX Desk pages stay in the app; PDEX tools (pdex.me) and other sites open in the normal browser
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isDesk(url)) return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, icon: path.join(__dirname, 'build', 'icon.ico'), webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true } } };
    openOutside(url); return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (isDesk(url) || url.startsWith('file:')) return;
    e.preventDefault(); openOutside(url);
  });
  win.webContents.on('did-start-navigation', (e, _url, _inPlace, isMainFrame) => { if (e.isMainFrame !== undefined ? e.isMainFrame : isMainFrame) pageWantsFiles = false; });

  // no internet and nothing cached yet: show a friendly page with "Try again"
  win.webContents.on('did-fail-load', (_e, code, _desc, url, isMainFrame) => {
    if (!isMainFrame || code === -3 /* aborted */ || !isDesk(url)) return;
    win.loadFile(path.join(__dirname, 'offline.html'));
  });

  win.loadURL(START);
}

// ---------- window.pdexNative (only the desk.pdex.me page can call these) ----------
function fromDesk(e) { return e.senderFrame && isDesk(e.senderFrame.url); }
function guard(fn) { return async (e, ...a) => { if (!fromDesk(e)) throw new Error('Not allowed'); return fn(e, ...a); }; }
const winOf = (e) => BrowserWindow.fromWebContents(e.sender) || win;

ipcMain.handle('pdex:dirs', guard(() => ({ desktop: app.getPath('desktop'), documents: app.getPath('documents'), downloads: app.getPath('downloads') })));

ipcMain.handle('pdex:saveDialog', guard(async (e, o) => {
  o = o || {};
  const r = await dialog.showSaveDialog(winOf(e), { defaultPath: o.defaultPath, filters: o.filters, properties: ['showOverwriteConfirmation'] });
  return r.canceled || !r.filePath ? null : allow(r.filePath);
}));

ipcMain.handle('pdex:openDialog', guard(async (e, o) => {
  o = o || {};
  const r = await dialog.showOpenDialog(winOf(e), { filters: o.filters, properties: ['openFile'] });
  if (r.canceled || !r.filePaths.length) return null;
  return readForPage(allow(r.filePaths[0]));
}));

ipcMain.handle('pdex:writeFile', guard(async (_e, p, data) => {
  if (!isAllowed(p)) return { ok: false, error: 'PDEX Desk can only save where you chose with Save As.' };
  const buf = Buffer.from(data);
  const tmp = p + '.pdex-saving';
  try {
    // write next to the file first, then swap it in – a power cut never leaves a half-written document
    await fs.promises.writeFile(tmp, buf);
    await fs.promises.rename(tmp, p);
    const st = await fs.promises.stat(p);
    return { ok: true, size: st.size, mtime: st.mtimeMs };
  } catch (err) {
    try { await fs.promises.unlink(tmp); } catch (x) {}
    return { ok: false, error: err.code === 'EBUSY' || err.code === 'EPERM' ? 'The file is open in another program or read-only. Close it there and save again.' : err.message };
  }
}));

ipcMain.handle('pdex:stat', guard(async (_e, p) => {
  if (!isAllowed(p)) return null;
  try { const st = await fs.promises.stat(p); return { size: st.size, mtime: st.mtimeMs }; } catch (e) { return null; }
}));

ipcMain.handle('pdex:readyForFiles', guard(() => { pageWantsFiles = true; deliverFiles(); return true; }));
ipcMain.handle('pdex:version', () => app.getVersion());
ipcMain.handle('pdex:openDefaultApps', guard(() => shell.openExternal('ms-settings:defaultapps')));

// "Save as PDF": the next print of the page goes straight into a PDF file
ipcMain.handle('pdex:printPdf', guard(async (e, o) => {
  o = o || {};
  const w = winOf(e);
  const name = String(o.name || 'document.pdf').replace(/[\\/:*?"<>|]/g, '_');
  const r = await dialog.showSaveDialog(w, { defaultPath: o.dir ? path.join(o.dir, name) : name, filters: [{ name: 'PDF', extensions: ['pdf'] }], properties: ['showOverwriteConfirmation'] });
  if (r.canceled || !r.filePath) return { ok: false, canceled: true };
  try {
    const pdf = await e.sender.printToPDF({ printBackground: true, preferCSSPageSize: true });
    await fs.promises.writeFile(r.filePath, pdf);
    shell.openPath(r.filePath);
    return { ok: true, path: r.filePath };
  } catch (err) { dialog.showErrorBox('PDEX Desk', 'Could not save the PDF:\n' + err.message); return { ok: false }; }
}));

// ---------- updates (GitHub Releases) – always asks first ----------
let updater = null, manualCheck = false;
function setupUpdates() {
  if (!app.isPackaged) return;
  try { updater = require('electron-updater').autoUpdater; } catch (e) { return; }
  updater.autoDownload = false;
  updater.autoInstallOnAppQuit = false;
  updater.allowDowngrade = false;
  updater.allowPrerelease = false;
  updater.on('update-available', async (info) => {
    const r = await dialog.showMessageBox(win, { type: 'info', buttons: ['Download now', 'Later'], defaultId: 0, cancelId: 1, title: 'PDEX Desk update', message: 'A new version of PDEX Desk is ready: ' + info.version, detail: 'Your documents are not changed by an update.' });
    if (r.response === 0) updater.downloadUpdate().catch((err) => dialog.showErrorBox('PDEX Desk', 'The update could not be downloaded:\n' + err.message));
  });
  updater.on('update-not-available', () => { if (manualCheck) dialog.showMessageBox(win, { type: 'info', title: 'PDEX Desk', message: 'You have the latest version of PDEX Desk (' + app.getVersion() + ').' }); manualCheck = false; });
  updater.on('update-downloaded', async (info) => {
    const r = await dialog.showMessageBox(win, { type: 'info', buttons: ['Restart and update', 'Later'], defaultId: 0, cancelId: 1, title: 'PDEX Desk update', message: 'PDEX Desk ' + info.version + ' is downloaded.', detail: 'Save your work, then restart to finish the update.' });
    if (r.response === 0) setImmediate(() => updater.quitAndInstall(false, true));
  });
  updater.on('error', (err) => { if (manualCheck) dialog.showErrorBox('PDEX Desk', 'Could not check for updates:\n' + (err && err.message)); manualCheck = false; });
  setTimeout(() => updater.checkForUpdates().catch(() => {}), 15000);
}
ipcMain.handle('pdex:checkUpdates', guard(() => {
  if (!updater) { dialog.showMessageBox(win, { type: 'info', title: 'PDEX Desk', message: 'Updates are checked in the installed app.' }); return; }
  manualCheck = true; updater.checkForUpdates().catch(() => {});
}));

// small menu (press Alt to see it)
function buildMenu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'File', submenu: [{ label: 'PDEX Desk home', click: () => win && win.loadURL(START) }, { type: 'separator' }, { role: 'quit', label: 'Exit' }] },
    { label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { label: 'View', submenu: [{ role: 'reload' }, { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }] },
    { label: 'Help', submenu: [{ label: 'Check for updates…', click: () => { if (updater) { manualCheck = true; updater.checkForUpdates().catch(() => {}); } } }, { label: 'PDEX website', click: () => shell.openExternal('https://pdex.me') }, { label: 'About PDEX Desk', click: () => dialog.showMessageBox(win, { type: 'info', title: 'PDEX Desk', message: 'PDEX Desk ' + app.getVersion(), detail: 'Your Smart Office Workspace – desk.pdex.me\npdextools@gmail.com' }) }] }
  ]));
}

app.whenReady().then(() => {
  // no camera / microphone / location for PDEX Desk
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(['clipboard-read', 'clipboard-sanitized-write', 'fullscreen', 'notifications'].includes(perm) && isDesk(wc.getURL())));
  pendingFiles.push(...filesFromArgs(process.argv));
  buildMenu();
  createWindow();
  setupUpdates();
});
app.on('window-all-closed', () => app.quit());
