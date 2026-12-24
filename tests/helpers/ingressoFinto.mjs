// La funzione del server che riceve i feedback senza account (#1400), finta: per gli unit di SN_FEEDBACK.submit.
// Tiene i campi arrivati e risponde come il server; `risposta(data)` ne dà una diversa.

export function ingressoFinto({ num = 6, risposta = null } = {}) {
  const ricevuti = [];
  const prima = globalThis.SN_FEEDBACK_INGRESSO;
  globalThis.SN_FEEDBACK_INGRESSO = {
    invia: async (data) => {
      ricevuti.push(data);
      return risposta ? risposta(data) : { ok: true, stato: 'in_coda', id: data.id, num };
    },
  };
  return {
    ricevuti,
    restore() {
      if (prima === undefined) delete globalThis.SN_FEEDBACK_INGRESSO;
      else globalThis.SN_FEEDBACK_INGRESSO = prima;
    },
  };
}
