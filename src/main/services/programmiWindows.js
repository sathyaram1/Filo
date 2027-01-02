// Chi apre un tipo di file su Windows (#4487), e l'avviso a Esplora file quando Filo cambia le sue voci. Solo letture:
// il programma predefinito lo sceglie l'utente. Gli script sono fissi, le estensioni passano dall'ambiente.
'use strict';

const { execFile } = require('node:child_process');
const { programmaIntero } = require('./programmaIntero');

const ATTESA_MS = 20000;
const SCELTE = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\FileExts';

// 0x400: un tipo che nessuno apre dà errore, invece della finestra «Scegli un'app» come se fosse un programma.
// 20 è il ProgID, 4 il nome del programma come lo scrive «Apri con»; 0x08000000 dice «i tipi di file sono cambiati».
const PS_TIPI = `$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[System.Text.Encoding]::UTF8
Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class FiloTipi {
  [DllImport("shlwapi.dll", CharSet = CharSet.Unicode)] static extern int AssocQueryString(uint come, int cosa, string tipo, string verbo, StringBuilder esce, ref uint quanti);
  [DllImport("shell32.dll")] static extern void SHChangeNotify(int evento, uint come, IntPtr a, IntPtr b);
  public static string Leggi(string tipo, int cosa) {
    uint n = 2048;
    StringBuilder s = new StringBuilder((int)n);
    return AssocQueryString(0x400, cosa, tipo, null, s, ref n) == 0 ? s.ToString() : "";
  }
  public static void Avvisa() { SHChangeNotify(0x08000000, 0, IntPtr.Zero, IntPtr.Zero); }
}
'@
if ($env:FILO_TIPI -eq 'avvisa') { [FiloTipi]::Avvisa(); exit 0 }
foreach ($e in ([string]$env:FILO_TIPI).Split(' ')) {
  if ($e) { [Console]::Out.WriteLine($e + [char]9 + [FiloTipi]::Leggi('.' + $e, 20) + [char]9 + [FiloTipi]::Leggi('.' + $e, 4)) }
}`;

// Filo aperto col doppio clic su un file lavora nella cartella di quel file: nessun programma si avvia per nome.
function esegui(nome, args, env = {}) {
  const cmd = programmaIntero(nome);
  if (!cmd) return Promise.resolve(null);
  return new Promise((ok) => {
    try {
      execFile(cmd, args, { timeout: ATTESA_MS, windowsHide: true, maxBuffer: 8 * 1024 * 1024, env: { ...process.env, ...env } }, (e, out) => ok(e ? null : String(out || '')));
    } catch (_) { ok(null); }
  });
}
const conPowershell = (tipi) => esegui('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', PS_TIPI], { FILO_TIPI: tipi });

const avvisa = () => conPowershell('avvisa');

/** { ext: { progid, nome } | null }, o null se Windows non risponde. */
async function programmi(ext) {
  const out = await conPowershell(ext.join(' '));
  return out === null ? null : daRighe(out, ext);
}
function daRighe(out, ext) {
  const r = Object.fromEntries(ext.map((e) => [e, null]));
  for (const riga of String(out).split(/\r?\n/)) {
    const [e, progid = '', nome = ''] = riga.split('\t');
    if (e in r && (progid || nome)) r[e] = { progid: progid.trim(), nome: nome.trim() };
  }
  return r;
}

// Le scelte fatte dall'utente, { ext: progid }: si leggono in un colpo, senza PowerShell. `UserChoiceLatest` è dove le
// scrivono gli ultimi Windows 11, e dove c'è conta quella.
async function scelte() {
  const out = await esegui('reg.exe', ['query', SCELTE, '/s', '/v', 'ProgId']);
  return daRegistro(out || '');
}
function daRegistro(out) {
  const scelte = {};
  const ultime = {};
  let dove = null;
  for (const riga of String(out).split(/\r?\n/)) {
    const chiave = /\\FileExts\\\.([^\\]+)\\(UserChoiceLatest|UserChoice)(?:\\ProgId)?\s*$/i.exec(riga);
    if (/^HKEY_/i.test(riga)) { dove = chiave; continue; }
    const v = dove && /REG_SZ\s+(.+?)\s*$/.exec(riga);
    if (v) (/latest/i.test(dove[2]) ? ultime : scelte)[dove[1].toLowerCase()] = v[1];
  }
  return { ...scelte, ...ultime };
}

/** La finestra di Windows «Con quale app vuoi aprire il file?». */
function scegliCon(percorso) {
  const rundll32 = programmaIntero('rundll32.exe');
  if (!rundll32) return Promise.resolve(false);
  // Il percorso sta in coda nudo: OpenAs_RunDLL prende tutto ciò che segue, virgolette comprese.
  return new Promise((ok) => {
    try {
      const p = require('node:child_process').spawn(rundll32, [`shell32.dll,OpenAs_RunDLL ${percorso}`], { windowsVerbatimArguments: true, detached: true, stdio: 'ignore', windowsHide: false });
      p.once('error', () => ok(false));
      p.once('spawn', () => { p.unref(); ok(true); });
    } catch (_) { ok(false); }
  });
}

module.exports = { PS_TIPI, avvisa, programmi, scelte, scegliCon, daRighe, daRegistro };
