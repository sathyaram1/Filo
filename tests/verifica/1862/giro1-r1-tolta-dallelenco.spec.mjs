// Verifica #1862 giro 1, rilievo 1: una segnalazione mandata dalla chat e poi tolta da «Le tue segnalazioni» resta
// propria. Quando il server la chiude la home la annuncia col premio, come succede a una mandata dal riquadro.

import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { CONFIRM_HOST, clickConfirm } from '../../helpers/confirm.mjs';

test('r1 mandata dalla chat, tolta dall\'elenco, chiusa dal server: la home la annuncia col premio', async ({ app }) => {
  const home = await aspettaFinestra(app, (w) => w.url().startsWith('filo://newtab'), 'la home dell\'avvio non è nata');
  await home.waitForFunction(() => window.__filoDashActions && window.__filoDashActions.ricompenseAvvio, null, { timeout: 0 });
  await app.evaluate(async () => {
    await globalThis.chrome.storage.local.set({ sn_feedback_client_id: 'installazione-r1' });
    const fresh = globalThis.SN_CREDITS.freshState();
    fresh.lastAutoFeedbackBonusDate = globalThis.SN_CREDITS.dateKey();
    await globalThis.SN_CREDITS.writeState(fresh);
    globalThis.__invii = [];
    globalThis.SN_FEEDBACK.submit = async (payload) => {
      globalThis.__invii.push({ id: 'fbChat-r1', clientId: payload.clientId });
      return { id: 'fbChat-r1', seq: 1400, failed: [] };
    };
  });

  await home.evaluate(() => window.SN_SIDEBAR.open());
  await home.evaluate(() => {
    window.__filoSidebarTest.runFiloAction({ type: 'INVIA_FEEDBACK', testo: 'A schermo intero resta la barra in alto', titolo: 'Schermo intero' });
  });
  await expect(home.locator(CONFIRM_HOST)).toBeVisible();
  await clickConfirm(home, 'ok');
  await expect.poll(() => app.evaluate(() => globalThis.__invii.length)).toBe(1);
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_SEGNALAZIONI_MIE.elenco()).length)).toBe(1);

  // L'utente la toglie dal suo elenco; poi il server la chiude.
  await app.evaluate(async (_e, ctrl) => {
    if (!ctrl) await globalThis.SN_SEGNALAZIONI_MIE.togli('fbChat-r1');
    const H = globalThis.SN_FEEDBACK_CLIENT_ID_HASH;
    const V = globalThis.SN_FEEDBACK_PUBLIC_VIEW;
    const adesso = new Date().toISOString();
    const scheda = {
      _id: 'fbChat-r1',
      ...V.cardFor({
        _id: 'fbChat-r1', name: 'Schermo intero', text: 't', seq: 1400, subSeq: 0, status: 'done', priority: 2,
        resolvedInVersion: '0.2.300', createdAt: adesso, resolvedAt: adesso, userNote: 'La barra sparisce.',
        clientIdHash: await H.hashClientId(globalThis.__invii[0].clientId),
      }),
    };
    globalThis.SN_FEEDBACK.getManyPublic = async (ids) => [scheda].filter((c) => (ids || []).includes(c._id));
    globalThis.SN_FEEDBACK.listPublic = async () => [scheda];
    const reg = await globalThis.SN_FEEDBACK_MINE.leggi();
    await globalThis.SN_FEEDBACK_MINE.scrivi({ ...reg, checkedAt: 0 });
  }, !!process.env.V_CTRL);

  await home.reload();
  await home.waitForFunction(() => window.__filoDashActions && window.__filoDashActions.ricompenseAvvio, null, { timeout: 0 });
  await home.evaluate(() => window.__filoDashActions.ricompenseAvvio());
  await expect(home.locator('#thanksOverlay')).toBeVisible({ timeout: 15_000 });
  await expect(home.locator('.dash-thanks-item-title')).toHaveText('#1400 Schermo intero');
});
