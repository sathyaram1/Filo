// I client hints (Sec-CH-UA*) delle richieste come li manda Chrome: i tre di base verso le origini sicure, quelli
// dettagliati dalla richiesta dopo che l'origine li ha chiesti con Accept-CH (#1616, #1644). Marchio onesto «Chromium»
// con la versione vera, mai «Google Chrome». I valori dettagliati sono quelli di Chromium, letti una volta da una pagina.

'use strict';

function piattaforma(platform) {
  return platform === 'win32' ? 'Windows' : platform === 'darwin' ? 'macOS' : 'Linux';
}

// Contesto sicuro come per Chrome: https e wss, e la macchina stessa anche in chiaro. Altrove nessun hint.
function origineSicura(url) {
  let u;
  try { u = new URL(String(url || '')); } catch (_) { return false; }
  if (u.protocol === 'https:' || u.protocol === 'wss:') return true;
  if (u.protocol !== 'http:' && u.protocol !== 'ws:') return false;
  const host = u.hostname.toLowerCase().replace(/\.$/, '');
  return host === 'localhost' || host.endsWith('.localhost') || host === '[::1]' || /^127(\.\d{1,3}){3}$/.test(host);
}

// Gli hint dettagliati che Chrome manda a chi li chiede; la chiave è come arrivano in Accept-CH, in minuscolo.
const DETTAGLIATI = {
  'sec-ch-ua-arch': 'Sec-CH-UA-Arch',
  'sec-ch-ua-bitness': 'Sec-CH-UA-Bitness',
  'sec-ch-ua-full-version': 'Sec-CH-UA-Full-Version',
  'sec-ch-ua-full-version-list': 'Sec-CH-UA-Full-Version-List',
  'sec-ch-ua-model': 'Sec-CH-UA-Model',
  'sec-ch-ua-platform-version': 'Sec-CH-UA-Platform-Version',
  'sec-ch-ua-wow64': 'Sec-CH-UA-WoW64',
  'sec-ch-ua-form-factors': 'Sec-CH-UA-Form-Factors',
};
const CAMPI_NATIVI = ['architecture', 'bitness', 'model', 'platformVersion', 'wow64', 'formFactors'];

