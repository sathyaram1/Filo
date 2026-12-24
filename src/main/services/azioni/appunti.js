// La cronologia degli appunti chiesta a Filo (#1257): togliere nasconde e si rimette, «per sempre» cancella dal disco.
// Il contenuto delle voci non esce da qui: chi legge l'esito sa che cosa sono e quando sono state copiate.
// Prove: tests/unit/appuntiScelti.test.mjs, tests/appunti-interruttore-e-nascoste.spec.mjs.
'use strict';

const { broadcastToFiloPages } = require('../broadcast');
const { daPaginaNonDiFilo } = require('../handlers/origine');
const { bersagliMostrati, perSempreDetto } = require('../porteUscita');
const Appunti = require('../cronologiaAppunti');
const { scegli, nomina } = require('../appuntiScelti');
const { MSG } = globalThis.SN_MSG;

const cambiata = () => broadcastToFiloPages({ type: MSG.CLIPBOARD_HISTORY_UPDATED });

// Le voci le trova il main prima del gate: il popup dice quante e quali, e all'OK valgono quelle, non le copie nuove.
// `_appunti` porta gli istanti di copia, che sono la targa di una voce e non ne dicono niente.
async function preparaAppunti(action, { sender, confirmed, type }) {
  if (daPaginaNonDiFilo(sender)) {
    return { executed: false, kept: false, rejected: true, error: 'gli appunti copiati si toccano solo dalle pagine di Filo: l\'utente te lo chieda dalla home' };
  }
  const rimette = type === 'RIMETTI_APPUNTI';
  for (const k of ['per_sempre', 'tutte', 'nascoste']) action[k] = perSempreDetto(action[k]);
  const tutte = await Appunti.leggi();
  let scelta;
  if (confirmed) {
    const visti = (bersagliMostrati(sender, action) || {}).appunti;
    const targhe = new Set(Array.isArray(visti) ? visti : []);
    scelta = { voci: tutte.filter((v) => targhe.has(v.ts)), altre: 0, incerta: false };
  } else scelta = scegli(tutte, action, { rimette });
  action._appunti = scelta.voci.map((v) => v.ts);
  action._quali = nomina(scelta.voci);
  action._incerta = scelta.incerta;
  action._altre = scelta.altre;
  // «Svuotare» si dice solo quando dopo non resta niente.
  action._tutto = !rimette && scelta.voci.length > 0 && scelta.voci.length === tutte.length;
  if (!scelta.voci.length) return { executed: false, kept: false, output: { trovate: 0, inVista: Appunti.inVista(tutte).length, nascoste: tutte.length - Appunti.inVista(tutte).length } };
  return null;
}

async function scelte(action) {
  const targhe = new Set(action._appunti || []);
  return (await Appunti.leggi()).filter((v) => targhe.has(v.ts));
}

async function azioneTogliAppunti(action) {
  const voci = await scelte(action);
  // Ancora negli appunti del computer, il prossimo «Incolla» non le rimette in vista (#256.2).
  await require('../appuntiTolti').perFilo().cronologiaSvuotata(voci);
  const chiavi = voci.map(Appunti.chiaveDi);
  const perSempre = action.per_sempre === true;
  const fatto = perSempre ? await Appunti.togli(chiavi) : await Appunti.nascondi(chiavi, Date.now());
  if (fatto) cambiata();
  return { executed: !!fatto, kept: false, output: { [perSempre ? 'cancellate' : 'nascoste']: fatto ? voci.length : 0 } };
}

async function azioneRimettiAppunti(action) {
  const voci = await scelte(action);
  const fatto = await Appunti.nascondi(voci.map(Appunti.chiaveDi), 0);
  if (fatto) cambiata();
  return { executed: !!fatto, kept: false, output: { rimesse: fatto ? voci.length : 0 } };
}

module.exports = {
  TOGLI_APPUNTI: azioneTogliAppunti,
  RIMETTI_APPUNTI: azioneRimettiAppunti,
  prepara: { TOGLI_APPUNTI: preparaAppunti, RIMETTI_APPUNTI: preparaAppunti },
};
