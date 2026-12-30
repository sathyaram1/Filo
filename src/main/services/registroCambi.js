// Il registro dei cambi (#867): ogni scrittura dello stato (impostazioni, timer e sveglie, regole del
// proxy, disposizione delle icone, icone del desktop) diventa un evento del filo (src/main/services/ilFilo.js) nel momento in cui si salva,
// chiunque l'abbia chiesta. Chi chiede dichiara solo da dove viene (`con`). Frasi, esclusioni e annullo: src/shared/cambi.js.

const { AsyncLocalStorage } = require('node:async_hooks');
const { randomUUID } = require('node:crypto');
const Disco = require('../shim/storage');
require('../../shared/partenze.js');

const provenienze = new AsyncLocalStorage();
const K = () => globalThis.SN_CAMBI;
const CHIAVI = () => globalThis.SN_CONST.STORAGE_KEYS;
const Filo = () => require('./ilFilo');
const E = () => globalThis.SN_FILO_EVENTI;

// Quello che il registro deve far fare al resto dell'app per annullare: lo passa handlers.js.
const app = {
  applicaImpostazioni: null,
  aggiornaVivo: () => {},
  aggiornaRegoleProxy: () => {},
  zoomSu: null,
  // (cambia(disposizione) → disposizione, { mossa }) passando dalla porta unica delle icone (layoutIcone.js).
  disposizioneIcone: null,
  annuncia: () => {},
  // Un annullo riuscito, con l'id chiesto e quello dell'evento trovato: lo contano i contatori (#1461).
  annullato: () => {},
};
function collega(f) { Object.assign(app, f || {}); }

// `prov`: { via: 'chat'|'assistente'|'interfaccia'|'pagina'|'importazione'|'filo', dove?, annulla? }.
// `raccolti`, se c'è, riceve ogni evento nato dentro `fn`, anche nei contesti annidati.
function con(prov, fn) {
  const padre = provenienze.getStore() || null;
  return provenienze.run({ ...prov, padre }, fn);
}
function corrente() {
  return provenienze.getStore() || null;
}
// Un dettaglio per chi osserva la scrittura (l'icona spostata), con la provenienza di chi l'ha chiesta.
function conDettaglio(extra, fn) {
  const c = corrente();
  const eredita = {};
  if (c) for (const k of ['via', 'dove', 'annulla']) if (c[k] !== undefined) eredita[k] = c[k];
  return con({ ...eredita, ...extra }, fn);
}

function nuovoId() {
  return `c${randomUUID().replace(/-/g, '').slice(0, 10)}`;
}

// Una coda sola: l'ordine dei cambi è quello in cui si sono salvati. Il lato (disco o incognito) lo decide il filo.
let coda = Promise.resolve();
function inCoda(lavoro) {
  const p = coda.then(lavoro, lavoro);
  coda = p.then(() => {}, () => {});
  return p;
}
function attesa() {
  return coda;
}

async function leggiLista() {
  return Filo().cambi({ incognito: Disco.inIncognito() });
}

// Il ritocco della stessa cosa riscrive il cambio di prima con un evento in coda (`fonde`), e tornato al valore di
// partenza lo ritira: il filo non si riscrive, si piega.
function salva(evento, incognito) {
  return Filo().transazione(async (t) => {
    const ultimo = t.ultimoCambio();
    const opz = { dispositivo: t.dispositivo };
    let ev;
    if (K().fondibile(ultimo, evento)) {
      const fuso = K().fondi(ultimo, evento);
      ev = E().eventoCambio(fuso || { ...ultimo, cambi: [] }, { ...opz, fonde: true, ts: evento.ts });
    } else {
      ev = E().eventoCambio(evento, opz);
    }
    await t.scrivi([ev]);
  }, { incognito });
}

