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
  // Non è un guasto: la copia installata la fa solo a mano, la versione uscita anche a parole.
  ['riordina le schede per colore', 'Riordini le schede per colore anche chiedendolo a Filo.', 'Mi dispiace, qui lo fai a mano: clicca col tasto destro sulla barra delle schede, poi vai nella voce «Riordina per colore». La trovi in fondo al menu, e resta così finché non le sposti di nuovo.'],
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
