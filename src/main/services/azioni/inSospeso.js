// «Cosa hai bloccato oggi?», «scarta la seconda» (#4505): le righe le mostra la pagina coi loro tasti (sospesiRighe.js), al
// modello arriva quanto basta per parlarne. Approvare non c'è: a parole lo direbbe il modello al posto dell'utente.
// Prove: tests/guardiano.spec.mjs.
'use strict';

const InSospeso = require('../inSospeso');
const { daPaginaNonDiFilo } = require('../handlers/origine');

const no = (error) => ({ executed: false, kept: false, output: { error, rifiuto: true } });

const DEI_TIPI = {
  tutto: () => true,
  aspettano: (r) => r.tipo === 'proposta' || r.tipo === 'attesa',
  fermate: (r) => r.tipo === 'fermata' || r.tipo === 'ricordo',
  ricordi: (r) => r.tipo === 'ricordo' || r.tipo === 'attesa',
  scartate: () => true,
};

async function preparaInSospeso(action, { sender }) {
  delete action._titolo;
  if (daPaginaNonDiFilo(sender)) return { executed: false, kept: false, rejected: true, error: 'questo elenco si chiede solo dalle pagine di Filo' };
  const id = action.scarta || action.rimetti;
  if (!id) return null;
  const r = await InSospeso.perSigla(id, { decise: !action.scarta });
  if (!r) return no('Nessuna riga con quell\'id: intanto può essere stata decisa. Richiama l\'elenco e usa un id preso da lì.');
  if (r.tipo !== 'ricordo') action._titolo = r.testo.split('\n')[0];
  return null;
}

async function azioneInSospeso(action, { sender } = {}) {
  const id = action.scarta || action.rimetti;
  if (id) {
    const e = action.scarta ? await InSospeso.scartaSigla(id, sender) : await InSospeso.rimettiSigla(id, sender);
    return e.ok ? { executed: true, kept: false, output: { [action.scarta ? 'scartata' : 'rimessa']: true, righe: [String(id)] } } : no(e.error);
  }
  const quali = Object.hasOwn(DEI_TIPI, action.quali) ? action.quali : 'tutto';
  const giorni = Math.min(InSospeso.GIORNI, Math.max(0, Math.floor(Number(action.giorni) || 0)));
  const da = giorni ? new Date().setHours(0, 0, 0, 0) - (giorni - 1) * 24 * 3600 * 1000 : 0;
  const voci = (await InSospeso.tutte({ scartate: quali === 'scartate' })).filter((r) => DEI_TIPI[quali](r) && (Date.parse(r.quando) || 0) >= da);
  return {
    executed: true, kept: true, output: {
      quali, ...(giorni ? { giorni } : {}), ...(InSospeso.inIncognito() ? { incognito: true } : {}),
      // Il testo di un ricordo fermato resta fuori dalla conversazione anche quando si chiede l'elenco.
      voci: voci.map((r) => ({
        id: InSospeso.sigla(r.id), tipo: r.tipo, quando: r.quando, volte: r.volte || 1,
        ...(r.tipo === 'ricordo' ? {} : { testo: r.testo, perche: r.perche, origine: r.origine }),
      })),
      righe: quali === 'scartate' ? [] : voci.map((r) => InSospeso.sigla(r.id)),
    },
  };
}

module.exports = {
  IN_SOSPESO: azioneInSospeso,
  prepara: { IN_SOSPESO: preparaInSospeso },
};
