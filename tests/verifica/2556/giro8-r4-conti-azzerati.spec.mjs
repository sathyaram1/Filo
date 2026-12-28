// Verifica #2556, giro 8: il tasto «Azzera i conti d'uso» ricorda per conto suo se c'è qualcosa da rimettere.
import { test, expect } from '../../fixtures/electron.mjs';

const metti = (app, conti) => app.evaluate(async (_e, c) => { await globalThis.chrome.storage.local.set({ sn_icon_usi: { giorno: '2026-12-28', conti: c } }); }, conti);
const conti = (app) => app.evaluate(async () => (await globalThis.chrome.storage.local.get('sn_icon_usi')).sn_icon_usi?.conti || {});

test('r4 azzerati, a Preferenze riaperte si rimettono ancora', async ({ app, openTab }) => {
  await metti(app, { 'link:share': 9 });
  const pref = await openTab('filo://preferences/preferences.html#sec-menu-icone');
  await pref.locator('#menuIconeAzzera').click();
  await expect.poll(() => conti(app)).toEqual({});
  await pref.reload();
  await expect(pref.locator('#menuIconeAzzera')).toHaveText('Rimetti i conti di prima');
});

test('r4 rimessi in chat, il tasto delle Preferenze torna ad azzerare', async ({ app, openTab }) => {
  await metti(app, { 'link:share': 9 });
  const pref = await openTab('filo://preferences/preferences.html#sec-menu-icone');
  await pref.locator('#menuIconeAzzera').click();
  await expect.poll(() => conti(app)).toEqual({});
  await app.evaluate(() => globalThis.__filoHandlers.executeFiloAction({ type: 'PULSANTE_PREFERENZE', pulsante: 'rimetti_usi_icone' }, { confirmed: true }));
  await expect.poll(() => conti(app)).toEqual({ 'link:share': 9 });
  await expect(pref.locator('#menuIconeAzzera')).toHaveText('Azzera i conti d\'uso');
});
