/* PDEX Desk – Windows app (Electron)
 *
 * The window shows PDEX Desk from https://desk.pdex.qa, so every website update reaches the app at once
 * (the site's own service worker keeps it working offline after the first start).
 * The app adds what a website cannot do:
 *  - .psheet / .pdoc / .pslides / .ziv / .pdpack files get the PDEX logos and open with a double-click (set up by the installer)
 *  - v1.0.7: .pdpack (PDex Pack) files open straight in PDex Pack
 *  - real Windows Save / Save As / Open dialogs (window.pdexNative, see preload.js)
 *  - "Save as PDF" straight to a file
 *  - safe updates from GitHub Releases (asks first, SHA-512 checked by electron-updater)
 * Files are only ever read or written on this computer, and only where the user chose them.
 */
'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, Menu, session } = require('electron');
const path = require('path');
const fs = require('fs');

const DESK = 'https://desk.pdex.qa';   // v1.0.8: new address (desk.pdex.me still accepted)
const DESK_ORIGINS = ['https://desk.pdex.qa', 'https://desk.pdex.me'];
const START = DESK + '/pdex-docs/index.html?source=windows-app';   // v1.0.9: on desk.pdex.qa the Desk lives under /pdex-docs/
const OPEN_EXT = /\.(pdoc|psheet|pslides|pdexdoc|pdexsheet|pdexslide|docx|xlsx|csv|tsv|pptx|txt|md|ziv|pdf|pdpack)$/i;
const isPack = (p) => /\.pdpack$/i.test(p);   // v1.0.7: PDex Pack files go to the PDex Pack page
// v1.0.3: each PDex app has its own shortcut (Desktop + Start Menu) that opens straight into that app
const PDEX = 'https://pdex.qa';
const APPS = {
  pdex: { url: PDEX + '/?source=windows-app', name: 'PDex', ico: 'pdex.ico', desc: 'PDex – office, engineering and business tools' },
  desk: { page: '/pdex-docs/index.html', name: 'PDex Desk', ico: 'desk.ico', desc: 'PDex Desk – your smart office workspace' },
  sheets: { page: '/pdex-docs/sheets.html', name: 'PDex Sheets', ico: 'sheets.ico', desc: 'PDex Sheets – spreadsheets' },
  writer: { page: '/pdex-docs/writer.html', name: 'PDex Writer', ico: 'writer.ico', desc: 'PDex Writer – documents' },
  slides: { page: '/pdex-docs/slides.html', name: 'PDex Slides', ico: 'slides.ico', desc: 'PDex Slides – presentations' },
  drive: { page: '/pdex-docs/index.html#drive', name: 'PDex Drive', ico: 'drive.ico', desc: 'PDex Drive – your files' },
  ziv: { page: '/pdex-docs/ziv.html', name: 'PDex ZIV', ico: 'ziv.ico', desc: 'PDex ZIV – portable documents' },
  pack: { page: '/pdex-docs/pack.html#extract', name: 'PDex Pack', ico: 'pack.ico', desc: 'PDex Pack – pack, open and share .pdpack files' },
};
// which app to open: --open=sheets (shortcut) or pdex://open/sheets (website "Open PDex" button)
function appFromArgs(argv) {
  for (const a of argv || []) {
    let m = /^--open=([a-z]+)$/i.exec(a || '') || /^pdex:\/\/(?:open\/?)?([a-z]*)/i.exec(a || '');
    if (m) { const k = (m[1] || 'desk').toLowerCase(); return APPS[k] ? k : 'desk'; }
  }
  return null;
}
function startUrl(k) {
  const a = APPS[k] || APPS.desk;
  if (a.url) return a.url;
  const [pg, hash] = a.page.split('#');
  return DESK + pg + '?source=windows-app' + (hash ? '#' + hash : '');
}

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
  for (const p of pendingFiles.splice(0)) { try { list.push(readForPage(p)); } catch (e) { dialog.showErrorBox('PDex Desk', 'Could not open "' + path.basename(p) + '":\n' + e.message); } }
  if (list.length) win.webContents.send('pdex:open-files', list);
}
let pageWantsFiles = false;

