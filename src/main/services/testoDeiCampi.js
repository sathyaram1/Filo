// Il testo scritto nei campi dei siti, tenuto sul computer finché non serve più (#2378): un file suo nella cartella dei
// dati, mai a un modello né fuori. Niente dall'incognito, dalle sessioni che non restano (Privacy), dalle pagine delicate
// e dai siti dove Filo è spento. Regole pure in src/shared/testoDeiCampi.js.

const path = require('node:path');
const Disco = require('./scritturaAtomica');
const R = require('../../shared/testoDeiCampi.js');
const PD = globalThis.SN_PAGINE_DELICATE || require('../../shared/pagineDelicate.js');
const LP = globalThis.SN_LIVELLI_PRIVACY || require('../../shared/livelliPrivacy.js');
const N = require('../../shared/nomiSito.js');
const TestoPartito = require('./testoPartito');
const Testo = require('../../shared/testoScritto.js');
const Delicate = () => globalThis.SN_DELICATE || require('./pagineDelicate');

const NOME_FILE = 'testo-dei-campi.json';
const RIPOSO_MS = 800;

let pagine = null;
let caricamento = null;
let timer = null;
let sporco = false;
// Pagina → la scheda che ne ha il testo davanti: finché è aperta lì, un'altra scheda sulla stessa pagina non lo riceve.
const padroni = new Map();
// [{ pagina, firma, valore, t }]: i testi che un campo svuotato ha tolto, finché il sito può ancora respingerne l'invio.
// Un no rimette solo uno di questi: un testo mai conservato (una carta) non entra nel file da quella strada.
let tolti = [];
const TOLTI_MAX = 50;
let fileFisso = null;

function file() {
  if (fileFisso) return fileFisso;
  return path.join(require('electron').app.getPath('userData'), NOME_FILE);
}

let giorniCorrenti = R.GIORNI_DI_SERIE;
function ora() { return Date.now(); }

function carica() {
  if (pagine) return Promise.resolve(pagine);
  if (!caricamento) {
    caricamento = (async () => {
      let letti = {};
      try {
        const buf = await Disco.leggi(file());
        if (buf) letti = JSON.parse(Disco.togliBom(buf.toString('utf8'))).pagine || {};
      } catch (_) {
        try { await Disco.mettiDaParte(file()); } catch (_) {}
        letti = {};
      }
      pagine = R.pota(letti, ora(), giorniCorrenti);
      // Lo scaduto non resta sul disco ad aspettare la prossima scrittura.
      if (Object.keys(pagine).length !== Object.keys(letti).length || R.pesoTotale(pagine) !== R.pesoTotale(letti)) programma();
      return pagine;
    })().finally(() => { caricamento = null; });
  }
  return caricamento;
}

function contenuto() {
  return JSON.stringify({ v: 1, pagine: R.pota(pagine || {}, ora(), giorniCorrenti) });
}

function programma() {
  sporco = true;
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    scriviOra().catch(() => {});
  }, RIPOSO_MS);
}

async function scriviOra() {
  if (!pagine || !sporco) return;
  sporco = false;
  try { await Disco.scrivi(file(), contenuto()); } catch (_) { sporco = true; }
}

// Alla chiusura di Filo: quello che aspettava il riposo va sul disco adesso.
function scriviSubito() {
  if (timer) { clearTimeout(timer); timer = null; }
  if (!pagine || !sporco) return;
  sporco = false;
  try { Disco.scriviSync(file(), contenuto()); } catch (_) { sporco = true; }
}
try {
  const { app } = require('electron');
  if (app && typeof app.on === 'function') for (const ev of ['before-quit', 'will-quit']) app.on(ev, scriviSubito);
} catch (_) {}

// Una sessione che non resta (incognito, i siti non fidati in Privacy) non lascia niente sul disco, nemmeno questo.
function sessioneCheResta(sender) {
  if (!sender || sender.isIncognito) return false;
  try {
    const ses = sender.wc && sender.wc.session;
    if (!ses || (typeof ses.isPersistent === 'function' && !ses.isPersistent())) return false;
  } catch (_) { return false; }
  return true;
}

function urlDel(sender) {
  try { return String(sender.frame.url || ''); } catch (_) { return ''; }
}

// Un editor si tiene e torna solo dove la regola lo ammette: lo garantisce anche il main, non solo la pagina.
function senzaEditorVietati(sender, campi) {
  if (R.editorAmmesso(urlDel(sender))) return campi;
  return campi.filter((c) => !c || !c.firma || String(c.firma.tag || '').toLowerCase() !== R.EDITOR);
}

