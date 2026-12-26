// #3487 — l'utente dice che una cosa non va, e la versione uscita la corregge: Filo sta per preparare una segnalazione,
// e prima deve guardare le novità della versione non ancora installata.

import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { home, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';
import { CONFIRM_HOST } from '../../helpers/confirm.mjs';

async function esceLa31(app, testServer, righe) {
  const novita = testServer.asset(JSON.stringify({ formato: 1, versione: '0.3.31', note: [{ versione: '0.3.31', righe }], capacita: [] }), 'application/json');
  await app.evaluate((_e, a) => {
    globalThis.__prova = globalThis.__filoUpdater.perProva(a);
    globalThis.__prova.finto.emit('update-available', { version: '0.3.31', tag: 'v0.3.31', files: [] });
  }, { piattaforma: 'win32', versione: '0.3.30', cartella: cartellaTemporanea('filo-guasto-'), avvisoVero: false, novita });
}
const risposta = (page) => page.locator('.dash-bubble-filo').last();
const riquadri = (page) => page.locator(CONFIRM_HOST);

for (const [chiede, riga, dice] of [
  ['la traduzione dei pdf non funziona', 'La traduzione dei pdf ora funziona anche su quelli scansionati.', 'Mi dispiace. Prova così: apri le impostazioni e controlla che la traduzione sia accesa.'],
  ['il timer non funziona a schermo spento', 'Il timer ora funziona a schermo spento.', 'Mi dispiace, sembra che non funzioni: apri le impostazioni e controlla il volume.'],
]) {
  test(`r1 «${chiede}»: la versione uscita lo corregge, Filo lo dice e non prepara una segnalazione`, async ({ app, testServer }) => {
    await esceLa31(app, testServer, [{ testo: riga }]);
    await modelloFinto(app, [{ text: dice }]);
    const page = await home(app);
    await chiedi(page, chiede);
    await expect(risposta(page)).toContainText('Mi dispiace', { timeout: 15_000 });
    await page.waitForTimeout(4000);
    await expect(riquadri(page)).toHaveCount(0);
    await expect(risposta(page)).toContainText('Arriva con l\'aggiornamento');
  });
}
