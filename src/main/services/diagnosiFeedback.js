// Versione e ultimi errori che partono con ogni feedback (#2117), senza chiedere niente a chi scrive. Non scrive su
// disco e non spedisce: tiene gli errori in memoria e compone il testo, già passato dal pavimento della privacy e
// dall'oscuramento dei segreti custoditi. Prove: tests/unit/diagnosiFeedback.test.mjs.
'use strict';

const util = require('node:util');
const os = require('node:os');

// Per lato (processo principale, una pagina): quindici bastano a vedere cosa precede il problema; un errore oltre i 600
// caratteri è quasi sempre uno stack, e la sua testa basta. Tutto quello che si toglie lo dice il testo.
const MAX_ERRORI = 15;
const MAX_CARATTERI = 600;

const principale = { voci: [], persi: 0 };
const perPagina = new WeakMap();

function annota(registro, testo) {
  const t = String(testo == null ? '' : testo).trim();
  if (!t) return;
  const ora = Date.now();
  const ultima = registro.voci[registro.voci.length - 1];
  // Lo stesso errore in fila (un ciclo che fallisce) è una voce sola col conto: non spinge fuori quelli di prima.
  if (ultima && ultima.testo === t) { ultima.volte += 1; ultima.quando = ora; return; }
  registro.voci.push({ testo: t, quando: ora, volte: 1 });
  if (registro.voci.length > MAX_ERRORI) { registro.voci.shift(); registro.persi += 1; }
}

function erroreDelPrincipale(...args) {
  try { annota(principale, util.format(...args)); } catch (_) {}
}

function erroreDellaPagina(wc, { message, sourceId, lineNumber } = {}) {
  if (!wc || typeof wc !== 'object') return;
  let registro = perPagina.get(wc);
  if (!registro) { registro = { voci: [], persi: 0 }; perPagina.set(wc, registro); }
  const dove = sourceId ? ` (${sourceId}${lineNumber ? `:${lineNumber}` : ''})` : '';
  annota(registro, `${String(message || '')}${dove}`);
}

// La forma della riga e la sua lettura stanno in un posto solo, che il server incorpora (shared/rigaVersioni.js).
require('../../shared/rigaVersioni.js');
const RV = globalThis.SN_RIGA_VERSIONI;
function versioni() {
  let filo = '';
  let sistema = '';
  try { filo = require('electron').app.getVersion(); } catch (_) {}
  try { sistema = typeof process.getSystemVersion === 'function' ? process.getSystemVersion() : ''; } catch (_) {}
  const v = process.versions || {};
  return RV.componi({
    filo, electron: v.electron, chromium: v.chrome,
    sistema: RV.NOMI_SISTEMA[process.platform] || os.type(), versioneSistema: sistema || os.release(), arch: process.arch,
  });
}
const rigaVersioni = (diagnosi) => RV.leggi(diagnosi);

function quando(ms) {
  return new Date(ms).toISOString().replace(/\.\d+Z$/, 'Z');
}

function sezione(titolo, registro) {
  const voci = registro ? registro.voci : [];
  if (!voci.length) return [`${titolo}: nessuno.`];
  const righe = [`${titolo} (${voci.length}, dal più vecchio):`];
  for (const v of voci) {
    const testo = v.testo.length > MAX_CARATTERI
      ? `${v.testo.slice(0, MAX_CARATTERI)}… [tagliato: ${v.testo.length} caratteri in tutto]`
      : v.testo;
    righe.push(`${quando(v.quando)}${v.volte > 1 ? ` (×${v.volte})` : ''} ${testo}`);
  }
  if (registro.persi) righe.push(`(e ${registro.persi} più vecchi, non allegati)`);
  return righe;
}

// Lo stesso filtro delle richieste ai modelli, come promette la pagina sulla privacy; senza, gli errori non partono.
async function pulisci(testo) {
  const G = globalThis.SN_GUARDIANO_STATICO;
  if (!G || typeof G.oscuraSegreti !== 'function') throw new Error('oscuramento dei segreti non caricato');
  const M = globalThis.SN_MODEL_GATE;
  if (!M || typeof M.filtro !== 'function') throw new Error('filtro dei modelli non caricato');
  return M.filtro(testo, await require('./porteUscita').segretiCustoditi());
}

// `wc`: la pagina da cui parte il feedback (null dalla chat e dalle segnalazioni automatiche). `opz.pulisci` lo
// cambiano solo le prove. Gli errori che non si riescono a ripulire non partono, e il testo lo dice.
async function componi({ wc = null } = {}, opz = {}) {
  const pagina = wc ? perPagina.get(wc) : null;
  const errori = principale.voci.length + (pagina ? pagina.voci.length : 0);
  const righe = sezione('Errori recenti del processo principale', principale);
  if (wc) righe.push(...sezione('Errori recenti della pagina', pagina));
  let corpo = righe.join('\n');
  try {
    corpo = await (opz.pulisci || pulisci)(corpo);
  } catch (e) {
    corpo = `Errori non allegati: non sono riuscito a toglierne i dati riservati (${String((e && e.message) || e).slice(0, 120)}).`;
  }
  const intestazione = versioni();
  return { testo: `${intestazione}\n${corpo}`, versioni: intestazione, errori };
}

let installata = false;
function installa() {
  if (installata) return;
  installata = true;
  const originale = console.error.bind(console);
  console.error = (...args) => { erroreDelPrincipale(...args); return originale(...args); };
  // Le promesse le prende l'ascoltatore sotto: dal monitor arriverebbero due volte.
  process.on('uncaughtExceptionMonitor', (err, origine) => {
    if (origine !== 'unhandledRejection') erroreDelPrincipale('Eccezione senza gestione:', err);
  });
  process.on('unhandledRejection', (motivo) => erroreDelPrincipale('Promessa rifiutata senza gestione:', motivo));
  globalThis.SN_FEEDBACK_DIAGNOSI = module.exports;
}

// Solo per le prove: riparte da zero.
function azzera() {
  principale.voci = [];
  principale.persi = 0;
}

module.exports = { componi, versioni, installa, erroreDelPrincipale, erroreDellaPagina, azzera, rigaVersioni, MAX_ERRORI, MAX_CARATTERI };
