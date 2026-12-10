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

const NOMI_SISTEMA = { win32: 'Windows', darwin: 'macOS', linux: 'Linux' };
function versioni() {
  let filo = '';
  let sistema = '';
  try { filo = require('electron').app.getVersion(); } catch (_) {}
  try { sistema = typeof process.getSystemVersion === 'function' ? process.getSystemVersion() : ''; } catch (_) {}
  const nome = NOMI_SISTEMA[process.platform] || os.type();
  const v = process.versions || {};
  return [
    `Filo ${filo || '-'}`,
    `Electron ${v.electron || '-'}${v.chrome ? ` (Chromium ${v.chrome})` : ''}`,
    `${nome} ${sistema || os.release()} ${process.arch}`,
  ].join(' · ');
}

// Al manutentore e a chi scrive le schede arriva solo la riga di versioni() (#2117): nessun sito la può scrivere, gli
// errori sì. Una prima riga che non ha questa forma non passa. Gemella sul server: lettura dei testi per le schede.
const RIGA_VERSIONI = /^Filo (?:\d[\w.+-]{0,39}|-) · Electron (?:\d[\w.+-]{0,39}|-)(?: \(Chromium \d[\w.+-]{0,39}\))? · \w{1,30} \d[\w.+-]{0,59} \w{1,20}$/;
function rigaVersioni(diagnosi) {
  const prima = String(diagnosi == null ? '' : diagnosi).split('\n')[0].trim();
  return RIGA_VERSIONI.test(prima) ? prima : '';
}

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
