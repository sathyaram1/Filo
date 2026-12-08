// Verifica #2958, giro 1: la proposta «Apri da un altro paese» accettata con la tastiera, l'altra strada del sì.

import { test, expect } from '../../fixtures/electron.mjs';
import { confermaSopraPagina, confirmState, aspettaConfermaPronta } from '../../helpers/confirm.mjs';

test.setTimeout(60_000);

test('proposta «Apri da un altro paese»: Tab fino al sì e Invio la accetta come il clic', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, '<p>Contenuto non disponibile nel tuo paese</p>');
  await app.evaluate(({ BrowserWindow }) => {
    globalThis.__geo = [];
    const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs;
    tm.geoProposeAccept = (tabId, country) => { globalThis.__geo.push(['apri', country]); return { ok: true }; };
    tm.geoProposeDismiss = () => { globalThis.__geo.push(['no']); return { ok: true }; };
    const t = tm.tabs.find((x) => x.id === tm.activeId);
    t.view.webContents.send('filo:broadcast', { type: 'geo_propose', country: 'us', countryLabel: 'Stati Uniti' });
  });
  const sopra = await confermaSopraPagina(app);
  expect(await confirmState(sopra)).toMatchObject({ okLabel: 'Apri da Stati Uniti' });
  await aspettaConfermaPronta(sopra);
  // Il fuoco non parte mai su OK (#592): ci si arriva col Tab, dopo «No».
  await sopra.keyboard.press('Tab');
  await sopra.keyboard.press('Tab');
  await sopra.keyboard.press('Enter');
  await expect.poll(() => app.evaluate(() => globalThis.__geo)).toEqual([['apri', 'us']]);
});

test('proposta «Apri da un altro paese»: «No» dell’utente non apre niente', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, '<p>Contenuto non disponibile nel tuo paese</p>');
  await app.evaluate(({ BrowserWindow }) => {
    globalThis.__geo = [];
    const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs;
    tm.geoProposeAccept = (tabId, country) => { globalThis.__geo.push(['apri', country]); return { ok: true }; };
    tm.geoProposeDismiss = () => { globalThis.__geo.push(['no']); return { ok: true }; };
    const t = tm.tabs.find((x) => x.id === tm.activeId);
    t.view.webContents.send('filo:broadcast', { type: 'geo_propose', country: 'us', countryLabel: 'Stati Uniti' });
  });
  const sopra = await confermaSopraPagina(app);
  await aspettaConfermaPronta(sopra);
  const p = await sopra.evaluate(() => window.SN_CONFIRM_UI._test.point('cancel'));
  await sopra.mouse.click(p.x, p.y);
  await expect.poll(() => app.evaluate(() => globalThis.__geo)).toEqual([['no']]);
});
