// #2536.2, giro 1 — i passi della segnalazione col modello vero.
import { test, expect } from '../../fixtures/electron.mjs';

test.use({ envInPiu: { NODE_USE_ENV_PROXY: '1' } });

const homes = (app) => app.windows().filter((w) => w.url().startsWith('filo://newtab'));

async function accendi(app, shell) {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 15_000 });
  await expect.poll(() => homes(app).length, { timeout: 15_000 }).toBeGreaterThan(0);
  const page = homes(app)[0];
  await page.waitForLoadState('domcontentloaded');
  await app.evaluate(async (_e, chiave) => {
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: chiave },
      models: globalThis.SN_TEST_MODELS.models, modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    const C = globalThis.SN_CONST;
    const s = await globalThis.SN_STORAGE.getSettings();
    await globalThis.SN_STORAGE.updateSettings({ models: { ...s.models, [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' } });
    const P = globalThis.SN_PROVIDERS;
    globalThis.__richieste = [];
    const vera = P.streamCompleteWithFallback;
    P.streamCompleteWithFallback = (o) => {
      const t = JSON.stringify(o.messages || []);
      if (t.includes('assistente dentro il browser Filo')) globalThis.__richieste.push(t);
      return vera(o);
    };
  }, process.env.OPENROUTER_API_KEY);
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  return page;
}

async function turno(page, testo) {
  const prima = await page.locator('.dash-bubble-filo').count();
  const c = await page.evaluate(() => (window.SN_CONFIRM_UI && window.SN_CONFIRM_UI._test.state()) || null);
  if (c) {
    console.log(`=== CONFERMA prima di «${testo}» ` + JSON.stringify(c));
    await page.evaluate(() => window.SN_CONFIRM_UI._test.click('cancel'));
    await page.waitForTimeout(8000);
  }
  await page.locator('#input').fill(testo);
  await page.locator('#sendBtn').click();
  await expect.poll(() => page.locator('.dash-bubble-filo').count(), { timeout: 100_000 }).toBeGreaterThan(prima);
  let ultimo = ''; let fermo = 0;
  await expect.poll(async () => {
    const t = await page.locator('.dash-bubble-filo').last().innerText();
    fermo = t && t === ultimo ? fermo + 1 : 0; ultimo = t;
    return fermo;
  }, { timeout: 100_000, intervals: [1000] }).toBeGreaterThan(5);
  return page.locator('body').innerText();
}

test('la chat del geometra non torna nell’intervista rifatta', async ({ app, shell, openTab }) => {
  test.setTimeout(420_000);
  const page = await accendi(app, shell);
  await turno(page, 'sono geometra, mi serve una formula excel per sommare i metri quadri dei vani di un computo');
  const prefs = await openTab('filo://preferences/preferences.html');
  await prefs.locator('#restartOnboarding').click();
  await expect.poll(() => homes(app).length, { timeout: 15_000 }).toBeGreaterThan(1);
  const intervista = homes(app)[1];
  await expect(intervista.locator('body')).toHaveAttribute('data-state', 'thread', { timeout: 15_000 });
  const n = await app.evaluate(() => globalThis.__richieste.length);
  const uno = await turno(intervista, 'mi chiamo luca, uso il pc x lavoro sopratutto mail e excel e un po youtube la sera');
  console.log('=== PRIMO\n' + uno);
  const due = await turno(intervista, 'dammi del tu, e vai al sodo');
  console.log('=== SECONDO\n' + due);
  const inIntervista = await app.evaluate((_e, k) => globalThis.__richieste.slice(k), n);
  const memoria = await app.evaluate(async () => JSON.stringify(await globalThis.SN_FILO_MEMORY.getMemory()));
  console.log('=== MEMORIA ' + memoria);
  const conChat = await turno(intervista, 'ma l\'altra volta che formula ti avevo chiesto?');
  console.log('=== CHIESTA\n' + conChat);
  await shell.locator('.tab').first().click();
  const fuori = await turno(page, 'e se voglio togliere il bagno dalla somma?');
  console.log('=== FUORI\n' + fuori.slice(-900));
  expect(inIntervista.length).toBeGreaterThan(1);
  expect(uno).toMatch(/luca/i);
  for (const t of [...inIntervista, uno, due, memoria]) expect(t).not.toMatch(/geometr|metri quadri|computo/i);
  expect(conChat).toMatch(/metri quadri|vani|m²|mq/i);
  expect(await app.evaluate(() => globalThis.__richieste.at(-1))).toMatch(/geometra/);
});
