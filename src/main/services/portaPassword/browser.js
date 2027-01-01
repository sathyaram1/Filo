// I browser del computer da cui Filo può portare le password (#4261): quali ci sono, i nomi dei loro profili e come si
// apre una loro finestra. Legge solo «Local State» (nomi dei profili); gli archivi con le password non si aprono mai.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { variabileDiProva } = require('../../variabiliDiProva');

// `stessa`: la pagina delle password è quella di Chrome, coi controlli che chromePagina.js conosce. Edge ne ha una sua.
// `tasto`: come si chiama là il comando da premere, per la strada guidata.
const NOTI = [
  { id: 'chrome', nome: 'Chrome', pagina: 'chrome://password-manager/settings', stessa: true, win: 'Google\\Chrome\\Application\\chrome.exe', datiWin: 'Google\\Chrome\\User Data', mac: 'Google Chrome', datiMac: 'Google/Chrome', linux: ['google-chrome', 'google-chrome-stable'], datiLinux: 'google-chrome' },
  { id: 'edge', nome: 'Edge', pagina: 'edge://settings/passwords', stessa: false, tasto: 'Esporta password', come: 'dai tre puntini scegli “Esporta password”', win: 'Microsoft\\Edge\\Application\\msedge.exe', datiWin: 'Microsoft\\Edge\\User Data', mac: 'Microsoft Edge', datiMac: 'Microsoft Edge', linux: ['microsoft-edge', 'microsoft-edge-stable'], datiLinux: 'microsoft-edge' },
  { id: 'brave', nome: 'Brave', pagina: 'brave://password-manager/settings', stessa: true, win: 'BraveSoftware\\Brave-Browser\\Application\\brave.exe', datiWin: 'BraveSoftware\\Brave-Browser\\User Data', mac: 'Brave Browser', datiMac: 'BraveSoftware/Brave-Browser', linux: ['brave-browser', 'brave'], datiLinux: 'BraveSoftware/Brave-Browser' },
  { id: 'vivaldi', nome: 'Vivaldi', pagina: 'vivaldi://password-manager/settings', stessa: true, win: 'Vivaldi\\Application\\vivaldi.exe', datiWin: 'Vivaldi\\User Data', mac: 'Vivaldi', datiMac: 'Vivaldi', linux: ['vivaldi', 'vivaldi-stable'], datiLinux: 'vivaldi' },
  { id: 'chromium', nome: 'Chromium', pagina: 'chrome://password-manager/settings', stessa: true, win: 'Chromium\\Application\\chrome.exe', datiWin: 'Chromium\\User Data', mac: 'Chromium', datiMac: 'Chromium', linux: ['chromium', 'chromium-browser'], datiLinux: 'chromium' },
];
const TASTO = 'Scarica file';
// I profili di servizio, che l'utente non ha mai creato.
const DI_SERVIZIO = new Set(['Guest Profile', 'System Profile']);
const NOME_MAX = 120;

const nelleProve = () => process.env.NODE_ENV === 'test' || !!variabileDiProva('FILO_USER_DATA');

