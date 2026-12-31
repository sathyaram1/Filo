// Cosa ha detto davvero il primo clic su un file: la provenienza presentata a ogni sito della catena e la risposta avuta.
// «Riprova» e «Ri-scarica» (downloads.js, riprovaConPagina.js) ripetono quella, mai di più: la politica della pagina o del
// link non si ricalcola, si legge da ciò che Chromium ha mandato. Prove: tests/downloads-riprova-provenienza.spec.mjs.

'use strict';

const path = require('node:path');

const MAX = 400;
const TIPI = new Set(['mainFrame', 'subFrame', 'other']);
const perSessione = new WeakMap(); // sessione → Map(url → { referer, stato })

const chiave = (url) => String(url || '').split('#')[0];

function mappaDi(ses, crea = false) {
  let m = perSessione.get(ses);
  if (!m && crea) { m = new Map(); perSessione.set(ses, m); }
  return m || null;
}

// «Salva file» dal menu: uno scaricamento chiesto dal main, senza la provenienza e il nome che il clic sul collegamento
// avrebbe. `referer(verso)` si chiede per ogni sito della catena, così un rimando non riceve più del clic.
const CHIESTO_VALE_MS = 60_000;
const chiesti = new WeakMap(); // sessione → [{ url, nome, referer, id, alle }]

function chiedi(ses, url, { nome = '', referer = null } = {}) {
  const lista = (chiesti.get(ses) || []).filter((c) => c.id !== null || Date.now() - c.alle < CHIESTO_VALE_MS);
  lista.push({ url: chiave(url), nome: String(nome || ''), referer, id: null, alle: Date.now() });
  chiesti.set(ses, lista.slice(-MAX));
}

function mettiProvenienza(ses, details, intestazioni) {
  const lista = chiesti.get(ses) || [];
  let c = lista.find((x) => x.id === details.id);
  if (!c && details.resourceType !== 'mainFrame' && details.resourceType !== 'subFrame') {
    c = lista.find((x) => x.id === null && x.url === chiave(details.url) && Date.now() - x.alle < CHIESTO_VALE_MS);
    if (c) c.id = details.id;
  }
  if (!c || !c.referer) return;
  for (const k of Object.keys(intestazioni)) if (k.toLowerCase() === 'referer') delete intestazioni[k];
  const r = c.referer(details.url);
  if (r) intestazioni.Referer = r;
}

// Il «Salva file» da cui viene uno scaricamento appena cominciato; null se non viene da lì. Vale una volta.
function chiestoDi(ses, primo) {
  const lista = chiesti.get(ses) || [];
  const i = lista.findIndex((c) => c.id !== null && c.url === chiave(primo));
  return i < 0 ? null : lista.splice(i, 1)[0];
}

// Da services/cookies.js, l'unico ascolto delle intestazioni in partenza.
function partita(ses, details, intestazioni) {
  if (!ses || !details || !TIPI.has(details.resourceType) || !/^https?:/i.test(details.url || '')) return;
  mettiProvenienza(ses, details, intestazioni);
  const nome = Object.keys(intestazioni || {}).find((k) => k.toLowerCase() === 'referer');
  const m = mappaDi(ses, true);
  const k = chiave(details.url);
  m.delete(k);
  // Chromium tiene il Referer fuori dalle intestazioni che mostra: sta in `referrer`, già ridotto dalla politica.
  m.set(k, { referer: String((nome ? intestazioni[nome] : details.referrer) || ''), stato: 0 });
  while (m.size > MAX) m.delete(m.keys().next().value);
}

function arrivata(ses, details) {
  const m = mappaDi(ses);
  const r = m && details && m.get(chiave(details.url));
  if (r) r.stato = Number(details.statusCode) || 0;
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

const statoDi = (ses, url) => { const m = mappaDi(ses); const r = m && m.get(chiave(url)); return r ? r.stato : 0; };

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

module.exports = { chiedi, chiestoDi, partita, arrivata, presentata, statoDi, qualcosaDaPresentare, refererPer, percheRifiutato, nomeDelRifatto, nomeDettoDalSito };
