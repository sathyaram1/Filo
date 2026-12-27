// I PDF per chi li legge in chat (#3490): il testo di quello aperto nel lettore, con le pagine segnate, e l'indirizzo con
// cui una risposta porta al punto. Il testo lo dà la pagina aperta: anche di un PDF con la password, che lì è già aperto.
'use strict';

const fs = require('node:fs');
const T = () => globalThis.SN_TESTO_PDF;
const Lettore = () => require('./lettorePdf');
const ATTESA_MS = 30000;

const conScadenza = (p, ms) => new Promise((ok, no) => {
  const t = setTimeout(() => no(new Error('tempo')), ms);
  p.then((v) => { clearTimeout(t); ok(v); }, (e) => { clearTimeout(t); no(e); });
});

// La lettura di una scheda che mostra un PDF nel lettore, nella forma di pageRead; null se non è un lettore.
async function dallaScheda(wc) {
  const L = Lettore();
  let indirizzo = '';
  try { indirizzo = wc.getURL(); } catch (_) { return null; }
  const id = L.idDellIndirizzo(indirizzo);
  const url = id && L.originale(indirizzo);
  if (!url) return null;
  const base = { ok: true, url, titolo: L.nomeDi(id), tipo: 'application/pdf', soloJavaScript: false, lettaInParte: false, rimando: L.indirizzoDi(id) };
  let pagine = null;
  try { pagine = await conScadenza(wc.executeJavaScript('window.SN_PDF ? window.SN_PDF.testo() : null'), ATTESA_MS); } catch (_) {}
  if (Array.isArray(pagine) && pagine.length) return { ...base, testo: T().conSegni(pagine), pagine: pagine.length };
  try {
    const r = await require('./documentRead').extractPdf(await fs.promises.readFile(L.percorsoLetto(id)));
    return { ...base, testo: r.text, pagine: r.pages };
  } catch (_) { return { ...base, testo: '', pagine: 0 }; }
}

// Con il lettore spento un PDF del computer sta nel visore di Chromium, che non dà testo: si legge dal suo file.
async function dalFile(scheda, vuota) {
  let doc = null;
  try {
    const percorso = require('./fileDelComputer').percorsoDi(scheda.url);
    doc = percorso ? await require('./documentRead').readDocument(percorso) : null;
  } catch (_) { return null; }
  if (!doc || !doc.ok || !String(doc.text || '').trim()) return null;
  return { ok: true, url: vuota.url, titolo: vuota.titolo || doc.name, testo: doc.text, tipo: doc.kind === 'pdf' ? 'application/pdf' : doc.kind, pagine: doc.pages || 0, scaricataInParte: !!doc.truncated };
}

const scopeDi = (sender) => { try { return require('./downloads').scopeOfWindow(sender && sender.win) || ''; } catch (_) { return ''; } };

// L'indirizzo del lettore per un PDF appena letto senza aprirlo: `dove` è il percorso o l'indirizzo web.
function rimando(dove, nome, sender) {
  const L = Lettore();
  if (!L.attivo() || !dove) return '';
  try {
    return L.indirizzoDi(/^https?:\/\//i.test(dove) ? L.registraWeb(dove, nome, scopeDi(sender)) : L.registraFile(dove, scopeDi(sender)));
  } catch (_) { return ''; }
}

// Se quello che il modello vuole leggere è un PDF: lì le parole di cerca_nel_sito si cercano nel documento.
function eUnPdf(url, scheda) {
  try { if (scheda && Lettore().idDellIndirizzo(scheda.wc.getURL())) return true; } catch (_) {}
  try { return !!Lettore().originale(url) || globalThis.SN_DOC_PDF.eNome(new URL(url).pathname); } catch (_) { return false; }
}

const RISULTATI = 80;
const pagineDette = (l) => l.slice(0, 60).join(', ') + (l.length > 60 ? ` e altre ${l.length - 60}` : '');

// Dalla lettura intera alle sole righe che contengono le parole, con la loro pagina: un libro letto a pezzi costerebbe
// decine di giri. `ricerca` dice i conti, anche di ciò che non entra.
function cerca(r, parole) {
  const pagine = T().daSegni(r.testoIntero || r.testo).map((x) => ({ ...x, n: T().normalizza(x.testo) }));
  const cosa = T().chiave(parole);
  const righe = [];
  const oltre = new Set();
  let trovati = 0;
  for (const x of pagine) {
    for (const { da, a } of T().trova(x.n, cosa)) {
      trovati++;
      if (righe.length >= RISULTATI) { oltre.add(x.p); continue; }
      const v = T().rigaAttorno(x.testo, da, a, 140);
      righe.push(`${x.p ? `${T().segnoPagina(x.p)} ` : ''}${v.prima}${v.qui}${v.dopo}`);
    }
  }
  const singole = trovati ? [] : [...new Set(cosa.split(' '))].filter((w) => w.length > 2).slice(0, 12)
    .map((w) => ({ parola: w, pagine: pagineDette(pagine.filter((x) => x.n.testo.includes(w)).map((x) => x.p)) }));
  const testo = righe.join('\n');
  const out = { ...r, testo, da: 0, fino: testo.length, totale: testo.length, troncata: false,
    ricerca: { parole: String(parole).slice(0, 200), trovati, mostrati: righe.length, oltre: pagineDette([...oltre]), singole } };
  for (const k of ['testoIntero', 'lettaIl']) Object.defineProperty(out, k, { value: r[k], enumerable: false });
  return out;
}

// I risultati come li legge il modello: le righe del documento nella busta, i conti fuori.
function ricercaPerModello(out, { testo, parziale, fuori }) {
  const E = globalThis.SN_ESTERNO;
  const { parole, trovati, mostrati, oltre, singole } = out.ricerca;
  const cosa = `«${E.perCanaleSistema(parole)}» nel PDF, ${out.pagine || '?'} pagine${out.scaricataInParte || out.lettaInParte ? ', lette solo in parte' : ''}`;
  if (!trovati) {
    const una = singole.map((s) => `«${E.perCanaleSistema(s.parola)}» ${s.pagine ? `a pagina ${s.pagine}` : 'in nessuna pagina'}`).join('; ');
    return `[Cercato ${cosa}: queste parole di fila non ci sono.${singole.length > 1 ? ` Da sole: ${una}.` : ''} `
      + 'Prova un sinonimo o meno parole prima di dire che il documento non ne parla.]';
  }
  const resto = parziale || fuori ? ' Qui sotto ce n\'è solo una parte, per la misura della conversazione: se serve cerca parole più precise.'
    : oltre ? ` Qui sotto i primi ${mostrati}; gli altri sono a pagina ${oltre}.` : '';
  return `[Cercato ${cosa}: ${trovati} ${trovati === 1 ? 'risultato' : 'risultati'}.${resto}]\n`
    + E.imbustaCampi({ tipo: 'PAGINA_WEB', campi: { Titolo: out.titolo || '', Indirizzo: String(out.url || '').slice(0, 500) }, corpo: testo, conIntestazione: true, max: 60000 })
    + (out.rimando ? `\n${T().regolaRimando(out.rimando)}` : '');
}

module.exports = { dallaScheda, dalFile, rimando, eUnPdf, cerca, ricercaPerModello };