app.on('second-instance', (_e, argv) => {
  const f = filesFromArgs(argv);
  if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  const k = appFromArgs(argv);
  if (!f.length && k === 'pdex') { openPdex(); return; }
  if (!f.length && k) { deskWin().loadURL(startUrl(k)); deskWin().focus(); return; }
  if (f.length && !win) { pendingFiles.push(...f); createWindow(); return; }
  // v1.0.7: a double-clicked .pdpack opens PDex Pack; the page asks for the file when it is ready
  if (f.length && f.some(isPack)) { pendingFiles.push(...f); pageWantsFiles = false; deskWin().loadURL(startUrl('pack')); deskWin().focus(); return; }
  if (f.length) {
    pendingFiles.push(...f);
    // the page is ready: deliver now; otherwise the page asks for them when it is ready
    if (pageWantsFiles) deliverFiles(); else if (win) win.loadURL(START);
  }
});

function isDesk(u) { try { return DESK_ORIGINS.includes(new URL(u).origin); } catch (e) { return false; } }
function isPdex(u) { try { const h = new URL(u); return h.protocol === 'https:' && ['pdex.qa', 'www.pdex.qa', 'pdex.me', 'www.pdex.me'].includes(h.hostname); } catch (e) { return false; } }
function openOutside(u) {
  try { const x = new URL(u); if (x.protocol === 'https:' || x.protocol === 'http:' || x.protocol === 'mailto:') shell.openExternal(u); } catch (e) {}
}

function createWindow() {
  win = new BrowserWindow({
    width: 1360, height: 860, minWidth: 900, minHeight: 600,
    title: 'PDex Desk', icon: themeIcon('desk', lastTheme.desk),
    backgroundColor: '#F4F3FB', show: false, autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true }
  });
  win.once('ready-to-show', () => win.show());
  win.on('closed', () => { win = null; });

  // PDEX Desk pages stay in the app; PDEX tools (pdex.qa) and other sites open in the normal browser
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isPdex(url)) { openPdex(url); return { action: 'deny' }; }
    if (isDesk(url)) return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, icon: path.join(__dirname, 'build', 'icon.ico'), webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true } } };
    openOutside(url); return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (isDesk(url) || url.startsWith('file:')) return;
    e.preventDefault(); if (isPdex(url)) openPdex(url); else openOutside(url);
  });
  win.webContents.on('did-start-navigation', (e, _url, _inPlace, isMainFrame) => { if (e.isMainFrame !== undefined ? e.isMainFrame : isMainFrame) pageWantsFiles = false; });

  // no internet and nothing cached yet: show a friendly page with "Try again"
  win.webContents.on('did-fail-load', (_e, code, _desc, url, isMainFrame) => {
    if (!isMainFrame || code === -3 /* aborted */ || !isDesk(url)) return;
    win.loadFile(path.join(__dirname, 'offline.html'));
  });

  const first = appFromArgs(process.argv);
  win.loadURL(pendingFiles.some(isPack) ? startUrl('pack') : startUrl(first && first !== 'pdex' ? first : 'desk'));
  watchTheme(win, 'desk');
}

// ---------- v1.0.4: the PDex app (pdex.me tools) in its own window, installed together with PDex Desk ----------
let pwin = null;
function deskWin() { if (!win || win.isDestroyed()) createWindow(); return win; }
function openPdex(url) {
  if (pwin && !pwin.isDestroyed()) { if (url) pwin.loadURL(url); if (pwin.isMinimized()) pwin.restore(); pwin.focus(); return pwin; }
  pwin = new BrowserWindow({
    width: 1360, height: 860, minWidth: 900, minHeight: 600, title: 'PDex', icon: themeIcon('pdex', lastTheme.pdex),
    backgroundColor: '#0E0B24', show: false, autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true }
  });
  pwin.once('ready-to-show', () => pwin.show());
  pwin.webContents.setWindowOpenHandler(({ url: u }) => {
    if (isPdex(u)) return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, icon: themeIcon('pdex', lastTheme.pdex) } };
    if (isDesk(u)) { deskWin().loadURL(u); deskWin().focus(); return { action: 'deny' }; }
    openOutside(u); return { action: 'deny' };
  });
  pwin.webContents.on('will-navigate', (e, u) => {
    if (isPdex(u) || u.startsWith('file:')) return;
    e.preventDefault();
    if (isDesk(u)) { deskWin().loadURL(u); deskWin().focus(); } else openOutside(u);
  });
  pwin.webContents.on('did-fail-load', (_e, code, _d, u, main) => { if (main && code !== -3 && isPdex(u)) pwin.loadFile(path.join(__dirname, 'offline.html')); });
  pwin.on('closed', () => { pwin = null; });
  pwin.loadURL(url || startUrl('pdex'));
  watchTheme(pwin, 'pdex');
  return pwin;
}

