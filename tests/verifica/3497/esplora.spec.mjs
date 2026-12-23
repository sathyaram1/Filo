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

test('N chiave propria: Google e OpenAI scelti in Opzioni, poi la chat', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  await f.prepara(app, { apiKeys: { openrouter: 'sk-or-v1-mia' } });
  const h = await home(app);
  const o = await openTab('filo://options/options.html');
  await o.locator('#aggiungiScelta').selectOption('image_gen', { timeout: 20_000 });
  const riga = o.locator('.sn-scelta-row[data-action="image_gen"]');
  await riga.locator('.sn-chain-input').first().fill('google/gemini-nano-banana-3');
  await o.keyboard.press('Tab');
  await o.waitForTimeout(2500);
  await o.screenshot({ path: join(SHOTS, 'v-N-opz.png') });
  console.log('N scelta', JSON.stringify(await riga.innerText()).slice(-300), await app.evaluate(async () => JSON.stringify((await globalThis.SN_STORAGE.getSettings()).modelliScelti)));
  await chiedi(h, 'disegnami un gatto');
  await h.waitForTimeout(7000);
  console.log('N chat', await h.locator('.dash-bubble-filo').last().innerText(), JSON.stringify(f.stato.immagini.map((i) => i.model)), JSON.stringify(f.stato.esiti.slice(-1)));
});

test('O solo pesi aperti e FLUX alta scelta', async ({ app }) => {
  test.setTimeout(120_000);
  await f.prepara(app, { openWeightsOnly: true, modelliScelti: { image_gen: 'flux-alta' } });
  const h = await home(app);
  await chiedi(h, 'disegnami un gatto');
  await h.waitForTimeout(6000);
  console.log('O', await h.locator('.dash-bubble-filo').last().innerText(), JSON.stringify(f.stato.immagini.map((i) => i.model)), JSON.stringify(f.stato.esiti.slice(-1)));
});
