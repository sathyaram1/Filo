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

async function crea({ modelli }) {
  const id = nuovoId('cp');
  const r = await conMappa((m) => {
    const conv = L().nuova({ id, modelli, ora: Date.now() });
    m[id] = conv;
    return { salva: true, conv };
  });
  cambiata(id);
  return r.conv;
}

async function modifica(id, op) {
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

// Le risposte in volo di una conversazione (o di un turno) si fermano; quello già scritto resta, segnato fermato.
function ferma(id, turno) {
  let n = 0;
  for (const [k, ac] of inVolo) {
    if (!k.startsWith(`${id}|`) || (turno && !k.startsWith(`${id}|${turno}|`))) continue;
    try { ac.abort(); } catch (_) {}
    n += 1;
  }
  return n;
}

async function salvaRisposta(id, turno, ref, risposta) {
  await conMappa((m) => {
    if (!m[id]) return null;
    const esito = L().scriviRisposta(m[id], turno, ref, risposta, Date.now());
    if (!esito.ok) return null;
    m[id] = esito.conv;
    return { salva: true };
  });
  cambiata(id);
}

// Una risposta di un modello: i pezzi vanno alla pagina che ha chiesto (`filo:answer`, reqId = chiave del volo), la
// risposta finita nel magazzino, anche se la pagina intanto è stata chiusa.
async function rispondi({ id, turno, ref, wc, handleAIRequest }) {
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
    const messages = m[id] ? L().messaggiPer(m[id], turno, ref) : [];
    if (!messages.length) throw Object.assign(new Error('conversazione non trovata'), { code: 'NON_TROVATA' });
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
  await salvaRisposta(id, turno, ref, risposta);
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
  const voli = Object.keys(r.turno.risposte).map((ref) => rispondi({ id, turno: turnoId, ref, wc, handleAIRequest }));
  cambiata(id);
  Promise.all(voli).catch(() => {});
  return { ok: true, turno: turnoId, conversazione: await leggi(id) };
}

async function riprova({ id, turno, ref, wc, handleAIRequest }) {
  if (vivo(id, turno, ref)) return { ok: true, conversazione: await leggi(id) };
  const r = await conMappa((m) => {
    if (!m[id]) return { ok: false, errore: 'non_trovata' };
    const esito = L().inAttesa(m[id], turno, ref, Date.now());
    if (!esito.ok) return esito;
    m[id] = esito.conv;
    return { ok: true, salva: true };
  });
  if (!r.ok) return r;
  const volo = rispondi({ id, turno, ref, wc, handleAIRequest });
  cambiata(id);
  volo.catch(() => {});
  return { ok: true, conversazione: await leggi(id) };
}

// ── I modelli che si possono scegliere ──────────────────────────────────────

// Il catalogo del router è pubblico: si legge senza chiave, una volta l'ora. Solo i modelli che scrivono testo.
const CATALOGO_TTL_MS = 60 * 60 * 1000;
let catalogo = null;
let catalogoAt = 0;
async function leggiCatalogo() {
  const res = await fetch('https://openrouter.ai/api/v1/models', { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  return (Array.isArray(data && data.data) ? data.data : []).filter((m) => m && typeof m.id === 'string');
}
async function catalogoInCache() {
  if (catalogo && Date.now() - catalogoAt < CATALOGO_TTL_MS) return catalogo;
  try {
    catalogo = await svc.leggiCatalogo();
    catalogoAt = Date.now();
  } catch (e) {
    console.warn('[Filo chat pura] catalogo dei modelli non letto:', (e && e.message) || e);
  }
  return catalogo || [];
}

// Un modello con cui si conversa: legge e scrive testo, e non è fatto per disegnare, parlare o trascrivere.
function perConversare(provider, model, meta) {
  const Caps = globalThis.SN_MODEL_CAPS;
  if (!Caps) return true;
  const c = Caps.capabilitiesFor(provider || 'openrouter', model, meta);
  return c.inputs.includes('text') && c.outputs.includes('text') && c.outputs.every((o) => o === 'text');
}
const modalitaDellaVoce = (v) => (v.inputs || v.outputs ? { input_modalities: v.inputs, output_modalities: v.outputs } : undefined);
// Dollari per milione di token, dal prezzo per token del catalogo; null se non si sa.
const perMilione = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 1e6 * 100) / 100 : null;
};

// Il modello di una conversazione nuova: quello della funzione, o quello della chat se la funzione è vuota.
function modelloDiPartenza(eff) {
  const C = globalThis.SN_CONST;
  const A = C.ACTIONS;
  const da = C.canServeAction(eff, A.CHAT_PURA) ? A.CHAT_PURA : A.FILO_CHAT;
  const refs = C.usableModelRefs(C.parseModelRefs((eff.models || {})[da] || ''), eff.modelRegistry || {});
  return refs[0] || '';
}

// Le voci del registro che partirebbero adesso, poi i modelli del catalogo che le stesse regole ammettono (coi crediti
// di Filo solo quelli della politica). Una voce che non può partire non compare.
async function modelliScegliibili() {
  const C = globalThis.SN_CONST;
  const { getEffectiveSettings } = require('./impostazioniEffettive');
  const Parte = require('./modelloParte');
  const eff = await getEffectiveSettings();
  const reg = eff.modelRegistry || {};
  const filoPays = await Parte.pagaFiloPer(eff);
  const action = C.ACTIONS.CHAT_PURA;
  const registro = [];
  for (const [ref, voce] of Object.entries(reg)) {
    if (!voce || typeof voce !== 'object' || ref === L().NOME_DI_PASSAGGIO) continue;
    if (!perConversare(voce.provider, voce.model, modalitaDellaVoce(voce))) continue;
    if (!C.buildModelAttempts([ref], reg, C.PROVIDER_ORDER, eff.apiKeys || {}).length) continue;
    const v = await Parte.verdetto({ provider: voce.provider, model: voce.model, weights: voce.weights }, { action, eff, filoPays, hostSempre: false });
    if (!v.ok) continue;
    registro.push({ ref, nome: String(voce.label || ref), modello: String(voce.model || '') });
  }
  const conChiave = Boolean(eff.apiKeys && eff.apiKeys.openrouter);
  const dalCatalogo = [];
  if (conChiave) {
    const nelRegistro = new Set(registro.map((m) => m.modello));
    const tutti = (await catalogoInCache()).filter((m) => perConversare('openrouter', m.id, m));
    for (const meta of tutti) {
      if (!L().eDelCatalogo(meta.id) || nelRegistro.has(meta.id)) continue;
      const v = await Parte.verdetto({ provider: 'openrouter', model: meta.id }, { action, eff, filoPays, hostSempre: false });
      if (!v.ok) continue;
      const p = meta.pricing || {};
      dalCatalogo.push({
        ref: meta.id, nome: String(meta.name || meta.id), creato: Number(meta.created) || 0,
        prezzo: { ingresso: perMilione(p.prompt), uscita: perMilione(p.completion) },
      });
    }
    dalCatalogo.sort((a, b) => b.creato - a.creato);
  }
  const partenza = modelloDiPartenza(eff);
  const nomePartenza = (registro.find((m) => m.ref === partenza) || {}).nome || partenza;
  return { ok: true, registro, catalogo: dalCatalogo, partenza: partenza ? { ref: partenza, nome: nomePartenza } : null };
}

const svc = {
  elenco, leggi, crea, modifica, eliminaPerSempre, ferma, chiedi, riprova, modelliScegliibili, modelloDiPartenza,
  leggiCatalogo, quandoCambia,
  // Per le prove: il catalogo si rilegge alla prossima richiesta.
  dimenticaCatalogo() { catalogo = null; catalogoAt = 0; },
};
globalThis.SN_CHAT_PURA_SVC = svc;
module.exports = svc;