// ---------- v1.0.4: app icons follow the colour theme chosen in PDex / PDex Desk ----------
// The window/taskbar icon changes at once; the Desktop and Start Menu shortcut icons are updated too.
const THEME_FILE = () => path.join(app.getPath('userData'), 'theme-icons.json');
let lastTheme = { desk: 'purple', pdex: 'royal' };
try { lastTheme = Object.assign(lastTheme, JSON.parse(fs.readFileSync(THEME_FILE(), 'utf8'))); } catch (e) {}
const DESK_THEMES = ['purple', 'blue', 'teal', 'green', 'orange', 'rose', 'gold', 'graphite', 'bw'];
const PDEX_THEMES = ['amber', 'blue', 'brightred', 'burgundy', 'emerald', 'gold', 'green', 'material', 'navy', 'orange', 'pearl', 'purple', 'red', 'rose', 'royal', 'slate', 'teal'];
const PDEX_ALIAS = { ral1016: 'gold', ral2005: 'orange', ral5002: 'navy', ral6018: 'green', ral8023: 'amber', ral9003: 'pearl' };
function themeIcon(kind, t) {
  const dir = path.join(app.isPackaged ? process.resourcesPath : path.join(__dirname, 'build'), 'apps');
  const f = path.join(dir, 'themes', kind + '-' + t + '.ico');
  if (fs.existsSync(f)) return f;
  const d = path.join(dir, kind + '.ico');
  return fs.existsSync(d) ? d : path.join(__dirname, 'build', 'icon.ico');
}
function shortcutPaths(kind) {
  const desk = app.getPath('desktop');
  const sm = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs');
  return kind === 'pdex' ? [path.join(desk, 'PDex.lnk'), path.join(sm, 'PDex', 'PDex.lnk')] : [path.join(desk, 'PDex Desk.lnk'), path.join(sm, 'PDex Desk.lnk')];
}
function applyTheme(kind, t, w) {
  const icon = themeIcon(kind, t);
  try { if (w && !w.isDestroyed()) w.setIcon(icon); } catch (e) {}
  if (lastTheme[kind] === t) return;
  lastTheme[kind] = t;
  try { fs.writeFileSync(THEME_FILE(), JSON.stringify(lastTheme)); } catch (e) {}
  if (process.platform !== 'win32' || !app.isPackaged) return;
  for (const p of shortcutPaths(kind)) {
    try { if (fs.existsSync(p)) shell.writeShortcutLink(p, 'update', { icon, iconIndex: 0 }); } catch (e) {}
  }
  try { require('child_process').execFile('ie4uinit.exe', ['-show'], { windowsHide: true }, () => {}); } catch (e) {}
}
const READ_DESK = "(function(){var d=document.documentElement;if(d.getAttribute('data-dk-bw')==='on')return 'bw';return d.getAttribute('data-dk-accent')||'purple'})()";
const READ_PDEX = "(function(){return document.documentElement.getAttribute('data-accent')||'royal'})()";
function watchTheme(w, kind) {
  const tick = async () => {
    if (!w || w.isDestroyed()) return clearInterval(timer);
    try {
      let t = await w.webContents.executeJavaScript(kind === 'desk' ? READ_DESK : READ_PDEX, false);
      t = String(t || '').toLowerCase();
      if (kind === 'pdex') t = PDEX_ALIAS[t] || t;
      const ok = kind === 'desk' ? DESK_THEMES : PDEX_THEMES;
      if (ok.includes(t)) applyTheme(kind, t, w);
    } catch (e) {}
  };
  const timer = setInterval(tick, 3000);
  w.webContents.on('did-finish-load', () => setTimeout(tick, 800));
}

