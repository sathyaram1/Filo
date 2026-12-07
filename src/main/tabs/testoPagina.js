// Il testo visibile di una pagina, letto una volta per caricamento e condiviso fra archivio e blocco geografico (#1095).
// Mai il testo nascosto (darebbe falsi blocchi geografici), mai tutta la pagina: si ferma al tetto.
// Prove: tests/unit/testoPagina.test.mjs, tests/scheda-chiusa-col-suo-testo.spec.mjs.

const { riquadroArrivato } = require('../services/riquadroArrivato');

const TETTO = 3000;

// Gira DENTRO la pagina (serializzata) e nelle prove su un documento finto: niente riferimenti esterni.
// Prima la parte principale (main, article), poi il resto del body; `inOrdine`: il body com'è, dall'inizio (il blocco
// geografico, che un lettore video scrive spesso sopra l'articolo). Un ramo invisibile non si visita.
function estraiTestoVisibile(doc, limite, inOrdine = false) {
  const SALTA = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEMPLATE: 1, HEAD: 1, TITLE: 1, IFRAME: 1, OBJECT: 1, SELECT: 1, TEXTAREA: 1 };
  const IN_RIGA = { A: 1, SPAN: 1, B: 1, I: 1, EM: 1, STRONG: 1, CODE: 1, SMALL: 1, SUB: 1, SUP: 1, MARK: 1, ABBR: 1, LABEL: 1, FONT: 1, U: 1, S: 1, Q: 1, CITE: 1, TIME: 1, BDI: 1, BDO: 1, KBD: 1, VAR: 1, DFN: 1, DATA: 1 };
  const body = doc && doc.body;
  if (!body) return '';
  let out = '';
  let spazio = true;
  const pieno = () => out.length >= limite;
  const stacca = () => { if (!spazio) { out += ' '; spazio = true; } };
  const scrivi = (s) => {
    for (let i = 0; i < s.length && !pieno(); i++) {
      const c = s[i];
      if (c === ' ' || c === '\n' || c === '\t' || c === '\r' || c === '\f' || c === ' ') stacca();
      else { out += c; spazio = false; }
    }
  };
  // checkVisibility dice «no» anche a un contenitore senza riquadro suo (display: contents, il corpo delle app
  // SvelteKit): i suoi figli si vedono, quindi si attraversa (#1812.1).
  const senzaRiquadro = (el) => {
    try {
      const cs = doc.defaultView && doc.defaultView.getComputedStyle ? doc.defaultView.getComputedStyle(el) : null;
      return !!cs && cs.display === 'contents' && cs.visibility === 'visible';
    } catch (e) { return false; }
  };
  const visibile = (el) => {
    if (SALTA[el.tagName]) return false;
    if (el.hidden) return false;
    if (typeof el.checkVisibility === 'function') {
      try { return el.checkVisibility({ visibilityProperty: true }) || senzaRiquadro(el); } catch (e) { return true; }
    }
    return true;
  };
  const visita = (radice, evita) => {
    let n = radice;
    while (n && !pieno()) {
      let giu = false;
      if (n.nodeType === 3) {
        scrivi(String(n.data || n.nodeValue || ''));
      } else if (n.nodeType === 1 && n !== evita && (n === radice || visibile(n))) {
        if (!IN_RIGA[n.tagName]) stacca();
        if (n.tagName === 'BR') stacca();
        giu = !!n.firstChild;
      }
      if (giu) { n = n.firstChild; continue; }
      while (n && n !== radice && !n.nextSibling) {
        n = n.parentNode;
        if (n && n.nodeType === 1 && !IN_RIGA[n.tagName]) stacca();
      }
      if (!n || n === radice) break;
      n = n.nextSibling;
    }
  };
  if (inOrdine) { visita(body, null); return out.trim().slice(0, limite); }
  let principale = null;
  try { principale = doc.querySelector ? doc.querySelector('main, [role="main"], article') : null; } catch (e) { principale = null; }
  if (principale && principale !== body && typeof principale.checkVisibility === 'function') {
    try { if (!principale.checkVisibility({ visibilityProperty: true })) principale = null; } catch (e) { /* resta */ }
  }
  if (principale && principale !== body) visita(principale, null);
  if (!pieno()) { stacca(); visita(body, principale); }
  return out.trim().slice(0, limite);
}

function codice(limite = TETTO) {
  const n = Math.max(1, Math.min(TETTO, Math.floor(Number(limite) || TETTO)));
  return `(function(){try{var f=${estraiTestoVisibile.toString()};var t=f(document,${n});var i=f(document,${n},true);return {titolo:String(document.title||''),testo:t,inizio:i};}catch(e){return {titolo:'',testo:'',inizio:''};}})()`;
}

// `{ titolo, testo, inizio }`, o null se la pagina non risponde. Chi chiama controlla che sia ancora la stessa pagina.
// `subito`: la pagina com'è adesso. webContents.executeJavaScript aspetta la fine del caricamento, che per una scheda
// che si chiude non arriva più (#1812): il riquadro principale no.
function leggi(wc, limite = TETTO, { subito = false } = {}) {
  try {
    const riquadro = subito ? wc.mainFrame : null;
    const esegui = riquadro && riquadroArrivato(riquadro)
      ? riquadro.executeJavaScript(codice(limite), false)
      : wc.executeJavaScript(codice(limite), false);
    return Promise.resolve(esegui)
      .then((r) => (r && typeof r.testo === 'string'
        ? { titolo: String(r.titolo || ''), testo: r.testo, inizio: typeof r.inizio === 'string' ? r.inizio : r.testo }
        : null), () => null);
  } catch (_) {
    return Promise.resolve(null);
  }
}

// La lettura di questo caricamento della scheda: una sola, che blocco geografico, archivio e chiusura si dividono
// (tab._letturaTesto, azzerata a ogni caricamento). `nuova` per il campione ritardato del blocco geografico.
function delCaricamento(tab, { nuova = false } = {}) {
  const wc = tab && tab.view && tab.view.webContents;
  let url = '';
  try { if (!wc || wc.isDestroyed()) return Promise.resolve(null); url = wc.getURL() || ''; } catch (_) { return Promise.resolve(null); }
  if (!/^https?:\/\//i.test(url)) return Promise.resolve(null);
  const gia = tab._letturaTesto;
  if (!nuova && gia && gia.wc === wc && gia.url === url) return gia.p;
  const p = api.leggi(wc).then((r) => {
    let ora = '';
    try { ora = wc.isDestroyed() ? '' : wc.getURL(); } catch (_) {}
    if (!r || ora !== url) return null;
    if (r.testo && !tab.isInternal && tab.view && tab.view.webContents === wc) tab.contentExtract = r.testo;
    return r;
  });
  tab._letturaTesto = { wc, url, p };
  return p;
}

const api = { TETTO, estraiTestoVisibile, codice, leggi, delCaricamento };
module.exports = api;
// Su globalThis anche per le prove, che contano le letture avvolgendo `leggi`.
try { globalThis.SN_TESTO_PAGINA = api; } catch (_) {}
