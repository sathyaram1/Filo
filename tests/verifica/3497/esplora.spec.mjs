// Esplorazione del giro 1 (da cancellare).
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { accendi, foto } from './finto.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots');
let f;
test.beforeAll(async () => { f = await accendi(); });
test.beforeEach(() => { f.nuovo(); });
test.afterAll(() => f.spegni());

test('L prova di un modello di immagini e registro proprio', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  await f.prepara(app);
  await home(app);
  const o = await openTab('filo://options/options.html');
  await expect(o.locator('#aggiungiScelta')).toBeVisible({ timeout: 20_000 });
  const prove = o.getByRole('button', { name: 'Prova' });
  await prove.nth(1).click();
  await o.waitForTimeout(3000);
  console.log('L prova', JSON.stringify(f.stato.immagini));
  await o.screenshot({ path: join(SHOTS, 'v-L-prova.png') });
  await o.locator('#useDefaultModels, #usaPredefiniti').first().uncheck().catch((e) => console.log('L', String(e).slice(0, 200)));
  await o.waitForTimeout(2500);
  await o.screenshot({ path: join(SHOTS, 'v-L-propri.png'), fullPage: true });
  console.log('L registro', await app.evaluate(async () => { const s = await globalThis.SN_STORAGE.getSettings(); return JSON.stringify({ d: s.useDefaultModels, m: s.models, r: s.modelRegistry }).slice(0, 1500); }));
});

test('M fermata, poi riprendi', async ({ app }) => {
  test.setTimeout(120_000);
  await f.prepara(app, { apiKeys: { openrouter: 'sk-or-v1-mia' }, ownKeyAllProviders: true, modelliScelti: { image_gen: 'google/gemini-nano-banana-3' } });
  f.stato.ritardo = 4000;
  const h = await home(app);
  await chiedi(h, 'disegnami un gatto');
  const quante = () => f.stato.immagini.length + f.stato.chatConImmagini.length;
  await expect.poll(quante, { timeout: 20_000 }).toBe(1);
  await h.locator('#stopBtn').click();
  await h.waitForTimeout(6000);
  await h.screenshot({ path: join(SHOTS, 'v-M-fermata.png') });
  console.log('M fermata', await h.locator('.dash-activity').last().innerText(), 'foto', await foto(h).count(), 'speso', f.stato.speso);
  await h.locator('#sendBtn').click();
  await h.waitForTimeout(8000);
  await h.screenshot({ path: join(SHOTS, 'v-M-ripresa.png') });
  console.log('M ripresa: disegni', quante(), 'foto', await foto(h).count(), 'speso', f.stato.speso);
});
