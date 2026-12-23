// Le famiglie di azioni chieste dalle sole parole dell'utente (#3269), per il perimetro delle uscite: le dice la corsia
// veloce e, se lei non c'è, un modello linguistico, solo quando un'azione sta per chiedere conferma. A nessuno dei due
// arriva altro che il messaggio. Domande: src/shared/domandeTurno.js; prove: tests/unit/famiglieChieste.test.mjs.

'use strict';

const { entroIl } = require('./comandoSubito');
const { giaPronta, NON_ANCORA } = require('./corsiaVeloce');

const ATTESA_CORSIA_MS = 1500;
const ATTESA_MODELLO_MS = 4000;
const P = () => globalThis.SN_PERIMETRO;

// Lo stesso modello che dà titolo e tipo a una chat: è già quello piccolo e veloce scelto per classificare.
async function chiediAlModello(testo, signal) {
  const D = globalThis.SN_DOMANDE_TURNO;
  const messages = D.prompt(testo);
  if (!messages) return null;
  const Eff = require('./impostazioniEffettive');
  const action = globalThis.SN_CONST.ACTIONS.FILO_CHAT_TRIAGE;
  if (!globalThis.SN_CONST.canServeAction(await Eff.getEffectiveSettings(), action)) return null;
  return D.leggiTesto(await Eff.Gate.text({ action, messages, signal }));
}

// `corsia`: l'esito in volo sul messaggio del turno. `soloParole`: il messaggio è tutto dell'utente (Corsia.parte): se no
// non si chiede niente a nessuno. `avvia` interroga la corsia su un seguito, che è sempre testo scritto in chat.
function crea({ messaggio = '', corsia = null, soloParole = false, signal = null, avvia, chiedi = chiediAlModello } = {}) {
  const voci = soloParole && String(messaggio || '').trim() ? [{ testo: String(messaggio), corsia }] : [];
  const dalla = (compito, v, esito) => {
    if (!esito || esito === NON_ANCORA || !Array.isArray(esito.famiglie)) return;
    v.letta = true;
    P().daMessaggio(compito, esito.famiglie);
  };

  function seguito(testo) {
    voci.push({ testo: String(testo || ''), corsia: avvia ? avvia(testo, { signal }) : null });
  }

  // Quello che la corsia ha già detto, senza aspettarla: una richiesta che finisce in una domanda («a che ora?») vale
  // per il messaggio dopo.
  async function segnaPronte(compito) {
    for (const v of voci) if (!v.letta && v.corsia) dalla(compito, v, await giaPronta(v.corsia));
  }

  // Prima di eseguire le azioni di un giro. Si aspetta solo se una di loro chiederebbe conferma per il perimetro.
  async function primaDi(compito, azioni) {
    const fuori = () => compito && compito.contaminato && (azioni || []).some((a) => a && !P().verdetto(compito, a.type).dentro);
    await segnaPronte(compito);
    if (!fuori()) return;
    await Promise.all(voci.filter((v) => !v.letta && v.corsia).map(async (v) => dalla(compito, v, await entroIl(v.corsia, ATTESA_CORSIA_MS, null))));
    if (!fuori()) return;
    await Promise.all(voci.filter((v) => !v.letta).map(async (v) => {
      v.letta = true;
      const dette = await entroIl(Promise.resolve(chiedi(v.testo, signal)).catch(() => null), ATTESA_MODELLO_MS, null);
      if (dette) P().daMessaggio(compito, dette);
    }));
  }

  return { seguito, segnaPronte, primaDi };
}

module.exports = { crea };
