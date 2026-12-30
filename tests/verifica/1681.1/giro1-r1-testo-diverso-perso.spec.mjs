// #1681.1 — due riquadri aperti con due segnalazioni diverse: mandata una, l'altra deve restare dov'è.
import { test, expect } from '../../fixtures/electron.mjs';
import { nelMondoDiFilo, statoDi, clicca, scrivi, tastieraDi } from '../../helpers/riquadri.mjs';

const reteFinta = (app) => app.evaluate(() => {
  globalThis.__partiti = [];
  globalThis.SN_FEEDBACK.submit = async (p) => { globalThis.__partiti.push(p.text); return { id: 'fb-1', seq: 1, failed: [] }; };
});
const partiti = (app) => app.evaluate(() => globalThis.__partiti);
const attiva = (app, inizio) => app.evaluate(({ BrowserWindow }, inizio) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  tm.activate(tm.tabs.find((t) => t.view.webContents.getURL().startsWith(inizio)).id);
}, inizio);

test('r1 pagine di Filo: mandata la segnalazione di una scheda, quella diversa scritta nell\'altra resta', async ({ app, openTab }) => {
  await reteFinta(app);
  const uno = await openTab('filo://history/history.html');
  const due = await openTab('filo://options/options.html');
  for (const p of [uno, due]) {
    await p.waitForFunction(() => !!window.SN_FEEDBACK_UI, null, { timeout: 8_000 });
    await p.evaluate(() => window.SN_FEEDBACK_UI.open());
  }
  await attiva(app, 'filo://history');
  await uno.locator('.sn-fb-text').fill('La cronologia non si apre');
  await uno.waitForTimeout(600);
  await attiva(app, 'filo://options');
  await due.locator('.sn-fb-text').fill('Il tema scuro è troppo chiaro');
  await due.waitForTimeout(600);
  await due.locator('.sn-fb-send').click();
  await expect.poll(() => partiti(app), { timeout: 12_000 }).toEqual(['Il tema scuro è troppo chiaro']);
  await uno.waitForTimeout(800);
  await expect(uno.locator('.sn-fb-text')).toHaveValue('La cronologia non si apre');
});

test('r1 stesso sito: riscritta e mandata la bozza ritrovata nella seconda scheda, il testo della prima resta', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await reteFinta(app);
  const html = '<!doctype html><html><head><meta charset="utf-8"></head><body><p>Sito</p></body></html>';
  const apri = async (p) => {
    await nelMondoDiFilo(app, p, () => globalThis.SN_FEEDBACK_UI.open());
    await expect.poll(() => statoDi(app, p, '.sn-fb-text')).not.toBeNull();
  };
  const valore = async (p) => (await statoDi(app, p, '.sn-fb-text'))?.valore;
  const uno = await testServer.openReady(openTab, html);
  await apri(uno);
  await scrivi(app, uno, '.sn-fb-text', 'Il carrello si svuota');
  await uno.waitForTimeout(600);
  const due = await testServer.openReady(openTab, html);
  await apri(due);
  await expect.poll(() => valore(due)).toBe('Il carrello si svuota');
  const tasti = (await tastieraDi(app, due)).keyboard;
  await tasti.press('ControlOrMeta+a');
  await tasti.type('Le foto non si ingrandiscono');
  await due.waitForTimeout(600);
  await clicca(app, due, '.sn-fb-send');
  await expect.poll(() => partiti(app), { timeout: 12_000 }).toEqual(['Le foto non si ingrandiscono']);
  await due.waitForTimeout(800);
  expect(await valore(uno)).toBe('Il carrello si svuota');
});
