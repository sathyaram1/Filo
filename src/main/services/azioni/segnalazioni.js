// L'azione di Filo che ritira una segnalazione mandata da qui (#1742): la stessa porta del «Ritira» della pagina.
// Quale ritirare lo sceglie il modello dall'elenco; il codice trova la voce e dice se si può.
// Prove: tests/unit/ritiraFeedbackChat.test.mjs, tests/feedback-dal-server.spec.mjs.
'use strict';

const { ritiraSegnalazione, perLaPagina, nonSiRitira } = require('../ritiroSegnalazione');
const { perScegliere, titoloDi, senzaCancelletto } = require('../segnalazioniPerModello');
const Mittente = require('../feedbackMittente');
const { daPaginaNonDiFilo } = require('../handlers/origine');

const no = (error) => ({ executed: false, kept: false, output: { error, rifiuto: true } });

async function preparaRitira(action, { sender }) {
  delete action._titolo;
  delete action._num;
  if (daPaginaNonDiFilo(sender)) {
    return { executed: false, kept: false, rejected: true, error: 'le segnalazioni si ritirano solo dalle pagine di Filo' };
  }
  const elenco = await globalThis.SN_SEGNALAZIONI_MIE.elenco();
  if (!elenco) return no('In una finestra in incognito le tue segnalazioni non si vedono: chiedilo da una finestra normale.');
  const voci = await perLaPagina(elenco);
  const detto = senzaCancelletto(action.id);
  delete action.id;
  if (!detto) return { executed: true, kept: true, output: perScegliere(voci) };
  const voce = voci.find((v) => v.id === detto || v.feedbackId === detto || (v.num && senzaCancelletto(v.num) === detto));
  if (!voce) return { executed: false, kept: false, output: { ...perScegliere(voci), trovata: false } };
  action.id = voce.id;
  action._titolo = titoloDi(voce);
  action._num = senzaCancelletto(voce.num);
  if (voce.stato === 'ritirata') return no('Questa segnalazione è già ritirata.');
  // Un ritiro che non può riuscire non chiede un OK a vuoto.
  if (!voce.siRitira) return no(nonSiRitira(voce, { dallOwner: Mittente.dallOwner }));
  return null;
}

async function azioneRitiraFeedback(action) {
  const r = await ritiraSegnalazione(action.id, { dallOwner: Mittente.dallOwner });
  return r.ok ? { executed: true, kept: false, output: { ritirata: true } } : no(r.error);
}

module.exports = {
  RITIRA_FEEDBACK: azioneRitiraFeedback,
  prepara: { RITIRA_FEEDBACK: preparaRitira },
};
