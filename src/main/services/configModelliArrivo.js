// Come arriva la configurazione dei modelli quando la rete non la dà (#3305): la copia su disco dell'ultima lettura buona,
// quella fotografata nell'installer per il primo avvio, e le riletture finché non arriva. Solo config/models, mai i segreti.
// Regole su quando una copia vale: src/shared/configModelli.js. Prove: tests/unit/configModelliCopie.test.mjs.

'use strict';

const path = require('node:path');
require('../../shared/configModelli.js');

const NOME_COPIA = 'config-modelli.json';
const INSTALLER = path.join(__dirname, '..', 'config', 'config-modelli.generated.json');

let percorsi = null;
function dove() {
  if (percorsi) return percorsi;
  let cartella = '';
  try { cartella = require('./datiFilo').cartella(); } catch (_) { cartella = ''; }
  return { disco: cartella ? path.join(cartella, NOME_COPIA) : '', installer: INSTALLER };
}

// Una copia rovinata, vuota o di un'altra forma non ferma l'avvio: vale come assente.
function leggiCopia(file) {
  if (!file) return null;
  try {
    const testo = require('./scritturaAtomica').leggiSync(file);
    if (!testo) return null;
    const dati = JSON.parse(String(testo).replace(/^\uFEFF/, ''));
    const doc = dati && dati.doc;
    return globalThis.SN_CONFIG_MODELLI.copiaValida(doc) ? doc : null;
  } catch (_) { return null; }
}

// Prima la copia su disco (più fresca), poi quella dell'installer. null se nessuna vale.
function caricaCopia() {
  const p = dove();
  const disco = leggiCopia(p.disco);
  if (disco) return { doc: disco, fonte: 'disco' };
  const installer = leggiCopia(p.installer);
  return installer ? { doc: installer, fonte: 'installer' } : null;
}

// Si scrive solo una lettura che porta davvero catene e registro: un documento svuotato non cancella la copia buona.
async function salvaCopia(doc) {
  const p = dove();
  if (!p.disco || !globalThis.SN_CONFIG_MODELLI.copiaValida(doc)) return false;
  try {
    await require('./scritturaAtomica').scrivi(p.disco, JSON.stringify({ v: 1, salvataIl: new Date().toISOString(), doc }));
    return true;
  } catch (_) { return false; }
}

// Le riletture dopo una lettura fallita: attese crescenti, e subito quando il sistema dice che la rete è tornata.
const ATTESE_MS = Object.freeze([5000, 15000, 30000, 60000, 120000, 300000]);
const GUARDIA_RETE_MS = 3000;

function inLinea() {
  try {
    const { net } = require('electron');
    if (net && typeof net.isOnline === 'function') return net.isOnline();
  } catch (_) { /* fuori da Electron */ }
  return null;
}

function creaRiletture({ rileggi, attese = ATTESE_MS, guardiaMs = GUARDIA_RETE_MS, online = inLinea, timers = { setTimeout, clearTimeout, setInterval, clearInterval } } = {}) {
  let tentativi = 0;
  let prossima = null;
  let guardia = null;
  let eraOnline = null;
  const staccato = (t) => { if (t && typeof t.unref === 'function') t.unref(); return t; };
  const lancia = () => { prossima = null; Promise.resolve().then(rileggi).catch(() => {}); };

  function fallita() {
    if (prossima) return;
    const ms = attese[Math.min(tentativi, attese.length - 1)];
    tentativi += 1;
    prossima = staccato(timers.setTimeout(lancia, ms));
    if (!guardia) {
      eraOnline = online();
      guardia = staccato(timers.setInterval(() => {
        const ora = online();
        if (ora === true && eraOnline === false) {
          if (prossima) { timers.clearTimeout(prossima); prossima = null; }
          lancia();
        }
        eraOnline = ora;
      }, guardiaMs));
    }
  }
  function riuscita() {
    tentativi = 0;
    if (prossima) { timers.clearTimeout(prossima); prossima = null; }
    if (guardia) { timers.clearInterval(guardia); guardia = null; }
  }
  return { fallita, riuscita, inAttesa: () => Boolean(prossima) };
}

module.exports = {
  NOME_COPIA, INSTALLER, ATTESE_MS, caricaCopia, salvaCopia, leggiCopia, creaRiletture,
  // Solo i test: dove stanno le due copie.
  _setPercorsi: (p) => { percorsi = p && typeof p === 'object' ? { disco: p.disco || '', installer: p.installer || '' } : null; },
};
