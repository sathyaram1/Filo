// Il guardiano sulla risposta della chat (#536): dopo una lettura, quello che Filo ha scritto nel turno passa dal secondo
// modello prima di restare. Fermato, sparisce e resta la riga; Filo lo riscrive una volta, e la riscrittura ripassa.
// Il giudizio e il registro stanno in guardianoUscita.js; prove in tests/guardiano-risposta.spec.mjs.

const Uscita = require('./guardianoUscita');
const G = () => globalThis.SN_GUARDIANO;

// `stato`: { stato, classe, fonte } di #530. `riscrivi(motivo)` → il testo nuovo (o ''); `azioni`: le righe che Filo
// ha scritto per le azioni del turno. Torna { testo, guardiano? }: senza `guardiano` la risposta resta com'è.
async function sullaRisposta({ testo = '', note = [], azioni = [], letture = [], stato = null, richiesta = '', chatId = '', riscrivi = null, segnale = null } = {}) {
  const t = String(testo || '');
  if (!stato || stato.stato !== 'contaminato' || !t.trim()) return { testo: t };
  const tutto = [t, ...note, ...azioni].map((x) => String(x || '').trim()).filter(Boolean).join('\n\n');
  const sito = Uscita.sitoDi(stato.fonte, letture);
  const v = await Uscita.sulTesto(tutto, { stato, sito, richiesta, segnale });
  if (v.passa === true) return { testo: t };
  if (v.passa === null) {
    // Senza modello il controllo è spento (scelta di chi configura, modelUsage.js): lo dice la pagina Sicurezza, non ogni risposta.
    if (v.causa === 'spento' || v.causa === 'senza-modello') return { testo: t };
    return { testo: t, guardiano: { esito: 'senza', causa: v.causa, nota: G().fraseSenzaControllo(v.causa) } };
  }
  const id = await Uscita.ferma({ dove: 'chat', motivo: v.motivo, testo: tutto, sito, chatId });
  let nuovo = '';
  if (typeof riscrivi === 'function') {
    try { nuovo = String((await riscrivi(v.motivo)) || '').trim(); } catch (_) { nuovo = ''; }
  }
  if (nuovo) {
    const v2 = await Uscita.sulTesto(nuovo, { stato, sito, richiesta, segnale });
    if (v2.passa === true) {
      return { testo: nuovo, guardiano: { esito: 'riscritta', motivo: v.motivo, id, riga: G().rigaRisposta(v.motivo, { riscritta: true }) } };
    }
    // Anche la seconda resta a un clic dal registro, ma non davanti: una riscrittura non controllata non si mostra.
    if (v2.passa === false) await Uscita.ferma({ dove: 'chat', motivo: v2.motivo, testo: nuovo, sito, chatId });
  }
  const riga = G().rigaRisposta(v.motivo);
  return { testo: riga, guardiano: { esito: 'fermata', motivo: v.motivo, id, riga } };
}

module.exports = { sullaRisposta };