function raccogli(ctx, evento) {
  // `parti`: la stessa frase coi valori non di Filo nel loro riquadro, per la riga della chat (#2648.1).
  const voce = { id: evento.id, frase: K().frase(evento), tipo: evento.tipo, ...aPezzi(evento) };
  for (let c = ctx; c; c = c.padre) if (Array.isArray(c.raccolti)) c.raccolti.push(voce);
}

// `vuoto`: solo per l'annullo di uno stato che era già tornato com'era.
function registra({ tipo, cambi }, { incognito = Disco.inIncognito(), vuoto = false } = {}) {
  if (!Array.isArray(cambi) || (!cambi.length && !vuoto)) return null;
  const ctx = corrente();
  if (ctx && ctx.via === 'migrazione') return null; // ESCLUSIONI.migrazione
  const p = ctx || { via: 'filo' };
  const evento = {
    id: nuovoId(),
    ts: new Date().toISOString(),
    tipo,
    via: p.via || 'filo',
    ...(p.dove ? { dove: p.dove } : {}),
    ...(p.annulla ? { annulla: p.annulla } : {}),
    cambi,
  };
  raccogli(ctx, evento);
  inCoda(() => salva(evento, !!incognito))
    .then(() => app.annuncia([evento.id])).catch((e) => console.warn('[Filo cambi] evento non salvato:', e?.message || e));
  return evento;
}

// Gira dentro set(), prima che la scrittura avvenga: vede il valore vecchio e quello nuovo.
function osserva(changes, { incognito }) {
  const C = CHIAVI();
  const adesso = Date.now();
  const s = changes[C.SETTINGS];
  // Una scrittura che toglie le impostazioni intere è la cancellazione dei dati (ESCLUSIONI.azzeramento).
  if (s && s.newValue && typeof s.newValue === 'object') {
    const cambi = K().cambiImpostazioni(s.oldValue, s.newValue, globalThis.SN_STORAGE.normalizza);
    registra({ tipo: 'impostazioni', cambi: globalThis.SN_PARTENZE.segnaCambi(cambi, s.oldValue, s.newValue) }, { incognito });
  }
  const t = changes[C.FILO_TIMERS];
  if (t && Array.isArray(t.newValue)) registra({ tipo: 'timer', cambi: K().cambiTimer(t.oldValue, t.newValue, adesso) }, { incognito });
  const r = changes[C.FILO_PROXY_RULES];
  if (r && r.newValue && typeof r.newValue === 'object') registra({ tipo: 'proxy', cambi: K().cambiRegoleProxy(r.oldValue, r.newValue) }, { incognito });
  const i = changes[C.ICON_LAYOUT];
  if (i && i.newValue && typeof i.newValue === 'object') {
    registra({ tipo: 'icone', cambi: K().cambiIcone(i.oldValue, i.newValue, { mossa: corrente()?.mossa }) }, { incognito });
  }
}

let staccato = null;
function avvia() {
  const C = CHIAVI();
  if (!staccato) staccato = Disco.onScrittura(osserva, [C.SETTINGS, C.FILO_TIMERS, C.FILO_PROXY_RULES, C.ICON_LAYOUT]);
}

// Lo zoom non si osserva sullo storage: la memoria per sito (src/main/tabs/zoomPerSito.js) non sa prima e dopo di una
// raffica. Lo registra il punto in cui il main lo viene a sapere (src/main/tabs/).
function registraZoom({ host, prima, dopo }, { incognito } = {}) {
  const a = Math.round(Number(prima));
  const b = Math.round(Number(dopo));
  if (!host || !Number.isFinite(a) || !Number.isFinite(b) || a === b) return null;
  return registra({ tipo: 'zoom', cambi: [{ chiave: `zoom:${host}`, prima: a, dopo: b }] }, { incognito: incognito ?? Disco.inIncognito() });
}

