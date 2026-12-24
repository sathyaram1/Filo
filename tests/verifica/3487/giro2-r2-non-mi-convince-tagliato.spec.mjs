// «Non mi convince»: un testo lungo incollato o ci sta intero, o chi scrive viene avvisato che non ci sta.
import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';

const CLIENT_ID = 'test-client-3487c';

async function risposta(page) {
  await page.waitForFunction(() => window.__filoDashActions && window.__filoDashActions.ricompenseAvvio, null, { timeout: 0 });
  await page.evaluate(() => window.__filoDashActions.ricompenseAvvio());
}

test('r2 un testo oltre il tetto non si taglia in silenzio', async ({ app }) => {
  const page = await aspettaFinestra(app, (w) => w.url().startsWith('filo://newtab'), 'niente home');
  await risposta(page);
  await app.evaluate(async ({ app }, clientId) => {
    await globalThis.chrome.storage.local.set({ sn_feedback_client_id: clientId });
    const H = globalThis.SN_FEEDBACK_CLIENT_ID_HASH;
    const carta = {
      _id: 'fb1', status: 'done', statusPublic: 'closed', subSeq: 0, seq: 101, name: 'Sfondo della home',
      createdAt: '2026-11-22T10:00:00.000Z', userNote: 'Grazie. Adesso la home può avere una tua foto come sfondo.',
      clientIdTag: await H.cardTag('fb1', await H.hashClientId(clientId)),
    };
    globalThis.SN_FEEDBACK.getManyPublic = async () => [carta];
    await globalThis.SN_FEEDBACK_MINE.scrivi({ ids: ['fb1'], checkedAt: 0 });
    globalThis.SN_PATCH_NOTES.NOTES.length = 0;
    const K = globalThis.SN_CONST.STORAGE_KEYS;
    await globalThis.SN_STORAGE.setRaw(K.LAST_SEEN_VERSION, app.getVersion());
  }, CLIENT_ID);
  await page.reload();
  await risposta(page);

  const riquadro = page.locator('#thanksOverlay');
  await riquadro.getByRole('button', { name: 'Non mi convince' }).click();
  const campo = riquadro.locator('textarea');
  await expect(campo).toBeVisible();
  const incollato = `${'Ho provato e non va come dicevo. '.repeat(90)}FINE`;
  await campo.evaluate((c, t) => { c.focus(); document.execCommand('insertText', false, t); }, incollato);

  const rimasto = await campo.inputValue();
  expect(rimasto.length).toBeGreaterThan(0);
  const avviso = await riquadro.locator('[role="alert"], [role="status"]').allInnerTexts();
  expect(rimasto.endsWith('FINE') || avviso.some((t) => t.trim())).toBe(true);
});
