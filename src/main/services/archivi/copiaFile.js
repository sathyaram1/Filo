// Mette dei file negli appunti come fa «Copia» in una cartella: poi si incollano in una mail o in un'altra cartella.
// Windows e Mac hanno un comando loro; su Linux si scrivono i formati che i gestori di file si scambiano. I percorsi
// viaggiano fuori dal testo del comando.
'use strict';

const { execFile } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const MAC = 'function run(a){ObjC.import("AppKit");var p=$.NSPasteboard.generalPasteboard;p.clearContents;'
  + 'return p.writeObjects($(a.map(function(x){return $.NSURL.fileURLWithPath(x)})))?"ok":""}';

function lancia(programma, argomenti, env) {
  return new Promise((ok) => {
    execFile(programma, argomenti, { windowsHide: true, timeout: 15000, env: { ...process.env, ...env } }, (err) => ok(!err));
  });
}

// GNOME e i suoi simili leggono il primo, KDE e le mail il secondo.
async function suLinux(percorsi) {
  const { clipboard, ClipboardItem } = require('electron');
  const { formatoDiSistema, mentreScrivo } = require('../guardiaAppunti');
  const indirizzi = percorsi.map((p) => pathToFileURL(p).href);
  const parti = { 'x-special/gnome-copied-files': `copy\n${indirizzi.join('\n')}`, 'text/uri-list': `${indirizzi.join('\r\n')}\r\n` };
  await mentreScrivo(() => clipboard.write([new ClipboardItem(Object.fromEntries(
    Object.entries(parti).map(([tipo, testo]) => [formatoDiSistema(tipo), new Blob([testo])]),
  ))]));
}

/** → true se i file sono negli appunti. */
async function copiaFile(percorsi, piattaforma = process.platform) {
  if (!percorsi.length) return false;
  if (piattaforma === 'win32') {
    const powershell = require('../programmaIntero').programmaIntero('powershell.exe');
    if (!powershell) return false;
    return lancia(powershell, ['-NoProfile', '-NonInteractive', '-STA', '-Command',
      'Set-Clipboard -LiteralPath ($env:FILO_FILE_DA_COPIARE -split "`n")'], { FILO_FILE_DA_COPIARE: percorsi.join('\n') });
  }
  if (piattaforma === 'darwin') return lancia('/usr/bin/osascript', ['-l', 'JavaScript', '-e', MAC, ...percorsi]);
  try { await suLinux(percorsi); return true; } catch (e) { console.warn('[Filo] file negli appunti:', e && e.message); return false; }
}

module.exports = { copiaFile };
