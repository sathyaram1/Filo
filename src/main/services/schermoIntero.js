// C'è un programma a schermo intero, o una presentazione? Chi guarda può non toccare niente per minuti (#4296).
// Windows lo dice da sé; su Linux si chiede alle finestre (X11). null: qui non si sa.
'use strict';

const { execFile } = require('node:child_process');
const { finestreLinux } = require('./batteriaSistema');
const { programmaIntero } = require('./programmaIntero');

const ATTESA_MS = 20000;

// SHQueryUserNotificationState: 2 occupato (schermo intero), 3 gioco a schermo intero, 4 presentazione.
const STATI_OCCUPATI = new Set([2, 3, 4]);
const PS_STATO = `$ErrorActionPreference='Stop'
Add-Type -TypeDefinition @'
using System.Runtime.InteropServices;
public static class FiloSchermo {
  [DllImport("shell32.dll")] static extern int SHQueryUserNotificationState(out int s);
  public static int Stato() { int s; return SHQueryUserNotificationState(out s) == 0 ? s : -1; }
}
'@
[Console]::Out.Write([FiloSchermo]::Stato())`;

function esegui(cmd, args, timeout = ATTESA_MS) {
  return new Promise((resolve) => {
    try {
      execFile(cmd, args, { timeout, windowsHide: true }, (e, out) => resolve(e ? null : String(out || '')));
    } catch (_) { resolve(null); }
  });
}

async function suWindows() {
  const ps = programmaIntero('powershell.exe');
  const out = ps ? await esegui(ps, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', PS_STATO]) : null;
  const n = out && out.trim() ? Number(out) : NaN;
  return Number.isInteger(n) && n > 0 ? STATI_OCCUPATI.has(n) : null;
}

const aSchermoIntero = (uscita) => /_NET_WM_STATE_FULLSCREEN/.test(uscita || '') && !/_NET_WM_STATE_HIDDEN/.test(uscita || '');

async function suLinux() {
  const finestre = await finestreLinux();
  if (!finestre) return null;
  const stati = await Promise.all(finestre.slice(0, 60).map((x) => esegui('xprop', ['-id', x, '_NET_WM_STATE'], 3000)));
  return stati.some(aSchermoIntero);
}

function occupato() {
  if (process.platform === 'win32') return suWindows();
  if (process.platform === 'linux') return suLinux();
  return Promise.resolve(null);
}

module.exports = { occupato, aSchermoIntero, STATI_OCCUPATI, PS_STATO };