// ---------- window.pdexNative (only the desk.pdex.qa / desk.pdex.me page can call these) ----------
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
  if (!isAllowed(p)) return { ok: false, error: 'PDex Desk can only save where you chose with Save As.' };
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
  } catch (err) { dialog.showErrorBox('PDex Desk', 'Could not save the PDF:\n' + err.message); return { ok: false }; }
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
    const r = await dialog.showMessageBox(win, { type: 'info', buttons: ['Download now', 'Later'], defaultId: 0, cancelId: 1, title: 'PDex Desk update', message: 'A new version of PDex Desk is ready: ' + info.version, detail: 'Your documents are not changed by an update.' });
    if (r.response === 0) updater.downloadUpdate().catch((err) => dialog.showErrorBox('PDex Desk', 'The update could not be downloaded:\n' + err.message));
  });
  updater.on('update-not-available', () => { if (manualCheck) dialog.showMessageBox(win, { type: 'info', title: 'PDex Desk', message: 'You have the latest version of PDex Desk (' + app.getVersion() + ').' }); manualCheck = false; });
  updater.on('update-downloaded', async (info) => {
    const r = await dialog.showMessageBox(win, { type: 'info', buttons: ['Restart and update', 'Later'], defaultId: 0, cancelId: 1, title: 'PDex Desk update', message: 'PDex Desk ' + info.version + ' is downloaded.', detail: 'Save your work, then restart to finish the update.' });
    if (r.response === 0) setImmediate(() => updater.quitAndInstall(false, true));
  });
  updater.on('error', (err) => { if (manualCheck) dialog.showErrorBox('PDex Desk', 'Could not check for updates:\n' + (err && err.message)); manualCheck = false; });
  setTimeout(() => updater.checkForUpdates().catch(() => {}), 15000);
}
ipcMain.handle('pdex:checkUpdates', guard(() => {
  if (!updater) { dialog.showMessageBox(win, { type: 'info', title: 'PDex Desk', message: 'Updates are checked in the installed app.' }); return; }
  manualCheck = true; updater.checkForUpdates().catch(() => {});
}));

// small menu (press Alt to see it)
function buildMenu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'File', submenu: [{ label: 'PDex Desk home', click: () => win && win.loadURL(START) }, { label: 'PDex (tools)', click: () => openPdex() }, { label: 'PDex Sheets', click: () => win && win.loadURL(startUrl('sheets')) }, { label: 'PDex Writer', click: () => win && win.loadURL(startUrl('writer')) }, { label: 'PDex Slides', click: () => win && win.loadURL(startUrl('slides')) }, { label: 'PDex Drive', click: () => win && win.loadURL(startUrl('drive')) }, { label: 'PDex ZIV', click: () => win && win.loadURL(startUrl('ziv')) }, { label: 'PDex Pack', click: () => win && win.loadURL(startUrl('pack')) }, { type: 'separator' }, { role: 'quit', label: 'Exit' }] },
    { label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { label: 'View', submenu: [{ role: 'reload' }, { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }] },
    { label: 'Help', submenu: [{ label: 'Check for updates…', click: () => { if (updater) { manualCheck = true; updater.checkForUpdates().catch(() => {}); } } }, { label: 'PDex website', click: () => openPdex() }, { label: 'About PDex Desk', click: () => dialog.showMessageBox(win, { type: 'info', title: 'PDex Desk', message: 'PDex Desk ' + app.getVersion(), detail: 'Your Smart Office Workspace – desk.pdex.qa\npdextools@gmail.com' }) }] }
  ]));
}

