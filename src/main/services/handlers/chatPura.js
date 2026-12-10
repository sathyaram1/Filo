// Chat pura (#1381): i messaggi della pagina filo://chatpura verso il magazzino e le chiamate di services/chatPura.js.
// Solo dalle superfici di Filo: un sito non legge né scrive le conversazioni, e non fa partire chiamate a nome tuo.

const { soloFilo } = require('./origine');

module.exports = function register(on, ctx) {
  const { MSG, handleAIRequest, broadcastToFiloPages } = ctx;
  const Svc = require('../chatPura');
  Svc.quandoCambia((id) => broadcastToFiloPages({ type: MSG.CHAT_PURA_CAMBIATA, id }));
  const id = (msg) => String((msg && msg.id) || '');
  const testo = (v) => String(v || '');

  on(MSG.CHAT_PURA_ELENCO, soloFilo(async () => ({ ok: true, conversazioni: await Svc.elenco() })));

  on(MSG.CHAT_PURA_LEGGI, soloFilo(async (msg) => {
    const c = await Svc.leggi(id(msg));
    return c ? { ok: true, conversazione: c } : { ok: false, errore: 'non_trovata' };
  }));

  on(MSG.CHAT_PURA_RIFERIMENTO, soloFilo(async (msg) => {
    const r = await Svc.riferimento(id(msg));
    return r ? { ok: true, riferimento: r } : { ok: false, errore: 'non_trovata' };
  }));

  // Senza modelli scelti, quello di partenza: una conversazione nuova risponde subito alla prima domanda. Quelli scelti
  // passano dalle regole della lista, come in una conversazione che c'è già.
  on(MSG.CHAT_PURA_NUOVA, soloFilo(async (msg) => {
    let modelli = Array.isArray(msg && msg.modelli) ? msg.modelli : [];
    if (modelli.length) {
      const v = await Svc.ammessi([], modelli);
      if (!v.ok) return v;
    } else {
      const m = await Svc.modelliScegliibili().catch(() => null);
      if (m && m.partenza) modelli = [m.partenza];
    }
    const conv = await Svc.crea({ modelli, memoria: msg.memoria === true });
    return { ok: true, conversazione: await Svc.leggi(conv.id) };
  }));

  on(MSG.CHAT_PURA_MODIFICA, soloFilo(async (msg) => {
    const { id: _id, type: _t, ...op } = msg || {};
    return Svc.modifica(id(msg), op);
  }));

  on(MSG.CHAT_PURA_ELIMINA, soloFilo(async (msg) => Svc.eliminaPerSempre(id(msg))));

  on(MSG.CHAT_PURA_CHIEDI, soloFilo(async (msg, sender) => Svc.chiedi({
    id: id(msg), domanda: msg && msg.domanda, wc: sender && sender.wc, handleAIRequest,
  })));

  on(MSG.CHAT_PURA_RIPROVA, soloFilo(async (msg, sender) => Svc.riprova({
    id: id(msg), turno: testo(msg && msg.turno), ref: testo(msg && msg.modello),
    wc: sender && sender.wc, handleAIRequest,
  })));

  on(MSG.CHAT_PURA_ANNULLA_RIFAI, soloFilo(async (msg) => Svc.annullaRifai({
    id: id(msg), turno: testo(msg && msg.turno), ref: testo(msg && msg.modello), tentativo: testo(msg && msg.tentativo),
  })));

  on(MSG.CHAT_PURA_FERMA, soloFilo(async (msg) => ({
    ok: true, fermate: Svc.ferma(id(msg), testo(msg && msg.turno), msg && msg.turno ? testo(msg.modello) : ''),
  })));

  on(MSG.CHAT_PURA_MODELLI, soloFilo(async () => Svc.modelliScegliibili()));

  on(MSG.CHAT_PURA_GIUDICA, soloFilo(async (msg) => Svc.giudicaModello(testo(msg && msg.modello))));
};
