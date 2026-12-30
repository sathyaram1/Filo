// Embed di YouTube senza cookie, lato rete (#755): l'unico onBeforeRequest di cookies.js chiede qui dove mandare un
// riquadro, l'unico onBeforeSendHeaders ci rimette la provenienza. Non registra ascoltatori suoi. Regola
// dell'indirizzo: shared/youtubeNocookie.js; adattamento del canale nella pagina: preload/youtube-nocookie.js.

'use strict';

const Y = require('../../shared/youtubeNocookie');

const TIPI = new Set(['subFrame', 'object']);

// I documenti che hanno nel loro mondo l'adattamento del canale (#755.1), scritto a ogni documento che nasce.
const conCanale = new Map();
const TETTO_FRAME = 5000;
// Richieste deviate in attesa delle intestazioni: id → provenienza da rimettere ('' se il sito non ne manda).
const provenienze = new Map();
const TETTO_RICHIESTE = 2000;

function chiave(f) {
  try { return f ? `${f.processId}:${f.routingId}` : ''; } catch (_) { return ''; }
}

function metti(mappa, k, v, tetto) {
  mappa.delete(k);
  mappa.set(k, v);
  if (mappa.size > tetto) mappa.delete(mappa.keys().next().value);
}

// Torna se il documento del frame riceve l'adattamento: non sulle pagine di YouTube stesso, dove non si devia niente.
function segnaCanale(frame, si) {
  let u = '';
  try { u = String((frame && frame.url) || ''); } catch (_) {}
  const vale = !!si && !Y.diYouTube(u);
  const k = chiave(frame);
  if (k) metti(conCanale, k, vale, TETTO_FRAME);
  return vale;
}

// Un documento senza preload suo (about:blank, srcdoc) vale per chi lo contiene: lì vivono gli stessi corpi.
function ospiteConCanale(details) {
  let f = null;
  try { f = details.frame ? details.frame.parent : null; } catch (_) { f = null; }
  for (let giri = 0; f && giri < 64; giri++) {
    const k = chiave(f);
    if (conCanale.has(k)) return conCanale.get(k);
    let u = '';
    try { u = String(f.url || ''); } catch (_) {}
    if (/^https?:/i.test(u)) return false;
    try { f = f.parent; } catch (_) { f = null; }
  }
  return false;
}

function urlOspite(details) {
  try { return String((details.frame && details.frame.parent && details.frame.parent.url) || ''); } catch (_) { return ''; }
}

// Quella che Chromium ha già calcolato con la politica del sito: vuota quando il sito ha chiesto no-referrer.
function origineDi(referrer) {
  try { const o = new URL(String(referrer || '')).origin; return o && o !== 'null' ? `${o}/` : ''; } catch (_) { return ''; }
}

// L'indirizzo verso cui deviare la richiesta, o null; `attiva`: la modalità della sessione non è Manuale. Un lettore
// comandato dal sito segue la pagina che lo ospita, che ha l'adattamento del canale dalla sua nascita o non ce l'ha:
// senza, resta su youtube.com come prima (eccezione dichiarata nel manifesto).
function deviazione(details, attiva) {
  if (!details || !TIPI.has(details.resourceType)) return null;
  const verso = Y.versoNocookie(details.url);
  if (!verso || Y.diYouTube(urlOspite(details))) return null;
  if (Y.comandato(details.url) ? !ospiteConCanale(details) : !attiva) return null;
  metti(provenienze, details.id, origineDi(details.referrer), TETTO_RICHIESTE);
  return verso;
}

// Il redirect di rete perde la provenienza, e senza YouTube può rifiutare il video (errore 153).
function provenienza(details, headers) {
  if (!details || !provenienze.has(details.id)) return;
  const p = provenienze.get(details.id);
  provenienze.delete(details.id);
  for (const k of Object.keys(headers)) if (k.toLowerCase() === 'referer') delete headers[k];
  if (p) headers.Referer = p;
}

module.exports = { deviazione, provenienza, segnaCanale, _stato: () => ({ frame: conCanale.size, richieste: provenienze.size }) };
