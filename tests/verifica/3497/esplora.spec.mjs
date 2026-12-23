// Esplorazione del giro 1 (da cancellare).
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { accendi } from './finto.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots');
let f;
test.beforeAll(async () => { f = await accendi(); });
test.beforeEach(() => { f.nuovo(); });
test.afterAll(() => f.spegni());

test('G preferenze e opzioni', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  await f.prepara(app);
  await home(app);
  const p = await openTab('filo://preferences/preferences.html');
  await expect(p.locator('#creaImmagini')).toBeChecked({ timeout: 10_000 });
  await p.locator('#creaImmagini').scrollIntoViewIfNeeded();
  await p.screenshot({ path: join(SHOTS, 'v-G-pref.png') });
  const o = await openTab('filo://options/options.html');
  await o.locator('#aggiungiScelta').selectOption('image_gen', { timeout: 20_000 });
  const riga = o.locator('.sn-scelta-row[data-action="image_gen"]');
  await expect(riga).toContainText(/crediti/, { timeout: 15_000 });
  await riga.scrollIntoViewIfNeeded();
  console.log('G riga', JSON.stringify(await riga.innerText()));
  await o.screenshot({ path: join(SHOTS, 'v-G-opz.png') });
  await riga.locator('.sn-chain-input').first().click();
  await o.waitForTimeout(800);
  await o.screenshot({ path: join(SHOTS, 'v-G-opz-menu.png') });
  await riga.locator('.sn-chain-input').first().fill('flux');
  await o.waitForTimeout(800);
  await o.screenshot({ path: join(SHOTS, 'v-G-opz-flux.png') });
  await riga.locator('.sn-chain-input').first().fill('openai/gpt-image-2');
  await o.keyboard.press('Tab');
  await o.waitForTimeout(1500);
  console.log('G riga openai', JSON.stringify(await riga.innerText()), await app.evaluate(async () => JSON.stringify((await globalThis.SN_STORAGE.getSettings()).modelliScelti)));
  await o.emulateMedia({ colorScheme: 'dark' });
  await o.screenshot({ path: join(SHOTS, 'v-G-opz-openai.png') });
});

test('H gestione, modelli predefiniti', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  await f.prepara(app);
  await home(app);
  const m = await openTab('filo://manage/manage.html');
  await m.waitForTimeout(4000);
  await m.screenshot({ path: join(SHOTS, 'v-H.png') });
});

test('I due immagini, una rotta', async ({ app }) => {
  test.setTimeout(120_000);
  await f.prepara(app);
  const h = await home(app);
  f.stato.rotte = ['un gatto'];
  await chiedi(h, 'disegnami un gatto + un cane');
  await h.waitForTimeout(6000);
  await h.screenshot({ path: join(SHOTS, 'v-I.png') });
  console.log('I', await h.locator('.dash-bubble-filo').last().innerText(), f.stato.immagini.map((i) => `${i.model} ${i.prompt}`));
});