// ---------- v1.0.1: make sure .psheet / .pdoc / .pslides / .ziv / .pdpack always show the PDEX logos ----------
// The installer sets this up, but on some computers Windows keeps an older "Open with" choice
// (for example Notepad or a browser) or an old icon cache, and then the files stay blank.
// On every start the app quietly repairs it for this Windows user only (HKCU – no admin needed).
function repairFileIcons() {
  if (process.platform !== 'win32' || !app.isPackaged) return;
  const { execFile } = require('child_process');
  const exe = process.execPath;
  const res = process.resourcesPath;
  const TYPES = [
    ['PDEX.Desk.Sheet', 'PDex Sheet', 'psheet', ['psheet', 'pdexsheet']],
    ['PDEX.Desk.Write', 'PDex Writer document', 'pdoc', ['pdoc', 'pdexdoc']],
    ['PDEX.Desk.Slides', 'PDex Slides presentation', 'pslides', ['pslides', 'pdexslide']],
    ['PDEX.Desk.Ziv', 'PDex ZIV document', 'pziv', ['ziv']],
    ['PDEX.Desk.Pack', 'PDex Pack file', 'ppack', ['pdpack']],
  ];
  const run = (args) => new Promise((ok) => execFile('reg.exe', args, { windowsHide: true }, () => ok()));
  const C = 'HKCU\\Software\\Classes\\';
  const FE = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\FileExts\\';
  (async () => {
    for (const [id, desc, ico, exts] of TYPES) {
      let icon = path.join(res, ico + '.ico');
      if (!fs.existsSync(icon)) icon = exe;
      await run(['add', C + id, '/ve', '/d', desc, '/f']);
      await run(['add', C + id + '\\DefaultIcon', '/ve', '/d', icon + ',0', '/f']);
      await run(['add', C + id + '\\shell\\open\\command', '/ve', '/d', '"' + exe + '" "%1"', '/f']);
      for (const x of exts) {
        await run(['add', C + '.' + x, '/ve', '/d', id, '/f']);
        await run(['add', C + '.' + x + '\\OpenWithProgids', '/v', id, '/t', 'REG_NONE', '/f']);
        // an old "Open with" choice wins over our logo – remove it (only for PDEX file types)
        await run(['delete', FE + '.' + x + '\\UserChoice', '/f']);
        await run(['delete', FE + '.' + x + '\\OpenWithList', '/f']);
      }
    }
    // tell Windows to refresh its icons
    execFile('ie4uinit.exe', ['-show'], { windowsHide: true }, () => {});
  })().catch(() => {});
}

// ---------- v1.0.3: shortcuts with their own logo for PDex Desk, Sheets, Writer, Slides, Drive ----------
// Made once per app version (so a shortcut the user deleted on purpose is not forced back every start).
function ensureShortcuts() {
  if (process.platform !== 'win32' || !app.isPackaged) return;
  try {
    const flag = path.join(app.getPath('userData'), 'shortcuts-' + app.getVersion() + '.done');
    const iconDir = path.join(process.resourcesPath, 'apps');
    const startMenu = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'PDex');
    const firstTime = !fs.existsSync(flag);
    fs.mkdirSync(startMenu, { recursive: true });
    for (const k of ['pdex', 'sheets', 'writer', 'slides', 'drive', 'pack']) {
      const a = APPS[k];
      const icon = k === 'pdex' ? themeIcon('pdex', lastTheme.pdex) : (fs.existsSync(path.join(iconDir, a.ico)) ? path.join(iconDir, a.ico) : process.execPath);
      const opt = { target: process.execPath, args: '--open=' + k, description: a.desc, icon, iconIndex: 0, appUserModelId: 'me.pdex.desk' };
      // the installer makes them; this only fills in a missing Start Menu shortcut (Desktop ones the user may delete on purpose)
      const lnk = path.join(startMenu, a.name + '.lnk');
      if (firstTime && !fs.existsSync(lnk)) shell.writeShortcutLink(lnk, 'create', opt);
    }
    if (firstTime) fs.writeFileSync(flag, String(Date.now()));
  } catch (e) {}
}

app.whenReady().then(() => {
  try { app.setAsDefaultProtocolClient('pdex'); } catch (e) {}
  // no camera / microphone / location for PDEX Desk
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(['clipboard-read', 'clipboard-sanitized-write', 'fullscreen', 'notifications'].includes(perm) && isDesk(wc.getURL())));
  pendingFiles.push(...filesFromArgs(process.argv));
  buildMenu();
  if (appFromArgs(process.argv) === 'pdex' && !pendingFiles.length) openPdex(); else createWindow();
  setupUpdates();
  setTimeout(repairFileIcons, 1500);
  setTimeout(ensureShortcuts, 2500);
});
app.on('window-all-closed', () => app.quit());