// Vero se da questa pagina non si tiene niente. Le delicate per un campo password visto non contano: quasi ogni sito
// con un accesso lo è, e lì si scrivono i messaggi. La classe la dà il servizio delle pagine delicate.
function esclusa(pagina, settings) {
  const host = PD.host(pagina);
  const motivo = Delicate().classe(pagina, settings);
  // Una delicata dove l'utente manda tutto in anticipo ai modelli (#1589) può tenere il testo sul computer: è uscire meno.
  const anticipo = motivo && motivo !== 'utente' && LP.regola(settings).sitiAnticipo.some((d) => host === d || host.endsWith(`.${d}`));
  if (motivo && !anticipo) return true;
  const spenti = Array.isArray(settings && settings.blocklist) ? settings.blocklist.filter((x) => typeof x === 'string') : [];
  if (host && spenti.some((v) => { try { return N.copre(v, host); } catch (_) { return false; } })) return true;
  try { if (!require('./cookies').keepsSiteData(host)) return true; } catch (_) {}
  return false;
}

// Vero se con le impostazioni di adesso il testo di `pagina` si conserva. Un riquadro incorporato (una chat d'assistenza,
// un questionario) vale anche quanto la pagina che lo ospita (#2378.1), come nel resto di Filo.
function siConserva(pagina, ospite, settings) {
  if (!R.opzioni(settings).attivo || !pagina || esclusa(pagina, settings)) return false;
  const sopra = R.chiavePagina(ospite);
  return !(sopra && sopra !== pagina && esclusa(sopra, settings));
}

// La pagina del frame che parla, se qui il testo si conserva; '' altrimenti.
function paginaAmmessa(sender, settings) {
  const ospite = String((sender && sender.url) || '');
  if (!sessioneCheResta(sender) || ospite.startsWith('filo:')) return '';
  const pagina = R.chiavePagina(urlDel(sender));
  return siConserva(pagina, ospite, settings) ? pagina : '';
}

function padroneAltrove(pagina, wc) {
  const id = padroni.get(pagina);
  if (!id || !wc || id === wc.id) return false;
  let altro = null;
  try { altro = require('electron').webContents.fromId(id); } catch (_) { altro = null; }
  if (!altro || altro.isDestroyed()) { padroni.delete(pagina); return false; }
  try {
    for (const f of altro.mainFrame.framesInSubtree) if (R.chiavePagina(f.url) === pagina) return true;
  } catch (_) {}
  padroni.delete(pagina);
  return false;
}

async function impostazioniAdesso() {
  try { return (await globalThis.SN_STORAGE.getSettings()) || {}; } catch (_) { return {}; }
}

async function leggi(sender, settings) {
  const pagina = paginaAmmessa(sender, settings);
  if (!pagina) return { ok: true, segui: false, campi: [] };
  await carica();
  const p = pagine[pagina];
  if (!p || padroneAltrove(pagina, sender.wc)) return { ok: true, segui: true, campi: [] };
  if (sender.wc) padroni.set(pagina, sender.wc.id);
  return { ok: true, segui: true, campi: senzaEditorVietati(sender, p.campi).map((c) => ({ firma: c.firma, valore: c.valore, t: c.t })) };
}

async function scrivi(sender, settings, campi) {
  const pagina = paginaAmmessa(sender, settings);
  if (!pagina) return { ok: true, segui: false };
  await carica();
  const { troppo, motivo } = metti(pagina, senzaEditorVietati(sender, Array.isArray(campi) ? campi : []));
  if (sender.wc) padroni.set(pagina, sender.wc.id);
  return { ok: true, segui: true, troppo, ...(motivo ? { motivo } : {}) };
}

// Un messaggio inviato mentre il sito passava a un altro indirizzo (da «nuova conversazione» alla sua): il testo se ne va
// dalla pagina di partenza. Si toglie soltanto, e solo una pagina dello stesso sito di chi parla. Con `valore` (la prova
// dell'invio è arrivata tardi) solo se è ancora quel testo: intanto l'utente può averne scritto un altro. Con `attesa`
// { da, testo, mandato, tolto } lo decide la risposta del sito (testoPartito.js).
async function partito(sender, settings, { pagina: da, firme: tutte, valore, attesa }) {
  const pagina = R.chiavePagina(da);
  if (!paginaAmmessa(sender, settings) || !pagina || new URL(pagina).origin !== new URL(urlDel(sender)).origin) return { ok: false };
  await carica();
  const firme = (Array.isArray(tutte) ? tutte : []).map(R.firmaPulita).filter(Boolean);
  const tenuto = (firma) => ((pagine[pagina] && pagine[pagina].campi) || []).find((c) => R.stessaFirma(c.firma, firma));
  const togli = () => {
    const via = firme.filter((f) => typeof valore !== 'string' || tenuto(f)?.valore === valore);
    if (via.length && pagine[pagina]) metti(pagina, via.map((firma) => ({ firma, valore: '' })));
  };
  if (!attesa) { togli(); return { ok: true }; }
  if (typeof attesa.testo !== 'string' || typeof valore !== 'string' || !sender.wc) return { ok: false };
  const ospite = String(sender.url || '');
  // Il no può arrivare minuti dopo: valgono le impostazioni di allora, e quello che l'utente ha cancellato resta cancellato.
  const rimetti = async () => {
    const adesso = await impostazioniAdesso();
    await carica();
    if (!siConserva(pagina, ospite, adesso)) return;
    const suoi = firme.filter((f) => (f.tag !== R.EDITOR || R.editorAmmesso(pagina)) && !tenuto(f)
      && tolti.some((x) => x.pagina === pagina && x.valore === valore && R.stessaFirma(x.firma, f)));
    if (suoi.length) metti(pagina, suoi.map((firma) => ({ firma, valore })));
  };
  TestoPartito.attende(sender.wc.id, {
    da: Number(attesa.da) || ora(), testo: attesa.testo, mandato: attesa.mandato === true, tolto: attesa.tolto === true, togli,
    rimetti: () => { rimetti().catch(() => {}); },
  });
  return { ok: true };
}

