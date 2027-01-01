// I programmi lasciati accesi da un comando di Filo già finito (`npm start &`): chiudendo Filo si fermerebbero o
// resterebbero senza chi li guarda (#4296). Prova: tests/aggiornamento-da-fermo.spec.mjs.
'use strict';

const { execFile } = require('node:child_process');
const { programmaIntero } = require('./programmaIntero');

const WINDOWS = process.platform === 'win32';

// Fuori da Windows ogni shell parte a capo di un gruppo suo: chi resta nel gruppo quando lei ha finito è nato da lì.
const PROPRIO_GRUPPO = { detached: !WINDOWS };

// pid della shell → true se è una sessione, che resta viva anche senza comandi.
const shell = new Map();
function segui(proc, { sessione = false } = {}) {
  if (!proc || !proc.pid) return;
  // Su Windows i figli di una shell finita non si ritrovano, ma non muoiono con Filo.
  if (WINDOWS && !sessione) return;
  shell.set(proc.pid, sessione);
  if (WINDOWS) proc.once('exit', () => shell.delete(proc.pid));
}

function esegui(cmd, args) {
  return new Promise((ok, no) => {
    execFile(cmd, args, { timeout: 20000, windowsHide: true, maxBuffer: 16e6 }, (e, out) => (e ? no(e) : ok(String(out))));
  });
}

const psFigli = (pid) => `$ErrorActionPreference='Stop'
[Console]::Out.Write(@(Get-CimInstance -ClassName Win32_Process -Filter '${pid.map((n) => `ParentProcessId=${Number(n)}`).join(' OR ')}' | Where-Object { $_.Name -ne 'conhost.exe' }).Count)`;

// I gruppi fra `seguiti` in cui resta qualcuno oltre alla shell. `righe`: «pid gruppo stato» di ogni processo.
function conQualcuno(righe, seguiti) {
  const vivi = new Set();
  const rimasti = new Set();
  for (const r of righe.split('\n')) {
    const [pid, gruppo, stato] = r.trim().split(/\s+/);
    const g = Number(gruppo);
    // Uno «Z» è già finito: aspetta solo che il sistema lo tolga dall'elenco.
    if (!seguiti.has(g) || /^Z/.test(stato || '')) continue;
    vivi.add(g);
    if (Number(pid) !== g) rimasti.add(g);
  }
  return { vivi, rimasti };
}

async function rimasti() {
  if (!shell.size) return false;
  if (WINDOWS) return Number(await esegui(programmaIntero('powershell.exe'), ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', psFigli([...shell.keys()])])) > 0;
  const r = conQualcuno(await esegui('ps', ['-A', '-o', 'pid=,pgid=,stat=']), shell);
  // Un gruppo vuoto non si guarda più: il suo numero può tornare a un programma qualunque.
  for (const g of [...shell.keys()]) if (!r.vivi.has(g)) shell.delete(g);
  return r.rimasti.size > 0;
}

module.exports = { PROPRIO_GRUPPO, segui, rimasti, conQualcuno, psFigli };
