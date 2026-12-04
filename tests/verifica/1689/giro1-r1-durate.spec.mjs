// Verifica #1689 giro 1, rilievo 1: una durata con una parola che la lettura non conosce diventa un numero sbagliato
// invece di un rifiuto che faccia riprovare Filo con un numero.

import { test, expect } from '../../fixtures/electron.mjs';

const oreInattivita = (app, v) => app.evaluate((_e, valore) => globalThis.SN_PREF.buildPreferencePartial('ore_inattivita', valore), v);
const ore = (r) => (r && r.partial ? r.partial.autoArchive.idleHours : (r && r.rifiuto ? 'rifiuto' : null));

test('r1 le ore di inattività dette con una parola fuori dal vocabolario: valore giusto o rifiuto, mai un altro numero', async ({ app }) => {
  const casi = {
    'metà giornata': [12, 'rifiuto', null],
    'fine settimana': [48, 'rifiuto', null],
    'qualche giorno': ['rifiuto', null],
    '2d': [48, 'rifiuto', null],
  };
  const letti = {};
  for (const v of Object.keys(casi)) letti[v] = ore(await oreInattivita(app, v));
  for (const [v, ammessi] of Object.entries(casi)) {
    expect(ammessi, `«${v}» letto come ${letti[v]} ore`).toContain(letti[v]);
  }
});
