// Filo che si è chiuso da solo per aggiornarsi (#4296) si riapre com'era: un segno sul disco, scritto prima di chiudere e
// letto una volta sola, dice la finestra, i video fermi e la versione attesa. Le schede le riapre la sessione di sempre.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { HIDDEN } = require('./test-window-mode');
const { DURATA_MS } = require('./guardianoAggiornamento');

const NOME_FILE = 'riapertura-dopo-aggiornamento.json';
// Lo passano l'installatore di Windows, e Filo quando si riapre da sé.
const ARGOMENTO = '--updated';

const electron = () => require('electron');
const file = () => path.join(electron().app.getPath('userData'), NOME_FILE);

function leggiFile() {
  try {
    const s = JSON.parse(fs.readFileSync(file(), 'utf8'));
    return s && typeof s === 'object' && typeof s.versione === 'string' && Number.isFinite(s.ora) ? s : null;
  } catch (_) { return null; }
}

// Falso se sul disco non c'è quello che si voleva scrivere: allora Filo non si chiude.
function scrivi(segno) {
  try {
    const testo = JSON.stringify(segno);
    fs.writeFileSync(file(), testo);
    return fs.readFileSync(file(), 'utf8') === testo;
  } catch (e) {
    console.error('[updater] segno della riapertura non scritto:', e?.message || e);
    return false;
  }
}
function togli() {
  try { fs.rmSync(file(), { force: true }); } catch (_) {}
}

// Di una finestra ridotta a icona Windows dice che non è massimizzata, anche se cliccandola tornerà a esserlo.
const massimizzate = new WeakMap();
function segui(win) {
  const guarda = () => { if (!win.isDestroyed() && !win.isMinimized()) massimizzate.set(win, win.isMaximized()); };
  for (const ev of ['maximize', 'unmaximize', 'restore']) win.on(ev, guarda);
}

function fotografa(win) {
  const r = win.getNormalBounds();
  return {
    rettangolo: { x: r.x, y: r.y, width: r.width, height: r.height },
    massimizzata: win.isMaximized() || (win.isMinimized() && massimizzate.get(win) === true),
    icona: win.isMinimized(),
    davanti: win.isFocused(),
  };
}

const diUnAggiornamento = (argv) => (argv || []).includes(ARGOMENTO);

// Il segno di questa apertura, o null. `quieta`: l'ha aperta l'aggiornamento e non l'utente, quindi non passa davanti.
let preso;
function segno() {
  if (preso !== undefined) return preso;
  const s = leggiFile();
  togli();
  preso = s && s.finestra && typeof s.finestra === 'object'
    ? { ...s, quieta: diUnAggiornamento(process.argv) && !s.richiesta } : null;
  return preso;
}

// L'utente ha chiesto Filo mentre si chiudeva per aggiornarsi: riaperto, passa davanti.
function richiesta() {
  const s = leggiFile();
  return s ? scrivi({ ...s, richiesta: true }) : false;
}

// Un clic sull'icona mentre l'installatore lavora: si ricorda (Filo passerà davanti appena pronto) e questa copia, che
// l'installatore chiuderebbe, si chiude da sé. Se il computer si è riacceso dopo il segno non c'è più nessuno che
// installa: Filo si apre, o dopo un calo di corrente resterebbe chiuso per minuti.
function clicDuranteInstallazione({ piattaforma = process.platform, argv = process.argv, ora = Date.now(), accesoDaMs = os.uptime() * 1000 } = {}) {
  if (piattaforma !== 'win32' || diUnAggiornamento(argv)) return false;
  const s = leggiFile();
  if (!s || s.versione === electron().app.getVersion()) return false;
  const passati = ora - s.ora;
  if (passati < 0 || passati > DURATA_MS || passati > accesoDaMs) return false;
  return richiesta();
}

function sulloSchermo(r) {
  if (HIDDEN) return true;
  return electron().screen.getAllDisplays().some(({ workArea: a }) => Math.min(r.x + r.width, a.x + a.width) - Math.max(r.x, a.x) >= 120
    && Math.min(r.y + r.height, a.y + a.height) - Math.max(r.y, a.y) >= 60);
}

function rettangolo(s) {
  const r = s && s.finestra.rettangolo;
  return r && ['x', 'y', 'width', 'height'].every((k) => Number.isFinite(r[k])) && sulloSchermo(r) ? r : null;
}

// Cosa cambia nella finestra che nasce. Nascosta: la mostra `mostra`, senza darle il fuoco.
function opzioniFinestra(s) {
  return { ...(rettangolo(s) || {}), ...(s && s.quieta ? { show: false } : {}) };
}

// Su uno schermo con un'altra scala le misure passate alla nascita arrivano sbagliate: si ripetono.
function rimetti(win, s) {
  const r = rettangolo(s);
  if (r) win.setBounds(r);
}

function mostra(win, s) {
  const f = s.finestra;
  // L'utente l'ha già aperta da sé mentre le schede tornavano.
  if (win.isVisible() && !HIDDEN) return;
  rimetti(win, s);
  win.showInactive();
  if (f.massimizzata) { win.maximize(); massimizzate.set(win, true); }
  if (f.icona) win.minimize();
  else if (!f.davanti) dietro(win);
}

// Windows mette davanti anche una finestra mostrata senza fuoco: se prima c'era sopra un altro programma, ci torna.
// Su Linux l'ordine lo decide il gestore delle finestre, che non dà il davanti a chi non ha il fuoco.
function dietro(win) {
  if (process.platform !== 'win32') return;
  const ps = require('./services/programmaIntero').programmaIntero('powershell.exe');
  if (!ps) return;
  const h = win.getNativeWindowHandle();
  const id = h.length === 8 ? h.readBigInt64LE(0) : BigInt(h.readInt32LE(0));
  const comando = "$t=Add-Type -Namespace Filo -Name Ordine -PassThru -MemberDefinition '[DllImport(\"user32.dll\")] public static extern bool SetWindowPos(IntPtr h, IntPtr dopo, int x, int y, int cx, int cy, uint f);';"
    + `[void]$t::SetWindowPos([IntPtr]${id},[IntPtr]1,0,0,0,0,0x13)`;
  try {
    require('node:child_process').execFile(ps, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', comando], { windowsHide: true, timeout: 20000 }, () => {});
  } catch (_) {}
}

module.exports = { ARGOMENTO, percorso: file, scrivi, togli, segui, fotografa, segno, diUnAggiornamento, richiesta, clicDuranteInstallazione, opzioniFinestra, rimetti, mostra, _leggiFile: leggiFile };
