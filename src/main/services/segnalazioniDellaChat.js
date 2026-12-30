// Le segnalazioni che nascono da una risposta della chat: la proposta da confermare (#360) e l'invio anonimo (F4).
// Quando ce n'è una lo decide src/shared/autoFeedback.js; qui si compone e si manda.

const ContatoriServizio = require('./contatoriServizio');
const { cancelliAperti } = require('./broadcast');
const { winOf } = require('./handlersComuni');
const { getEffectiveSettings } = require('./impostazioniEffettive');

const isFeedbackAction = (a) => !!a && String(a.type || '').toUpperCase() === 'INVIA_FEEDBACK';

// Le azioni che contano come «ha fatto qualcosa». Prima di dire che una cosa non la sa fare il modello legge il manifesto o
// le impostazioni: se col suo segno dice che manca, quelle letture non sono la cosa chiesta.
function azioniFatte(rawActions, segnale) {
  const tutte = (Array.isArray(rawActions) ? rawActions : []).filter(Boolean);
  if (segnale !== 'chiesto') return tutte;
  return tutte.filter((a) => !globalThis.SN_ACTION_LEVELS.diSolaLettura(a) && String(a.type || '').toUpperCase() !== globalThis.SN_PERIMETRO.DICHIARA);
}

const vociLette = (rawActions) => (Array.isArray(rawActions) ? rawActions : [])
  .filter((a) => a && String(a.type || '').toUpperCase() === 'CAPACITA_DETTAGLIO')
  .flatMap((a) => (Array.isArray(a.ids) ? a.ids.map(String) : []));

// #360 — la risposta ammette una mancanza e Filo non l'ha già segnalata: la segnalazione arriva in chat già scritta, col
// tasto di conferma (livello 2: niente parte senza l'OK). Il prompt chiede al modello di farlo da sé, ma un invariante
// come questo non può dipendere dall'umore di un LLM.
// `segnale`: se l'utente aveva chiesto la cosa o ne ragionava, detto dal modello (SN_RIFIUTO_MODELLO.richiesta); senza
// il segno decidono le regole di autoFeedback.js.
async function maybeProposeFeedbackAction({ textReply, rawActions, userMessage, segnale = '', threadHistory, citaRisposta = true }) {
  try {
    const AF = globalThis.SN_AUTO_FEEDBACK;
    if (!AF || typeof AF.composeProposal !== 'function') return null;
    // Un turno in cui Filo AGISCE non è un turno in cui ammette una mancanza: la proposta va
    // solo sulle risposte a mani vuote, e non interrompe le sequenze automatiche.
    const fatte = azioniFatte(rawActions, segnale);
    if (fatte.length) return null;
    // Una proposta per conversazione: insistere trasformerebbe la chat in un modulo di reclami.
    const prior = Array.isArray(threadHistory) ? threadHistory : [];
    if (prior.some((m) => Array.isArray(m && m.actions) && m.actions.some(isFeedbackAction))) return null;
    // L'utente ha appena chiesto lui una segnalazione: la gestisce già il turno normale.
    if (/feedback|segnala/i.test(String(userMessage || ''))) return null;

    const Caps = globalThis.SN_CAPABILITIES;
    const analysis = AF.analyzeReply(textReply, fatte, userMessage, Caps ? Caps.all(cancelliAperti()) : [], { segnale, lette: vociLette(rawActions) });
    if (!analysis || !analysis.kind) return null;
    const identita = await require('./autonomiaFonti').identitaDellUtente();
    const proposta = AF.composeProposal(analysis, { userMessage, textReply: citaRisposta ? textReply : '', identita });
    // Il segno torna con la conferma: i contatori del servizio (#1472) la distinguono da una che il modello ha scritto.
    // `_unaVolta`: la funzione per nome si segnala una volta per versione (#2371), col conto dell'invio anonimo: proposta
    // (confermata o no) e invio sono la stessa segnalazione. Senza nome ogni richiesta è diversa.
    return proposta ? { ...proposta, _proposta: true, ...(analysis.capabilityId ? { _unaVolta: AF.chiaveInvio(analysis) } : {}) } : null;
  } catch (e) {
    console.warn('[#360] proposta di segnalazione non composta:', e?.message || e);
    return null;
  }
}

