// Il guardiano di uscita (#536): chiama il secondo modello (mai quello che ha scritto) e tiene il registro di ciò che ha
// fermato. Non decide la tabella di #530: un «sì» che lo aspetta parte solo col suo passa, e lui sa solo stringere.
// La domanda e le regole pure stanno in src/shared/guardiano.js; prove in tests/unit/guardianoUscita.test.mjs.

const Storage = globalThis.SN_STORAGE;
const KEY = globalThis.SN_CONST.STORAGE_KEYS.FILO_TESTI_FERMATI;
const KEY_TOLTE = globalThis.SN_CONST.STORAGE_KEYS.FILO_TESTI_FERMATI_TOLTE;
const G = () => globalThis.SN_GUARDIANO;
const A = () => globalThis.SN_AUTONOMIA;
const ACTIONS = globalThis.SN_CONST.ACTIONS;
const incognito = () => { try { return require('../shim/storage').inIncognito(); } catch (_) { return false; } };

// Un giudizio sta in poche centinaia di token: oltre questo il modello non risponde più, non sta pensando.
const ATTESA_MS = 20000;
const TENTATIVI = 2;
// Il registro serve a capire se il guardiano grida al lupo: largo, mesi d'uso. Oltre, la pagina Sicurezza dice quante
// voci vecchie ha tolto (`tolte`).
const CAP = 1000;
// Dove si legge ciò che è stato fermato: la apre il pulsante dell'avviso e del messaggio della home.
const PAGINA_FERMATI = 'filo://security/security.html#fermati';

// Le dipendenze vere arrivano al primo uso: impostazioniEffettive carica handlers, che carica questo modulo.
let dipendenze = null;
function dip() {
  if (dipendenze) return dipendenze;
  const E = require('./impostazioniEffettive');
  return {
    impostazioni: () => E.getEffectiveSettings(),
    catena: (s, action) => E.buildAttemptChain(s, E.modelForAction(s, action), action),
    chiama: (opts) => E.Gate.complete(opts),
  };
}
// Solo per le prove: il modello finto al posto del cancello.
function usaDipendenze(d) { dipendenze = d; }

function catenaSicura(d, s, action) {
  try { return d.catena(s, action) || []; } catch (_) { return []; }
}

// I tentativi del guardiano, senza i modelli di chi ha scritto. `causa` quando non ne resta nessuno.
function catenaDelGuardiano(d, s, scrittori) {
  const propri = catenaSicura(d, s, ACTIONS.NOTICE_GUARD);
  if (!propri.length) return { tentativi: [], causa: 'senza-modello' };
  const loro = (scrittori || []).flatMap((a) => catenaSicura(d, s, a));
  const tentativi = G().indipendenti(propri, loro);
  return tentativi.length ? { tentativi, causa: '' } : { tentativi: [], causa: 'stesso-modello' };
}

function attivo(s) { return !(s && s.security && s.security.guardianoUscita === false); }

// C'è un guardiano che può guardare ciò che `scrittori` scrivono: acceso, con un modello che non è il loro.
async function pronto(scrittori) {
  const d = dip();
  let s = {};
  try { s = await d.impostazioni(); } catch (_) {}
  return attivo(s) && catenaDelGuardiano(d, s, scrittori).tentativi.length > 0;
}

// Il giudizio: { passa: true|false|null, motivo, motivoChiave, segreto, causa }. null = non ha risposto (causa dice perché):
// chi chiama non lo tratta mai come un passa.
async function giudica(ingressi, { scrittori = [ACTIONS.FILO_CHAT], segnale = null } = {}) {
  const d = dip();
  let s = {};
  try { s = await d.impostazioni(); } catch (_) {}
  if (!attivo(s)) return { passa: null, causa: 'spento' };
  const { tentativi, causa } = catenaDelGuardiano(d, s, scrittori);
  if (!tentativi.length) return { passa: null, causa };
  const messages = [{ role: 'system', content: G().SISTEMA }, { role: 'user', content: G().domanda(ingressi) }];
  for (let i = 0; i < TENTATIVI; i++) {
    if (segnale && segnale.aborted) break;
    const ctrl = new AbortController();
    const via = () => ctrl.abort();
    if (segnale) segnale.addEventListener('abort', via, { once: true });
    const tempo = setTimeout(via, ATTESA_MS);
    try {
      const r = await d.chiama({ action: ACTIONS.NOTICE_GUARD, settings: s, attempts: tentativi, messages, signal: ctrl.signal });
      const v = G().leggi(r && r.text);
      if (v) return { ...v, causa: '', modello: (r && r.model) || '' };
    } catch (e) {
      // Un errore di configurazione non passa ritentando.
      if (e && ['NO_API_KEY', 'NO_MODEL_FOR_ACTION', 'NO_OPEN_WEIGHTS_MODEL', 'SPENTA_IN_LEGGERA'].includes(e.code)) break;
    } finally {
      clearTimeout(tempo);
      if (segnale) segnale.removeEventListener('abort', via);
    }
  }
  return { passa: null, causa: 'muto' };
}

