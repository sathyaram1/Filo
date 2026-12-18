// Chat pura (#1381): magazzino delle conversazioni, chiamate ai modelli scelti e modelli che si possono scegliere.
// Cosa vede un modello e come cambia una conversazione lo decide SN_CHAT_PURA (src/shared/chatPura.js); qui l'I/O, in
// fila. Ogni chiamata passa da handleAIRequest: politica, esclusione degli host e Cronologia come nel resto di Filo.

'use strict';

const CHIAVE = () => globalThis.SN_CONST.STORAGE_KEYS.CHAT_PURA;
const L = () => globalThis.SN_CHAT_PURA;

let coda = Promise.resolve();
function inCoda(fn) {
  const r = coda.then(fn, fn);
  coda = r.then(() => {}, () => {});
  return r;
}

async function leggiTutte() {
  const r = await chrome.storage.local.get(CHIAVE());
  const m = r[CHIAVE()];
  return m && typeof m === 'object' && !Array.isArray(m) ? m : {};
}

// Legge, cambia e riscrive in fila: `fn(mappa)` torna { salva: true, ... } se ha cambiato la mappa.
function conMappa(fn) {
  return inCoda(async () => {
    const m = await leggiTutte();
    const r = await fn(m);
    if (r && r.salva) await chrome.storage.local.set({ [CHIAVE()]: m });
    return r;
  });
}

// Le risposte che un modello sta scrivendo adesso: chiave → AbortController. Solo in memoria: dopo un riavvio una
// risposta rimasta in attesa si legge come interrotta.
const inVolo = new Map();
const chiaveVolo = (id, turno, ref) => `${id}|${turno}|${ref}`;
const vivo = (id, turno, ref) => inVolo.has(chiaveVolo(id, turno, ref));

let annuncia = () => {};
function quandoCambia(fn) { annuncia = typeof fn === 'function' ? fn : () => {}; }
const cambiata = (id) => { try { annuncia(id); } catch (_) {} };