// F4 — invia un feedback autonomo in background se la risposta segnala un gap
// di capacità o una lamentela. Non blocca mai il flusso della chat.
// Privacy: invia solo una descrizione GENERICA (nessun URL, nessun testo utente).
// Parte quando si chiude il suo avviso: «Annulla» la ferma prima (autoFeedbackAttesa.js, #784.6).
//
// `proposed`: in questo turno Filo ha già messo in chat una segnalazione da
// confermare (#360). In quel caso NON mandiamo anche quella anonima: sarebbero
// due segnalazioni per lo stesso buco, e quella che l'utente autorizza è più
// utile (dice cosa aveva chiesto) di quella generica.
async function maybeAutoFeedback({ textReply, rawActions, userMessage, segnale = '', sender, proposed = false, chatId = '' }) {
  try {
    const AF = globalThis.SN_AUTO_FEEDBACK;
    const FB = globalThis.SN_FEEDBACK;
    if (!AF || !FB || typeof FB.submit !== 'function') return;
    const Caps = globalThis.SN_CAPABILITIES;
    const capabilities = Caps ? Caps.all(cancelliAperti()) : [];
    const analysis = AF.analyzeReply(textReply, azioniFatte(rawActions, segnale), userMessage, capabilities, { segnale, lette: vociLette(rawActions) });
    if (!analysis || !analysis.kind) return;
    // I contatori del servizio (#1472): il tipo, la capacità e come finisce, con l'incognito della chat da cui nasce.
    let incognito = null;
    try { incognito = require('../shim/storage').inIncognito(); } catch (_) { incognito = null; }
    const esito = (e) => ContatoriServizio.misura('f4', analysis.kind, analysis.capabilityId, e, { incognito });
    if (proposed || (Array.isArray(rawActions) && rawActions.some(isFeedbackAction))) { esito('sostituita'); return; }

    // Setting autoFeedback, default ON se non impostato dall'utente.
    const settings = await getEffectiveSettings().catch(() => ({}));
    const autoEnabled = (settings && settings.security && settings.security.autoFeedback) === undefined
      ? true
      : !!(settings && settings.security && settings.security.autoFeedback);
    if (!autoEnabled) { esito('spenta'); return; }

    const payload = AF.compose(analysis);
    if (!payload) return;

    let versione = '';
    try { versione = require('electron').app.getVersion(); } catch (_) {}
    // Una per voce e per versione (#2371): la stessa mancanza la seconda volta non aggiunge niente.
    if (!(await require('./autoFeedbackInviati').prenota(versione, AF.chiaveInvio(analysis)))) return;
    const userAgent = versione ? `Filo desktop ${versione} auto` : 'Filo desktop auto';

    // #953: dalla copia dell'owner parte con la sua prova, che dice da dove viene senza farla sua (non l'ha letta né
    // confermata: il nome resta `auto:`). Senza un accesso valido aspetta in coda il suo rientro, come quella della chat:
    // da anonima sembrerebbe di un estraneo, e buttata si perderebbe.
    const Mittente = require('./feedbackMittente');
    const voce = {
      text: payload.text,
      name: payload.name,
      clientId: payload.clientId,
      userAgent,
      capabilityGapId: payload.capabilityGapId || undefined,
    };
    // Partita davvero (non annullata dall'avviso), entra nel filo come quella chiesta alla chat (#1561).
    const nelFilo = (r) => {
      const ok = !!r && r.ok !== false && !r.error;
      const esito = ok ? { eseguita: true } : { eseguita: false, errore: (r && (r.error || r.errore)) || 'non partita' };
      try { require('./accaduti').azioneDalPunto('INVIA_FEEDBACK', { titolo: voce.name, testo: voce.text }, esito, { daSola: 'automazione', via: 'segnalazione', chat: chatId }); } catch (_) {}
      return r;
    };
    const spedisci = () => Promise.resolve(Mittente.dallOwner() ? Mittente.spedisciDallOwner(voce) : FB.submit(voce))
      .then(nelFilo, (e) => { nelFilo({ ok: false, error: e?.message || String(e) }); throw e; });
    const Attesa = require('./autoFeedbackAttesa');
    const win = winOf(sender);
    const biglietto = Attesa.trattieni(spedisci, win, { esito });
    // Filo segnala da sé (#1473): «Annulla» sull'avviso la disfa (handlers/filo.js).
    require('./contatoriHomePagina').misura('fatto', 'segnalazione_automatica', { incognito: !!(win && win._filoIncognito) });
    try {
      win.webContents.send('shell:toast', {
        text: 'L\'ho segnalato a chi sviluppa Filo',
        // La shell traduce `cancelAutoFeedback`: Annulla la ferma, la chiusura dell'avviso la fa partire.
        opts: { durationSec: 8, tipo: 'segnalazione_automatica', actions: [{ label: 'Annulla', verbo: 'cancel', cancelAutoFeedback: biglietto }] },
      });
    } catch (_) {
      // Nessun avviso a schermo: nessuno può dire no.
      Attesa.parti(biglietto);
    }
  } catch (e) {
    console.warn('[F4] maybeAutoFeedback errore:', e?.message || e);
  }
}

module.exports = { maybeProposeFeedbackAction, maybeAutoFeedback };
