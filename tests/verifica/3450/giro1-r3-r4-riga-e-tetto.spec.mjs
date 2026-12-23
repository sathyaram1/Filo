// #3450, giro 1, rilievi 3 e 4 — «Annulla tutto» a riga chiusa si vede, un tetto di spesa troppo basso si dice.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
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
  // La riga stessa, o un avviso che parla dell'annullamento: gli altri avvisi della home non contano.
  const come = () => casa.evaluate(() => {
    const r = document.querySelector('.dash-riflessione');
    if (!r) return 'sparita';
    const t = r.querySelector('.dash-pagine-testo');
    return JSON.stringify([r.innerText, r.className, t.className, getComputedStyle(t).textDecorationLine, /annullat/i.test(document.body.innerText)]);
  });
  await casa.mouse.move(5, 5);
  const prima = await come();
  await riga(casa).locator('.dash-pagine-testa').click({ button: 'right' });
  await menuDi(casa).scegli('Annulla tutto');
  await expect.poll(() => parole(app)).toEqual({});
  await expect.poll(come, { timeout: 4000, message: 'la riga chiusa dice ancora «ha imparato 2 parole»' }).not.toBe(prima);
});

test('r4 con un tetto sotto il costo di una chiamata la riflessione non salta la giornata in silenzio', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await prepara(app, [[impara('bollette = enel energia')]], { settings: { riflessione: { spesaMax: 0.01 } } });
  await visita(app, 'Enel Energia, la tua fornitura');
  await aVuoto(app, 'bollette');
  const casa = await home(app);
  await rifletti(app);
  if (await app.evaluate(() => globalThis.__rifl.chiamate.length)) return; // Partita lo stesso: niente da dire.
  const pref = await openTab('filo://preferences/preferences.html#sec-riflessione');
  await expect(pref.locator('#riflessioneStima')).toContainText('al mese');
  const detto = (await riga(casa).count()) > 0 || /bast|basso|non parte|troppo/i.test(await pref.locator('#riflessioneStima').innerText());
  expect(detto, 'né la home né Preferenze dicono che con questo tetto non parte mai').toBe(true);
});