const nuovoId = (pre) => `${pre}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

async function elenco() {
  const m = await leggiTutte();
  return Object.values(m).map((c) => L().riepilogo(c)).filter(Boolean).sort((a, b) => b.aggiornata - a.aggiornata);
}

async function leggi(id) {
  const m = await leggiTutte();
  return m[id] ? L().perLettura(m[id], vivo) : null;
}

// Il riferimento di una conversazione, per trascinarla in un'altra chat col suo contenuto.
async function riferimento(id) {
  const m = await leggiTutte();
  return m[id] ? L().riferimentoDi(m[id]) : null;
}

async function crea({ modelli, memoria }) {
  const id = nuovoId('cp');
  const r = await conMappa((m) => {
    const conv = L().nuova({ id, modelli, ora: Date.now(), memoria: memoria === true });
    m[id] = conv;
    return { salva: true, conv };
  });
  cambiata(id);
  return r.conv;
}

// Un modello che entra nella conversazione passa dalle regole della lista: uno scritto a mano che non partirebbe non
// entra, col perché. Quelli che c'erano già restano, anche se intanto non partono più: li toglie l'utente.
async function modelliNuoviAmmessi(prima, modelli) {
  const gia = new Set((prima || []).map((m) => m.ref));
  for (const m of Array.isArray(modelli) ? modelli : []) {
    const ref = String((m && m.ref) || m || '').trim();
    if (!ref || gia.has(ref)) continue;
    const g = await giudicaModello(ref);
    if (!g.ok) return { ok: false, errore: 'modello_escluso', motivo: g.motivo };
  }
  return { ok: true };
}

async function modifica(id, op) {
  if (op && op.op === 'modelli') {
    const m = await leggiTutte();
    if (m[id]) {
      const v = await modelliNuoviAmmessi(m[id].modelli, op.modelli);
      if (!v.ok) return v;
    }
  }
  const r = await conMappa((m) => {
    if (!m[id]) return { ok: false, errore: 'non_trovata' };
    const esito = L().applica(m[id], op, Date.now());
    if (!esito.ok) return esito;
    m[id] = esito.conv;
    return { ok: true, salva: true };
  });
  if (r.ok) cambiata(id);
  return r.ok ? { ok: true, conversazione: await leggi(id) } : r;
}

// Per sempre solo una conversazione già eliminata: la prima eliminazione la tiene fra le eliminate, da ripristinare.
async function eliminaPerSempre(id) {
  const r = await conMappa((m) => {
    if (!m[id]) return { ok: false, errore: 'non_trovata' };
    if (!m[id].eliminata) return { ok: false, errore: 'non_eliminata' };
    ferma(id);
    delete m[id];
    return { ok: true, salva: true };
  });
  if (r.ok) cambiata(id);
  return r;
}

// Le risposte in volo di una conversazione, di un suo turno o di un solo modello a quel turno si fermano; quello già
// scritto resta, segnato fermato.
function ferma(id, turno, ref) {
  let n = 0;
  for (const [k, ac] of inVolo) {
    if (!k.startsWith(`${id}|`) || (turno && !k.startsWith(`${id}|${turno}|`))) continue;
    if (turno && ref && k !== chiaveVolo(id, turno, ref)) continue;
    try { ac.abort(); } catch (_) {}
    n += 1;
  }
  return n;
}

async function salvaRisposta(id, turno, ref, risposta, tentativo) {
  const r = await conMappa((m) => {
    if (!m[id]) return null;
    const esito = L().scriviRisposta(m[id], turno, ref, risposta, Date.now(), tentativo);
    if (!esito.ok) return null;
    m[id] = esito.conv;
    return { salva: true };
  });
  if (r && r.salva) cambiata(id);
}

// La memoria di Filo, solo per una conversazione a cui l'utente l'ha data: come messaggio di sistema, riletta a ogni
// domanda così vale quella di adesso.
async function memoriaPer(conv) {
  if (!conv || conv.memoria !== true) return [];
  return [{ role: 'system', content: globalThis.SN_CONST.memoriaImbustata(await svc.leggiMemoria()) }];
}
// Intera, come per «Valuta»: la Chat pura non ha lo strumento per leggere le memorie per argomento.
function leggiMemoria() { return require('./chiamateModello').memoriaPerModello({ intera: true }); }

// Una risposta di un modello: i pezzi vanno alla pagina che ha chiesto (`filo:answer`, reqId = chiave del volo), la
// risposta finita nel magazzino, anche se la pagina intanto è stata chiusa.
async function rispondi({ id, turno, ref, tentativo, wc, handleAIRequest }) {
  const k = chiaveVolo(id, turno, ref);
  if (inVolo.has(k)) return;
  const ac = new AbortController();
  inVolo.set(k, ac);
  const manda = (canale, dati) => {
    try { if (wc && !wc.isDestroyed?.()) wc.send(canale, { reqId: k, ...dati }); } catch (_) {}
  };
  let scritto = '';
  let ragionamento = '';
  let risposta;
  try {
    const m = await leggiTutte();
    const conversazione = L().messaggiPer(m[id], turno, ref);
    if (!m[id] || !conversazione.length) throw Object.assign(new Error('conversazione non trovata'), { code: 'NON_TROVATA' });
    const messages = [...(await memoriaPer(L().pulisci(m[id]))), ...conversazione];
    const r = await handleAIRequest({
      action: globalThis.SN_CONST.ACTIONS.CHAT_PURA,
      payload: { messages },
      origin: 'filo://chatpura',
      modelloScelto: ref,
      signal: ac.signal,
      conSeguito: true,
      onText: (d) => {
        if (d && d.reset) { scritto = ''; manda('filo:answer', { reset: true }); return; }
        if (d && d.delta) { scritto += d.delta; manda('filo:answer', { delta: d.delta }); }
      },
      onReasoning: (t) => { ragionamento += t; manda('filo:reasoning', { text: t }); },
    });
    const fine = globalThis.SN_CHAT_ERRORS.motivoFine(r.finishReason, r.usage);
    risposta = {
      stato: 'ok', testo: r.text || scritto, modello: r.model || '', servitoDa: r.servedBy || '',
      ...(globalThis.SN_CHAT_ERRORS.rispostaInterrotta(fine) ? { tagliata: true, errore: globalThis.SN_CHAT_ERRORS.rispostaInterrotta(fine) } : {}),
      ...(ragionamento ? { ragionamento } : {}),
    };
  } catch (e) {
    risposta = ac.signal.aborted
      ? { stato: 'fermata', testo: scritto, ...(ragionamento ? { ragionamento } : {}) }
      : {
        stato: 'errore', testo: scritto, codice: String((e && e.code) || ''),
        errore: e && e.code === 'MODELLO_SCONOSCIUTO'
          ? 'Questo modello non c\'è più fra quelli che puoi usare: toglilo e scegline un altro.'
          : globalThis.SN_CHAT_ERRORS.sentence(e),
      };
  } finally {
    inVolo.delete(k);
  }
  await salvaRisposta(id, turno, ref, risposta, tentativo);
}

async function chiedi({ id, domanda, wc, handleAIRequest }) {
  const turnoId = nuovoId('t');
  const r = await conMappa((m) => {
    if (!m[id]) return { ok: false, errore: 'non_trovata' };
    const esito = L().aggiungiTurno(m[id], { id: turnoId, domanda, ora: Date.now() });
    if (!esito.ok) return esito;
    m[id] = esito.conv;
    return { ok: true, salva: true, turno: esito.turno };
  });
  if (!r.ok) return r;
  // Il volo si segna prima di annunciare: chi rilegge subito vede la risposta in attesa, non interrotta.
  const voli = Object.entries(r.turno.risposte).map(([ref, x]) => rispondi({ id, turno: turnoId, ref, tentativo: x.tentativo, wc, handleAIRequest }));
  cambiata(id);
  Promise.all(voli).catch(() => {});
  return { ok: true, turno: turnoId, conversazione: await leggi(id) };
}

// Riprova, Rifai la risposta, o la domanda a un modello aggiunto dopo: un tentativo nuovo, che il precedente non perde.
async function riprova({ id, turno, ref, wc, handleAIRequest }) {
  if (vivo(id, turno, ref)) return { ok: true, conversazione: await leggi(id) };
  const r = await conMappa((m) => {
    if (!m[id]) return { ok: false, errore: 'non_trovata' };
    const esito = L().inAttesa(m[id], turno, ref, Date.now());
    if (!esito.ok) return esito;
    m[id] = esito.conv;
    return { ok: true, salva: true, tentativo: esito.tentativo };
  });
  if (!r.ok) return r;
  const volo = rispondi({ id, turno, ref, tentativo: r.tentativo, wc, handleAIRequest });
  cambiata(id);
  volo.catch(() => {});
  return { ok: true, tentativo: r.tentativo, conversazione: await leggi(id) };
}

// L'Annulla di un «Rifai la risposta»: il tentativo nuovo si ferma e se ne va, torna quello di prima.
async function annullaRifai({ id, turno, ref, tentativo }) {
  ferma(id, turno, ref);
  const r = await conMappa((m) => {
    if (!m[id]) return { ok: false, errore: 'non_trovata' };
    const esito = L().scartaTentativo(m[id], turno, ref, tentativo, Date.now());
    if (!esito.ok) return esito;
    m[id] = esito.conv;
    return { ok: true, salva: true };
  });
  if (!r.ok) return r;
  cambiata(id);
  return { ok: true, conversazione: await leggi(id) };
}

// ── I modelli che si possono scegliere ──────────────────────────────────────

// Il catalogo del router è lo stesso listino delle stime di costo, letto e tenuto da costoModelli.
function leggiCatalogo() { return require('./costoModelli').catalogoTesto(); }
async function catalogoInCache() {
  try { return await svc.leggiCatalogo(); } catch (_) { return []; }
}

// Le capacità e i prezzi si leggono come nel resto di Filo: le modalità di una voce come le legge l'editor delle
// catene (SN_CONST.entryModalities), il giudizio per la funzione di SN_MODEL_CAPS, il prezzo dal listino delle stime.
function capacita(provider, model, meta, action) {
  const Caps = globalThis.SN_MODEL_CAPS;
  return Caps ? Caps.modelMatchesAction(provider || 'openrouter', model, action, meta || undefined) : { ok: true };
}
function prezzoAlMilione(pricing) {
  const p = globalThis.SN_STIMA_COSTO.prezzoDaCatalogo(pricing);
  const m = (v) => (Number.isFinite(v) ? Math.round(v * 1e6 * 100) / 100 : null);
  return { ingresso: p ? m(p.prompt) : null, uscita: p ? m(p.completion) : null };
}

async function contestoScelta(action) {
  const { getEffectiveSettings } = require('./impostazioniEffettive');
  const Parte = require('./modelloParte');
  const eff = await getEffectiveSettings();
  return { action, eff, reg: eff.modelRegistry || {}, Parte, filoPays: await Parte.pagaFiloPer(eff), conChiave: Boolean(eff.apiKeys && eff.apiKeys.openrouter) };
}

const NON_CONOSCIUTO = 'Non è un modello che Filo conosce: scrivi il nome di uno della lista, o l\'indirizzo completo di un modello del catalogo, come «produttore/modello».';

// Una voce del registro che partirebbe adesso per la funzione.
async function giudicaRegistro(ref, voce, x) {
  const C = globalThis.SN_CONST;
  const nome = String(voce.label || ref);
  const caps = capacita(voce.provider, voce.model, C.entryModalities(voce, ref), x.action);
  if (!caps.ok) return { ok: false, motivo: `«${nome}» non va bene qui: ${caps.reason}.` };
  if (!C.buildModelAttempts([ref], x.reg, C.PROVIDER_ORDER, x.eff.apiKeys || {}).length) {
    return { ok: false, motivo: `«${nome}» adesso non parte: manca la chiave del suo fornitore, nella pagina Modelli.` };
  }
  const v = await x.Parte.verdetto({ provider: voce.provider, model: voce.model, weights: voce.weights }, { action: x.action, eff: x.eff, filoPays: x.filoPays, hostSempre: false });
  if (!v.ok) return { ok: false, motivo: x.Parte.frase(v, nome, x.action) };
  return { ok: true, voce: { ref, nome, modello: String(voce.model || ''), fornitore: String(voce.provider || '') } };
}

// Un modello del catalogo del router, con le stesse regole: `meta` è la sua voce del catalogo, se si è potuto leggere.
async function giudicaCatalogo(id, meta, x) {
  if (!L().eDelCatalogo(id)) return { ok: false, motivo: NON_CONOSCIUTO };
  if (!x.conChiave) return { ok: false, motivo: `«${id}» passa da OpenRouter, e qui non c'è una chiave OpenRouter: mettila nella pagina Uso di Filo.` };
  const caps = capacita('openrouter', id, meta, x.action);
  if (!caps.ok) return { ok: false, motivo: `«${id}» non va bene qui: ${caps.reason}.` };
  const v = await x.Parte.verdetto({ provider: 'openrouter', model: id }, { action: x.action, eff: x.eff, filoPays: x.filoPays, hostSempre: false });
  if (!v.ok) return { ok: false, motivo: x.Parte.frase(v, id, x.action) };
  const m = meta || {};
  return { ok: true, voce: { ref: id, nome: String(m.name || id), creato: Number(m.created) || 0, prezzo: prezzoAlMilione(m.pricing) } };
}

