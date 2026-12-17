// Verifica #3305, giro 1: Filo senza config/models. Il documento lo serve un server finto al posto di Firestore.
import { createServer } from 'node:http';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots');
const FRASE = 'Non riesco a scaricare l\'elenco dei modelli di Filo';

let server;
const stato = { modo: 'giu', doc: null, letture: 0 };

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
    const percorso = req.url.split('?')[0];
    if (percorso === '/config/models') {
      stato.letture += 1;
      if (stato.modo === 'appeso') return; // non risponde mai
      if (stato.modo === 'giu') { res.writeHead(503); res.end('{}'); return; }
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
test.afterEach(() => { stato.modo = 'giu'; });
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

test('la home si sblocca da sola quando il documento torna, senza nessun clic', async ({ app }) => {
  test.setTimeout(150_000);
  await senzaConfigurazione(app);
  const h = await home(app);
  await h.reload();
  await expect(h.locator('#homeMessage')).toContainText(FRASE, { timeout: 20_000 });
  mkdirSync(SHOTS, { recursive: true });
  await h.screenshot({ path: join(SHOTS, 'verifica-3305-home.png') });
  stato.modo = 'su';
  const t0 = Date.now();
  await expect(h.locator('#homeMessage')).toBeHidden({ timeout: 120_000 });
  test.info().annotations.push({ type: 'tempo', description: `sblocco da solo in ${Date.now() - t0} ms` });
});

test('la copia su disco scritta dalla lettura buona fa rispondere la chat a rete giù dopo un riavvio', async ({ app }) => {
  test.setTimeout(90_000);
  await senzaConfigurazione(app);
  stato.modo = 'su';
  const dove = await app.evaluate(async ({ app: a }) => {
    const r = await globalThis.__filoDefaults.refresh();
    return { ud: a.getPath('userData'), env: process.env.FILO_USER_DATA, fonte: globalThis.__filoDefaults.fonteModelli(), chat: r && r.models && Object.keys(r.models).length };
  });
  console.log('DOVE', JSON.stringify(dove));
  const diag = await app.evaluate(async (_e, radice) => {
    const req = (typeof require === 'function') ? require : process.mainModule.require;
    const A = req(radice + '/src/main/services/configModelliArrivo.js');
    let cart = '';
    let errCart = '';
    try { cart = req(radice + '/src/main/services/datiFilo.js').cartella(); } catch (e) { errCart = String(e && e.stack || e); }
    const doc = { models: { filo_chat: 'x' }, modelRegistry: { x: { model: 'a/b' } } };
    let ok; let err = '';
    try { ok = await A.salvaCopia(doc); } catch (e) { err = String(e); }
    let errScr = '';
    try { await req(radice + '/src/main/services/scritturaAtomica.js').scrivi(cart + '/prova-scrittura.json', '{}'); } catch (e) { errScr = String(e && e.stack || e); }
    return { cart, errCart, ok, err, errScr, valida: globalThis.SN_CONFIG_MODELLI.copiaValida(doc) };
  }, process.cwd());
  console.log('DIAG', JSON.stringify(diag));
  await expect.poll(() => existsSync(join(dove.ud, 'config-modelli.json')), { timeout: 10_000 }).toBe(true);
  stato.modo = 'giu';
  // Come al riavvio: la memoria è vuota, resta solo la copia su disco.
  await app.evaluate(async () => { globalThis.__filoDefaults._azzeraCopie(); });
  const h = await home(app);
  await chiedi(h, 'ciao');
  await expect(h.locator('.dash-bubble-filo', { hasText: 'RISPOSTA-ARRIVATA' }).last()).toBeVisible({ timeout: 20_000 });
});

test('con il server che non risponde, quanto aspetta la chat prima di dire perché', async ({ app }) => {
  test.setTimeout(90_000);
  await senzaConfigurazione(app);
  stato.modo = 'appeso';
  const h = await home(app);
  // oltre il freno della rilettura
  await h.waitForTimeout(2500);
  const t0 = Date.now();
  await chiedi(h, 'ciao');
  await expect(h.locator('.dash-bubble-filo', { hasText: FRASE }).last()).toBeVisible({ timeout: 40_000 });
  const ms = Date.now() - t0;
  test.info().annotations.push({ type: 'tempo', description: `errore dopo ${ms} ms` });
  console.log('ATTESA-ERRORE', ms);
});
