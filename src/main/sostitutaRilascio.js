// Quando l'ultima release pubblicata è ritirata (#2120), la versione buona che ne prende il posto.
// Non scarica e non giudica: tag, percorsi e àncora della sostituta li controlla il cancello di updater.js, come sempre.
// Prove: tests/unit/versioniRitirate.test.mjs.
'use strict';

const R = require('./aggiornamentoRegole');

// Una sostituta senza i file di questo sistema, o tolta da GitHub, lascia il posto a quella prima: più in là non serve.
const PROVE = 5;

// Non è un guasto né una release falsa: per chi usa Filo la versione nuova non c'è.
function senzaSostituta(ritirata) {
  return Object.assign(new Error(`release ${ritirata} ritirata, e nessuna versione buona più nuova di questa`), { ritirata: true });
}

const nonPubblicata = (e) => !!e && (e.code === 'ERR_UPDATER_CHANNEL_FILE_NOT_FOUND' || e.statusCode === 404);

// electron-updater legge solo «/latest»: un provider derivato dal suo risponde col tag della sostituta e il resto resta
// suo. L'originale non si tocca: al controllo dopo «/latest» torna quello vero.
async function cercaSostituta({ provider, ritirata, ritirate, versioneInUso, leggiPubblicate }) {
  const ancorate = await leggiPubblicate();
  if (!ancorate) throw new Error('aggiornamento rimandato: l\'elenco delle versioni pubblicate adesso non si legge');
  for (const v of R.sostituteDi({ ritirata, ancorate, ritirate, versioneInUso }).slice(0, PROVE)) {
    const derivato = Object.create(provider);
    derivato.getLatestTagName = async () => `v${v}`;
    try {
      const info = await derivato.getLatestVersion();
      console.log(`[updater] ${ritirata} è ritirata: al suo posto ${v}`);
      return { info, provider: derivato };
    } catch (e) {
      if (!nonPubblicata(e)) throw e;
    }
  }
  throw senzaSostituta(ritirata);
}

module.exports = { cercaSostituta, senzaSostituta };
