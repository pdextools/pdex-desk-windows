/* PDEX Desk – bridge between the PDEX Desk page and Windows.
 * window.pdexNative is given ONLY to the real PDEX Desk site (https://desk.pdex.qa, old address desk.pdex.me); any other page gets nothing. */
'use strict';
const { contextBridge, ipcRenderer, webFrame } = require('electron');

if (location.origin === 'https://desk.pdex.qa' || location.origin === 'https://desk.pdex.me') {
  let pdfNext = null;   // set by "Save as PDF": the next print goes into a PDF file instead of the printer
  let filesCb = null;

  ipcRenderer.on('pdex:open-files', (_e, list) => { if (filesCb) filesCb(list); });

  contextBridge.exposeInMainWorld('pdexNative', {
    isApp: true,
    dirs: () => ipcRenderer.invoke('pdex:dirs'),
    saveDialog: (o) => ipcRenderer.invoke('pdex:saveDialog', o),
    openDialog: (o) => ipcRenderer.invoke('pdex:openDialog', o),
    writeFile: (p, data) => ipcRenderer.invoke('pdex:writeFile', p, data),
    stat: (p) => ipcRenderer.invoke('pdex:stat', p),
    // files double-clicked in Windows (Explorer / Desktop)
    onOpenFiles: (cb) => { filesCb = cb; ipcRenderer.invoke('pdex:readyForFiles').catch(() => {}); },
    version: () => ipcRenderer.invoke('pdex:version'),
    checkUpdates: () => ipcRenderer.invoke('pdex:checkUpdates'),
    openDefaultApps: () => ipcRenderer.invoke('pdex:openDefaultApps'),
    nextPdf: (o) => { pdfNext = o || {}; setTimeout(() => { pdfNext = null; }, 20000); },
    __pdfPending: () => !!pdfNext,
    __printPdf: () => { const o = pdfNext || {}; pdfNext = null; return ipcRenderer.invoke('pdex:printPdf', o); }
  });

  // "Save as PDF" in Write / Sheet / Slides calls window.print(); in the app it then saves a PDF file directly
  webFrame.executeJavaScript(`(function () {
    var nativePrint = window.print;
    window.print = function () {
      var n = window.pdexNative;
      if (n && n.__pdfPending && n.__pdfPending()) {
        window.dispatchEvent(new Event('beforeprint'));
        n.__printPdf().finally(function () { window.dispatchEvent(new Event('afterprint')); });
        return;
      }
      return nativePrint.call(window);
    };
  })();`).catch(() => {});
}
