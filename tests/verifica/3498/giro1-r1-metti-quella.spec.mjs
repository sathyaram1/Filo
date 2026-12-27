// r1 — «metti la terza» e «mettila come sfondo» chieste a parole, su immagini che Filo ha appena mostrato in chat.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { confirmText, clickConfirm } from '../../helpers/confirm.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { cerca, strumento, servizi, token, miniature, esiti } from './servizi.mjs';

const fatto = (h, t) => expect(h.locator('.dash-bubble-filo', { hasText: t }).last()).toBeVisible({ timeout: 60_000 });
const seChiedeSi = async (h) => { await h.waitForTimeout(2500); if (await confirmText(h)) { await clickConfirm(h, 'ok'); await h.waitForTimeout(1500); } };

test('r1a «metti la terza» fra le alternative mostrate la mette', async ({ app }) => {
  test.setTimeout(120_000);
  const h = await home(app);
  await servizi(app, [cerca('natural landscape'), { text: 'Ecco un prato.' }]);
  await chiedi(h, 'metti uno sfondo naturalistico');
  await fatto(h, 'Ecco un prato.');
  await expect(miniature(h)).toHaveCount(5);
  const terza = await miniature(h).nth(2).getAttribute('src');
  const id = await app.evaluate((_e, src) => [...globalThis.__filoImmaginiDelleRisposte.giaViste()].find(([, v]) => v.src === src)[0], terza);
  await servizi(app, [strumento('impostazioni', { azione: 'aspetto', token: 'home.sfondo', valore: id }), { text: 'Messa la terza.' }]);
  await chiedi(h, 'metti la terza');
  await seChiedeSi(h);
  console.log('ESITO', JSON.stringify((await esiti(app)).slice(-1)));
  expect(await token(app)).toBe(terza);
});

test('r1b una foto trovata in chat si mette come sfondo, a parole o col tasto destro', async ({ app }) => {
  test.setTimeout(120_000);
  const h = await home(app);
  await servizi(app, [strumento('web', { azione: 'immagini', query: 'cat' }), { text: 'Gatti.\n\n[[immagini: i1, i2]]' }]);
  await app.evaluate(() => { globalThis.__filoImmaginiDelleRisposte._dip.commons = async () => [0, 1].map((k) => ({ immagine: `https://upload.wikimedia.org/f-${k}.jpg`, titolo: `Gatto ${k}`, sito: 'commons.wikimedia.org', pagina: `https://commons.wikimedia.org/wiki/File:F_${k}.jpg` })); });
  await chiedi(h, 'trovami una foto di un gatto');
  await fatto(h, 'Gatti.');
  const foto = h.locator('.filo-galleria-img').first();
  await expect(foto).toBeVisible({ timeout: 10_000 });
  await foto.click({ button: 'right' });
  await expect(menuDi(h).principale).toBeVisible({ timeout: 8000 });
  const voci = await menuDi(h).voci.evaluateAll((vs) => vs.map((v) => v.textContent.trim()));
  await h.keyboard.press('Escape');
  await servizi(app, [strumento('impostazioni', { azione: 'aspetto', token: 'home.sfondo', valore: 'i1' }), { text: 'Messa.' }]);
  await chiedi(h, 'mettila come sfondo');
  await seChiedeSi(h);
  console.log('ESITO', JSON.stringify((await esiti(app)).slice(-1)), 'MENU', voci.join(' | '));
  expect({ parole: !!(await token(app)), tastoDestro: voci.includes('Metti come sfondo') }).toEqual({ parole: true, tastoDestro: true });
});
