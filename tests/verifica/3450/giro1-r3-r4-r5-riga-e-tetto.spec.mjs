// #3450, giro 1, rilievi 3, 4 e 5 — «Annulla tutto» a riga chiusa si vede, un tetto troppo basso si dice, la chat sa cosa
// aspetta un sì.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { impara, prepara, visita, rifletti, parole, aVuoto, riga } from './aiuto.mjs';

test('r3 «Annulla tutto» dal tasto destro sulla riga chiusa cambia qualcosa che si vede', async ({ app }) => {
  test.setTimeout(90_000);
  await prepara(app, [[impara('bollette = enel energia'), impara('luce = enel energia')]]);
  await visita(app, 'Enel Energia, la tua fornitura');
  await aVuoto(app, 'bollette');
  await aVuoto(app, 'luce');
  const casa = await home(app);
  await rifletti(app);
  await expect(riga(casa)).toHaveCount(1);
  const come = () => casa.evaluate(() => {
    const r = document.querySelector('.dash-riflessione');
    const t = r.querySelector('.dash-pagine-testo');
    return JSON.stringify([document.body.innerText, r.className, t.className, getComputedStyle(t).textDecorationLine]);
  });
  await casa.mouse.move(5, 5);
  const prima = await come();
  await riga(casa).locator('.dash-pagine-testa').click({ button: 'right' });
  await menuDi(casa).scegli('Annulla tutto');
  await expect.poll(() => parole(app)).toEqual({});
  await casa.waitForTimeout(1500);
  console.log('PRIMA', prima, '\nDOPO', await come());
  await casa.screenshot({ path: 'tests/.shots/v3450/annulla-tutto.png' });
  await expect.poll(come, { timeout: 4000, message: 'la riga chiusa dice ancora «ha imparato 2 parole»' }).not.toBe(prima);
});

test('r4 con un tetto sotto il costo di una chiamata la riflessione non salta la giornata in silenzio', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await prepara(app, [[impara('bollette = enel energia')]], { settings: { riflessione: { spesaMax: 0.01 } } });
  await visita(app, 'Enel Energia, la tua fornitura');
  await aVuoto(app, 'bollette');
  const casa = await home(app);
  await rifletti(app);
  expect(await app.evaluate(() => globalThis.__rifl.chiamate.length)).toBe(0);
  const pref = await openTab('filo://preferences/preferences.html#sec-riflessione');
  await expect(pref.locator('#riflessioneStima')).toContainText('al mese');
  const detto = (await riga(casa).count()) > 0 || /bast|basso|non parte|troppo/i.test(await pref.locator('#riflessioneStima').innerText());
  expect(detto, 'né la home né Preferenze dicono che con questo tetto non parte mai').toBe(true);
});

test('r5 la chat sa quali proposte della riflessione aspettano un sì', async ({ app }) => {
  test.setTimeout(90_000);
  await prepara(app, [[impara('bollette = enel energia')]], { settings: { autonomia: { livello: 'conservativo' } } });
  await visita(app, 'Fornitura di casa Enel Energia');
  await aVuoto(app, 'bollette');
  const casa = await home(app);
  await rifletti(app);
  await expect(riga(casa)).toHaveCount(1);
  await modelloFinto(app, [{ text: 'Ecco.' }]);
  await casa.locator('#input').fill('cosa mi hai preparato stanotte?');
  await casa.locator('#input').press('Enter');
  await expect(casa.locator('.dash-bubble', { hasText: 'Ecco.' })).toBeVisible();
  const richiesta = JSON.stringify(await app.evaluate(() => globalThis.__chatFinta_calls[0]));
  for (const m of richiesta.matchAll(/bollette/g)) console.log('QUI', richiesta.slice(Math.max(0, m.index - 250), m.index + 150));
  expect(richiesta).toMatch(/bollette/);
});
