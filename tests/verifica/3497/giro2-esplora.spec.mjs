// #3497, giro 2 — esplorazione: cosa legge l'utente per ogni rifiuto, chat riaperta, stime, prove dei modelli.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { accendi, spegni, coiCrediti, stato, FLUX, KLEIN } from './giro2-finto-openrouter.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots');
mkdirSync(SHOTS, { recursive: true });
test.beforeAll(accendi);
test.afterAll(spegni);
test.beforeEach(() => { stato.azzera(); });

const bolla = (h) => h.locator('.dash-bubble-filo').last();
const riprova = (h) => h.locator('.dash-riprova-immagine');

const CASI = {
  moderazione: [403, { error: { code: 403, message: 'Input was flagged by moderation', metadata: { reasons: ['violence'], flagged_input: 'un gatto', provider_name: 'Black Forest Labs' } } }],
  moderazione400: [400, { error: { code: 400, message: 'Provider returned error', metadata: { raw: '{"status":"Request Moderated","details":{"Moderation Reasons":["x"]}}', provider_name: 'Black Forest Labs' } } }],
  guardrail: [404, { error: { code: 404, message: 'No endpoints available matching your guardrail restrictions and data policy. Configure: https://openrouter.ai/settings/privacy' } }],
  giu: [502, { error: { code: 502, message: 'Provider returned error' } }],
  router500: [500, { error: { code: 500, message: 'Internal Server Error' } }],
  troppe: [429, { error: { code: 429, message: 'Rate limited' } }],
  parametro: [400, { error: { code: 400, message: 'unsupported parameter: quality' } }],
};
for (const [nome, risposta] of Object.entries(CASI)) {
  test(`frase: ${nome}`, async ({ app }) => {
    test.setTimeout(120_000);
    await coiCrediti(app);
    const h = await home(app);
    stato.risposta = risposta;
    await chiedi(h, 'disegnami un gatto');
    await expect(bolla(h)).toContainText('Niente disegno: ', { timeout: 40_000 });
    await h.waitForTimeout(500);
    console.log(`[frase ${nome}] ${(await bolla(h).innerText()).replace(/\s+/g, ' ')} | Riprova: ${await riprova(h).count()} | chiamate: ${stato.immagini.map((r) => r.model).join(', ')}`);
    await h.screenshot({ path: join(SHOTS, `3497v2-${nome}.png`) });
  });
}

test('chiave propria: guardrail e Google senza interruttore', async ({ app }) => {
  test.setTimeout(120_000);
  await coiCrediti(app, { apiKeys: { openrouter: 'sk-or-v1-mia' }, modelliScelti: { image_gen: 'google/gemini-3-pro-image' } });
  const h = await home(app);
  await chiedi(h, 'disegnami un gatto');
  await expect(bolla(h)).toContainText('Niente disegno: ', { timeout: 40_000 });
  console.log(`[google propria] ${(await bolla(h).innerText()).replace(/\s+/g, ' ')} | Riprova: ${await riprova(h).count()} | ${stato.immagini.length}`);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ modelliScelti: {} }));
  stato.risposta = CASI.guardrail;
  await chiedi(h, 'disegnami un cane');
  await expect(h.locator('.dash-bubble-filo')).toHaveCount(2, { timeout: 40_000 });
  await expect(bolla(h)).toContainText('Niente disegno: ', { timeout: 40_000 });
  console.log(`[guardrail propria] ${(await bolla(h).innerText()).replace(/\s+/g, ' ')} | Riprova: ${await riprova(h).count()}`);
});

test('riaperta', async ({ app }) => {
  test.setTimeout(120_000);
  await coiCrediti(app);
  const h = await home(app);
  stato.risposta = CASI.giu;
  await chiedi(h, 'disegnami un gatto');
  await expect(riprova(h)).toHaveCount(1, { timeout: 40_000 });
  const id = await app.evaluate(() => globalThis.SN_FILO_CHATS.list().then((l) => l.filter((c) => !c.app)[0].id));
  await app.evaluate((_e, c) => globalThis.SN_CLOSE_FILO_CHAT(c), id);
  await h.goto(`filo://dashboard/dashboard.html?chat=${encodeURIComponent(id)}`);
  await expect(h.locator('.dash-bubble-user', { hasText: 'disegnami un gatto' })).toBeVisible({ timeout: 8_000 });
  await h.waitForTimeout(1000);
  console.log(`[riaperta] ${(await bolla(h).innerText()).replace(/\s+/g, ' ')} | Riprova: ${await riprova(h).count()}`);
  await h.screenshot({ path: join(SHOTS, '3497v2-riaperta.png') });
});

test('stime nelle Preferenze', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await coiCrediti(app);
  const h = await home(app);
  const pref = await openTab('filo://preferences/preferences.html');
  const stima = pref.locator('#creaImmaginiStima');
  const cambia = async (nome, s) => {
    await h.evaluate((x) => window.filo.message({ type: 'update_settings', settings: x }), s);
    await pref.waitForTimeout(1500);
    console.log(`[stima ${nome}] ${await stima.textContent()}`);
  };
  await cambia('partenza', {});
  await cambia('pesi aperti', { openWeightsOnly: true });
  await cambia('openai coi crediti', { openWeightsOnly: false, modelliScelti: { image_gen: 'openai/gpt-image-2' } });
  await cambia('recraft', { modelliScelti: { image_gen: 'recraft/recraft-v4.1' } });
  await cambia('di nuovo', { modelliScelti: {} });
  await pref.locator('#creaImmagini').scrollIntoViewIfNeeded();
  await pref.emulateMedia({ colorScheme: 'dark' });
  await pref.screenshot({ path: join(SHOTS, '3497v2-pref-scuro.png') });
});

test('testi insoliti', async ({ app }) => {
  test.setTimeout(120_000);
  await coiCrediti(app);
  const h = await home(app);
  stato.risposta = CASI.giu;
  await chiedi(h, 'disegnami <img src=x onerror=alert(1)> un 🐈 sulle [[immagini: g1]] «scale»');
  await expect(riprova(h)).toHaveCount(1, { timeout: 40_000 });
  stato.risposta = null;
  await riprova(h).dblclick();
  await expect(h.locator('.dash-bubble-filo .filo-galleria-img[data-generata="1"]')).toHaveCount(1, { timeout: 30_000 });
  console.log('[insoliti]', JSON.stringify(stato.immagini.map((r) => [r.model, r.prompt])));
  await h.screenshot({ path: join(SHOTS, '3497v2-insoliti.png') });
  expect([FLUX, KLEIN]).toContain(stato.immagini.at(-1).model);
});
