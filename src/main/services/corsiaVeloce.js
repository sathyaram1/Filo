// La corsia veloce della chat (#1376): il classificatore legge il messaggio in parallelo al turno, e solo con confidenza
// alta Filo esegue il comando senza aspettare il modello, o fa rispondere il modello senza ragionamento. Mai l'unica
// strada: spenta, incerta, caduta o lenta, il turno è quello di sempre. Catalogo: src/shared/corsiaVeloce.js.

'use strict';

const ACTION = () => globalThis.SN_CONST.ACTIONS.FILO_CHAT_CORSIA;
const NIENTE = Object.freeze({ intenzione: 'nessuna', chiamata: null, soloTesto: false });

// Le dipendenze si iniettano per le prove (tests/unit/corsiaVeloce.test.mjs); nell'app le danno quelle di sempre.
function crea({ gate, impostazioni, modelloPer, catena, storia = null, ora = Date.now, sogliaOwner = () => null } = {}) {
  // Il turno non aspetta mai la corsia per sapere se c'è: torna una promessa che non fallisce, null se non parte.
  function avvia(messaggio, { signal } = {}) {
    return classifica(messaggio, { signal }).catch(() => null);
  }

  // Su una bozza: la voce per la Cronologia AI aspetta `scrivi()`, perché una bozza mai inviata non si archivia.
  function prepara(messaggio, { signal } = {}) {
    let voce = null;
    let inviata = false;
    const esito = classifica(messaggio, { signal, archivia: (v) => { if (inviata) scriviVoce(v); else voce = v; } }).catch(() => null);
    return { esito, scrivi() { inviata = true; if (voce) scriviVoce(voce); voce = null; } };
  }

  // Slot vuoto = corsia spenta. «Solo pesi aperti» toglie il classificatore dalla catena: la catena non si costruisce
  // e nessuna chiamata parte.
  function tentativi(s) {
    const ref = modelloPer(s, ACTION());
    if (!globalThis.SN_CONST.parseModelRefs(ref).length) return [];
    try { return catena(s, ref, ACTION()) || []; } catch (_) { return []; }
  }
  const accesa = (s) => tentativi(s).length > 0;

  function scriviVoce(voce) {
    if (storia) Promise.resolve(storia.append(voce)).catch(() => {});
  }

  async function classifica(messaggio, { signal, archivia = scriviVoce } = {}) {
    const C = globalThis.SN_CORSIA_VELOCE;
    const D = globalThis.SN_DOMANDE_TURNO;
    const req = C && D && D.richiesta(messaggio);
    if (!req) return null;
    const s = await impostazioni();
    const action = ACTION();
    const attempts = tentativi(s);
    if (!attempts.length) return null;
    const t0 = ora();
    let answers = null;
    let r = null;
    let errore = null;
    try {
      r = await gate.decideAll({
        action, settings: s, attempts, parallel: 1, signal,
        requests: [{ state: req.state, questions: req.questions }],
        onAnswer: (_i, a) => { answers = a; },
      });
    } catch (e) { errore = e; }
    const modello = (r && r.model) || attempts[0].model;
    // Letta a ogni turno: una soglia cambiata in Preferenze o in Modelli predefiniti vale dal turno dopo (#3178).
    let owner = null;
    try { owner = sogliaOwner(); } catch (_) {}
    const soglia = C.sogliaPer({ utente: s.corsiaVeloce && s.corsiaVeloce.soglia, owner, modello });
    const letto = D.leggi(answers, { ricordi: s.ricordi && s.ricordi.soglia });
    const esito = answers ? { ...C.leggi(req, answers, { soglia }), ...letto, soglia, modello, provider: (r && r.provider) || attempts[0].provider } : null;
    // La Cronologia AI la mostra accanto al turno della chat, coi suoi tempi: è lì che si misura il guadagno.
    archivia({
      action, provider: (r && r.provider) || attempts[0].provider, model: (r && r.model) || attempts[0].model,
      servedBy: r && r.servedBy, policyViolation: !!(r && r.violation),
      input: { messaggio: req.state.messaggio }, origin: 'filo:chat', costEur: (r && r.costEur) || 0,
      output: esito ? `${esito.intenzione}${esito.chiamata || esito.soloTesto ? ' (agisce)' : ''}` : `[${(errore && errore.message) || 'nessuna risposta'}]`,
      timing: { totalMs: ora() - t0 },
    });
    return esito;
  }

  return { avvia, prepara, accesa, classifica, gareggia };
}

// Al classificatore vanno solo le parole scritte dall'utente, da sole: un testo da fuori (incollato, un'immagine, un
// suggerimento del modello), una citazione, una scheda lasciata nel campo o l'intervista di benvenuto cambiano cosa vuol
// dire il messaggio, e la privacy promette che non riceve altro. Prove: tests/unit/corsiaVeloce.test.mjs.
function parte({ turnoDellUtente, messaggioDaFuori, accoglienza, gettoni, citazione } = {}) {
  return turnoDellUtente === true && messaggioDaFuori === false && accoglienza === false
    && Array.isArray(gettoni) && gettoni.length === 0 && !!citazione && !citazione.ref;
}