// Il giudizio su un modello scritto a mano: { ok, voce } o { ok:false, motivo } con la frase per l'utente.
async function giudicaModello(ref, { action = globalThis.SN_CONST.ACTIONS.CHAT_PURA } = {}) {
  const r = String(ref || '').trim();
  if (!r || r === L().NOME_DI_PASSAGGIO) return { ok: false, motivo: NON_CONOSCIUTO };
  const x = await contestoScelta(action);
  const voce = x.reg[r];
  if (voce && typeof voce === 'object') return giudicaRegistro(r, voce, x);
  const meta = (await catalogoInCache()).find((m) => m && m.id === r) || null;
  return giudicaCatalogo(r, meta, x);
}

function modelloDiPartenza(eff, action = globalThis.SN_CONST.ACTIONS.CHAT_PURA) {
  const C = globalThis.SN_CONST;
  const da = C.funzioneDelModello(eff, action);
  const refs = C.usableModelRefs(C.parseModelRefs((eff.models || {})[da] || ''), eff.modelRegistry || {});
  return refs[0] || '';
}

// Le voci del registro che partirebbero adesso, poi i modelli del catalogo che le stesse regole ammettono (coi crediti
// di Filo solo quelli della politica). Una voce che non può partire non compare. Scacchissimi chiede le sole voci del
// registro, giudicate per la sua funzione (`action`, `catalogo: false`).
async function modelliScegliibili({ action = globalThis.SN_CONST.ACTIONS.CHAT_PURA, catalogo = true } = {}) {
  const C = globalThis.SN_CONST;
  const x = await contestoScelta(action);
  const registro = [];
  for (const [ref, voce] of Object.entries(x.reg)) {
    if (!voce || typeof voce !== 'object' || ref === L().NOME_DI_PASSAGGIO) continue;
    const g = await giudicaRegistro(ref, voce, x);
    if (g.ok) registro.push(g.voce);
  }
  const dalCatalogo = [];
  if (x.conChiave && catalogo) {
    const nelRegistro = new Set(registro.map((m) => m.modello));
    for (const meta of await catalogoInCache()) {
      if (!meta || nelRegistro.has(meta.id)) continue;
      const g = await giudicaCatalogo(meta.id, meta, x);
      if (g.ok) dalCatalogo.push(g.voce);
    }
    dalCatalogo.sort((a, b) => b.creato - a.creato);
  }
  const partenza = modelloDiPartenza(x.eff, action);
  const nomePartenza = (registro.find((m) => m.ref === partenza) || {}).nome || partenza;
  const daChat = C.funzioneDelModello(x.eff, action) !== action;
  return { ok: true, registro, catalogo: dalCatalogo, partenza: partenza ? { ref: partenza, nome: nomePartenza, daChat } : null };
}

const svc = {
  elenco, leggi, riferimento, crea, modifica, eliminaPerSempre, ferma, chiedi, riprova, annullaRifai, modelliScegliibili,
  giudicaModello, ammessi: modelliNuoviAmmessi, modelloDiPartenza, leggiCatalogo, leggiMemoria, quandoCambia, capacita,
  prezzoAlMilione,
};
globalThis.SN_CHAT_PURA_SVC = svc;
module.exports = svc;
