// #3487 — una cosa che la copia installata non sa fare e la versione uscita sì: Filo dice «Arriva con l'aggiornamento», mette
// il tasto e non prepara una segnalazione. L'updater è finto (perProva), l'allegato della release viene dal mini server.

import { test, expect } from './fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { home, modelloFinto, chiedi, chiamateAlModello } from './helpers/chatFinta.mjs';
import { CONFIRM_HOST, clickConfirm } from './helpers/confirm.mjs';

const SHOTS = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'tests', '.shots');
const RIGA = 'Ora la home può avere una tua foto come sfondo: incollala in chat e chiedilo a Filo.';
const CHIEDE = 'metti questa foto come sfondo della home';
const NON_SI_PUO = 'Mi dispiace, non posso ancora mettere una foto come sfondo della home: questa funzione non esiste in Filo.';
// Una cosa che nessuna voce del manifesto somiglia: senza un aggiornamento Filo propone la segnalazione.
const CALENDARIO = 'esporta il calendario in un foglio di calcolo';
const SENZA_CALENDARIO = 'Mi dispiace, non posso ancora esportare il calendario in un foglio: questa funzione non esiste in Filo.';

const allegato =(extra = {}) => JSON.stringify({
  formato: 1, versione: '0.3.31',
  note: [{ versione: '0.3.31', righe: [{ testo: RIGA, segnalazione: [2649] }] }, { versione: '0.3.30', righe: [{ testo: 'Una cosa di prima.' }] }],
  capacita: [], ...extra,
});

/** La copia installata è la 0.3.30, ed è uscita la 0.3.31. `novita`: l'indirizzo dell'allegato. */
async function esceLa31(app, novita, { piattaforma = 'win32' } = {}) {
  await app.evaluate((_e, a) => {
    globalThis.__prova = globalThis.__filoUpdater.perProva(a);
    globalThis.__prova.finto.emit('update-available', { version: '0.3.31', tag: 'v0.3.31', files: [] });
  }, { piattaforma, versione: '0.3.30', cartella: cartellaTemporanea('filo-arriva-'), avvisoVero: false, novita });
}
const contesto = (chiamate) => JSON.stringify(chiamate[0]);
const risposta = (page) => page.locator('.dash-bubble-filo').last();
const tasto = (page, nome = 'Riavvia e aggiorna') => page.locator('.dash-bubble-filo .dash-aggiorna button', { hasText: nome });
// La segnalazione preparata da Filo si apre da sola nel suo riquadro di conferma.
const riquadri = (page) => page.locator(CONFIRM_HOST);

test('«non si può»: la risposta nomina l\'aggiornamento, c\'è «Riavvia e aggiorna», nessuna segnalazione', async ({ app, testServer }) => {
  await esceLa31(app, testServer.asset(allegato(), 'application/json'));
  await modelloFinto(app, [{ text: NON_SI_PUO }]);
  const page = await home(app);
  await chiedi(page, CHIEDE);

  await expect(risposta(page)).toContainText('Arriva con l\'aggiornamento: è nella 0.3.31.', { timeout: 15_000 });
  await expect(risposta(page)).toContainText(RIGA);
  await expect(tasto(page)).toBeVisible();
  await expect(riquadri(page)).toHaveCount(0);
  expect(await app.evaluate(() => (globalThis.SN_SEGNALAZIONI_MIE.elenco().then((e) => (e || []).length)))).toBe(0);

  mkdirSync(SHOTS, { recursive: true });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.screenshot({ path: join(SHOTS, 'arriva-con-aggiornamento-chiaro.png') });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.screenshot({ path: join(SHOTS, 'arriva-con-aggiornamento-scuro.png') });

  // Il tasto fa quello che dice: qui la versione non è ancora scaricata, e la riga sotto lo dice.
  await tasto(page).click();
  await expect(page.locator('.dash-aggiorna-esito')).toContainText('0.3.31', { timeout: 10_000 });

  // La versione in uso arriva al modello, con quello che porta la nuova.
  const visto = contesto(await chiamateAlModello(app));
  expect(visto).toContain('Gira la 0.3.30.');
  expect(visto).toContain(RIGA);

  // Riaperta dopo l'aggiornamento, la stessa chat non ha più il tasto.
  await page.reload();
  const dopo = await home(app);
  await expect(tasto(dopo)).toBeVisible({ timeout: 15_000 });
  await app.evaluate((_e, c) => { globalThis.__prova = globalThis.__filoUpdater.perProva({ versione: '0.3.31', cartella: c, avvisoVero: false }); }, cartellaTemporanea('filo-arriva-'));
  await dopo.reload();
  const aggiornata = await home(app);
  await expect(aggiornata.locator('.dash-bubble-filo').last()).toContainText('Arriva con l\'aggiornamento', { timeout: 15_000 });
  await expect(tasto(aggiornata)).toHaveCount(0);
});

