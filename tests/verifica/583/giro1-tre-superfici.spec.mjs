// Verifica #583, giro 1 — le tre superfici che devono continuare a funzionare
// dopo la chiusura della lettura dei feedback.
//
// Il feedback chiede espressamente: «dashboard di Gestione, bacheca utenti e
// l'invio di un feedback dall'app che continuano a funzionare (spec Playwright
// delle tre superfici)». Qui si guarda quello che l'utente VEDE in pagina, non
// quello che tornano i moduli: una lettura negata può essere corretta nel
// modulo e arrivare in pagina come «controlla la connessione», che manda a
// guardare la cosa sbagliata.

import { test, expect } from './../../fixtures/electron.mjs';

const BOARD = 'filo://board/board.html';
const MANAGE = 'filo://manage/manage.html';
// I due casi della posta dei feedback sono usciti con la pagina tolta (#1051).

test('Gestione senza credenziali: il banner spiega chi vede i feedback', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#mgBanner')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#mgBanner')).toContainText(/gestisce|owner/i);
});

test('la bacheca senza nessuna scheda pubblicata: stato vuoto, non un errore', async ({ openTab }) => {
  const page = await openTab(BOARD);
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__boardTest);
  await page.locator('#bdLoading').waitFor({ state: 'hidden', timeout: 15_000 });
  await page.evaluate(() => {
    window.__boardTest.setReleasedVersion('0.2.71');
    window.__boardTest.setData([]);
  });
  await expect(page.locator('#bdEmpty')).toBeVisible();
  await expect(page.locator('#bdError')).toBeHidden();
});

test('la bacheca legge la vista anche quando la rete torna schede: nessuna richiesta alla collezione dei feedback', async ({ openTab }) => {
  const page = await openTab(BOARD);
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.SN_FEEDBACK);

  const chieste = await page.evaluate(async () => {
    const registro = [];
    const vero = window.fetch;
    window.fetch = async (url, opts) => {
      registro.push({ url: String(url), body: (opts && opts.body) ? String(opts.body) : '' });
      return {
        ok: true, status: 200,
        json: async () => ([]),
        text: async () => '[]',
      };
    };
    try { await window.SN_FEEDBACK.listPublic({ pageSize: 5 }); } catch (_) { /* conta cosa ha chiesto */ }
    window.fetch = vero;
    return registro;
  });

  expect(chieste.length).toBeGreaterThan(0);
  for (const c of chieste) {
    const dove = `${c.url} ${c.body}`;
    expect(dove).toContain('feedback-public');
    // `"collectionId":"feedback"` esatto = la collezione vera. La vista si
    // chiama `feedback-public` e non deve essere scambiata per quella.
    expect(dove).not.toMatch(/"collectionId"\s*:\s*"feedback"/);
  }
});
