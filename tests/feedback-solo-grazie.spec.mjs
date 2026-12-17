// #3148 — una segnalazione si ringrazia e basta: l'avviso all'invio non ha cifre né monete, e il grazie quando viene
// risolta non ha numeri né «crediti». Invio stubbato (niente rete); schede pubbliche stubbate come in
// feedback-resolved-reward.spec.mjs.

import { test, expect, aspettaFinestra } from './fixtures/electron.mjs';

const CLIENT_ID = 'test-client-grazie';

async function laHome(app) {
  const page = await aspettaFinestra(app, (w) => w.url().startsWith('filo://newtab'), 'la home dell\'avvio non è nata');
  await page.waitForFunction(() => document.documentElement.dataset.filoContentScripts === '1', null, { timeout: 10_000 });
  return page;
}
async function risposta(page) {
  await page.waitForFunction(() => window.__filoDashActions && window.__filoDashActions.ricompenseAvvio, null, { timeout: 0 });
  await page.evaluate(() => window.__filoDashActions.ricompenseAvvio());
}

test('all’invio il grazie, senza cifre né monete', async ({ app, shell }) => {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await laHome(app);
  await page.evaluate(() => {
    window.__monete = false;
    new MutationObserver((muts) => {
      for (const m of muts) for (const n of m.addedNodes) {
        if (n.nodeType === 1 && /credit-fly/.test(String(n.className || ''))) window.__monete = true;
      }
    }).observe(document.documentElement, { childList: true, subtree: true });
    const orig = chrome.runtime.sendMessage.bind(chrome.runtime);
    window.__chiesti = [];
    chrome.runtime.sendMessage = (msg, ...rest) => {
      if (msg && msg.type) window.__chiesti.push(msg.type);
      if (msg && msg.type === 'submit_feedback') return Promise.resolve({ ok: true, id: 'test-fb', consegnato: true });
      return orig(msg, ...rest);
    };
  });

  await page.evaluate(() => window.SN_FEEDBACK_UI.open());
  await expect(page.locator('.sn-fb-modal')).toBeVisible();
  await page.locator('.sn-fb-text').fill('Prova del grazie');
  await page.locator('.sn-fb-send').click();
  await expect(page.locator('.sn-fb-modal')).toHaveCount(0, { timeout: 6_000 });

  const avviso = page.locator('.sn-toast', { hasText: 'Grazie! Feedback inviato.' });
  await expect(avviso).toHaveCount(1, { timeout: 6_000 });
  const testo = await avviso.innerText();
  expect(testo).not.toMatch(/\d/);
  expect(testo).not.toMatch(/credit|premio|saldo/i);
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => window.__monete), 'niente monete che volano').toBe(false);
  expect(await page.evaluate(() => window.__chiesti), 'nessun premio chiesto al main').not.toContain('credits_award_feedback');
});

test('una segnalazione risolta: il grazie con cosa è cambiato, senza numeri né «crediti»', async ({ app }) => {
  const page = await laHome(app);
  await risposta(page);
  await app.evaluate(async (_e, { clientId }) => {
    await globalThis.chrome.storage.local.set({ sn_feedback_client_id: clientId });
    const H = globalThis.SN_FEEDBACK_CLIENT_ID_HASH;
    const mioHash = await H.hashClientId(clientId);
    // Una scheda pubblicata prima di #3148, con ancora la cifra del premio: il grazie non la mostra.
    const card = {
      _id: 'fbGrazie', status: 'done', statusPublic: 'closed', name: 'Il campo perdeva le lettere', seq: 8, subSeq: 0,
      userNote: 'Adesso il campo tiene tutto quello che scrivi.', reward: 300,
    };
    card.clientIdTag = await H.cardTag(card._id, mioHash);
    globalThis.SN_FEEDBACK.listPublic = async () => [card];
    globalThis.SN_FEEDBACK.getManyPublic = async (ids) => ((ids || []).map(String).includes(card._id) ? [card] : []);
    await globalThis.SN_FEEDBACK_MINE.scrivi({ ids: [card._id], checkedAt: 0 });
  }, { clientId: CLIENT_ID });
  await page.reload();
  await risposta(page);

  const overlay = page.locator('#thanksOverlay');
  await expect(overlay).toBeVisible();
  await expect(overlay.locator('.dash-recap-title')).toHaveText('Grazie! Il tuo feedback è stato risolto');
  await expect(overlay.locator('.dash-thanks-item-body')).toHaveText('Adesso il campo tiene tutto quello che scrivi.');
  // Il numero della segnalazione è il suo nome, non una cifra: fuori da lui niente numeri.
  const resto = (await overlay.innerText()).replace('#8 ', '');
  expect(resto).not.toMatch(/\d/);
  expect(resto).not.toMatch(/credit/i);
  await page.screenshot({ path: 'tests/.shots/3148-grazie.png' });
});
