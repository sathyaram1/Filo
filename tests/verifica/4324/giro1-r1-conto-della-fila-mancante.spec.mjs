// r1: un giorno a fila accesa di cui la fotografia non ha il conto della fila non deve dire «Nella fila: 0».
import { test, expect } from '../../fixtures/electron.mjs';
import { mainFinto, MANAGE, aspettaAvvio } from '../../helpers/gestioneMainFinto.mjs';

test('r1 — fila accesa senza conto: la barra resta intera e non inventa uno zero', async ({ app, openTab }) => {
  await mainFinto(app, { feedbacks: [], riferimenti: {}, domande: [] });
  await app.evaluate(({ ipcMain }) => {
    const sotto = ipcMain._invokeHandlers.get('filo:message');
    ipcMain.removeHandler('filo:message');
    ipcMain.handle('filo:message', async (e, m) => {
      if (!m || m.type !== 'statistiche_giorni_get') return sotto(e, m);
      const A = globalThis.SN_FEEDBACK_ANDAMENTO;
      const doc = { giorno: A.giornoDi(Date.now()), presoIl: Date.now(), aperti: { perPriorita: { p3: 2, p2: 3, p1: 0, p0: 0 }, illeggibili: 0 }, fila: { accesa: true, inFila: null } };
      return { ok: true, giorni: [A.fotografiaDa(doc)], letti: 1 };
    });
  });
  const page = await openTab(MANAGE);
  await aspettaAvvio(page);
  await page.evaluate(() => window.__mgTest.setTab('fbstats'));
  await page.locator('[data-fs-range="30g"]').click();
  const seg = page.locator('[data-and="aperti"] .mg-and-pila .mg-and-seg');
  await expect(seg.first()).toBeVisible();
  expect(await seg.first().getAttribute('title')).not.toContain('Nella fila: 0');
  await expect(seg.first()).toHaveAttribute('title', /non è disponibile/);
});
