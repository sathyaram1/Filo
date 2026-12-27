// #2557 dopo il secondo riallineamento: l'interruttore e le voci nascoste (#1257) insieme alla copia completa, alla
// guardia degli altri programmi e alla scelta di cosa entra.

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { apriCronologia, htmlNegliAppunti } from '../../helpers/cronologiaAppunti.mjs';
import { newtabPage, configureModel, copione, ripristina } from '../../helpers/copione.mjs';

const daFuori = (app, testo) => app.evaluate(({ clipboard }, t) => clipboard.writeText(t), testo);
const voci = (app) => app.evaluate(async () => (await globalThis.__filoAppunti.leggi())
  .map((v) => ({ text: v.text || v.description, da: v.da, html: v.html || '', nascosta: !!v.nascosta })));
const righe = (p) => p.locator('#sec-clip-list .sn-clip-item');
const scelte = (app) => app.evaluate(async () => {
  const s = await globalThis.SN_STORAGE.getSettings();
  return [s.security.cronologiaAppunti, s.appuntiDa];
});
const PAGINA = '<!doctype html><html><body style="padding:40px"><p><a id="l" href="https://esempio.test/a">leggi di più</a></p>'
  + '<div id="ricco" contenteditable style="border:1px solid;min-height:40px;width:420px"></div>'
  + '<input id="url" type="url" style="width:420px"><input id="campo" style="width:420px"></body></html>';

async function chiedi(app, home, valore, frase) {
  await copione(app, [
    { strumenti: [{ id: `c${Date.now()}`, name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify({ chiave: 'cronologia_appunti', valore }) }] },
    { testo: frase },
  ]);
  await home.bringToFront();
  await home.locator('#input').fill(`${frase}?`);
  await home.locator('#input').press('Enter');
}

test('una voce nascosta: fuori dal menu Incolla, si ricopia da Sicurezza con le sue forme restando nascosta, ricopiata altrove torna in vista', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const sec = await openTab('filo://security/');
  await app.evaluate(async () => {
    const A = globalThis.__filoAppunti;
    await A.aggiungi({ type: 'text', text: 'vedi il sito', html: 'vedi <a href="https://esempio.test/">il sito</a>' }, { da: 'sito:esempio.test' });
    await A.aggiungi({ type: 'text', text: 'altra' }, { da: 'filo' });
    const v = (await A.leggi()).find((x) => x.text === 'vedi il sito');
    await A.nascondi([A.chiaveDi(v)], Date.now());
    A.annuncia();
  });
  await expect(righe(sec)).toHaveCount(1);
  const pagina = await testServer.openReady(openTab, PAGINA);
  await daFuori(app, 'di fuori');
  await expect.poll(async () => (await voci(app)).length).toBe(3);
  expect((await apriCronologia(app, pagina, '#campo')).voci.map((v) => v.testo)).toEqual(['di fuori', 'altra']);

  await sec.bringToFront();
  await sec.locator('#sec-clip-hidden-btn').click();
  await expect(righe(sec)).toHaveCount(3);
  await sec.locator('#sec-clipboard').screenshot({ path: 'tests/.shots/2557-g7-nascoste.png' });
  await righe(sec).filter({ hasText: 'vedi il sito' }).locator('.sn-clip-copy').click();
  await expect.poll(() => htmlNegliAppunti(app)).toContain('<a href="https://esempio.test/">il sito</a>');
  await sec.waitForTimeout(2_500);
  let ora = await voci(app);
  expect(ora.filter((v) => v.text === 'vedi il sito')).toHaveLength(1);
  expect(ora.find((v) => v.text === 'vedi il sito')).toMatchObject({ nascosta: true, da: 'sito:esempio.test' });

  await daFuori(app, 'intermezzo');
  await expect.poll(async () => (await voci(app))[0].text, { timeout: 6_000 }).toBe('intermezzo');
  await daFuori(app, 'vedi il sito');
  await expect.poll(async () => (await voci(app))[0], { timeout: 6_000 }).toMatchObject({ text: 'vedi il sito', da: 'programma', nascosta: false });
  ora = await voci(app);
  expect(ora.filter((v) => v.text === 'vedi il sito')).toHaveLength(1);
});

test('spenta in Sicurezza si copia un link e si incolla ancora per campo, senza lasciare voci; riaccesa a parole tiene «solo Filo»', async ({ app, openTab, testServer }) => {
  test.setTimeout(150_000);
  await configureModel(app);
  const home = await newtabPage(app);
  const sec = await openTab('filo://security/');
  await sec.locator('#sec-clip-scelta').selectOption('filo');
  await expect.poll(() => scelte(app)).toEqual([true, 'filo']);
  await sec.locator('#sec-clipboard').scrollIntoViewIfNeeded();
  for (const tema of ['light', 'dark']) {
    await sec.emulateMedia({ colorScheme: tema });
    await sec.locator('#sec-clipboard').screenshot({ path: `tests/.shots/2557-g7-accesa-${tema}.png` });
  }
  await sec.locator('#sec-clip-tieni').click();
  await expect.poll(() => scelte(app)).toEqual([false, 'filo']);
  await sec.locator('#sec-clipboard').screenshot({ path: 'tests/.shots/2557-g7-spenta.png' });

  const p = await testServer.openReady(openTab, PAGINA);
  await p.locator('#l').click({ button: 'right' });
  await menuDi(p).icona('copy').first().click().catch(async () => { await p.keyboard.press('Escape'); });
  if ((await app.evaluate(({ clipboard }) => clipboard.readText())) !== 'https://esempio.test/a') {
    await p.locator('#l').click({ button: 'right' });
    await menuDi(p).icona('share').first().click();
  }
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe('https://esempio.test/a');
  for (const c of ['#ricco', '#url', '#campo']) {
    await p.locator(c).click({ button: 'right' });
    await menuDi(p).incolla.click();
    await p.waitForTimeout(400);
  }
  await expect(p.locator('#url')).toHaveValue('https://esempio.test/a');
  await expect(p.locator('#campo')).toHaveValue('https://esempio.test/a');
  await expect(p.locator('#ricco a')).toHaveText('leggi di più');
  await daFuori(app, 'altrove a spenta');
  await p.waitForTimeout(2_200);
  expect(await voci(app)).toEqual([]);

  await chiedi(app, home, true, 'Riaccesa');
  const ok = home.locator('.dash-action-btn-primary').last();
  await expect.poll(async () => {
    if ((await scelte(app))[0]) return true;
    if (await ok.isVisible().catch(() => false)) await ok.click().catch(() => {});
    const { clickConfirm } = await import('../../helpers/confirm.mjs');
    await clickConfirm(home, 'ok', { timeout: 500 }).catch(() => {});
    return (await scelte(app))[0];
  }, { timeout: 20_000 }).toBe(true);
  expect(await scelte(app)).toEqual([true, 'filo']);
  await sec.bringToFront();
  await expect(sec.locator('#sec-clip-tieni')).toBeChecked();
  await expect(sec.locator('#sec-clip-scelta')).toBeVisible();
  await expect(sec.locator('#sec-clip-scelta')).toHaveValue('filo');
  await daFuori(app, 'altrove a solo Filo');
  await sec.waitForTimeout(2_200);
  expect(await voci(app)).toEqual([]);

  await chiedi(app, home, false, 'Spenta');
  await expect.poll(() => scelte(app), { timeout: 15_000 }).toEqual([false, 'filo']);
  await sec.bringToFront();
  await expect(sec.locator('#sec-clip-scelta')).toBeHidden();
  await ripristina(app);
});