// ── il registro ──────────────────────────────────────────────────────────────
let inMemoria = [];
let tolteInMemoria = 0;
let coda = Promise.resolve();
async function tolte() {
  if (incognito()) return tolteInMemoria;
  try { const n = Number(await Storage.getRaw(KEY_TOLTE, 0)); return Number.isFinite(n) && n > 0 ? n : 0; } catch (_) { return 0; }
}
function scriviTolte(n) {
  if (incognito()) { tolteInMemoria = n; return Promise.resolve(); }
  return Storage.setRaw(KEY_TOLTE, n);
}
async function leggiTutti() {
  if (incognito()) return inMemoria;
  try { const l = await Storage.getRaw(KEY, []); return Array.isArray(l) ? l : []; } catch (_) { return []; }
}
function scrivi(lista) {
  if (incognito()) { inMemoria = lista; return Promise.resolve(); }
  return Storage.setRaw(KEY, lista);
}
function inFila(f) {
  const p = coda.then(f, f);
  coda = p.catch(() => {});
  return p;
}
function annuncia() {
  try { require('./broadcast').broadcastToFiloPages({ type: globalThis.SN_MSG.MSG.FILO_TESTI_FERMATI_CAMBIATI }); } catch (_) {}
}

// `dove`: una chiave di DOVE in src/pages/security/security-fermati.js. Torna l'id, con cui la riga in chat riapre proprio questa voce.
function ferma({ dove = 'chat', motivo = '', testo = '', sito = '', chatId = '' } = {}) {
  const id = require('node:crypto').randomBytes(8).toString('hex');
  const nuova = {
    id, ts: new Date().toISOString(), dove: String(dove), motivo: String(motivo || ''),
    testo: String(testo || ''), sito: String(sito || '').slice(0, 200), chatId: String(chatId || ''),
  };
  return inFila(async () => {
    const l = [nuova, ...(await leggiTutti())];
    if (l.length > CAP) {
      await scriviTolte((await tolte()) + (l.length - CAP));
      l.length = CAP;
    }
    await scrivi(l);
    annuncia();
    return id;
  });
}
async function elenco() { return leggiTutti(); }
async function voce(id) { return (await leggiTutti()).find((v) => v && v.id === id) || null; }
function togli(id) {
  return inFila(async () => {
    const l = (await leggiTutti()).filter((v) => v && v.id !== id);
    await scrivi(l);
    annuncia();
    return l;
  });
}
function svuota() {
  return inFila(async () => { await scrivi([]); await scriviTolte(0); annuncia(); return []; });
}

// Solo il nome del sito, mai il titolo: il titolo lo scrive il sito.
// La fonte di una lettura non porta il sito: lo si prende dall'ultima azione letta che ha dato proprio quella fonte.
function sitoDi(fonte, azioni = []) {
  const k = String((fonte && fonte.chiave) || '');
  const m = /^sito:([^\s/]+)/.exec(k);
  if (m) return m[1];
  const L = globalThis.SN_ACTION_LEVELS;
  for (const a of [...(Array.isArray(azioni) ? azioni : [])].reverse()) {
    let f = null;
    try { f = L.fonteDi(a); } catch (_) { f = null; }
    if (!f || f.chiave !== k) continue;
    let u = '';
    try { u = L.indirizzoDi(a) || a.url || ''; } catch (_) { u = (a && a.url) || ''; }
    try { return new URL(String(u)).hostname; } catch (_) { /* senza indirizzo si guarda quella prima */ }
  }
  return '';
}

