// #1815 giro 4: esplorazione del riquadro «Trascrivi» (chiusura a metà, crediti, file locale, sorgente rotta, tema scuro).

import { test, expect } from '../../fixtures/electron.mjs';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { statoDi, paginaDelloStrato, conta } from '../../helpers/riquadri.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { wav, trascrittoreFinto, apriMenu } from './aiuti-giro3.mjs';

const testoDelRiquadro = async (app, page) => (await statoDi(app, page, '.sn-popup-body'))?.testo || '';
const metaDelRiquadro = async (app, page) => (await statoDi(app, page, '.sn-popup-meta'))?.testo || '';
const toast = (page) => page.evaluate(() => Array.from(document.querySelectorAll('.sn-toast')).map((t) => t.innerText).join(' | '));

async function lento(app, ms) {
  await app.evaluate((_e, ms) => {
    const P = globalThis.SN_PROVIDER_OPENROUTER;
    const prima = P.transcribe;
    P.transcribe = async (a) => { await new Promise((r) => setTimeout(r, ms)); return prima(a); };
  }, ms);
}

test('esplora chiudere il riquadro a metà ferma le chiamate al modello', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  await trascrittoreFinto(app);
  await lento(app, 700);
  const src = testServer.asset(wav(600), 'audio/wav');
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:24px">
    <audio id="a" src="${src}" controls style="display:block;width:320px"></audio></body></html>`);
  const menu = await apriMenu(page, '#a');
  await menu.scegli('Trascrivi');
  await expect.poll(() => testoDelRiquadro(app, page), { timeout: 60_000 }).toContain('PEZZO-2');
  console.log('META', await metaDelRiquadro(app, page));
  await (await paginaDelloStrato(app, page)).locator('.sn-popup-close').click();
  await expect.poll(() => conta(app, page, '.sn-popup'), { timeout: 10_000 }).toBe(0);
  const allaChiusura = await app.evaluate(() => globalThis.__chiamate);
  await new Promise((r) => setTimeout(r, 5000));
  const dopo = await app.evaluate(() => globalThis.__chiamate);
  console.log('CHIAMATE', allaChiusura, dopo);
  expect(dopo - allaChiusura).toBeLessThanOrEqual(2);
});

test('esplora crediti finiti: l\'avviso dice cosa fare e il riquadro non resta su «0 di 1»', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  await trascrittoreFinto(app);
  await app.evaluate(() => {
    globalThis.SN_PROVIDER_OPENROUTER.transcribe = async () => { const e = new Error('OpenRouter 402: {"error":{"message":"Insufficient credits","code":402}}'); e.status = 402; throw e; };
  });
  const src = testServer.asset(wav(5), 'audio/wav');
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:24px">
    <audio id="a" src="${src}" controls style="display:block;width:320px"></audio></body></html>`);
  const menu = await apriMenu(page, '#a');
  await menu.scegli('Trascrivi');
  await expect.poll(async () => `${await testoDelRiquadro(app, page)} ${await toast(page)}`, { timeout: 30_000 }).toMatch(/credit/i);
  await new Promise((r) => setTimeout(r, 1500));
  const meta = await metaDelRiquadro(app, page);
  console.log('TESTO', await testoDelRiquadro(app, page), 'META', meta, 'TOAST', await toast(page));
  expect(meta).not.toMatch(/0 di 1/);
});

test('esplora un audio del computer aperto in una scheda si trascrive', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await trascrittoreFinto(app);
  const dir = cartellaTemporanea('trascrivi-locale-');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'vocale.wav');
  writeFileSync(file, wav(5));
  const url = pathToFileURL(file).href;
  console.log('APRI', JSON.stringify(await app.evaluate((_e, url) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'NAVIGA', url }, { confirmed: true, parole: `aprimi ${url}` }), url)));
  let page = null;
  await expect.poll(async () => {
    page = app.windows().find((p) => p.url().startsWith('file:')) || null;
    return !!page;
  }, { timeout: 15_000 }).toBe(true);
  void openTab;
  await page.waitForFunction(() => !!document.querySelector('video, audio'), null, { timeout: 15_000 });
  await page.waitForTimeout(1500);
  const sel = await page.evaluate(() => (document.querySelector('video') ? 'video' : 'audio'));
  const menu = await apriMenu(page, sel);
  const ha = await menu.voce('Trascrivi').count();
  console.log('VOCE', ha);
  if (!ha) return;
  await menu.scegli('Trascrivi');
  await expect.poll(async () => `${await testoDelRiquadro(app, page)} ${await toast(page)}`, { timeout: 30_000 }).not.toBe(' ');
  console.log('ESITO', await testoDelRiquadro(app, page), '|', await toast(page));
  await expect.poll(() => testoDelRiquadro(app, page), { timeout: 30_000 }).toContain('PEZZO-1');
});

