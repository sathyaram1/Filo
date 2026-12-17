// Verifica #3305, giro 1: Filo senza config/models. Il documento lo serve un server finto al posto di Firestore.
import { createServer } from 'node:http';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots');
const FRASE = 'Non riesco a scaricare l\'elenco dei modelli di Filo';

let server;
const stato = { su: false, doc: null };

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
      if (!stato.su) { res.writeHead(503); res.end('{}'); return; }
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
test.afterEach(() => { stato.su = false; });
test.afterAll(async () => {
  delete process.env.FILO_FIRESTORE_BASE;
  server.closeAllConnections?.();
  await new Promise((r) => server.close(r));
});

async function senzaConfigurazione(app) {
  stato.doc = await app.evaluate(() => {
    const T = globalThis.SN_TEST_MODELS;
    const A = globalThis.SN_CONST.ACTIONS;
    return { models: { [A.FILO_CHAT]: 'deepseek-flash', [A.FILO_DASHBOARD]: 'deepseek-flash' }, modelRegistry: T.registry };
  });
  await app.evaluate(async () => {
    delete globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: true, apiKeys: { openrouter: 'k-test' } });
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, onDelta }) => {
      try { onDelta && onDelta('RISPOSTA-ARRIVATA'); } catch (_) {}
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: 'RISPOSTA-ARRIVATA', toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
    };
  });
}

test('r1 la lettura buona lascia la copia nella cartella dati, e dopo un riavvio a rete giù la chat risponde con quella', async ({ app }) => {
  test.setTimeout(90_000);
  await senzaConfigurazione(app);
  stato.su = true;
  const cartella = await app.evaluate(async ({ app: a }) => {
    await globalThis.__filoDefaults.refresh();
    return a.getPath('userData');
  });
  await expect.poll(() => existsSync(join(cartella, 'config-modelli.json')), { timeout: 10_000 }).toBe(true);
  stato.su = false;
  // Come al riavvio: la memoria è vuota, resta solo la copia su disco (nelle prove non c'è quella dell'installer).
  await app.evaluate(() => { globalThis.__filoDefaults._azzeraCopie(); });
  const h = await home(app);
  await chiedi(h, 'ciao');
  await expect(h.locator('.dash-bubble-filo', { hasText: 'RISPOSTA-ARRIVATA' }).last()).toBeVisible({ timeout: 20_000 });
});

test('r2 la home senza configurazione offre «Riprova», e il clic la sblocca subito quando il documento torna', async ({ app }) => {
  test.setTimeout(90_000);
  await senzaConfigurazione(app);
  const h = await home(app);
  await h.reload();
  await expect(h.locator('#homeMessage')).toContainText(FRASE, { timeout: 20_000 });
  mkdirSync(SHOTS, { recursive: true });
  await h.screenshot({ path: join(SHOTS, 'verifica-3305-home.png') });
  const riprova = h.getByRole('button', { name: 'Riprova' });
  await expect(riprova).toBeVisible({ timeout: 5_000 });
  stato.su = true;
  await riprova.click();
  await expect(h.locator('#homeMessage')).toBeHidden({ timeout: 4_000 });
});