// Un valore che finisce fra virgolette in un header: niente che rompa la stringa o la riga.
const testoSicuro = (s) => typeof s === 'string' && s.length <= 64 && /^[\x20-\x7e]*$/.test(s) && !/["\\]/.test(s);

// Quello che navigator.userAgentData.getHighEntropyValues dà in una pagina di Filo: è la fonte, non si ricalcola.
let nativi = null;
function ricordaValoriNativi(v) {
  if (!v || typeof v !== 'object') return false;
  const ff = Array.isArray(v.formFactors) ? v.formFactors : [];
  if (!['architecture', 'bitness', 'model', 'platformVersion'].every((k) => testoSicuro(v[k]))) return false;
  if (typeof v.wow64 !== 'boolean' || ff.length > 8 || !ff.every(testoSicuro)) return false;
  nativi = { architecture: v.architecture, bitness: v.bitness, model: v.model, platformVersion: v.platformVersion, wow64: v.wow64, formFactors: ff.slice() };
  return true;
}
function valoriNativi() { return nativi; }

// Una sola volta per processo: i valori sono di Chromium, uguali in ogni pagina.
function leggiValoriNativi(wc) {
  if (nativi || !wc || typeof wc.executeJavaScript !== 'function') return Promise.resolve(nativi);
  const codice = `(navigator.userAgentData ? navigator.userAgentData.getHighEntropyValues(${JSON.stringify(CAMPI_NATIVI)}) : Promise.resolve(null))`;
  return Promise.resolve().then(() => wc.executeJavaScript(codice, false))
    .then((v) => { ricordaValoriNativi(v); return nativi; }, () => nativi);
}

// Gli hint di base si aggiungono se mancano; la lista delle versioni piene si riscrive se c'è già, così il marchio di
// riempimento resta lo stesso nei due header; i dettagliati `chiesti` si aggiungono se mancano e i valori di Chromium
// sono noti. Torna una copia: le intestazioni date non si toccano.
function completaClientHints(headers, { versione = process.versions.chrome, platform = process.platform, chiesti = null, valori = nativi } = {}) {
  const out = { ...(headers || {}) };
  const piena = String(versione || '').trim();
  if (!/^\d+(\.\d+)*$/.test(piena)) return out;
  const maggiore = piena.split('.')[0];
  const chiavi = Object.keys(out);
  const trova = (nome) => chiavi.find((k) => k.toLowerCase() === nome.toLowerCase()) || null;
  const seManca = (nome, valore) => { if (!trova(nome)) out[nome] = valore; };
  const listaPiena = `"Not?A_Brand";v="24.0.0.0", "Chromium";v="${piena}"`;
  seManca('Sec-CH-UA', `"Not?A_Brand";v="24", "Chromium";v="${maggiore}"`);
  seManca('Sec-CH-UA-Mobile', '?0');
  seManca('Sec-CH-UA-Platform', `"${piattaforma(platform)}"`);
  const lista = trova('Sec-CH-UA-Full-Version-List');
  if (lista) out[lista] = listaPiena;
  if (!chiesti || !valori) return out;
  const dettagli = {
    'sec-ch-ua-arch': `"${valori.architecture}"`,
    'sec-ch-ua-bitness': `"${valori.bitness}"`,
    'sec-ch-ua-full-version': `"${piena}"`,
    'sec-ch-ua-full-version-list': listaPiena,
    'sec-ch-ua-model': `"${valori.model}"`,
    'sec-ch-ua-platform-version': `"${valori.platformVersion}"`,
    'sec-ch-ua-wow64': valori.wow64 ? '?1' : '?0',
    'sec-ch-ua-form-factors': (valori.formFactors || []).map((f) => `"${f}"`).join(', '),
  };
  for (const nome of chiesti) {
    const chiave = String(nome).toLowerCase();
    if (DETTAGLIATI[chiave]) seManca(DETTAGLIATI[chiave], dettagli[chiave]);
  }
  return out;
}

// Accept-CH (e Critical-CH) della risposta di una pagina sicura: valgono per la sua origine dalla richiesta dopo, come
// in Chrome; un Accept-CH nuovo sostituisce il vecchio. In memoria, per sessione: l'incognito non vede quelli normali.
const chiestiPerSessione = new WeakMap();
const MAX_ORIGINI = 5000;
function intestazione(h, nome) {
  if (!h || typeof h !== 'object') return null;
  const k = Object.keys(h).find((x) => x.toLowerCase() === nome);
  if (!k) return null;
  return [].concat(h[k]).join(',');
}
function nomiIn(valore) {
  return String(valore || '').split(',').map((s) => s.trim().toLowerCase()).filter((s) => DETTAGLIATI[s]);
}
function ricordaRichiesti(ses, d) {
  if (!ses || !d || d.resourceType !== 'mainFrame' || !origineSicura(d.url)) return;
  const accetta = intestazione(d.responseHeaders, 'accept-ch');
  const critici = intestazione(d.responseHeaders, 'critical-ch');
  if (accetta === null && critici === null) return;
  let origine;
  try { origine = new URL(d.url).origin; } catch (_) { return; }
  let mappa = chiestiPerSessione.get(ses);
  if (!mappa) { mappa = new Map(); chiestiPerSessione.set(ses, mappa); }
  const nomi = new Set([...nomiIn(accetta), ...nomiIn(critici)]);
  mappa.delete(origine);
  if (!nomi.size) return;
  mappa.set(origine, nomi);
  while (mappa.size > MAX_ORIGINI) mappa.delete(mappa.keys().next().value);
}

// Chrome li delega solo alla stessa origine della pagina in cima (Permissions-Policy predefinita): una risorsa di un
// altro sito, o una pagina dell'origine dentro un riquadro altrui, non li riceve.
function origineInCima(d) {
  try {
    const f = d.frame;
    const cima = f && (f.top || f);
    if (cima && cima.url) return new URL(cima.url).origin;
  } catch (_) {}
  try { return new URL(d.webContents.getURL()).origin; } catch (_) { return null; }
}
function chiestiPer(ses, d) {
  const mappa = ses && chiestiPerSessione.get(ses);
  if (!mappa || !d || !origineSicura(d.url)) return null;
  let origine;
  try { origine = new URL(d.url).origin; } catch (_) { return null; }
  const nomi = mappa.get(origine);
  if (!nomi) return null;
  if (d.resourceType !== 'mainFrame' && origineInCima(d) !== origine) return null;
  return nomi;
}

module.exports = {
  completaClientHints, piattaforma, origineSicura, ricordaRichiesti, chiestiPer,
  ricordaValoriNativi, valoriNativi, leggiValoriNativi, CAMPI_NATIVI,
};