// L'utente ha cancellato i testi o spento la funzione: niente di quello che aspettava una risposta può più tornare.
function dimentica() {
  tolti = [];
  TestoPartito.annulla();
}

// La scheda ha in mano un testo tenuto, anche rimesso dal sito e mai ritoccato, o ne ha uno appena tolto che il sito può
// ancora respingere: le sue richieste si guardano (#3727).
function tiene(idScheda) {
  if (TestoPartito.aspetta(idScheda)) return true;
  if (pagine) for (const [pagina, id] of padroni) if (id === idScheda && pagine[pagina]) return true;
  return false;
}

// Scrive i campi della pagina coi tetti; `troppo` quanti non si sono tenuti, `motivo` il tetto dell'ultimo.
function metti(pagina, campi) {
  const t = ora();
  let p = pagine[pagina] || null;
  delete pagine[pagina];
  let peso = R.pesoTotale(pagine) + R.pesoTotale({ p });
  let troppo = 0;
  let motivo = '';
  for (const c of (Array.isArray(campi) ? campi : []).slice(0, R.CAMPI_PER_PAGINA)) {
    const firma = R.firmaPulita(c && c.firma);
    if (!firma || typeof c.valore !== 'string') continue;
    const vecchi = ((p && p.campi) || []).filter((x) => R.stessaFirma(x.firma, firma));
    const valore = /\S/.test(c.valore) ? c.valore : '';
    for (const v of vecchi) peso -= v.valore.length;
    if (!valore && vecchi.length) {
      tolti = [...tolti.filter((x) => t - x.t < TestoPartito.ATTESA_MS), ...vecchi.map((v) => ({ pagina, firma: v.firma, valore: v.valore, t }))].slice(-TOLTI_MAX);
    }
    // Oltre un tetto quel campo non si tiene (nemmeno la sua versione di prima, superata) e la pagina lo dice: mai un
    // testo tagliato a metà, mai il testo di un altro campo buttato per fargli posto.
    const oltre = !valore ? '' : valore.length > R.VALORE_MAX ? 'campo' : peso + valore.length > R.TOTALE_MAX ? 'totale'
      : !vecchi.length && p && p.campi.length >= R.CAMPI_PER_PAGINA ? 'pagina' : '';
    if (oltre) { troppo++; motivo = oltre; }
    p = R.aggiorna(p, firma, oltre ? '' : valore, t);
    if (valore && !oltre) peso += valore.length;
  }
  if (p) pagine[pagina] = p;
  programma();
  return { troppo, motivo };
}

// Chiudere una scheda non dà eventi alla pagina: con un testo non ancora spedito la chiusura aspetta che arrivi, col
// tetto di src/main/tabs/chiusuraConCaselle.js (anche all'uscita da Filo).
function inSospeso(sender, si) {
  try { if (sender && sender.wc) require('../tabs/chiusuraConCaselle').segna(sender.wc, si); } catch (_) {}
}

// Un riquadro monta i content script solo quando lo si usa: se qui c'è testo da rimettere, li monta subito.
async function daRimettere(sender, settings) {
  const pagina = paginaAmmessa(sender, settings);
  if (!pagina) return { ok: true, ce: false };
  await carica();
  return { ok: true, ce: !!pagine[pagina] && !padroneAltrove(pagina, sender.wc) };
}

