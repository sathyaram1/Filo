// Verifica #3305, giro 2: un riavvio vero sulla stessa cartella dati a documento giù, e la home che si sblocca da sola
// quando il documento torna, senza clic. Il documento lo serve un server finto al posto di Firestore.
import { createServer } from 'node:http';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

const FRASE = 'Non riesco a scaricare l\'elenco dei modelli di Filo';
const DATI = cartellaTemporanea('filo-3305-riavvio-');

let server;
const stato = { su: false, doc: null, letture: 0, appeso: false };
const SHOTS = join(process.cwd(), 'tests', '.shots');

function toFs(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'string') return { stringValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toFs) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toFs(x)])) } };
}

test.beforeAll(async () => {
  server = createServer((req, res) => {
    if (req.url.split('?')[0] === '/config/models') {
      stato.letture += 1;
      if (stato.appeso) return;
      if (!stato.su || !stato.doc) { res.writeHead(503); res.end('{}'); return; }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ fields: Object.fromEntries(Object.entries(stato.doc).map(([k, v]) => [k, toFs(v)])) }));
      return;
    }
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end('{}');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  process.env.FILO_FIRESTORE_BASE = `http://127.0.0.1:${server.address().port}`;
});
test.afterAll(async () => {
  delete process.env.FILO_FIRESTORE_BASE;
  server.closeAllConnections?.();
  await new Promise((r) => server.close(r));
  try { rmSync(DATI, { recursive: true, force: true }); } catch (_) {}
});

async function docDiProva(app) {
  return app.evaluate(() => {
    const T = globalThis.SN_TEST_MODELS;
    const A = globalThis.SN_CONST.ACTIONS;
    return { models: { [A.FILO_CHAT]: 'deepseek-flash', [A.FILO_DASHBOARD]: 'deepseek-flash' }, modelRegistry: T.registry };
  });
}
async function senzaModelliDiProva(app) {
  await app.evaluate(async () => {
    delete globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: true, apiKeys: { openrouter: 'k-test' } });
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, onDelta }) => {
      try { onDelta && onDelta('RISPOSTA-ARRIVATA'); } catch (_) {}
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: 'RISPOSTA-ARRIVATA', toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
    };
  });
}

test.describe('riavvio vero sulla stessa cartella dati', () => {
  test.describe.configure({ mode: 'serial' });
  test.use({ envInPiu: { FILO_USER_DATA: DATI } });

  test('primo avvio, documento su: la copia resta nella cartella dati', async ({ app }) => {
    test.setTimeout(60_000);
    stato.doc = await docDiProva(app);
    stato.su = true;
    await app.evaluate(async () => { await globalThis.__filoDefaults.refresh(); });
    await expect.poll(() => existsSync(join(DATI, 'config-modelli.json')), { timeout: 10_000 }).toBe(true);
    stato.su = false;
  });

  test('secondo avvio, documento giù: la chat risponde con la copia di ieri', async ({ app }) => {
    test.setTimeout(90_000);
    stato.su = false;
    const prima = stato.letture;
    await senzaModelliDiProva(app);
    await expect.poll(() => stato.letture, { timeout: 15_000 }).toBeGreaterThan(prima);
    const h = await home(app);
    await chiedi(h, 'ciao');
    await expect(h.locator('.dash-bubble-filo', { hasText: 'RISPOSTA-ARRIVATA' }).last()).toBeVisible({ timeout: 20_000 });
    await expect(h.locator('.dash-bubble-filo', { hasText: FRASE })).toHaveCount(0);
  });
});

test('la home senza configurazione dice il perché al passaggio e si sblocca da sola quando il documento torna, senza clic', async ({ app }) => {
  test.setTimeout(150_000);
  stato.doc = await docDiProva(app);
  stato.su = false;
  await senzaModelliDiProva(app);
  const h = await home(app);
  await h.reload();
  await expect(h.locator('#homeMessage')).toContainText(FRASE, { timeout: 20_000 });
  await h.locator('#homeMessage .filo-spiega').hover();
  await expect(h.locator('.filo-spiega-riquadro').last()).toContainText('il server ha avuto un problema', { timeout: 5000 });
  await h.mouse.move(5, 5);
  stato.su = true;
  const t0 = Date.now();
  await expect(h.locator('#homeMessage')).toBeHidden({ timeout: 120_000 });
  test.info().annotations.push({ type: 'tempo', description: `documento tornato → home sbloccata da sola in ${Date.now() - t0} ms` });
  await chiedi(h, 'ciao');
  await expect(h.locator('.dash-bubble-filo', { hasText: 'RISPOSTA-ARRIVATA' }).last()).toBeVisible({ timeout: 20_000 });
});

