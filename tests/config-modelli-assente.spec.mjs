// Filo avviato senza la configurazione dei modelli (#3305): config/models irraggiungibile e nessuna copia. La chat dice
// che l'elenco dei modelli non si scarica, col perché al passaggio e senza rimandare alle Opzioni; tornato il documento,
// «Riprova» risponde senza riavviare e senza aprire la pagina Modelli. La pagina Opzioni dice lo stesso al posto
// dell'elenco vuoto. Il documento lo serve un server finto al posto di Firestore (FILO_FIRESTORE_BASE).
import { createServer } from 'node:http';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from './fixtures/electron.mjs';
import { home, chiedi } from './helpers/chatFinta.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots');
const FRASE = 'Non riesco a scaricare l\'elenco dei modelli di Filo. Controlla la connessione e riprova.';

let server;
const stato = { su: false, doc: null, letture: 0 };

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

// Il documento resta giù dall'avvio della prova dopo: una prova che lo rimette su non lo lascia alla seguente.
test.afterEach(() => { stato.su = false; });

test.afterAll(async () => {
  delete process.env.FILO_FIRESTORE_BASE;
  await new Promise((r) => server.close(r));
});

// Il documento giusto per quando torna: il registro di prova, la chat su un suo modello. Poi via i modelli di prova,
// così Filo resta davvero senza configurazione; la chiave c'è, perché il motivo sia solo la configurazione.
async function senzaConfigurazione(app) {
  const doc = await app.evaluate(() => {
    const T = globalThis.SN_TEST_MODELS;
    const A = globalThis.SN_CONST.ACTIONS;
    return { models: { [A.FILO_CHAT]: 'deepseek-flash', [A.FILO_DASHBOARD]: 'deepseek-flash' }, modelRegistry: T.registry };
  });
  stato.su = false;
  stato.doc = doc;
  await app.evaluate(async () => {
    delete globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: true, apiKeys: { openrouter: 'k-test' } });
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, onDelta }) => {
      try { onDelta && onDelta('RISPOSTA-ARRIVATA'); } catch (_) {}
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: 'RISPOSTA-ARRIVATA', toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
    };
  });
}

test('chat senza configurazione: la frase giusta col perché, e «Riprova» risponde quando il documento torna', async ({ app }) => {
  test.setTimeout(90_000);
  await senzaConfigurazione(app);
  const h = await home(app);
  await chiedi(h, 'ciao');
  const bolla = h.locator('.dash-bubble-filo', { hasText: 'Non riesco a scaricare' }).last();
  await expect(bolla).toContainText(FRASE, { timeout: 20_000 });
  await expect(bolla.locator('button', { hasText: 'Apri Opzioni' })).toHaveCount(0);
  await expect(bolla.locator('button.dash-action-btn-primary', { hasText: 'Riprova' })).toBeVisible();
  await expect(bolla).not.toContainText(/Opzioni|predefiniti/);

  // Il perché, al passaggio sulla parola in corsivo.
  await bolla.locator('.filo-spiega').hover();
  const riquadro = h.locator('.filo-spiega-riquadro').last();
  await expect(riquadro).toContainText('il server ha avuto un problema', { timeout: 5000 });
  mkdirSync(SHOTS, { recursive: true });
  await h.screenshot({ path: join(SHOTS, 'config-modelli-assente-chat.png') });
  await h.mouse.move(5, 5);

  stato.su = true;
  const t0 = Date.now();
  await bolla.locator('button', { hasText: 'Riprova' }).click();
  await expect(h.locator('.dash-bubble-filo', { hasText: 'RISPOSTA-ARRIVATA' }).last()).toBeVisible({ timeout: 20_000 });
  test.info().annotations.push({ type: 'tempo', description: `Riprova → risposta in ${Date.now() - t0} ms` });
  expect(app.windows().some((w) => w.url().startsWith('filo://options'))).toBe(false);
});

test('la home e la pagina Opzioni dicono lo stesso al posto dell\'elenco vuoto; «Riprova» lo riempie', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await senzaConfigurazione(app);
  const h = await home(app);
  await h.reload();
  await expect(h.locator('#homeMessage')).toContainText(FRASE, { timeout: 20_000 });
  await expect(h.locator('#homeMessage .filo-spiega')).toHaveText('l\'elenco dei modelli');

  const opz = await openTab('filo://options/options.html');
  const avviso = opz.locator('#configModelliAssente');
  await expect(avviso).toContainText(FRASE, { timeout: 20_000 });
  await expect(opz.locator('#defaultModelsList .sn-default-model-row')).toHaveCount(0);
  mkdirSync(SHOTS, { recursive: true });
  await opz.screenshot({ path: join(SHOTS, 'config-modelli-assente-opzioni.png') });

  stato.su = true;
  await opz.locator('#defaultModelsList button', { hasText: 'Riprova' }).click();
  await expect(opz.locator('#defaultModelsList .sn-default-model-row').first()).toBeVisible({ timeout: 20_000 });
  await expect(avviso).toHaveCount(0);
  // La home si sblocca da sola: la frase se ne va senza ricaricare.
  await expect(h.locator('#homeMessage')).toBeHidden({ timeout: 20_000 });
});

test('la home dice «riprova» e ha il tasto: il clic rilegge subito, anche appena dopo una lettura fallita', async ({ app }) => {
  test.setTimeout(90_000);
  await senzaConfigurazione(app);
  const h = await home(app);
  await h.reload();
  await expect(h.locator('#homeMessage')).toContainText(FRASE, { timeout: 20_000 });
  const riprova = h.locator('#homeMessage').getByRole('button', { name: 'Riprova' });
  await expect(riprova).toBeVisible();
  mkdirSync(SHOTS, { recursive: true });
  await h.screenshot({ path: join(SHOTS, 'config-modelli-assente-home.png') });
  stato.su = true;
  const t0 = Date.now();
  await riprova.click();
  await expect(h.locator('#homeMessage')).toBeHidden({ timeout: 4_000 });
  test.info().annotations.push({ type: 'tempo', description: `Riprova → home sbloccata in ${Date.now() - t0} ms` });
});

test('la lettura buona lascia la copia nella cartella dati; con la memoria vuota e la rete giù la chat risponde con quella', async ({ app }) => {
  test.setTimeout(90_000);
  await senzaConfigurazione(app);
  stato.su = true;
  const cartella = await app.evaluate(async ({ app: a }) => {
    await globalThis.__filoDefaults.refresh();
    return a.getPath('userData');
  });
  await expect.poll(() => existsSync(join(cartella, 'config-modelli.json')), { timeout: 10_000 }).toBe(true);
  stato.su = false;
  // Come al riavvio: niente in memoria, resta la copia su disco (nelle prove quella dell'installer non c'è).
  await app.evaluate(() => { globalThis.__filoDefaults._azzeraCopie(); });
  const h = await home(app);
  await chiedi(h, 'ciao');
  await expect(h.locator('.dash-bubble-filo', { hasText: 'RISPOSTA-ARRIVATA' }).last()).toBeVisible({ timeout: 20_000 });
  expect(await app.evaluate(() => globalThis.__filoDefaults.fonteModelli())).toBe('disco');
});