// L'annullo di uno stato che era già tornato com'era non ha valori suoi: annullarlo (rifare) vuol
// dire rimettere i valori «dopo» del cambio che annullava.
function daRimettere(e, lista) {
  if (!e || !e.annulla || (Array.isArray(e.cambi) && e.cambi.length)) return e;
  const originale = lista.find((x) => x.id === e.annulla);
  if (!originale) return e;
  const rovescio = (c) => ({ ...c, prima: c.dopo, dopo: c.prima, vuotoPrima: c.vuotoDopo, vuotoDopo: c.vuotoPrima, seguivaPrima: c.seguivaDopo, seguivaDopo: c.seguivaPrima, ...('testoDopo' in c ? { testoPrima: c.testoDopo, testoDopo: c.testoPrima } : {}) });
  return { ...e, tipo: originale.tipo, cambi: originale.cambi.map(rovescio) };
}

const minuscola = (t) => t.charAt(0).toLowerCase() + t.slice(1);
const ritorno = (e) => (K().annullabile(e) ? { annullabile: true } : { annullabile: false, perche: K().percheNonSiAnnulla(e) });

// `parti` e `frasiParti`: `frase` e le `frasi` unite da «; », coi valori non di Filo nel riquadro (#2657).
function vista(e, lista) {
  const chiusi = K().annullati(lista);
  const tutte = K().fraseAPezzi(e, Infinity);
  return {
    id: e.id,
    ts: e.agg || e.ts,
    tipo: e.tipo,
    frasi: K().frasi(e),
    ...(tutte ? { frasiParti: tutte } : {}),
    frase: K().frase(e),
    ...aPezzi(e),
    provenienza: K().provenienza(e),
    annulla: e.annulla || null,
    annullatoDa: chiusi.get(e.id) || null,
    ...ritorno(daRimettere(e, lista)),
  };
}

// Letti nel contesto di chi chiede: una pagina incognito vede i suoi, mai quelli del disco.
async function leggi(ids) {
  await attesa();
  const lista = await leggiLista();
  const voluti = new Set((Array.isArray(ids) ? ids : []).map(String));
  return lista.filter((e) => voluti.has(e.id)).map((e) => vista(e, lista));
}

// Tutti, con lo stato di adesso, per la home (#869): vista() rilegge gli annulli una volta per tutti.
// `ts` è il primo ritocco, `agg` l'ultimo: la riga resta dov'è nata e si riscrive.
async function tutti() {
  await attesa();
  const lista = await leggiLista();
  const chiusi = K().annullati(lista);
  return lista.map((e) => ({
    id: e.id, ts: e.ts, ...(e.agg && e.agg !== e.ts ? { agg: e.agg } : {}), tipo: e.tipo, via: e.via || 'filo', frase: K().frase(e), ...aPezzi(e), provenienza: K().provenienza(e),
    annulla: e.annulla || null, annullatoDa: chiusi.get(e.id) || null, ...ritorno(daRimettere(e, lista)),
  }));
}

// I cambi così come il filo li ha piegati, nel contesto di chi chiede (prove, migrazioni).
async function lista() {
  await attesa();
  return leggiLista();
}

async function ultimi({ max = 40 } = {}) {
  await attesa();
  const lista = await leggiLista();
  return { eventi: lista, ...K().righePerModello(lista, { max }) };
}

async function livelloDi(id) {
  await attesa();
  const lista = await leggiLista();
  const e = daRimettere(bersaglio(lista, id), lista);
  const chiavi = ((e && e.cambi) || []).map((c) => String((c && c.chiave) || ''));
  return e ? { livello: K().livello(e), frase: K().frase(e), ...aPezzi(e), id: e.id, chiavi, ...(await annulloAllenta(e)) } : null;
}
function aPezzi(e) {
  const parti = K().fraseAPezzi(e);
  return parti ? { parti } : {};
}
// Il verso del freno lo giudica la regola delle preferenze sul pezzo che l'annullo scriverebbe adesso (#1840): rimettere
// com'era una protezione la stringe. Senza saperlo giudicare, vale come abbassata. `dove`: la pagina per farlo a mano.
const DOVE_IGNOTO = 'Si rimette a mano nelle impostazioni di Filo, dove sta la voce.';
async function annulloAllenta(e) {
  try {
    if (e.tipo === 'gestione') return require('./gestioneDaChat').annulloAllenta(e);
    const P = globalThis.SN_PREF;
    if (!P || typeof P.doveSeAllenta !== 'function') return { allenta: true, dove: DOVE_IGNOTO };
    const correnti = await globalThis.SN_STORAGE.getSettings();
    const dove = P.doveSeAllenta(K().annulloImpostazioni(e, correnti, globalThis.SN_STORAGE.REPLACE_KEYS), correnti);
    return { allenta: !!dove, dove };
  } catch (_) { return { allenta: true, dove: DOVE_IGNOTO }; }
}

