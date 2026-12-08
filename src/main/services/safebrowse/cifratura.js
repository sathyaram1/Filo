// Un modulo che una pagina https manda a un indirizzo http arriva cifrato lo stesso se la pagina chiede l'upgrade delle
// richieste (upgrade-insecure-requests) o se il browser conosce la destinazione come HSTS: lì «Dati in chiaro» è un falso
// allarme (#1308). Le intestazioni arrivano dall'ascolto unico delle risposte (services/homeNetwork.js), senza richieste in più.

'use strict';

// Tetti larghi: un sito dimenticato torna a dare l'avviso, non a nasconderlo.
const MAX_HOST = 20000;
const MAX_DOC = 5000;
const hsts = new Map();       // host → { sotto: includeSubDomains, fino: ms }
const conUpgrade = new Map(); // indirizzo di risposta del documento (senza #) → true
// La politica è del documento, non dell'indirizzo che mostra: un'app di una pagina sola lo cambia da sé (pushState).
const arrivati = new Map();   // `processId:routingId` del riquadro → indirizzo con cui è arrivato il suo documento

const senzaFrammento = (u) => String(u || '').split('#')[0];
const tieni = (m, k, v, max) => { m.delete(k); m.set(k, v); if (m.size > max) m.delete(m.keys().next().value); };

function valori(headers, nome) {
  const out = [];
  for (const [k, v] of Object.entries(headers || {})) {
    if (k.toLowerCase() === nome) out.push(...(Array.isArray(v) ? v : [v]).map(String));
  }
  return out;
}

// Solo l'intestazione che il browser applica: quella «Report-Only» non cambia le richieste.
function chiedeUpgrade(headers) {
  return valori(headers, 'content-security-policy').some((v) => v.split(/[;,]/)
    .some((d) => d.trim().split(/\s+/)[0].toLowerCase() === 'upgrade-insecure-requests'));
}

// Il browser tiene l'HSTS solo da una risposta https; max-age=0 lo toglie.
function leggiHsts(headers) {
  const v = valori(headers, 'strict-transport-security')[0];
  if (!v) return null;
  const m = /(?:^|;)\s*max-age\s*=\s*"?(\d+)"?/i.exec(v);
  if (!m) return null;
  return { secondi: Number(m[1]), sotto: /(?:^|;)\s*includesubdomains\s*(?:;|$)/i.test(v) };
}

function registraRisposta(d, ora = Date.now()) {
  if (!d || !d.url) return;
  let u;
  try { u = new URL(d.url); } catch (_) { return; }
  if (u.protocol !== 'https:') return;
  // Come il browser: un indirizzo IP non entra fra gli HSTS.
  const ip = /^\[|^\d+(\.\d+){3}$/.test(u.hostname);
  const h = d.responseHeaders;
  // L'ultima risposta di quell'indirizzo decide: una che non lo chiede più non lascia l'upgrade di quella prima.
  if (chiedeUpgrade(h)) tieni(conUpgrade, senzaFrammento(u.href), true, MAX_DOC);
  else conUpgrade.delete(senzaFrammento(u.href));
  const s = leggiHsts(h);
  if (!s || ip) return;
  if (s.secondi > 0) tieni(hsts, u.hostname.toLowerCase(), { sotto: s.sotto, fino: ora + s.secondi * 1000 }, MAX_HOST);
  else hsts.delete(u.hostname.toLowerCase());
}

function eHsts(host, ora = Date.now()) {
  const parti = String(host || '').toLowerCase().replace(/\.$/, '').split('.');
  for (let i = 0; i < parti.length - 1; i++) {
    const e = hsts.get(parti.slice(i).join('.'));
    if (e && e.fino > ora && (i === 0 || e.sotto)) return true;
  }
  return false;
}

// Un caricamento vero (non uno cambio d'indirizzo nella stessa pagina) dà al riquadro un documento nuovo.
function documentoArrivato(url, processId, routingId) {
  tieni(arrivati, `${processId}:${routingId}`, senzaFrammento(url), MAX_DOC);
}

function segui(app, webContents) {
  const ascolta = (wc) => wc.on('did-frame-navigate', (_e, url, _c, _t, _p, pid, rid) => documentoArrivato(url, pid, rid));
  app.on('web-contents-created', (_e, wc) => ascolta(wc));
  try { for (const wc of webContents.getAllWebContents()) ascolta(wc); } catch (_) {}
}

// Gli indirizzi d'arrivo del documento di `frame` (WebFrameMain) e di quelli che lo contengono, da cui eredita la
// politica; di un riquadro mai visto arrivare, l'indirizzo di adesso.
function documentiDi(frame) {
  const out = [];
  for (let f = frame, n = 0; f && n < 50; n++) {
    try {
      out.push(arrivati.get(`${f.processId}:${f.routingId}`) || f.url);
      f = f.parent;
    } catch (_) { break; }
  }
  return out.filter((u) => typeof u === 'string' && u);
}

// Il modulo dei documenti `docs` (la pagina e quelle che la contengono) verso gli host `destinazioni` viaggia cifrato.
// `cspMeta`: le politiche che la pagina scrive nei suoi meta, che valgono quanto l'intestazione.
function inviaCifrato({ docs = [], destinazioni = [], cspMeta = [] } = {}, ora = Date.now()) {
  if (chiedeUpgrade({ 'content-security-policy': cspMeta })) return true;
  if (docs.some((u) => u && conUpgrade.has(senzaFrammento(u)))) return true;
  const d = destinazioni.filter(Boolean);
  return d.length > 0 && d.every((h) => eHsts(h, ora));
}

module.exports = {
  registraRisposta, documentoArrivato, segui, documentiDi, inviaCifrato, eHsts, chiedeUpgrade, leggiHsts,
  _svuota: () => { hsts.clear(); conUpgrade.clear(); arrivati.clear(); },
};
