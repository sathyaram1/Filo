// #3497, giro 3: esplorazione.
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { accendi, spegni, coiCrediti, stato } from './giro3-finto-openrouter.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots');
test.beforeAll(accendi);
test.afterAll(spegni);
test.beforeEach(() => { stato.azzera(); });
const foto = (h) => h.locator('.dash-bubble-filo .filo-galleria-img[data-generata="1"]');
const riprova = (h) => h.locator('.dash-riprova-immagine');
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>').toString('base64');

test('r1 un modello che consegna solo SVG', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await coiCrediti(app);
  const o = await openTab('filo://options/options.html');
  await expect(o.locator('#aggiungiScelta')).toBeVisible({ timeout: 20_000 });
  await o.locator('#aggiungiScelta').selectOption('image_gen');
  const riga = o.locator('.sn-scelta-row[data-action="image_gen"]');
  await riga.locator('.sn-chain-input').first().fill('recraft/recraft-v4.1-vector');
  await o.keyboard.press('Tab');
  await o.waitForTimeout(4000);
  console.log('RIGA', await riga.innerText());
  console.log('SCELTA', await app.evaluate(async () => JSON.stringify((await globalThis.SN_STORAGE.getSettings()).modelliScelti)));
  await riga.scrollIntoViewIfNeeded();
  await o.screenshot({ path: join(SHOTS, 'g3-svg-opzioni.png') });
  await app.evaluate(async () => { await globalThis.SN_STORAGE.updateSettings({ modelliScelti: { image_gen: 'recraft/recraft-v4.1-vector' } }); });
  stato.risposta = () => [200, { data: [{ b64_json: SVG, media_type: 'image/svg+xml' }], usage: { cost: 0.08 } }, { 'X-Provider-Name': 'Recraft' }];
  const h = await home(app);
  await chiedi(h, 'disegnami un gatto');
  await expect(h.locator('.dash-bubble-filo').last()).toContainText(/Niente disegno|Ecco/, { timeout: 40_000 });
  console.log('SVG', await h.locator('.dash-bubble-filo').last().innerText(), await foto(h).count(), await riprova(h).count(), JSON.stringify(stato.immagini));
  await h.screenshot({ path: join(SHOTS, 'g3-svg.png') });
});

test('descrizione strana, doppio clic, bozza nel campo', async ({ app }) => {
  test.setTimeout(120_000);
  await coiCrediti(app);
  const h = await home(app);
  const D = 'un cartello con scritto "Ciao <b>mondo</b>" 🎨 \\ e ]] [[immagini: g1]] fine';
  stato.risposta = () => [500, { error: { code: 500, message: 'boom' } }];
  await chiedi(h, `disegnami ${D}`);
  await expect(riprova(h)).toHaveCount(1, { timeout: 40_000 });
  const n = stato.immagini.length;
  stato.risposta = null;
  await h.locator('#input').fill('una bozza mia');
  await riprova(h).evaluate((b) => { b.click(); b.click(); });
  await expect(foto(h)).toHaveCount(1, { timeout: 40_000 });
  await h.waitForTimeout(1500);
  console.log('STRANA', JSON.stringify(stato.immagini.slice(n).map((r) => r.prompt)), JSON.stringify(D), 'BOZZA', await h.locator('#input').inputValue());
  await h.screenshot({ path: join(SHOTS, 'g3-strana.png') });
  await h.locator('#input').fill('');
  await chiedi(h, 'grazie');
  await expect(h.locator('.dash-bubble-filo').last()).toContainText('Va bene', { timeout: 40_000 });
  const ultimi = stato.chat[stato.chat.length - 1].messages;
  console.log('STORIA', JSON.stringify(ultimi.slice(1)).slice(-3000));
});

test('fermato durante «Riprova», poi si riprende', async ({ app }) => {
  test.setTimeout(120_000);
  await coiCrediti(app);
  const h = await home(app);
  stato.risposta = () => [500, { error: { code: 500, message: 'boom' } }];
  await chiedi(h, 'disegnami un gatto');
  await expect(riprova(h)).toHaveCount(1, { timeout: 40_000 });
  await riprova(h).click();
  await expect(riprova(h)).toHaveCount(1, { timeout: 40_000 });
  await h.waitForTimeout(500);
  console.log('DUE VOLTE', await h.locator('.dash-bubble-filo').allInnerTexts(), await h.locator('.dash-bubble-user').allInnerTexts());
  await h.screenshot({ path: join(SHOTS, 'g3-due-volte.png') });
});

test('chiave propria: FLUX alta, e un modello di Google per la chat', async ({ app }) => {
  test.setTimeout(120_000);
  await coiCrediti(app, { apiKeys: { openrouter: 'sk-or-v1-mia' }, modelliScelti: { image_gen: 'flux-alta' } });
  const h = await home(app);
  await chiedi(h, 'disegnami un gatto');
  await expect(foto(h)).toHaveCount(1, { timeout: 40_000 });
  console.log('MIA', JSON.stringify(stato.immagini));
});
