// #582 — chi guarda una segnalazione altrui con un allegato (cifrato con la
// chiave di chi riceve le segnalazioni) legge in Gestione chi lo apre, non un
// errore di permessi né un guasto; e di un allegato che non ha aperto Filo non
// dichiara né che è arrivato né come viaggia.

import { test, expect } from './fixtures/electron.mjs';

// Un allegato del bucket di Filo, nella forma esatta che il modulo dei feedback
// salva nella segnalazione. Non verrà mai scaricato: il main si ferma prima,
// perché chi guarda non è amministratore.
const ALLEGATO = 'https://firebasestorage.googleapis.com/v0/b/filo-8b9cb.firebasestorage.app/o/feedback%2F1788891497000_3f2a1b0c-1111-4222-8333-444455556666.png?alt=media&token=abc';
const DOCUMENTO = 'https://firebasestorage.googleapis.com/v0/b/filo-8b9cb.firebasestorage.app/o/feedback%2F1788891497001_3f2a1b0c-2222-4222-8333-444455556666.pdf?alt=media&token=def';

// #582, giro 6 — Gestione non è una pagina nascosta: mostra le segnalazioni di
// tutti. Restava la frase «immagine non disponibile», che fa sembrare un guasto
// quello che è solo roba di qualcun altro; e la pillola di un documento arrivava
// identica a una che si apre, rispondendo solo dopo il clic.
// Senza il fix è rossa due volte: sull'alt dell'immagine e sull'hover della
// pillola, che prima del clic non esisteva.
const GESTIONE_URL = 'filo://manage/manage.html';

test('Gestione dice dell’allegato chi lo apre, prima del clic', async ({ openTab }) => {
  const page = await openTab(GESTIONE_URL);
  await page.waitForFunction(() => !!window.__mgTest);
  await page.evaluate(({ img, doc }) => {
    window.__mgTest.setAdmin(false);
    window.__mgTest.setData([{
      _id: 'due-superfici-582',
      seq: 9582, subSeq: 0, number: 9582,
      status: 'open',
      name: 'Lo schermo diventa bianco',
      text: 'succede quando apro la seconda scheda',
      clientId: 'tester@example.com',
      createdAt: '2026-09-11T10:00:00Z',
      images: [img],
      files: [{ name: 'registro.txt', url: doc, type: 'text/plain' }],
    }]);
    window.__mgTest.setTab('queue');
    window.__mgTest.openDetail('due-superfici-582');
  }, { img: ALLEGATO, doc: DOCUMENTO });
  await expect(page.locator('#mgDetail')).toBeVisible();

  const img = page.locator('.mg-bubble-imgs img').first();
  await expect(img).toBeVisible();
  await expect(img).toHaveAttribute('alt', '(allegato riservato)', { timeout: 10_000 });
  const hoverImg = (await img.getAttribute('title')) || '';
  expect(hoverImg, 'Gestione dice chi apre l’allegato').toMatch(/lo apre solo chi riceve le segnalazioni/i);
  expect(hoverImg, 'Gestione manda un tester a cercare permessi che non avrà mai').not.toMatch(/amministrator/i);

  const pillola = page.locator('a.mg-file-link').first();
  await expect(pillola).toBeVisible();
  await expect(pillola.locator('.mg-file-note')).toHaveText(/riservato/, { timeout: 10_000 });
  const hoverDoc = (await pillola.getAttribute('title')) || '';
  expect(hoverDoc, 'la pillola di Gestione non dice niente prima del clic').toMatch(/lo apre solo chi riceve le segnalazioni/i);
  expect(hoverDoc, 'la pillola di Gestione parla di amministratori').not.toMatch(/amministrator/i);
  // Di un allegato che non ha aperto, Filo non dichiara né che è arrivato né
  // come viaggia (giro 5).
  expect(hoverDoc).not.toMatch(/consegnat|arrivat|ricevut|cifrat/i);
});

// #582, giro 4 — l'indirizzo di un allegato lo scrive chi manda la segnalazione. Uno che punta fuori dal deposito di
// Filo non è suo: niente «riservato» né «lo apre solo chi riceve le segnalazioni», e nessun clic porta lì (#1051.1:
// la prova stava nella pagina tolta). Senza il controllo della provenienza davanti a quello dell'identità è rossa.
test('Gestione non avvalora un allegato che punta fuori dal deposito di Filo', async ({ app, openTab }) => {
  const ESCA = 'https://sito-di-un-estraneo.invalid/schermata.png';
  const page = await openTab(GESTIONE_URL);
  await page.waitForFunction(() => !!window.__mgTest);
  await page.evaluate((url) => {
    window.__mgTest.setAdmin(false);
    window.__mgTest.setData([{
      _id: 'esca-582', seq: 9583, subSeq: 0, number: 9583, status: 'open',
      name: 'Guarda la schermata', text: 'guarda la schermata', clientId: 'tester@example.com',
      createdAt: '2026-09-11T10:00:00Z',
      images: [url],
      files: [{ name: 'schermata.png', url, type: 'image/png' }],
    }]);
    window.__mgTest.setTab('queue');
    window.__mgTest.openDetail('esca-582');
  }, ESCA);
  await expect(page.locator('#mgDetail')).toBeVisible();

  const img = page.locator('.mg-bubble-imgs img').first();
  await expect(img).toHaveAttribute('alt', 'immagine non disponibile', { timeout: 10_000 });
  expect((await img.getAttribute('title')) || '').not.toMatch(/consegnat|lo apre solo chi riceve/i);

  const pillola = page.locator('a.mg-file-link').first();
  await expect(pillola.locator('.mg-file-note')).toHaveText(/non disponibile/, { timeout: 10_000 });
  expect((await pillola.getAttribute('title')) || '').not.toMatch(/consegnat|lo apre solo chi riceve/i);
  expect(await pillola.getAttribute('href')).not.toContain('sito-di-un-estraneo');
  await pillola.click();
  await expect.poll(() => app.evaluate(({ webContents }) => webContents.getAllWebContents()
    .map((w) => { try { return w.getURL(); } catch (_) { return ''; } }).join(' ')), { timeout: 2_000 })
    .not.toContain('sito-di-un-estraneo');
});
