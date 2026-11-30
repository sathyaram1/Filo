// #1815 giro 4, rilievo 1: un audio del computer aperto in una scheda di Filo si trascrive, dal tasto destro e dalla chat.

import { test, expect } from '../../fixtures/electron.mjs';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { statoDi } from '../../helpers/riquadri.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { wav, trascrittoreFinto, apriMenu } from './aiuti-giro3.mjs';

async function apriFileLocale(app, nome) {
  const dir = cartellaTemporanea('trascrivi-locale-');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, nome);
  writeFileSync(file, wav(5));
  const url = pathToFileURL(file).href;
  await app.evaluate((_e, url) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'NAVIGA', url }, { confirmed: true, parole: `aprimi ${url}` }), url);
  let page = null;
  await expect.poll(() => Boolean(page = app.windows().find((p) => p.url().startsWith('file:'))), { timeout: 15_000 }).toBe(true);
  await page.waitForFunction(() => !!document.querySelector('video, audio'), null, { timeout: 15_000 });
  return { page, url };
}

test('r1 tasto destro su un audio del computer aperto in Filo: «Trascrivi» scrive il parlato', async ({ app }) => {
  test.setTimeout(60_000);
  await trascrittoreFinto(app);
  const { page } = await apriFileLocale(app, 'vocale.wav');
  const sel = await page.evaluate(() => (document.querySelector('video') ? 'video' : 'audio'));
  const menu = await apriMenu(page, sel);
  await menu.scegli('Trascrivi');
  await expect.poll(async () => (await statoDi(app, page, '.sn-popup-body'))?.testo || '', { timeout: 30_000 }).toContain('PEZZO-1');
});

test('r1 in chat: «trascrivi» un audio del computer aperto in una scheda risponde col parlato', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await trascrittoreFinto(app);
  const { url } = await apriFileLocale(app, 'intervista.wav');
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
  expect((await app.evaluate(() => globalThis.__esiti))[0]).toContain('PEZZO-1');
});
