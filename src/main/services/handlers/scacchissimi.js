// Scacchissimi (#1378): le chiamate del gioco ai modelli verso il cancello, con politica e crediti di Filo, e la partita
// da riprendere per la home. Solo dalla pagina del gioco: un sito o un'altra pagina non spende a nome di chi gioca.
// Regole: SN_SCACCHISSIMI.

const { daFilo, soloFilo } = require('./origine');

// Senza crediti né chiave, o oltre il limite di spesa: ritentare alla mossa dopo non serve, la modalità si spegne.
const CODICI_CHE_SPENGONO = new Set(['NO_API_KEY', 'LIMIT_REACHED', 'NO_MODEL_FOR_ACTION', 'NO_OPEN_WEIGHTS_MODEL']);

function spegne(e) {
  if (!e) return false;
  if (CODICI_CHE_SPENGONO.has(String(e.code || ''))) return true;
  return Boolean(globalThis.SN_WALLET && globalThis.SN_WALLET.isOutOfCredits(e));
}

module.exports = function register(on, ctx) {
  const { MSG, handleAIRequest, getEffectiveSettings } = ctx;
  const S = () => globalThis.SN_SCACCHISSIMI;
  const A = () => globalThis.SN_CONST.ACTIONS;
  const soloDalGioco = (handler) => async (msg, sender, origin) => {
    if (!daFilo(origin, sender) || !S().dalGioco(origin)) return { ok: false, codice: 'forbidden', errore: 'forbidden' };
    return handler(msg, sender, origin);
  };

  // I modelli che il gioco può sfidare adesso: quelli del registro di Filo che partirebbero, con le regole della Chat
  // pura giudicate per questa funzione. Nessuno: perché ('chiave' senza crediti né chiave, 'modelli' se no).
  on(MSG.SCACCHISSIMI_STATO, soloDalGioco(async () => {
    const m = await require('../chatPura').modelliScegliibili({ action: A().SCACCHISSIMI, catalogo: false });
    const settings = await getEffectiveSettings();
    const conChiave = globalThis.SN_CONST.modelProvidersWithKey(settings.apiKeys).length > 0;
    const modelli = (m && m.registro) || [];
    return { ok: true, motivo: modelli.length ? '' : conChiave ? 'modelli' : 'chiave', modelli, partenza: (m && m.partenza) || null };
  }));

  // La partita da riprendere, per la carta della home (#1378.1). L'incognito ha la sua partita, che non lascia traccia:
  // non si scrive e la sua home non vede quella dell'altro lato.
  const K = () => globalThis.SN_CONST.STORAGE_KEYS.SCACCHISSIMI_PARTITA;
  const inIncognito = (sender) => Boolean(ctx.ambitoDellaFinestra(sender && sender.win));
  const leggiPartita = async () => {
    try { return (await chrome.storage.local.get(K()))[K()] || null; } catch (_) { return null; }
  };
  let coda = Promise.resolve();
  on(MSG.SCACCHISSIMI_PARTITA, soloDalGioco(async (msg, sender) => {
    const v = S().riassuntoValido(msg && msg.partita);
    if (!v.ok) return { ok: false, codice: 'RIFIUTATA', errore: v.errore };
    if (inIncognito(sender)) return { ok: true };
    const giro = coda.then(async () => {
      const prima = await leggiPartita();
      const dopo = S().unisci(prima, v.partita, Date.now());
      if (JSON.stringify(prima) === JSON.stringify(dopo)) return;
      if (dopo) await chrome.storage.local.set({ [K()]: dopo });
      else await chrome.storage.local.remove(K());
      ctx.annunciaAlLato(false, { type: MSG.SCACCHISSIMI_PARTITA_CAMBIATA, partita: dopo });
    });
    coda = giro.catch(() => {});
    await giro;
    return { ok: true };
  }));
  on(MSG.SCACCHISSIMI_PARTITA_GET, soloFilo(async (_msg, sender) => ({
    ok: true, partita: inIncognito(sender) ? null : await leggiPartita(),
  })));

  on(MSG.SCACCHISSIMI_CHIEDI, soloDalGioco(async (msg, sender, origin) => {
    const v = S().richiestaValida(msg);
    if (!v.ok) return { ok: false, codice: 'RIFIUTATA', errore: v.errore };
    const { modello } = v.richiesta;
    // L'aiuto fuori da una sfida usa i modelli della funzione scelta dalla stessa regola del menu della sfida.
    const di = require('../chatPura').funzioneDiPartenza(await getEffectiveSettings(), A().SCACCHISSIMI);
    const partenza = Date.now();
    try {
      const r = await handleAIRequest({
        action: A().SCACCHISSIMI,
        payload: { messages: S().messaggi(v.richiesta) },
        origin,
        sender,
        intera: true,
        ...(modello ? { modelloScelto: modello } : di === A().SCACCHISSIMI ? {} : { modelloDi: di }),
      });
      return { ok: true, testo: String((r && r.text) || ''), modello: (r && r.model) || modello, ms: Date.now() - partenza };
    } catch (e) {
      return {
        ok: false,
        codice: String((e && e.code) || (e && e.status) || ''),
        errore: e && e.code === 'MODELLO_SCONOSCIUTO'
          ? 'Questo modello non c\'è più fra quelli di Filo: torna al menu e scegline un altro.'
          : globalThis.SN_CHAT_ERRORS.sentence(e),
        spento: spegne(e),
      };
    }
  }));
};