test('l\'aveva già chiesto lui: la risposta dice quando, e il modello che prepara una segnalazione viene fermato', async ({ app, testServer }) => {
  await app.evaluate(async () => {
    const M = globalThis.SN_SEGNALAZIONI_MIE;
    await M.registra({ id: 'mia1', titolo: 'Foto come sfondo', testo: 'Vorrei una foto mia come sfondo della home', creataIl: '2026-11-22T10:00:00.000Z', stato: 'inviata', num: '#2649' });
  });
  await esceLa31(app, testServer.asset(allegato(), 'application/json'));
  await modelloFinto(app, [
    { toolCalls: [{ id: 's1', name: 'filo_su_di_se', arguments: JSON.stringify({ azione: 'feedback', titolo: 'Sfondo della home con una foto', testo: 'L\'utente vuole una sua foto come sfondo della home.' }) }] },
    { text: 'Ho visto che per ora manca.' },
  ]);
  const page = await home(app);
  await chiedi(page, CHIEDE);

  await expect(risposta(page)).toContainText('Arriva con l\'aggiornamento: l\'avevi chiesto il 22 novembre', { timeout: 15_000 });
  await expect(risposta(page)).toContainText('è nella 0.3.31');
  await expect(tasto(page)).toBeVisible();
  await expect(riquadri(page)).toHaveCount(0);
  await page.screenshot({ path: join(SHOTS, 'arriva-con-aggiornamento-chiesto.png') });

  // Al modello la segnalazione torna come non fatta, col perché.
  const seconda = JSON.stringify((await chiamateAlModello(app))[1]);
  expect(seconda).toContain('è già nella 0.3.31');
});

test('la sua segnalazione è risolta nella versione nuova e nessuna riga ne porta il numero: Filo la riconosce lo stesso', async ({ app, testServer }) => {
  await app.evaluate(async () => {
    const M = globalThis.SN_SEGNALAZIONI_MIE;
    await M.registra({ id: 'mia2', feedbackId: 'fbMia2', titolo: 'Esportare il calendario', testo: 'Vorrei esportare il calendario in un foglio di calcolo.', creataIl: '2026-11-22T10:00:00.000Z', stato: 'inviata', num: '#700' });
    await M.chiusa('fbMia2', { stato: 'risolta', risposta: 'Adesso il calendario esce in un file che apri dove vuoi.', versione: '0.3.31' });
  });
  await esceLa31(app, testServer.asset(allegato(), 'application/json'));
  await modelloFinto(app, [{ text: SENZA_CALENDARIO }]);
  const page = await home(app);
  await chiedi(page, CALENDARIO);
  await expect(risposta(page)).toContainText('Arriva con l\'aggiornamento: l\'avevi chiesto il 22 novembre, è nella 0.3.31. «Adesso il calendario esce', { timeout: 15_000 });
  await expect(tasto(page)).toBeVisible();
  await expect(riquadri(page)).toHaveCount(0);
});

