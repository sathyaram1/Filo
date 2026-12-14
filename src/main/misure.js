// Contatori del banco delle prestazioni (#3182): richieste filo:// coi byte di script e CSS, messaggi pagina→main.
// Accesi solo con FILO_BANCO=1, prima di ogni registrazione ipc; spenti non toccano niente. Uso: tests/banco/.
const fs = require('node:fs');

const ACCESO = process.env.FILO_BANCO === '1';

function nuovi() {
  return { richieste: 0, byteScript: 0, byteCss: 0, messaggi: 0, canali: {} };
}
let conti = nuovi();
const inAttesa = new Set();

function tipoDi(percorso) {
  const p = String(percorso || '').toLowerCase();
  if (/\.(m?js|cjs)$/.test(p)) return 'byteScript';
  if (p.endsWith('.css')) return 'byteCss';
  return null;
}

// La dimensione dal file servito, non dal corpo della risposta: leggerlo due volte sposterebbe i tempi che si misurano.
function richiesta(percorso) {
  if (!ACCESO) return;
  conti.richieste += 1;
  const tipo = tipoDi(percorso);
  if (!tipo) return;
  const generazione = conti;
  const p = fs.promises.stat(percorso).then((s) => { generazione[tipo] += s.size; }, () => {}).finally(() => inAttesa.delete(p));
  inAttesa.add(p);
}

function messaggio(canale) {
  if (!ACCESO) return;
  conti.messaggi += 1;
  conti.canali[canale] = (conti.canali[canale] || 0) + 1;
}

// Ogni messaggio a ipcMain, di qualunque file: va chiamata prima che il main registri un handle. Gli `on` si contano
// sull'emit e non avvolgendo l'ascoltatore, che poi non si toglierebbe più con removeListener.
function installa(electron) {
  if (!ACCESO || !electron?.ipcMain) return;
  const ipc = electron.ipcMain;
  const handle = ipc.handle.bind(ipc);
  const emit = ipc.emit.bind(ipc);
  ipc.handle = (canale, fn) => handle(canale, (event, ...args) => { messaggio(canale); return fn(event, ...args); });
  ipc.emit = (canale, event, ...args) => {
    if (event && typeof event === 'object' && 'sender' in event && ipc.listenerCount(canale) > 0) messaggio(canale);
    return emit(canale, event, ...args);
  };
  globalThis.__filoMisure = {
    async leggi() {
      await Promise.all([...inAttesa]);
      return JSON.parse(JSON.stringify(conti));
    },
    azzera() { conti = nuovi(); },
  };
}

module.exports = { ACCESO, installa, richiesta, messaggio, tipoDi };
