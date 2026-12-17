// Verifica #1829 giro 4: la scritta che la chat chiede di scaricare si completa come quella che chiede di aprire
// (giro 1). Dopo il riallineamento l'apertura usa la lettura di main e lo scaricamento la sua copia.
import { test, expect } from '../../fixtures/electron.mjs';
import { fileURLToPath } from 'node:url';

const naviga = fileURLToPath(new URL('../../../src/main/services/azioni/naviga.js', import.meta.url));

test('r2 scaricare e aprire la stessa scritta portano allo stesso indirizzo, e una scritta che non è un indirizzo non si scarica', async ({ app }) => {
  const esiti = await app.evaluate(async (_e, file) => {
    const N = process.mainModule.require(file);
    const out = [];
    for (const scritto of ['archidekt.com/decks/1/export.csv', 'archidekt.com/decks/1.', 'esportazione del mazzo']) {
      const action = { type: 'SCARICA_FILE', url: scritto };
      const fermata = await N.primaDellUscita.SCARICA_FILE(action);
      out.push({ scritto, apre: globalThis.SN_URL_NAV.indirizzoChiesto(scritto), scarica: fermata ? '' : action.url });
    }
    return out;
  }, naviga);
  for (const e of esiti) expect(e.scarica, `«${e.scritto}»`).toBe(e.apre);
});