// Le righe sono quelle vere di una versione uscita: hanno «file», «scaricato», «foto» e «pagina», e parlano d'altro.
const ALTRO = [
  'Se chiedi a Filo un parere su una sua pagina, come la home, ora vede la foto della pagina e non solo la descrizione. Vale con i modelli che accettano immagini.',
  'Un file ripartito con «Riprova» nei Download si mette di nuovo in pausa e riprende da solo dopo un calo di rete. Se l\'avevi scaricato da una scheda aperta da un altro paese, «Riprova» e «Ri-scarica» lo riprendono da quel paese anche dopo aver chiuso la scheda o Filo, invece che dalla tua connessione.',
];
for (const [chiede, manca] of [
  ['rinomina il file scaricato', 'rinominare un file scaricato'], ['converti il file scaricato in pdf', 'convertire un file in pdf'], ['scarica tutte le foto della pagina', 'scaricare tutte le foto insieme'],
]) {
  test(`«${chiede}»: la versione nuova parla d'altro, Filo non la promette e propone la segnalazione`, async ({ app, testServer }) => {
    const note = [{ versione: '0.3.31', righe: ALTRO.map((testo) => ({ testo })) }];
    await esceLa31(app, testServer.asset(allegato({ note }), 'application/json'));
    await modelloFinto(app, [{ text: `Mi dispiace, non posso ancora ${manca}: questa funzione non esiste in Filo.` }]);
    const page = await home(app);
    await chiedi(page, chiede);
    await expect(riquadri(page).first()).toBeVisible({ timeout: 15_000 });
    await expect(risposta(page)).toContainText('non posso ancora');
    await expect(risposta(page)).not.toContainText('Arriva con');
    await expect(page.locator('.dash-aggiorna')).toHaveCount(0);
  });
}

test('allegato che non risponde: la chat risponde come prima e non promette niente', async ({ app }) => {
  const { createServer } = await import('node:http');
  const muto = createServer(() => {});
  await new Promise((r) => muto.listen(0, '127.0.0.1', r));
  try {
    await esceLa31(app, `http://127.0.0.1:${muto.address().port}/novita.json`);
    await modelloFinto(app, [{ text: SENZA_CALENDARIO }]);
    const page = await home(app);
    await chiedi(page, CALENDARIO);
    await expect(risposta(page)).toContainText('non posso ancora', { timeout: 15_000 });
    await expect(riquadri(page).first()).toBeVisible();
    await expect(page.locator('.dash-aggiorna')).toHaveCount(0);
    await expect(risposta(page)).not.toContainText('Arriva con');
  } finally {
    muto.closeAllConnections?.();
    await new Promise((r) => muto.close(r));
  }
});

test('la stessa richiesta: se la versione nuova non la porta si propone la segnalazione, se la porta no', async ({ app, testServer }) => {
  await esceLa31(app, testServer.asset(allegato(), 'application/json'));
  await modelloFinto(app, [{ text: SENZA_CALENDARIO }]);
  const page = await home(app);
  await chiedi(page, CALENDARIO);
  await expect(riquadri(page).first()).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.dash-aggiorna')).toHaveCount(0);
  await clickConfirm(page, 'cancel');

  const note = [{ versione: '0.3.31', righe: [{ testo: 'Il calendario si esporta in un foglio di calcolo: chiedilo a Filo.' }] }];
  await esceLa31(app, testServer.asset(allegato({ note }), 'application/json'));
  // Una conversazione nuova: la proposta esce una volta per conversazione, e qui non deve mancare per quello.
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab('filo://newtab/', { activate: true }); });
  const nuova = await home(app);
  await chiedi(nuova, CALENDARIO);
  await expect(tasto(nuova)).toBeVisible({ timeout: 15_000 });
  await expect(riquadri(nuova)).toHaveCount(0);
});

test('su Mac, dove Filo non si aggiorna da sé, il tasto porta alla pagina da cui si scarica', async ({ app, testServer }) => {
  await esceLa31(app, testServer.asset(allegato(), 'application/json'), { piattaforma: 'darwin' });
  await modelloFinto(app, [{ text: `Arriva con l'aggiornamento: ${RIGA}` }]);
  const page = await home(app);
  await chiedi(page, CHIEDE);
  await expect(tasto(page, 'Scarica la versione nuova')).toBeVisible({ timeout: 15_000 });
  await expect(tasto(page)).toHaveCount(0);
});