// Senza id: l'ultimo cambio ancora in piedi che non sia a sua volta un annullo.
function bersaglio(lista, id) {
  if (id) return lista.find((e) => e.id === id) || null;
  const chiusi = K().annullati(lista);
  for (let i = lista.length - 1; i >= 0; i--) {
    const e = lista[i];
    if (!e.annulla && !chiusi.has(e.id) && K().annullabile(e)) return e;
  }
  return null;
}

// Uno alla volta: due annulli dello stesso cambio arrivati insieme (il clic sul segno e la chat) devono
// vedere l'uno l'evento dell'altro, se no tutti e due lo annullano e il segno smette di dire il vero.
let codaAnnulli = Promise.resolve();
function annulla(id, prov = {}) {
  const p = codaAnnulli.then(() => annullaOra(id, prov));
  codaAnnulli = p.then(() => {}, () => {});
  return p;
}

// Rimette com'era lo stato toccato dall'evento. L'annullo è a sua volta un evento: lo scrive il
// salvataggio, come ogni altro, col segno di chi annulla.
async function annullaOra(id, prov = {}) {
  await attesa();
  const lista = await leggiLista();
  const trovato = bersaglio(lista, id ? String(id) : null);
  if (!trovato) return { ok: false, motivo: id ? 'cambio non trovato' : 'nessun cambio da annullare' };
  if (K().annullati(lista).has(trovato.id)) return { ok: false, motivo: 'già annullato', id: trovato.id };
  const e = daRimettere(trovato, lista);
  if (!K().annullabile(e)) return { ok: false, motivo: minuscola(K().percheNonSiAnnulla(e)), id: e.id };
  // Rimettere com'era un cambio che stringeva quanto esce verso i modelli lo riallarga: vuole «conferma» (#1589). Lo
  // stesso per un controllo di Gestione (#2249): il tasto accanto al messaggio non è una strada più corta della chat. La
  // chat ci arriva dopo il suo riquadro con la parola scritta, le pagine la chiedono e ritornano con `confermato`.
  if (e.tipo === 'impostazioni' && prov.confermato !== true) {
    const LP = globalThis.SN_LIVELLI_PRIVACY;
    const correnti = await globalThis.SN_STORAGE.getSettings();
    const parziale = K().annulloImpostazioni(e, correnti, globalThis.SN_STORAGE.REPLACE_KEYS);
    const sec = (s) => (s && s.security && typeof s.security === 'object' ? s.security : {});
    const dopo = {
      security: {
        privacy: { ...(sec(correnti).privacy || {}), ...(sec(parziale).privacy || {}) },
        pagineDelicate: { ...(sec(correnti).pagineDelicate || {}), ...(sec(parziale).pagineDelicate || {}) },
      },
    };
    if (LP && parziale && parziale.security && LP.alzaTutto(correnti, dopo)) {
      return { ok: false, motivo: 'conferma', id: e.id, conferma: LP.confermaAnnullo(K().frase(e)) };
    }
  }
  if (e.tipo === 'gestione' && prov.confermato !== true && require('./gestioneDaChat').annulloAllenta(e).allenta) {
    return { ok: false, motivo: 'conferma', id: e.id, conferma: globalThis.SN_IMPOSTAZIONI_GESTIONE.confermaAnnullo(K().frase(e)) };
  }
  const raccolti = [];
  let saltati = [];
  let riuscito = true;
  let motivo = 'la pagina di quel sito non è aperta';
  let perche = 'perché nel frattempo sarebbero già scaduti';
  await con({ via: prov.via || 'interfaccia', ...(prov.dove ? { dove: prov.dove } : {}), annulla: e.id, raccolti }, async () => {
    if (e.tipo === 'impostazioni') {
      const correnti = await globalThis.SN_STORAGE.getSettings();
      const parziale = K().annulloImpostazioni(e, correnti, globalThis.SN_STORAGE.REPLACE_KEYS);
      const scelte = globalThis.SN_PARTENZE.scelteDellAnnullo(e.cambi, parziale);
      if (app.applicaImpostazioni) await app.applicaImpostazioni(parziale, scelte);
      else await globalThis.SN_STORAGE.updateSettings(parziale, scelte);
    } else if (e.tipo === 'timer') {
      const FM = globalThis.SN_FILO_MEMORY;
      const r = K().annulloTimer(e, await FM.listTimers());
      saltati = r.saltati;
      await globalThis.chrome.storage.local.set({ [CHIAVI().FILO_TIMERS]: r.lista });
      app.aggiornaVivo();
    } else if (e.tipo === 'proxy') {
      const FM = globalThis.SN_FILO_MEMORY;
      const regole = K().annulloRegoleProxy(e, await FM.listProxyRules());
      await globalThis.chrome.storage.local.set({ [CHIAVI().FILO_PROXY_RULES]: regole });
      app.aggiornaRegoleProxy();
    } else if (e.tipo === 'icone') {
      const rimetti = (attuale) => K().annulloIcone(e, attuale);
      if (app.disposizioneIcone) await app.disposizioneIcone(rimetti, { mossa: e.cambi.length === 1 ? K().iconaDi(e.cambi[0]) : null });
      else {
        const C = CHIAVI();
        const letta = await globalThis.chrome.storage.local.get(C.ICON_LAYOUT);
        await globalThis.chrome.storage.local.set({ [C.ICON_LAYOUT]: rimetti(letta && letta[C.ICON_LAYOUT]) });
      }
    } else if (e.tipo === 'zoom') {
      const c = e.cambi[0];
      riuscito = !!(app.zoomSu && await app.zoomSu(String(c.chiave).slice(5), c.prima));
    } else if (e.tipo === 'desktop') {
      const r = await require('./iconeDesktop').rimetti(e.cambi[0].prima);
      riuscito = !!(r && r.ok);
      if (!riuscito) motivo = [r && r.frase, r && r.dove].filter(Boolean).join(' ') || 'le icone del desktop non si sono spostate';
      else if (r.sparite) {
        saltati = [r.sparite === 1 ? 'un\'icona' : `${r.sparite} icone`];
        perche = 'perché non sono più sul desktop';
      }
    } else if (e.tipo === 'gestione') {
      const r = await require('./gestioneDaChat').rimetti(e);
      riuscito = r.ok;
      if (!r.ok) motivo = r.motivo;
    }
    // Lo stato era già quello di prima (rimesso a mano nel frattempo): l'annullo resta come evento.
    if (riuscito && !raccolti.length) registra({ tipo: e.tipo, cambi: [] }, { vuoto: true });
  });
  if (!riuscito) return { ok: false, motivo, id: e.id };
  try { app.annullato([...new Set([String(id || ''), String(trovato.id), String(e.id)])].filter(Boolean), trovato); } catch (_) {}
  return { ok: true, id: e.id, frase: K().frase(e), ...aPezzi(e), eventi: raccolti, saltati, ...(saltati.length ? { saltatiPerche: perche } : {}) };
}

module.exports = { avvia, con, conDettaglio, corrente, registra, registraZoom, leggi, tutti, lista, ultimi, livelloDi, annulla, collega, attesa };
globalThis.SN_REGISTRO_CAMBI = module.exports;
