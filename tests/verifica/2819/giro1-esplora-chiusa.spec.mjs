// #2819 giro 1, esplorazione: dopo la chiusura della scheda di un file, il suo titolo arriva ancora al modello
// (anche dentro TAB APERTE)? Ogni prompt viene segnato col momento in cui parte, prima o dopo la chiusura.

import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { home } from '../../helpers/chatFinta.mjs';

const execAction = (app, action, opts) => app.evaluate((_e, { action, opts }) => globalThis.SN_EXECUTE_FILO_ACTION(action, opts), { action, opts });
const schedaFile = (app, fine) => app.evaluate(({ BrowserWindow }, fine) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  const t = tm.tabs.find((x) => String(x.url || '').endsWith(fine));
  return t ? t.id : null;
}, fine);

test('chiusa la scheda di un file, nessun prompt partito dopo porta il suo titolo, TAB APERTE compresa', async ({ app }) => {
  test.setTimeout(90_000);
  await app.evaluate(async () => {
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'test-key', tavily: '' },
      models: { ...globalThis.SN_TEST_MODELS.models },
      modelRegistry: { ...globalThis.SN_TEST_MODELS.registry },
    });
    globalThis.__chiusa = false;
    globalThis.__prompt = [];
    globalThis.SN_PROVIDER_OPENROUTER.embed = async ({ texts }) => {
      globalThis.__prompt.push({ chiusa: globalThis.__chiusa, tipo: 'embed', testo: texts.join(' ') });
      return { vectors: texts.map(() => [0, 1]) };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = async (...a) => {
      globalThis.__prompt.push({ chiusa: globalThis.__chiusa, tipo: 'complete', testo: JSON.stringify(a[0] && (a[0].messages || a[0].prompt || a[0])), pila: new Error().stack.split('\n').slice(2, 9).join(' / ') });
      return { text: '', provider: 'openrouter', model: 'stub', usage: {} };
    };
  });
  const dir = join(cartellaTemporanea('referto-'), 'Documenti');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'referto.html');
  writeFileSync(file, '<!doctype html><meta charset="utf-8"><title>Referto esami del sangue di Mario Rossi</title><p>emoglobina</p>');
  await home(app);
  expect((await execAction(app, { type: 'NAVIGA', url: file }, { parole: `aprimi ${file}` })).executed).toBe(true);
  let id = null;
  await expect.poll(async () => (id = await schedaFile(app, 'referto.html')), { timeout: 10_000 }).toBeTruthy();
  await expect.poll(() => app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((x) => x.id === i).title, id), { timeout: 10_000 }).toMatch(/Referto/);
  await app.evaluate(({ BrowserWindow }, i) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.closeTab(i); }, id);
  await new Promise((r) => setTimeout(r, 300));
  await app.evaluate(() => { globalThis.__chiusa = true; });
  await app.evaluate(() => globalThis.SN_ARCHIVED_TABS.archive({ url: 'https://controllo.test/', title: 'Pagina web di controllo' }));
  // La home si riprepara quando vuole: si lascia tempo, e si torna alla home per farla ripartire.
  await new Promise((r) => setTimeout(r, 8000));
  await home(app);
  await new Promise((r) => setTimeout(r, 8000));
  const tutti = await app.evaluate(() => globalThis.__prompt.map((p) => ({ chiusa: p.chiusa, tipo: p.tipo, mario: /Mario Rossi/.test(p.testo), aperte: (p.testo.match(/TAB APERTE[\s\S]{0,600}/) || [''])[0].slice(0, 600), pila: p.pila })));
  console.log(JSON.stringify(tutti, null, 1));
  expect(tutti.filter((p) => p.chiusa && p.mario), 'dopo la chiusura il titolo del file non va al modello').toEqual([]);
});
