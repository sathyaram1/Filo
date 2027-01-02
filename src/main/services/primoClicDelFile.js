// Cosa ha detto davvero il primo clic su un file: la provenienza presentata a ogni sito della catena e la risposta avuta.
// «Riprova» e «Ri-scarica» (downloads.js, ripresaScaricamenti.js) ripetono quella, mai di più: la politica della pagina o del
// link non si ricalcola, si legge da ciò che Chromium ha mandato. Prove: tests/downloads-riprova-provenienza.spec.mjs.

'use strict';

const path = require('node:path');

const MAX = 400;
const TIPI = new Set(['mainFrame', 'subFrame', 'other']);
const perSessione = new WeakMap(); // sessione → Map(url → { referer, stato, metodo })

const chiave = (url) => String(url || '').split('#')[0];

function mappaDi(ses, crea = false) {
  let m = perSessione.get(ses);
  if (!m && crea) { m = new Map(); perSessione.set(ses, m); }
  return m || null;
}

// Da services/cookies.js, l'unico ascolto delle intestazioni in partenza.
function partita(ses, details, intestazioni) {
  if (!ses || !details || !TIPI.has(details.resourceType) || !/^https?:/i.test(details.url || '')) return;
  const nome = Object.keys(intestazioni || {}).find((k) => k.toLowerCase() === 'referer');
  const m = mappaDi(ses, true);
  const k = chiave(details.url);
  m.delete(k);
  // Chromium tiene il Referer fuori dalle intestazioni che mostra: sta in `referrer`, già ridotto dalla politica.
  m.set(k, { id: details.id, referer: String((nome ? intestazioni[nome] : details.referrer) || ''), stato: 0, metodo: String(details.method || 'GET').toUpperCase() });
  while (m.size > MAX) m.delete(m.keys().next().value);
}

function arrivata(ses, details, { caduta = false } = {}) {
  const m = mappaDi(ses);
  const r = m && details && m.get(chiave(details.url));
  if (r) r.stato = Number(details.statusCode) || 0;
  const attese = details && inAscolto.get(ses);
  const fn = attese && attese.get(details.id);
  if (!fn) return;
  attese.delete(details.id);
  if (caduta) fn();
}

// La caduta di uno scaricamento, detta dalla sua richiesta: Chromium non la segnala sempre, e riprende da sé senza dirlo
// e senza guardare cosa arriva (#4307). Torna come smettere.
const inAscolto = new WeakMap(); // sessione → Map(id della richiesta → fn)
function quandoCade(ses, url, fn) {
  const m = mappaDi(ses);
  const r = m && m.get(chiave(url));
  if (!r || r.id == null) return () => {};
  if (!inAscolto.has(ses)) inAscolto.set(ses, new Map());
  const attese = inAscolto.get(ses);
  attese.set(r.id, fn);
  return () => { if (attese.get(r.id) === fn) attese.delete(r.id); };
}

const origineDi = (u) => { try { return new URL(u).origin; } catch (_) { return ''; } };

// { origine del sito → provenienza presentata } per la catena di uno scaricamento appena cominciato; null se non si è vista.
function presentata(ses, catena) {
  const m = mappaDi(ses);
  const out = {};
  for (const u of [].concat(catena || [])) {
    const r = m && m.get(chiave(u));
    if (r) out[origineDi(u)] = r.referer;
  }
  return Object.keys(out).length ? out : null;
}

// Lo stesso per «Salva file», che parte dal main senza provenienza: `referer(verso)` è quella che darebbe il clic.
const daPresentare = (catena, referer) => Object.fromEntries([].concat(catena).map((u) => [origineDi(u), referer(u)]));

const statoDi = (ses, url) => { const m = mappaDi(ses); const r = m && m.get(chiave(url)); return r ? r.stato : 0; };

// 'ALTRO' se il file è nato da un modulo inviato: quello non si rimanda da solo (ripresaScaricamenti.js).
const metodoDi = (ses, url) => { const m = mappaDi(ses); const r = m && m.get(chiave(url)); return r && r.metodo !== 'GET' ? 'ALTRO' : 'GET'; };

const qualcosaDaPresentare = (dette) => !!dette && Object.values(dette).some(Boolean);

// Il Referer per `verso` al nuovo tentativo: quello di allora. A un sito che allora non c'era (il rimando cambia) la sola
// origine, e solo se la pagina la diceva già a un altro sito.
function refererPer(dette, verso) {
  if (!dette) return '';
  const o = origineDi(verso);
  const scelto = Object.prototype.hasOwnProperty.call(dette, o) ? dette[o] : (() => {
    const altrui = Object.entries(dette).find(([sito, r]) => r && origineDi(r) !== sito);
    return altrui ? `${origineDi(altrui[1])}/` : '';
  })();
  return /^https:/i.test(scelto) && !/^https:/i.test(verso) ? '' : scelto;
}

// Il perché di un rifiuto, in parole di chi aspettava il file; '' se il sito non ha rifiutato.
function percheRifiutato(stato) {
  if (stato === 429 || stato === 503) return 'Il sito è occupato, riprova fra poco';
  if (stato === 404 || stato === 410) return 'Il file non c’è più';
  if (stato === 401 || stato === 407) return 'Il sito chiede di entrare di nuovo';
  if (stato >= 500) return 'Il sito ha un guasto';
  return stato >= 400 ? 'Il sito non dà questo file' : '';
}

// Il nome di un file rifatto: quello del primo tentativo, che la pagina gli aveva dato. Vince il sito se lo dice lui
// nella risposta, o se di allora c'è solo l'indirizzo (stesso nome): lì l'estensione buona è quella di adesso.
function nomeDelRifatto(diPrima, arrivato, { dalSito = false } = {}) {
  if (!diPrima || dalSito) return arrivato || diPrima || '';
  if (!arrivato) return diPrima;
  const ext = path.extname(arrivato);
  if (path.basename(arrivato, ext) === path.basename(diPrima, path.extname(diPrima))) return arrivato;
  return path.extname(diPrima) ? diPrima : `${diPrima}${ext}`;
}

const nomeDettoDalSito = (disposizione) => /filename\*?\s*=/i.test(String(disposizione || ''));

module.exports = { daPresentare, partita, arrivata, quandoCade, presentata, statoDi, metodoDi, qualcosaDaPresentare, refererPer, percheRifiutato, nomeDelRifatto, nomeDettoDalSito };
