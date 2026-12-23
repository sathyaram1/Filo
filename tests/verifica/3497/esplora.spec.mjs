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
const ultima = (h) => h.locator('.dash-bubble-filo').last();
const fermo = (h, ms) => h.waitForTimeout(ms);

test('A chiave propria e modello di Google, interruttore spento e acceso', async ({ app }) => {
  test.setTimeout(120_000);
  await f.prepara(app, { apiKeys: { openrouter: 'sk-or-v1-mia' }, modelliScelti: { image_gen: 'google/gemini-nano-banana-3' } });
  const h = await home(app);
  await chiedi(h, 'disegnami un gatto');
  await fermo(h, 6000);
  console.log('A1', await ultima(h).innerText(), f.stato.immagini.length, f.stato.chatConImmagini.length, JSON.stringify(f.stato.esiti.slice(-1)));
  await h.screenshot({ path: join(SHOTS, 'v-A1.png') });
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ ownKeyAllProviders: true }));
  await chiedi(h, 'disegnami un cane');
  await fermo(h, 6000);
  console.log('A2', await ultima(h).innerText(), JSON.stringify(f.stato.immagini), f.stato.chatConImmagini.length, await foto(h).count());
  await h.screenshot({ path: join(SHOTS, 'v-A2.png') });
});

test('B coi crediti e un modello di OpenAI scelto', async ({ app }) => {
  test.setTimeout(120_000);
  await f.prepara(app, { modelliScelti: { image_gen: 'openai/gpt-image-2' } });
  const h = await home(app);
  await chiedi(h, 'disegnami un gatto');
  await fermo(h, 6000);
  console.log('B', await ultima(h).innerText(), f.stato.immagini.length, JSON.stringify(f.stato.esiti.slice(-1)));
  await h.screenshot({ path: join(SHOTS, 'v-B.png') });
});

test('C due falliti, Riprova sul primo, poi riaperta', async ({ app }) => {
  test.setTimeout(120_000);
  await f.prepara(app);
  const h = await home(app);
  f.stato.esito = 'rotto';
  await chiedi(h, 'disegnami un gatto');
  await expect(h.locator('.dash-riprova-immagine')).toHaveCount(1, { timeout: 20_000 });
  await chiedi(h, 'disegnami un cane');
  await expect(h.locator('.dash-riprova-immagine')).toHaveCount(2, { timeout: 20_000 });
  await h.screenshot({ path: join(SHOTS, 'v-C.png') });
  await h.reload();
  await fermo(h, 3000);
  console.log('C riaperta: bolle', await h.locator('.dash-bubble-filo').count(), 'riprova', await h.locator('.dash-riprova-immagine').count());
  await h.screenshot({ path: join(SHOTS, 'v-C-riaperta.png') });
});

test('D fermata durante il disegno', async ({ app }) => {
  test.setTimeout(120_000);
  await f.prepara(app);
  f.stato.ritardo = 4000;
  const h = await home(app);
  await chiedi(h, 'disegnami un gatto');
  await expect.poll(() => f.stato.immagini.length, { timeout: 20_000 }).toBe(1);
  await h.screenshot({ path: join(SHOTS, 'v-D-attesa.png') });
  await h.locator('#stopBtn').click();
  await fermo(h, 7000);
  console.log('D', await h.locator('#bubbles, .dash-bubbles').first().innerText().catch((e) => String(e)), 'immagini', f.stato.immagini.length, 'speso', f.stato.speso, 'foto', await foto(h).count(), 'chiuse', f.stato.chiuse);
  await h.screenshot({ path: join(SHOTS, 'v-D-fermata.png') });
});

test('E descrizioni strane', async ({ app }) => {
  test.setTimeout(180_000);
  await f.prepara(app);
  const h = await home(app);
  let n = 0;
  for (const d of ['<img src=x onerror="window.__bucato=1"> <b>gatto</b>', '🐘🥚 un elefante rosa che palleggia con delle uova', 'gatto '.repeat(3400)]) {
    await chiedi(h, `disegnami ${d}`);
    await fermo(h, 5000);
    n += 1;
    console.log('E', n, (await ultima(h).innerText()).slice(0, 200), 'foto', await foto(h).count(), 'prompt', String((f.stato.immagini.at(-1) || {}).prompt).slice(0, 60), 'bucato', await h.evaluate(() => window.__bucato || 0));
  }
  await foto(h).first().scrollIntoViewIfNeeded();
  await h.screenshot({ path: join(SHOTS, 'v-E.png') });
});

test('F servita da un escluso', async ({ app }) => {
  test.setTimeout(120_000);
  await f.prepara(app);
  f.stato.servitoDa = 'Google Vertex';
  await app.evaluate(() => { globalThis.__log = []; for (const k of ['warn', 'error']) { const o = console[k]; console[k] = (...a) => { globalThis.__log.push(a.map(String).join(' ')); o(...a); }; } });
  const h = await home(app);
  await chiedi(h, 'disegnami un gatto');
  await fermo(h, 6000);
  console.log('F', await ultima(h).innerText(), 'foto', await foto(h).count(), JSON.stringify(await app.evaluate(() => globalThis.__log)));
  await h.screenshot({ path: join(SHOTS, 'v-F.png') });
});