async function daContenuto(msg, sender) {
  // La pagina che parla può essere già andata via quando le impostazioni sono lette.
  if (msg && msg.fase === 'partito') sender = { ...sender, frame: { url: urlDel(sender) } };
  const settings = await impostazioniAdesso();
  giorniCorrenti = R.opzioni(settings).giorni;
  const fase = msg && msg.fase;
  if (fase === 'leggi') return leggi(sender, settings);
  if (fase === 'ce') return daRimettere(sender, settings);
  if (fase === 'partito') return partito(sender, settings, msg);
  if (fase === 'sospeso') {
    const si = !!paginaAmmessa(sender, settings);
    inSospeso(sender, si);
    return { ok: true, segui: si };
  }
  if (fase === 'scrivi') {
    try { return await scrivi(sender, settings, msg.campi); } finally { inSospeso(sender, false); }
  }
  return { ok: false };
}

function conta() {
  const lista = Object.values(R.pota(pagine || {}, ora(), giorniCorrenti));
  return { pagine: lista.length, campi: lista.reduce((n, p) => n + p.campi.length, 0) };
}

async function stato() {
  giorniCorrenti = R.opzioni(await impostazioniAdesso()).giorni;
  await carica();
  return { ok: true, ...conta() };
}

// Tutti i testi tenuti, dal più recente, interi: le Preferenze li mostrano, li copiano e li tolgono uno per uno (#2378.1).
async function elenco() {
  giorniCorrenti = R.opzioni(await impostazioniAdesso()).giorni;
  await carica();
  const testi = [];
  for (const [pagina, p] of Object.entries(R.pota(pagine, ora(), giorniCorrenti))) {
    for (const c of p.campi) testi.push({ pagina, firma: c.firma, valore: c.valore, t: c.t });
  }
  testi.sort((a, b) => b.t - a.t);
  return { ok: true, testi, ...conta() };
}

async function togli(pagina, firma) {
  await carica();
  const f = R.firmaPulita(firma);
  const p = typeof pagina === 'string' ? pagine[pagina] : null;
  if (f) tolti = tolti.filter((x) => x.pagina !== pagina || !R.stessaFirma(x.firma, f));
  if (!f || !p || !p.campi.some((c) => R.stessaFirma(c.firma, f))) return { ok: true, tolto: false, ...conta() };
  const resto = R.aggiorna(p, f, '', ora());
  if (resto) pagine[pagina] = resto; else delete pagine[pagina];
  programma();
  return { ok: true, tolto: true, ...conta() };
}

// L'annullo di un «Togli»: il testo torna com'era, se la pagina lo tiene ancora e il campo non ne ha già uno più nuovo.
async function rimetti(pagina, firma, valore) {
  const settings = await impostazioniAdesso();
  const f = R.firmaPulita(firma);
  const chiave = R.chiavePagina(pagina);
  if (!f || chiave !== pagina || typeof valore !== 'string' || !/\S/.test(valore) || !siConserva(chiave, '', settings)) return { ok: false, ...conta() };
  await carica();
  const p = pagine[chiave];
  if (p && p.campi.some((c) => R.stessaFirma(c.firma, f))) return { ok: true, rimesso: false, ...conta() };
  const { troppo, motivo } = metti(chiave, [{ firma: f, valore }]);
  return { ok: true, rimesso: !troppo, ...(motivo ? { motivo } : {}), ...conta() };
}

async function cancellaTutto() {
  await carica();
  pagine = {};
  dimentica();
  padroni.clear();
  sporco = true;
  if (timer) { clearTimeout(timer); timer = null; }
  await scriviOra();
  return { ok: true, ...conta() };
}

// Spento, il testo già tenuto se ne va: riaccendendo non deve tornare quello di quando era spento. La durata accorciata
// toglie subito ciò che è già oltre.
function impostazioni(merged) {
  const o = R.opzioni(merged);
  const prima = giorniCorrenti;
  giorniCorrenti = o.giorni;
  if (!o.attivo) {
    dimentica();
    carica().then((p) => (Object.keys(p).length ? cancellaTutto() : null)).catch(() => {});
    return;
  }
  if (pagine && o.giorni < prima) {
    pagine = R.pota(pagine, ora(), giorniCorrenti);
    programma();
  }
}

// Questi testi della scheda (in impronta) sono tutti fra quelli tenuti per lei: riaperta, Filo li rimette.
function rimettibili(idScheda, impronte) {
  const tenuti = new Set();
  for (const [pagina, id] of padroni) {
    if (id !== idScheda) continue;
    for (const c of (pagine && pagine[pagina] && pagine[pagina].campi) || []) tenuti.add(Testo.impronta(Testo.compatto(c.valore)));
  }
  return impronte.every((x) => tenuti.has(x));
}

module.exports = {
  daContenuto, tiene, rimettibili, stato, elenco, togli, rimetti, cancellaTutto, impostazioni, scriviSubito,
  _test: { paginaAmmessa, sessioneCheResta, usaFile: (f) => { fileFisso = f; pagine = null; tolti = []; padroni.clear(); } },
};