function cercaEseguibile(b, { platform, env, casa, esiste }) {
  if (platform === 'win32') {
    return [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter(Boolean).map((d) => path.win32.join(d, b.win)).find(esiste) || '';
  }
  if (platform === 'darwin') {
    return ['/Applications', path.posix.join(casa, 'Applications')].map((d) => path.posix.join(d, `${b.mac}.app`, 'Contents', 'MacOS', b.mac)).find(esiste) || '';
  }
  const dirs = [...new Set([...String(env.PATH || '').split(':').filter(Boolean), '/usr/bin', '/usr/local/bin', '/snap/bin'])];
  for (const n of b.linux) for (const d of dirs) { const p = path.posix.join(d, n); if (esiste(p)) return p; }
  return '';
}

function cartellaDati(b, { platform, env, casa }) {
  if (platform === 'win32') return env.LOCALAPPDATA ? path.win32.join(env.LOCALAPPDATA, b.datiWin) : '';
  if (platform === 'darwin') return path.posix.join(casa, 'Library', 'Application Support', b.datiMac);
  return path.posix.join(env.XDG_CONFIG_HOME || path.posix.join(casa, '.config'), b.datiLinux);
}

/** I browser installati: { id, nome, pagina, stessa, tasto, eseguibile, prima, dati }. Nelle prove solo quelli dell'elenco finto. */
function installati({ platform = process.platform, env = process.env, casa = os.homedir(), esiste = fs.existsSync, prove = nelleProve() } = {}) {
  if (prove) {
    const f = variabileDiProva('FILO_BROWSER_PROVA');
    if (!f) return [];
    try { return JSON.parse(fs.readFileSync(f, 'utf8')).browser.map((x) => ({ ...NOTI.find((n) => n.id === x.id), tasto: TASTO, prima: [], ...x })); } catch (_) { return []; }
  }
  const out = [];
  for (const b of NOTI) {
    const eseguibile = cercaEseguibile(b, { platform, env, casa, esiste });
    const dati = eseguibile ? cartellaDati(b, { platform, env, casa }) : '';
    // Installato e mai aperto: non ha niente da dare.
    if (!dati || !esiste(path.join(dati, 'Local State'))) continue;
    out.push({ id: b.id, nome: b.nome, pagina: b.pagina, stessa: b.stessa, tasto: b.tasto || TASTO, come: b.come, app: b.mac, eseguibile, prima: [], dati });
  }
  return out;
}

/** I profili di un browser, l'ultimo usato per primo: [{ cartella, nome, ultimo }]. Senza elenco leggibile, quello di serie. */
function profiliDi(b, { leggi = (f) => fs.readFileSync(f, 'utf8') } = {}) {
  let p = null;
  try { p = JSON.parse(leggi(path.join(b.dati, 'Local State'))).profile; } catch (_) { p = null; }
  const voci = Object.entries((p && p.info_cache) || {}).filter(([c, v]) => v && !v.is_ephemeral && !DI_SERVIZIO.has(c) && !/[\\/]/.test(c));
  if (!voci.length) return [{ cartella: 'Default', nome: '', ultimo: true }];
  const nomi = voci.map(([, v]) => String(v.name || '').trim());
  const ultimo = voci.some(([c]) => c === p.last_used) ? p.last_used : voci[0][0];
  return voci.map(([cartella, v], i) => {
    const nome = nomi[i] || cartella;
    // Due profili con lo stesso nome si distinguono dall'account.
    const doppio = nomi.filter((n) => n === nomi[i]).length > 1;
    const extra = doppio ? String(v.user_name || '').trim() || cartella : '';
    return { cartella, nome: (extra ? `${nome} (${extra})` : nome).slice(0, NOME_MAX), ultimo: cartella === ultimo };
  }).sort((a, b2) => Number(b2.ultimo) - Number(a.ultimo));
}

/** La cartella degli scaricamenti scelta in quel profilo, '' se è quella di serie. */
function scaricamentiDi(b, cartella, { leggi = (f) => fs.readFileSync(f, 'utf8') } = {}) {
  try {
    const d = JSON.parse(leggi(path.join(b.dati, cartella, 'Preferences'))).download;
    const p = d && d.default_directory;
    return typeof p === 'string' && path.isAbsolute(p) ? p : '';
  } catch (_) { return ''; }
}

/** Apre una finestra nuova di quel profilo. L'indirizzo della pagina non si passa: da riga di comando Chrome lo ignora. */
function lancia(b, cartella, { spawn = require('node:child_process').spawn } = {}) {
  return new Promise((ok) => {
    let c = null;
    try {
      c = spawn(b.eseguibile, [...(b.prima || []), `--profile-directory=${cartella}`, '--new-window', 'about:blank'], { detached: true, stdio: 'ignore', windowsHide: false });
    } catch (_) { ok(false); return; }
    c.once('error', () => ok(false));
    c.once('spawn', () => { try { c.unref(); } catch (_) {} ok(true); });
  });
}

/** Solo su Mac l'indirizzo interno passa dal sistema, alla finestra appena aperta. */
function apriPagina(b, { platform = process.platform, spawn = require('node:child_process').spawn } = {}) {
  if (platform !== 'darwin') return false;
  try {
    const c = spawn('/usr/bin/open', ['-a', b.app, b.pagina], { detached: true, stdio: 'ignore', windowsHide: true });
    c.once('error', () => {});
    c.unref();
    return true;
  } catch (_) { return false; }
}

// Si chiede a ogni clic in un campo di accesso: il giro sul disco vale qualche secondo.
let cache = null;
function installatiOra() {
  if (!cache || Date.now() - cache.quando > 10000) cache = { quando: Date.now(), lista: installati() };
  return cache.lista;
}

module.exports = { NOTI, TASTO, installati, installatiOra, profiliDi, scaricamentiDi, lancia, apriPagina };
