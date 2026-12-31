// La release da prendere quando non è l'ultima: la minor del canale stabile (#1160), o quella buona al posto di una ritirata (#2120).
// Non scarica e non giudica: tag, percorsi e àncora li controlla il cancello di updater.js, come sempre.
// Prove: tests/unit/versioniRitirate.test.mjs, tests/unit/canaleAggiornamenti.test.mjs.
'use strict';

const R = require('./aggiornamentoRegole');

// Una sostituta senza i file di questo sistema, o tolta da GitHub, lascia il posto a quella prima: più in là non serve.
const PROVE = 5;

// Non è un guasto né una release falsa: per chi usa Filo la versione nuova non c'è.
function senzaSostituta(ritirata) {
  return Object.assign(new Error(`release ${ritirata} ritirata, e nessuna versione buona più nuova di questa`), { ritirata: true });
}

const nonPubblicata = (e) => !!e && (e.code === 'ERR_UPDATER_CHANNEL_FILE_NOT_FOUND' || e.statusCode === 404);

// electron-updater legge solo «/latest»: un provider derivato dal suo risponde col tag chiesto e il resto resta suo.
// L'originale non si tocca: al controllo dopo «/latest» torna quello vero. null se quella release non ha i file.
async function leggiRelease(provider, tag) {
  const derivato = Object.create(provider);
  derivato.getLatestTagName = async () => tag;
  try {
    return { info: await derivato.getLatestVersion(), provider: derivato };
  } catch (e) {
    if (!nonPubblicata(e)) throw e;
    return null;
  }
}

async function cercaSostituta({ provider, ritirata, ritirate, versioneInUso, leggiPubblicate, canale }) {
  const ancorate = await leggiPubblicate();
  if (!ancorate) throw new Error('aggiornamento rimandato: l\'elenco delle versioni pubblicate adesso non si legge');
  for (const v of R.sostituteDi({ ritirata, ancorate, ritirate, versioneInUso, canale }).slice(0, PROVE)) {
    const r = await leggiRelease(provider, `v${v}`);
    if (r) {
      console.log(`[updater] ${ritirata} è ritirata: al suo posto ${v}`);
      return r;
    }
  }
  throw senzaSostituta(ritirata);
}

module.exports = { cercaSostituta, senzaSostituta, leggiRelease };