test('server che non risponde: la chat dice la frase entro una lettura, col motivo del tempo', async ({ app }) => {
  test.setTimeout(90_000);
  stato.doc = await docDiProva(app);
  stato.su = false;
  stato.appeso = true;
  try {
    await senzaModelliDiProva(app);
    const h = await home(app);
    await h.waitForTimeout(3000);
    const t0 = Date.now();
    await chiedi(h, 'ciao');
    const bolla = h.locator('.dash-bubble-filo', { hasText: FRASE }).last();
    await expect(bolla).toBeVisible({ timeout: 30_000 });
    const ms = Date.now() - t0;
    test.info().annotations.push({ type: 'tempo', description: `domanda → frase in ${ms} ms` });
    console.log(`[3305] domanda → frase in ${ms} ms`);
    await bolla.locator('.filo-spiega').hover();
    const testo = await h.locator('.filo-spiega-riquadro').last().textContent({ timeout: 5000 });
    console.log(`[3305] spiegazione: ${testo}`);
    expect(ms).toBeLessThan(12_000);
  } finally {
    stato.appeso = false;
    server.closeAllConnections?.();
  }
});

test('aspetto: home, chat e Opzioni senza configurazione, tema chiaro e scuro', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  stato.doc = await docDiProva(app);
  stato.su = false;
  await senzaModelliDiProva(app);
  mkdirSync(SHOTS, { recursive: true });
  for (const tema of ['light', 'dark']) {
    await app.evaluate(async (_, t) => { await globalThis.SN_STORAGE.updateSettings({ theme: t }); }, tema);
    const h = await home(app);
    await h.reload();
    await expect(h.locator('#homeMessage')).toContainText(FRASE, { timeout: 20_000 });
    await chiedi(h, 'ciao');
    await expect(h.locator('.dash-bubble-filo', { hasText: FRASE }).last()).toBeVisible({ timeout: 20_000 });
    await h.locator('#homeMessage .filo-spiega').hover();
    await h.waitForTimeout(600);
    await h.screenshot({ path: join(SHOTS, `v3305-home-${tema}.png`) });
    await h.mouse.move(5, 5);
    const opz = await openTab('filo://options/options.html');
    await expect(opz.locator('#configModelliAssente')).toContainText(FRASE, { timeout: 20_000 });
    await opz.locator('#configModelliAssente').scrollIntoViewIfNeeded();
    await opz.screenshot({ path: join(SHOTS, `v3305-opzioni-${tema}.png`) });
  }
});

test('Opzioni aperte senza configurazione: quando il documento torna da sé, l\'elenco si riempie senza clic', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  stato.doc = await docDiProva(app);
  stato.su = false;
  await senzaModelliDiProva(app);
  const opz = await openTab('filo://options/options.html');
  await expect(opz.locator('#configModelliAssente')).toContainText(FRASE, { timeout: 20_000 });
  const scelta = opz.locator('#aggiungiScelta');
  const valori = await scelta.locator('option').evaluateAll((os) => os.map((o) => o.value).filter(Boolean));
  if (valori.length) {
    await scelta.selectOption(valori[0]);
    await opz.waitForTimeout(500);
    mkdirSync(SHOTS, { recursive: true });
    await opz.screenshot({ path: join(SHOTS, 'v3305-opzioni-scelta.png') });
  }
  stato.su = true;
  const t0 = Date.now();
  await expect(opz.locator('#defaultModelsList .sn-default-model-row').first()).toBeVisible({ timeout: 120_000 });
  console.log(`[3305] Opzioni riempite da sole in ${Date.now() - t0} ms`);
});
