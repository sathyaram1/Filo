// #1381.1 giro 2: esplorazione delle porte rimaste.

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { configura, conversazione, apriPronta, chiedi, chiamate } from './aiuto.mjs';

const popupAperti = (app) => app.windows().filter((w) => { try { return !w.isClosed() && w.url().startsWith('data:text/html'); } catch (_) { return false; } });

test('menu App apre la Chat pura', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await shell.evaluate(() => document.getElementById('nav-apps').click());
  await expect.poll(() => popupAperti(app).length).toBe(1);
  const popup = popupAperti(app)[0];
  await popup.waitForSelector('.item .lbl');
  await popup.locator('.item', { hasText: 'Chat pura' }).click();
  await expect.poll(() => app.windows().some((w) => { try { return w.url().startsWith('filo://chatpura'); } catch (_) { return false; } }), { timeout: 10_000 }).toBe(true);
});

test('ultima domanda lunga: il riferimento porta la risposta', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await configura(app);
  const doc = `${'Riga del documento incollato. '.repeat(3000)}`;
  await conversazione(app, 'Riassunto documento', [[`Riassumi questo: ${doc}`, 'RIASSUNTO-XYZ il documento parla di righe.']]);
  const page = await apriPronta(openTab, 'nuova');
  const voce = page.locator('.cp-voce[data-id]', { hasText: 'Riassunto documento' });
  await voce.hover();
  await page.waitForTimeout(400);
  await voce.dragTo(page.locator('#domanda'));
  await expect(page.locator('#riferimenti .cp-rif b')).toHaveText('Riassunto documento');
  await chiedi(page, 'Continua dal riassunto');
  await expect.poll(async () => (await chiamate(app)).length, { timeout: 10_000 }).toBe(1);
  const domanda = (await chiamate(app)).at(-1).messages.at(-1).content;
  expect(domanda).toContain('RIASSUNTO-XYZ');
});

test('riferimento dentro riferimento: un gettone solo', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await configura(app);
  await conversazione(app, 'Prima', [['Domanda A', 'Risposta A']]);
  const page = await apriPronta(openTab, 'nuova');
  const a = page.locator('.cp-voce[data-id]', { hasText: 'Prima' });
  await a.hover();
  await page.waitForTimeout(400);
  await a.dragTo(page.locator('#domanda'));
  await chiedi(page, 'Seconda conv');
  await expect.poll(async () => (await chiamate(app)).length, { timeout: 10_000 }).toBe(1);
  await expect(page.locator('.cp-risposta').first()).toHaveAttribute('data-stato', 'ok', { timeout: 10_000 });
  // rinomina la seconda
  await page.locator('#nuova').click();
  const b = page.locator('.cp-voce[data-id]', { hasText: 'Seconda conv' });
  await b.hover();
  await page.waitForTimeout(600);
  await b.dragTo(page.locator('#domanda'));
  await expect(page.locator('#riferimenti .cp-rif')).toHaveCount(1);
  await chiedi(page, 'Terza');
  await expect.poll(async () => (await chiamate(app)).length, { timeout: 10_000 }).toBe(2);
  await expect(page.locator('.cp-turno')).toHaveCount(1);
  await page.screenshot({ path: 'tests/.shots/v1381-annidati.png' });
  await expect(page.locator('.cp-turno .cp-domanda .cp-rif')).toHaveCount(1);
});

test('Rifai, freccia indietro, Annulla', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await configura(app);
  await app.evaluate(() => {
    let n = 0;
    const prima = globalThis.SN_PROVIDERS.streamCompleteWithFallback;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async (o) => {
      n += 1;
      const r = await prima({ ...o, onDelta: (d) => o.onDelta && o.onDelta(`${d} n${n}`) });
      return { ...r, text: `${r.text} n${n}` };
    };
  });
  const page = await apriPronta(openTab, 'nuova');
  await chiedi(page, 'Dimmi');
  const cella = page.locator('.cp-risposta').first();
  await expect(cella).toContainText('n1', { timeout: 10_000 });
  await cella.click({ button: 'right' });
  await menuDi(page).voce('Rifai la risposta').click();
  await expect(cella).toContainText('n2', { timeout: 10_000 });
  await cella.locator('.cp-tentativi button[title="Risposta di prima"]').click();
  await expect(cella).toContainText('n1');
  await page.locator('#esito button', { hasText: 'Annulla' }).click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'tests/.shots/v1381-annulla.png' });
  await expect(page.locator('#esito')).not.toContainText('Non ci sono riuscito');
  await expect(cella.locator('.cp-tentativi')).toHaveCount(0);
});
