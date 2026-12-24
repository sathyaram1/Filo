// #3487 con #2371.1 — il segno del modello ([[chiesto]] / [[discusso]]) e l'aggiornamento in arrivo valgono insieme.

import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { home, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';
import { CONFIRM_HOST } from '../../helpers/confirm.mjs';

const RIGA = 'Ora la home può avere una tua foto come sfondo: incollala in chat e chiedilo a Filo.';
const MANCA = 'Mi dispiace, non posso ancora mettere una foto come sfondo della home: questa funzione non esiste in Filo.';
const SENZA_VERBO = 'una foto mia come sfondo della home';

async function esceLa31(app, testServer, righe) {
  const novita = testServer.asset(JSON.stringify({ formato: 1, versione: '0.3.31', note: [{ versione: '0.3.31', righe }], capacita: [] }), 'application/json');
  await app.evaluate((_e, a) => {
    globalThis.__prova = globalThis.__filoUpdater.perProva(a);
    globalThis.__prova.finto.emit('update-available', { version: '0.3.31', tag: 'v0.3.31', files: [] });
  }, { piattaforma: 'win32', versione: '0.3.30', cartella: cartellaTemporanea('filo-segno-'), avvisoVero: false, novita });
}
const risposta = (page) => page.locator('.dash-bubble-filo').last();
const riquadri = (page) => page.locator(CONFIRM_HOST);

test('richiesta senza verbo, il modello dice «chiesto»: arriva con l\'aggiornamento, nessuna segnalazione, nessun segno a vista', async ({ app, testServer }) => {
  await esceLa31(app, testServer, [{ testo: RIGA }]);
  await modelloFinto(app, [{ text: `${MANCA} [[chiesto]]` }]);
  const page = await home(app);
  await chiedi(page, SENZA_VERBO);
  await expect(risposta(page)).toContainText('Arriva con l\'aggiornamento: è nella 0.3.31.', { timeout: 15_000 });
  await expect(page.locator('.dash-aggiorna button', { hasText: 'Riavvia e aggiorna' })).toBeVisible();
  await expect(riquadri(page)).toHaveCount(0);
  await expect(risposta(page)).not.toContainText('[[');
});

test('senza verbo e «chiesto», ma la versione nuova non la porta: nasce la proposta', async ({ app, testServer }) => {
  await esceLa31(app, testServer, [{ testo: 'Il timer suona anche a schermo spento.' }]);
  // Lo sfondo della home il manifesto ce l'ha già: per la proposta serve una cosa che non ci somiglia.
  await modelloFinto(app, [{ text: 'Mi dispiace, non posso ancora esportare il calendario in un foglio: questa funzione non esiste in Filo. [[chiesto]]' }]);
  const page = await home(app);
  await chiedi(page, 'il calendario in un foglio di calcolo');
  await expect(riquadri(page).first()).toBeVisible({ timeout: 15_000 });
  await expect(risposta(page)).not.toContainText('Arriva con');
});

test('il modello dice «discusso»: la risposta resta com\'è, senza annuncio e senza segnalazione', async ({ app, testServer }) => {
  await esceLa31(app, testServer, [{ testo: RIGA }]);
  await modelloFinto(app, [{ text: `${MANCA} [[discusso]]` }]);
  const page = await home(app);
  await chiedi(page, 'metti una foto come sfondo della home in un browser nuovo, per dire');
  await expect(risposta(page)).toContainText('non posso ancora', { timeout: 15_000 });
  await page.waitForTimeout(3000);
  await expect(risposta(page)).not.toContainText('Arriva con');
  await expect(page.locator('.dash-aggiorna')).toHaveCount(0);
  await expect(riquadri(page)).toHaveCount(0);
  await expect(risposta(page)).not.toContainText('[[');
});
