// I riquadri di un sito della lista dei bloccati (#1277.1): la richiesta del riquadro si ferma e la pagina che lo ospita
// mette al suo posto «Contenuto di <sito> bloccato · Mostra» (preload/riquadroBloccato.js). Immagini e script del sito
// passano: fermarli romperebbe le pagine che incorporano post e video dei social. Prove: tests/liste-siti-eccezioni.spec.mjs.

const Cookies = require('./cookies');

// «Mostra» vale per la prossima richiesta del riquadro, se arriva presto: dopo, il sito torna fermo.
const MOSTRA_MS = 15 * 1000;
const MAX_FERMATI = 200;
const fermati = new Map(); // chiave → { wcId, urls, scade }
const concessi = new Map(); // `${wcId} ${url}` → scadenza

function wcDi(id) {
  try {
    const wc = require('electron').webContents.fromId(id);
    return wc && !wc.isDestroyed() ? wc : null;
  } catch (_) { return null; }
}

// La lista dell'utente e le categorie: i domini delle liste pubbliche li chiude già il blocco della pubblicità.
function decisione(url) {
  let d = null;
  try { d = require('./siteBlock').shouldBlockNavigation(url); } catch (_) { return null; }
  return d && d.block && d.reason !== 'lists' ? d : null;
}

// Il riquadro di `details` va fermato? Se sì, lo dice alla pagina che lo ospita.
function ferma(details) {
  if (!details || details.resourceType !== 'subFrame' || details.webContentsId == null) return false;
  const d = decisione(details.url);
  if (!d) return false;
  const wc = wcDi(details.webContentsId);
  if (!wc) return false;
  // Una pagina dello stesso sito (aperta con «Apri comunque») tiene i suoi riquadri.
  const sito = Cookies.registrableOf(details.url);
  if (sito && Cookies.registrableOf(wc.getURL()) === sito) return false;
  const k = `${details.webContentsId} ${details.url}`;
  const scade = concessi.get(k);
  if (scade) {
    concessi.delete(k);
    if (scade > Date.now()) return false;
  }
  avvisa(details, d);
  return true;
}

function avvisa(details, d) {
  let primo = '';
  try { primo = require('./adblock').primoIndirizzo(details) || ''; } catch (_) {}
  const urls = [...new Set([details.url, primo].filter(Boolean))];
  const chiave = `${details.webContentsId}:${details.id}:${Math.random().toString(36).slice(2, 10)}`;
  fermati.set(chiave, { wcId: details.webContentsId, urls, scade: Date.now() + 60 * 60 * 1000 });
  if (fermati.size > MAX_FERMATI) fermati.delete(fermati.keys().next().value);
  const dati = { urls, sito: d.host || sito(details.url), chiave };
  let padre = null;
  try { padre = details.frame && details.frame.parent; } catch (_) {}
  // Un riquadro appena chiesto può non avere ancora il suo frame: allora lo dice la scheda a tutti i suoi frame.
  try { if (padre) { padre.send('filo:riquadro-bloccato', dati); return; } } catch (_) {}
  const wc = wcDi(details.webContentsId);
  try { if (wc) for (const f of wc.mainFrame.framesInSubtree) f.send('filo:riquadro-bloccato', dati); } catch (_) {}
}

function sito(url) {
  try { return new URL(url).hostname; } catch (_) { return ''; }
}

// «Mostra» sul segnaposto: vale solo per un riquadro che questa scheda ha davvero avuto fermato.
function mostra(sender, chiave) {
  const f = typeof chiave === 'string' ? fermati.get(chiave) : null;
  if (!f || !sender || sender.id !== f.wcId || f.scade < Date.now()) return false;
  fermati.delete(chiave);
  for (const u of f.urls) concessi.set(`${f.wcId} ${u}`, Date.now() + MOSTRA_MS);
  return true;
}

Cookies.fermaRiquadri(ferma);

module.exports = { ferma, mostra, decisione };