test('esplora in chat un audio del computer aperto in una scheda', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await trascrittoreFinto(app);
  const dir = cartellaTemporanea('trascrivi-locale-chat-');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'vocale.wav');
  writeFileSync(file, wav(5));
  const url = pathToFileURL(file).href;
  await app.evaluate((_e, url) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'NAVIGA', url }, { confirmed: true, parole: `aprimi ${url}` }), url);
  await expect.poll(() => app.windows().some((p) => p.url().startsWith('file:')), { timeout: 15_000 }).toBe(true);
  await app.evaluate(async (_e, url) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({ models: { ...globalThis.SN_TEST_MODELS.models, [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' } });
    globalThis.SN_TRASCRIVI_MEDIA_MAIN._ricordate.clear();
    globalThis.__esiti = [];
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts }) => ({ text: JSON.stringify({ text: '', actions: [] }), model: attempts[0].model, provider: attempts[0].provider, usage: {} });
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [] };
      const ultima = messages.map((m) => m.role).lastIndexOf('user');
      const esiti = messages.slice(ultima + 1).filter((m) => m.role === 'tool').map((m) => String(m.content || ''));
      if (!esiti.length) return { ...base, text: '', toolCalls: [{ id: `t${ultima}`, name: 'web', arguments: JSON.stringify({ azione: 'trascrivi', url }) }], finishReason: 'tool_calls' };
      globalThis.__esiti.push(esiti.join('\n'));
      try { onDelta && onDelta('FATTO'); } catch (_) {}
      return { ...base, text: 'FATTO', toolCalls: [], finishReason: 'stop' };
    };
  }, url);
  const chat = await openTab('filo://newtab/');
  await chat.locator('#input').fill(`trascrivi ${url}`);
  await chat.locator('#sendBtn').click();
  await expect.poll(async () => (await app.evaluate(() => globalThis.__esiti)).length, { timeout: 60_000 }).toBe(1);
  const esito = (await app.evaluate(() => globalThis.__esiti))[0];
  console.log('ESITO-CHAT', esito);
  expect(esito).toContain('PEZZO-1');
});

test('esplora un audio con la sorgente che non c\'è', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  await trascrittoreFinto(app);
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:24px">
    <audio id="a" src="/non-esiste.wav" controls style="display:block;width:320px"></audio></body></html>`);
  await page.waitForTimeout(1000);
  const menu = await apriMenu(page, '#a');
  const ha = await menu.voce('Trascrivi').count();
  console.log('VOCE', ha);
  if (!ha) return;
  await menu.scegli('Trascrivi');
  await expect.poll(async () => `${await testoDelRiquadro(app, page)} ${await toast(page)}`, { timeout: 30_000 }).not.toBe(' ');
  await page.waitForTimeout(1500);
  console.log('ESITO', await testoDelRiquadro(app, page), '|', await metaDelRiquadro(app, page), '|', await toast(page));
});

test('esplora un audio senza parlato e Copia', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  await trascrittoreFinto(app);
  await app.evaluate(() => { globalThis.SN_PROVIDER_OPENROUTER.transcribe = async () => ({ text: '  ', usage: { seconds: 5 }, generationId: null }); });
  const src = testServer.asset(wav(5), 'audio/wav');
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:24px">
    <audio id="a" src="${src}" controls style="display:block;width:320px"></audio></body></html>`);
  const menu = await apriMenu(page, '#a');
  await menu.scegli('Trascrivi');
  await page.waitForTimeout(4000);
  const strato = await paginaDelloStrato(app, page);
  console.log('SILENZIO', JSON.stringify(await testoDelRiquadro(app, page)), '|', await metaDelRiquadro(app, page), '| copia:', await strato.locator('.sn-popup .sn-msg-copia').count());
  await strato.screenshot({ path: join('tests', '.shots', 'g4-silenzio.png') });
});

test('esplora Trascrivi due volte di fila sullo stesso audio', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await trascrittoreFinto(app);
  await lento(app, 500);
  const src = testServer.asset(wav(70), 'audio/wav');
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:24px">
    <audio id="a" src="${src}" controls style="display:block;width:320px"></audio></body></html>`);
  let menu = await apriMenu(page, '#a');
  await menu.scegli('Trascrivi');
  await page.waitForTimeout(300);
  menu = await apriMenu(page, '#a');
  await menu.scegli('Trascrivi');
  await page.waitForTimeout(8000);
  console.log('DOPPIO riquadri', await conta(app, page, '.sn-popup'), 'chiamate', await app.evaluate(() => globalThis.__chiamate), '|', await testoDelRiquadro(app, page), '|', await metaDelRiquadro(app, page));
});

test('esplora tema scuro: il riquadro della trascrizione', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  await trascrittoreFinto(app);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ theme: 'dark' }));
  const src = testServer.asset(wav(40), 'audio/wav');
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:24px;background:#222;color:#eee">
    <h1>Intervista</h1><audio id="a" src="${src}" controls style="display:block;width:320px"></audio></body></html>`);
  const menu = await apriMenu(page, '#a');
  mkdirSync(join('tests', '.shots'), { recursive: true });
  await menu.principale.screenshot({ path: join('tests', '.shots', 'g4-menu-scuro.png') });
  await menu.scegli('Trascrivi');
  await expect.poll(() => testoDelRiquadro(app, page), { timeout: 60_000 }).toContain('PEZZO-2');
  await (await paginaDelloStrato(app, page)).screenshot({ path: join('tests', '.shots', 'g4-riquadro-scuro.png') });
});