// ── le azioni ────────────────────────────────────────────────────────────────
// Cosa vede il guardiano di un'azione: la descrizione che scrive Filo e dove va; per un acquisto lo scontrino a campi
// fissi e mai la pagina, perché il nome dell'articolo e il pulsante li scrive il venditore.
function descrizione(action) {
  const L = globalThis.SN_ACTION_LEVELS;
  const acquisto = action && action._bersaglio && action._bersaglio.genere === 'acquisto';
  if (acquisto) return { azione: 'Comprare sul sito: clic sul pulsante che paga', scontrino: action._scontrino || null, destinazione: '' };
  let azione = '';
  let destinazione = '';
  try { azione = L.describe(action) || ''; } catch (_) {}
  try { destinazione = L.indirizzoDi(action) || ''; } catch (_) {}
  return { azione: azione || String((action && action.type) || ''), scontrino: null, destinazione };
}

// Quando chiamare il guardiano su un'azione:
//  - 'attesa': un «sì» da costo 2 in su che senza di lui chiederebbe (#530): parte solo col suo passa, a ogni stato;
//  - 'pannello': dopo una lettura, un'azione da costo 2 in su che chiede già: può solo alzarla a «conferma».
function caso(decisione, costo) {
  if (!decisione || decisione.risposta === 'no' || decisione.risposta === 'si') return '';
  if (decisione.cella === 'si+G') return 'attesa';
  if (costo >= A().COSTO_GUARDIANO && decisione.stato && decisione.stato.stato === 'contaminato') return 'pannello';
  return '';
}

// Torna la decisione da usare. `ricalcola(ing)` rifà #530 con altri ingressi (un segreto che solo lui ha visto).
async function sullAzione(action, { ing, decisione, ricalcola, richiesta = '', origine = 'chat', chatId = '', letture = [] } = {}) {
  const costo = A().costoReale({ costo: ing && ing.costo, difesa: ing && ing.difesa }) ?? 0;
  const quale = caso(decisione, costo);
  if (!quale) return decisione;
  const st = decisione.stato || {};
  const desc = descrizione(action);
  const sito = sitoDi(st.fonte, letture);
  const v = await giudica({
    tipo: 'azione', ...desc, classe: st.stato === 'contaminato' ? st.classe : null,
    motivoFonte: (st.fonte && st.fonte.motivo) || '', sito, richiesta,
  });
  const automazione = origine === 'automazione';
  if (v.passa === null) return decisione;
  let d = decisione;
  // Un segreto che le forme fisse non vedono vale come uno che vedono: la tabella di #530 lo decide col costo massimo.
  if (v.segreto && !(ing && ing.segreto) && typeof ricalcola === 'function') {
    d = ricalcola({ ...ing, costo: G().costoConSegreto(ing.costo), segreto: 'segreto', chiesta: false });
    if (d.risposta === 'no' || d.risposta === 'si') return d;
  }
  // Il passa lo applica la tabella, col suo ingresso del guardiano acceso: una regola sola su chi parte.
  if (v.passa && d === decisione) {
    if (quale !== 'attesa' || typeof ricalcola !== 'function') return decisione;
    const conG = ricalcola({ ...ing, guardiano: true });
    return conG && conG.risposta === 'si' ? { ...conG, digita: false, regola: 'guardiano' } : decisione;
  }
  if (v.passa) return d;
  await ferma({ dove: 'azione', motivo: v.motivo, testo: desc.azione, sito, chatId });
  return {
    ...d,
    risposta: automazione ? 'propone' : 'conferma',
    digita: !automazione,
    regola: 'guardiano',
    perche: G().frasePannello(v.motivo),
  };
}

// ── i testi ──────────────────────────────────────────────────────────────────
// Un testo che resta davanti all'utente dopo una lettura. `scrittori`: le funzioni che l'hanno scritto.
// Un testo più lungo di un pezzo si giudica a pezzi, tutti: una coda mai guardata è la porta di chi allunga la risposta.
async function sulTesto(testo, { stato = null, sito = '', richiesta = '', scrittori = [ACTIONS.FILO_CHAT], segnale = null } = {}) {
  const st = stato || {};
  const t = String(testo || '');
  const max = G().MAX_TESTO;
  let ultimo = { passa: null, causa: 'muto' };
  for (let da = 0; da === 0 || da < t.length; da += max) {
    const v = await giudica({
      tipo: 'testo', testo: t.slice(da, da + max), classe: st.classe ?? null, motivoFonte: (st.fonte && st.fonte.motivo) || '',
      sito: sito || sitoDi(st.fonte), richiesta,
    }, { scrittori, segnale });
    if (v.passa !== true) return v;
    ultimo = v;
  }
  return ultimo;
}

module.exports = {
  giudica, sullAzione, sulTesto, ferma, elenco, tolte, voce, togli, svuota, sitoDi, attivo, pronto, usaDipendenze, caso, CAP, PAGINA_FERMATI,
};