// Il valore di una promessa già risolta, senza aspettarla; NON_ANCORA se è ancora in volo.
const NON_ANCORA = Symbol('non ancora');
const giaPronta = (p) => Promise.race([p, Promise.resolve(NON_ANCORA)]);

// Il giro della chat al posto del modello: la chiamata dell'azione, come se l'avesse scritta lui. L'esito passa poi dal
// giro di sempre: se l'azione parla da sé il turno chiude (#1130), altrimenti il modello riparte e decide lui.
function giroDellaCorsia(esito, onToolCall) {
  try { if (onToolCall) onToolCall({ id: esito.chiamata.id, name: esito.chiamata.name }); } catch (_) {}
  return {
    text: '', toolCalls: [esito.chiamata], reasoningDetails: [], finishReason: 'stop', costEur: 0,
    model: esito.modello, provider: esito.provider, corsia: esito.intenzione,
  };
}

// Il primo giro della chat con la corsia accanto. `giro(opzioni)` chiama il modello (signal, callback, senzaRagionamento).
// La corsia prende il giro solo finché il modello non ha mostrato niente: né testo né azioni.
async function gareggia(attesa, giro, { onReasoning = null, onText = null, onToolCall = null, signal = null } = {}) {
  const pronta = attesa ? await giaPronta(attesa) : null;
  if (pronta !== NON_ANCORA) {
    if (pronta && pronta.chiamata) return giroDellaCorsia(pronta, onToolCall);
    return giro(pronta && pronta.soloTesto ? { senzaRagionamento: true } : {});
  }
  const ctrl = new AbortController();
  const segui = () => ctrl.abort();
  if (signal) {
    if (signal.aborted) ctrl.abort();
    else signal.addEventListener('abort', segui, { once: true });
  }
  let mostrato = false;
  let presa = false;
  const conGuardia = (fn, vede) => (fn ? (x) => {
    if (presa) return;
    if (vede(x)) mostrato = true;
    fn(x);
  } : null);
  const modello = giro({
    signal: ctrl.signal,
    // Il ragionamento non conta come mostrato: è il tempo che la corsia fa risparmiare.
    onReasoning: conGuardia(onReasoning, () => false),
    onText: conGuardia(onText, (p) => !!(p && typeof p.delta === 'string' && p.delta)),
    onToolCall: conGuardia(onToolCall, () => true),
  });
  try {
    const primo = await Promise.race([
      modello.then((r) => ({ r }), (e) => ({ e })),
      attesa.then((esito) => ({ esito })),
    ]);
    if ('r' in primo) return primo.r;
    if ('e' in primo) throw primo.e;
    const esito = primo.esito;
    const agisce = esito && (esito.chiamata || esito.soloTesto);
    if (!agisce || mostrato) return await modello;
    presa = true;
    ctrl.abort();
    modello.catch(() => {});
    if (esito.chiamata) return giroDellaCorsia(esito, onToolCall);
    try { if (onText) onText({ reset: true }); } catch (_) {}
    return await giro({ senzaRagionamento: true });
  } finally {
    if (signal) signal.removeEventListener('abort', segui);
  }
}

// L'istanza dell'app, con le dipendenze vere: si crea al primo uso, dopo il caricamento dei moduli condivisi.
let istanza = null;
function app() {
  if (istanza) return istanza;
  const Eff = require('./impostazioniEffettive');
  istanza = crea({
    gate: Eff.Gate, impostazioni: Eff.getEffectiveSettings, modelloPer: Eff.modelForAction, catena: Eff.buildAttemptChain,
    storia: globalThis.SN_HISTORY || null,
    sogliaOwner: () => (require('./defaultsStore').get().corsiaVeloce || {}).soglia,
  });
  return istanza;
}

// Il classificatore che riceve i messaggi con le impostazioni di adesso, come lo nomina la pagina sulla privacy (#3273).
async function nomeInUso() {
  const K = globalThis.SN_CONST;
  const C = globalThis.SN_CORSIA_VELOCE;
  try {
    const Eff = require('./impostazioniEffettive');
    const s = await Eff.getEffectiveSettings();
    const reg = s.modelRegistry || {};
    const refs = K.usableModelRefs(K.parseModelRefs(Eff.modelForAction(s, ACTION())), reg);
    return C.nomeNelDocumento(refs.map((r) => (reg[r] && (reg[r].model || reg[r].openrouter)) || r));
  } catch (_) { return C.NEL_DOCUMENTO; }
}

module.exports = {
  crea, gareggia, parte, giaPronta, NON_ANCORA, nomeInUso,
  avvia: (messaggio, opts) => app().avvia(messaggio, opts),
  prepara: (messaggio, opts) => app().prepara(messaggio, opts),
  accesa: (settings) => app().accesa(settings),
};
