// #3497 — le immagini si creano con la chiave di Filo: «disegnami un gatto» mostra l'attesa e poi l'immagine, il costo
// scala dalla settimana; limite raggiunto o disegno non riuscito danno una frase e «Riprova»; si spegne dalle Preferenze.
// OpenRouter e la configurazione condivisa sono un HTTP locale: nessuna chiamata vera, nessuna spesa.

import { createServer } from 'node:http';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from './fixtures/electron.mjs';
import { home, chiedi } from './helpers/chatFinta.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots');
const CHIAVE = 'sk-or-v1-test-personal';
const FLUX = 'black-forest-labs/flux-3-1-image';
const KLEIN = 'black-forest-labs/flux-3-image-klein';
const COSTO = 0.01125;
const LIMITE = 0.1;
const RITARDO_MS = 1500;
const FOTO = readFileSync(join(process.cwd(), 'giochi', 'scacchissimi', 'tutorial', 'insetti.jpg')).toString('base64');

let server;
let stato;
const nuovo = () => ({ porta: '', esiti: [], speso: 0, immagini: [], chiavi: [], esito: 'ok', doc: null });

function toFs(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'string') return { stringValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toFs) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toFs(x)])) } };
}

// Il modello della chat, ubbidiente: chiede i disegni («disegnami a + b» sono due) o quelli che il messaggio di
// «Riprova» elenca, poi mette le immagini o scrive i motivi che gli sono arrivati.
function giroDellaChat(messaggi) {
  const testo = (m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content || ''));
  const esiti = [];
  for (let i = messaggi.length - 1; i >= 0 && messaggi[i].role === 'tool'; i -= 1) esiti.unshift(testo(messaggi[i]));
  if (esiti.length && stato.porta && !/Immagine/.test(esiti[0])) {
    stato.esiti.push(esiti.join('\n'));
    return { content: `Fatto il giro ${stato.esiti.length}.` };
  }
  if (esiti.length) {
    return { content: esiti.map((esito) => {
      const creata = /Immagine creata \((g\d+)/.exec(esito);
      const no = /Immagine NON creata: ([\s\S]+?)(?: Scrivi all'utente|\]|$)/.exec(esito);
      return creata ? `Ecco il disegno.\n\n[[immagini: ${creata[1]}]]` : `Niente disegno: ${no ? no[1] : 'esito non letto'}`;
    }).join('\n\n') };
  }
  const ultimo = testo(messaggi[messaggi.length - 1]);
  const elencati = [...ultimo.matchAll(/descrizione: \\?"([^"\\]+)\\?"(?:; proporzioni: (\d+:\d+))?/g)].map((m) => [m[1], m[2]]);
  if (stato.porta && !/disegnami [^"\n]+$/.test(ultimo)) {
    return { tool_calls: [{ index: 0, id: `s${Date.now()}`, type: 'function', function: { name: 'scheda', arguments: JSON.stringify({ azione: 'apri', url: `https://esempio.invalid/?n=${stato.porta}` }) } }] };
  }
  const chiesti = ((/disegnami ([^"\n]+)/.exec(ultimo) || [])[1] || 'un gatto').split(' + ').map((d) => [stato.porta ? `${d} con scritto ${stato.porta}` : d, '16:9']);
  return { tool_calls: (elencati.length ? elencati : chiesti).map(([descrizione, proporzioni], index) => ({
    index, id: `c${index}${Date.now()}`, type: 'function', function: { name: 'web', arguments: JSON.stringify({ azione: 'disegna', descrizione, proporzioni }) },
  })) };
}

test.beforeAll(async () => {
  mkdirSync(SHOTS, { recursive: true });
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const url = req.url.split('?')[0];
      const json = (code, corpo, testate = {}) => { res.writeHead(code, { 'Content-Type': 'application/json', ...testate }); res.end(JSON.stringify(corpo)); };
      let body = {};
      try { body = raw ? JSON.parse(raw) : {}; } catch (_) {}
      const chiave = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
      if (url === '/config/models') return stato.doc ? json(200, { fields: toFs(stato.doc).mapValue.fields }) : json(503, {});
      if (url === '/api/v1/key') return json(200, { data: { limit: LIMITE, limit_remaining: LIMITE - stato.speso, limit_reset: 'weekly', usage: stato.speso } });
      if (url === '/api/v1/images/models') return json(404, {});
      if (/^\/api\/v1\/images\/models\/.+\/endpoints$/.test(url)) {
        const prezzo = (variant, cost_usd) => ({ billable: 'output_image', unit: 'image', variant, cost_usd });
        const pricing = url.includes('klein') ? [prezzo('1k', 0.009), prezzo('2k', 0.014)] : [prezzo('low_1k', COSTO), prezzo('low_2k', 0.03), prezzo('high_1k', 0.0225)];
        return json(200, { endpoints: [{ provider_name: 'Black Forest Labs', pricing }] });
      }
      if (url === '/api/v1/images') {
        stato.immagini.push({ ...body, alle: Date.now() });
        stato.chiavi.push(chiave);
        if (stato.esito === 'finiti') return json(403, { error: { code: 403, message: 'Key limit exceeded', metadata: { error_type: 'openrouter_key_limit' } } });
        if (stato.esito === 'rotto' || (stato.rotte || []).includes(body.prompt)) return json(502, { error: { code: 502, message: 'Provider returned error' } });
        const mio = stato;
        return setTimeout(async () => {
          await mio.fermo;
          stato.speso += COSTO;
          json(200, { created: 1, data: [{ b64_json: FOTO, media_type: 'image/jpeg' }], usage: { cost: COSTO } }, { 'X-Provider-Name': 'Black Forest Labs' });
        }, RITARDO_MS);
      }
      if (url === '/api/v1/chat/completions') {
        if (body.stream !== true || !(body.tools || []).length) {
          return json(200, { id: 'gen-1', provider: 'Fake', choices: [{ message: { content: '{}' }, finish_reason: 'stop' }], usage: { prompt_tokens: 1, completion_tokens: 1, cost: 0 } });
        }
        const delta = giroDellaChat(body.messages || []);
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.write(`data: ${JSON.stringify({ id: 'gen-1', provider: 'Fake', choices: [{ delta }] })}\n\n`);
        res.write(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: delta.tool_calls ? 'tool_calls' : 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 5, cost: 0 } })}\n\n`);
        res.write('data: [DONE]\n\n');
        return res.end();
      }
      if (/^\/api\/v1\/models/.test(url)) return json(200, { data: [] });
      return json(404, { error: { message: `not found ${url}` } });
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  process.env.FILO_FIRESTORE_BASE = `http://127.0.0.1:${server.address().port}`;
});
test.beforeEach(() => { stato = nuovo(); });
test.afterAll(async () => {
  delete process.env.FILO_FIRESTORE_BASE;
  await new Promise((r) => server.close(r));
});

// Come un profilo vero: i modelli della configurazione condivisa, che per le immagini non dice niente, e la chiave dei
// crediti. Il registro di prova si toglie, o deciderebbe lui il modello che disegna.
async function coiCrediti(app, impostazioni = {}) {
  stato.doc = await app.evaluate(() => {
    const T = globalThis.SN_TEST_MODELS;
    const A = globalThis.SN_CONST.ACTIONS;
    return { models: { [A.FILO_CHAT]: 'deepseek-flash', [A.FILO_DASHBOARD]: 'deepseek-flash' }, modelRegistry: T.registry };
  });
  await app.evaluate(async (_e, { base, chiave, impostazioni }) => {
    delete globalThis.SN_TEST_MODELS;
    const vero = globalThis.fetch;
    globalThis.fetch = (url, init) => vero(String((url && url.url) || url).replace(/^https:\/\/openrouter\.ai/, base), init);
    // Le righe che il registro d'uso manda al server, viste prima della rete.
    globalThis.__usi = [];
    const registra = globalThis.SN_WALLET_MAIN.recordUsage;
    globalThis.SN_WALLET_MAIN.recordUsage = (u) => { globalThis.__usi.push(u); return registra(u); };
    const Module = process.getBuiltinModule('module');
    const path = process.getBuiltinModule('path');
    Module.createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'))('./auth/wallet-store').save({ key: chiave, pseudonym: 'prova3497' });
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: true, apiKeys: { openrouter: '' }, ...impostazioni });
    await globalThis.__filoDefaults.refresh();
  }, { base: `http://127.0.0.1:${server.address().port}`, chiave: CHIAVE, impostazioni });
}
const settimana = (h) => h.evaluate(async () => (await window.filo.message({ type: 'limite_settimanale_stato', forza: true })).percentuale);
const foto = (h) => h.locator('.dash-bubble-filo .filo-galleria-img[data-generata="1"]');

test('«disegnami un gatto» coi crediti: l\'attesa, poi l\'immagine, e il costo scala dalla settimana', async ({ app }) => {
  test.setTimeout(120_000);
  await coiCrediti(app);
  const h = await home(app);
  const prima = await settimana(h);
  const t0 = Date.now();
  await chiedi(h, 'disegnami un gatto');
  await expect(h.locator('.dash-activity').last()).toContainText('Disegno', { timeout: 20_000 });
  expect(await foto(h).count(), 'l’attesa si vede prima dell’immagine').toBe(0);
  await expect(foto(h)).toHaveCount(1, { timeout: 30_000 });
  await expect.poll(() => foto(h).evaluate((e) => e.complete && e.naturalWidth > 0), { timeout: 10_000 }).toBe(true);
  const ms = Date.now() - t0;
  test.info().annotations.push({ type: 'tempo', description: `richiesta → immagine in ${ms} ms, di cui ${RITARDO_MS} il finto produttore` });
  console.log(`[misura] richiesta → immagine: ${ms} ms, di cui ${RITARDO_MS} ms il finto produttore`);
  await expect(h.locator('.dash-riprova-immagine')).toHaveCount(0);
  await h.screenshot({ path: join(SHOTS, '3497-immagine.png') });

  expect(stato.immagini).toHaveLength(1);
  const r = stato.immagini[0];
  expect([r.model, r.prompt, r.quality, r.resolution, r.aspect_ratio]).toEqual([FLUX, 'un gatto', 'low', '1K', '16:9']);
  expect(r.provider.only).toEqual(['black-forest-labs']);
  expect(r.provider.allow_fallbacks).toBe(false);
  expect(r.provider.ignore).toContain('Google');
  expect(stato.chiavi).toEqual([CHIAVE]);
  // Il costo vero della risposta: nella settimana dei crediti e nel registro d'uso, con chi ha servito.
  expect(prima).toBe(0);
  expect(Math.round(await settimana(h))).toBe(Math.round((COSTO / LIMITE) * 100));
  const usi = await app.evaluate(() => globalThis.__usi.filter((u) => u.action === 'image_gen'));
  expect(usi.map((u) => [u.model, u.servedBy, u.usage.costUsd, u.usage.keySource])).toEqual([[FLUX, 'Black Forest Labs', COSTO, 'personal']]);
});

test('crediti finiti: la frase e «Riprova», che ridisegna quando tornano', async ({ app }) => {
  test.setTimeout(120_000);
  await coiCrediti(app);
  const h = await home(app);
  stato.esito = 'finiti';
  await chiedi(h, 'disegnami un gatto');
  const bolla = h.locator('.dash-bubble-filo').last();
  await expect(bolla).toContainText('hai raggiunto il limite di questa settimana', { timeout: 30_000, ignoreCase: true });
  await expect(bolla).not.toContainText(/403|Key limit/);
  const riprova = h.getByRole('button', { name: 'Riprova' });
  await expect(riprova).toHaveCount(1);
  expect(stato.immagini, 'coi crediti finiti non si prova il modello di riserva').toHaveLength(1);
  await h.screenshot({ path: join(SHOTS, '3497-crediti-finiti.png') });
  await h.emulateMedia({ colorScheme: 'dark' });
  await h.screenshot({ path: join(SHOTS, '3497-crediti-finiti-scuro.png') });

  stato.esito = 'ok';
  await riprova.click();
  await expect(foto(h)).toHaveCount(1, { timeout: 30_000 });
  await expect(h.locator('.dash-riprova-immagine')).toHaveCount(0);
  // Il messaggio del tasto non è una frase dell'utente: nella chat non compare.
  await expect(h.locator('.dash-bubble-user')).toHaveCount(1);
});

test('il produttore non risponde: «non sono riuscito a disegnarla» e «Riprova»', async ({ app }) => {
  test.setTimeout(120_000);
  await coiCrediti(app);
  const h = await home(app);
  stato.esito = 'rotto';
  await chiedi(h, 'disegnami un gatto');
  await expect(h.locator('.dash-bubble-filo').last()).toContainText('Niente disegno: ', { timeout: 30_000 });
  await expect(h.locator('.dash-bubble-filo').last()).not.toContainText(/502|Provider/);
  await expect(h.locator('.dash-riprova-immagine')).toBeVisible();
  await h.locator('.dash-riprova-immagine').hover();
  await h.screenshot({ path: join(SHOTS, '3497-non-riuscita.png') });
  // Tutti e due i tentativi restano dal produttore ammesso.
  expect(stato.immagini.every((r) => r.provider.allow_fallbacks === false && r.provider.only.join() === 'black-forest-labs')).toBe(true);
});

test('due disegni non riusciti: «Riprova» sotto il primo rifà il primo, con le sue proporzioni', async ({ app }) => {
  test.setTimeout(120_000);
  await coiCrediti(app);
  const h = await home(app);
  const riprova = h.locator('.dash-riprova-immagine');
  stato.esito = 'rotto';
  await chiedi(h, 'disegnami un gatto');
  await expect(riprova).toHaveCount(1, { timeout: 30_000 });
  await chiedi(h, 'disegnami un cane');
  await expect(riprova).toHaveCount(2, { timeout: 30_000 });
  stato.esito = 'ok';
  await riprova.first().click();
  await expect(foto(h)).toHaveCount(1, { timeout: 30_000 });
  const ultima = stato.immagini.at(-1);
  expect([ultima.prompt, ultima.aspect_ratio]).toEqual(['un gatto', '16:9']);
});

test('la descrizione ripetuta da «Riprova» non è una frase dell\'utente: un IBAN che sta solo lì non esce', async ({ app }) => {
  test.setTimeout(120_000);
  await coiCrediti(app);
  const h = await home(app);
  stato.porta = 'IT60X0542811101000000123456';
  stato.esito = 'rotto';
  await chiedi(h, 'disegnami un cartello');
  await h.locator('.dash-riprova-immagine').click({ timeout: 30_000 });
  await expect(h.locator('.dash-bubble-filo').last()).toContainText('Fatto il giro 1.', { timeout: 30_000 });
  // Il turno normale che segue ha ancora il messaggio del tasto davanti.
  await chiedi(h, 'vai avanti');
  await expect(h.locator('.dash-bubble-filo').last()).toContainText('Fatto il giro 2.', { timeout: 30_000 });
  expect(stato.esiti).toHaveLength(2);
  for (const esito of stato.esiti) expect(esito).toMatch(/coordinate bancarie/);
  expect(await h.evaluate(() => paroleUtente())).toEqual(['disegnami un cartello', 'vai avanti']);
});

test('due immagini in una richiesta, una sola riuscita: «Riprova» c\'è e rifà solo quella mancata', async ({ app }) => {
  test.setTimeout(120_000);
  await coiCrediti(app);
  const h = await home(app);
  stato.rotte = ['un gatto'];
  await chiedi(h, 'disegnami un gatto + un cane');
  await expect(foto(h)).toHaveCount(1, { timeout: 30_000 });
  await expect(h.locator('.dash-riprova-immagine')).toHaveCount(1);
  await h.screenshot({ path: join(SHOTS, '3497-una-su-due.png') });
  stato.rotte = [];
  const prima = stato.immagini.length;
  await h.locator('.dash-riprova-immagine').click();
  await expect(foto(h)).toHaveCount(2, { timeout: 30_000 });
  await expect(h.locator('.dash-riprova-immagine')).toHaveCount(0);
  expect(stato.immagini.slice(prima).map((r) => r.prompt)).toEqual(['un gatto']);
});

test('una scelta che coi crediti non può disegnare: il motivo e dove si cambia, senza «Riprova»', async ({ app }) => {
  test.setTimeout(120_000);
  await coiCrediti(app, { modelliScelti: { image_gen: 'openai/gpt-image-2' } });
  const h = await home(app);
  await chiedi(h, 'disegnami un gatto');
  const bolla = h.locator('.dash-bubble-filo').last();
  await expect(bolla).toContainText('Niente disegno: ', { timeout: 30_000 });
  await expect(bolla).toContainText(/Opzioni|chiave/);
  await expect(h.locator('.dash-riprova-immagine')).toHaveCount(0);
  await h.screenshot({ path: join(SHOTS, '3497-scelta-che-non-va.png') });
  expect(stato.immagini).toHaveLength(0);
});

test('con «solo modelli a pesi aperti» disegna Klein', async ({ app }) => {
  test.setTimeout(120_000);
  await coiCrediti(app, { openWeightsOnly: true });
  const h = await home(app);
  // Il produttore aspetta la fotografia dell'attesa, che sullo schermo virtuale dura più del disegno.
  let libera;
  stato.fermo = new Promise((r) => { libera = r; });
  await chiedi(h, 'disegnami un gatto');
  await expect(h.locator('.dash-activity').last()).toContainText('Disegno', { timeout: 20_000 });
  await h.screenshot({ path: join(SHOTS, '3497-attesa.png') });
  libera();
  await expect(foto(h)).toHaveCount(1, { timeout: 30_000 });
  expect(stato.immagini.map((r) => r.model)).toEqual([KLEIN]);
});

test('spenta dalle Preferenze non parte nessun disegno, e Filo lo dice', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await coiCrediti(app);
  const h = await home(app);
  const pref = await openTab('filo://preferences/preferences.html');
  const casella = pref.locator('#creaImmagini');
  await expect(casella).toBeChecked({ timeout: 10_000 });
  await casella.scrollIntoViewIfNeeded();
  await pref.screenshot({ path: join(SHOTS, '3497-preferenze.png') });
  await casella.uncheck();
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).creaImmagini.enabled), { timeout: 5000 }).toBe(false);
  await chiedi(h, 'disegnami un gatto');
  await expect(h.locator('.dash-bubble-filo').last()).toContainText('ha spento la creazione di immagini', { timeout: 30_000 });
  await expect(h.locator('.dash-riprova-immagine')).toHaveCount(0);
  expect(stato.immagini).toHaveLength(0);
});

test('nelle Preferenze costo e attesa sono quelli del modello che disegna adesso, e seguono la scelta a pagina aperta', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await coiCrediti(app);
  const h = await home(app);
  const pref = await openTab('filo://preferences/preferences.html');
  const stima = pref.locator('#creaImmaginiStima');
  const crediti = async () => Number(((/([\d.]+) crediti al mese con una al giorno, ognuna in 5-8 s/.exec(await stima.textContent()) || [])[1] || '').replace(/\./g, ''));
  const cambia = (settings) => h.evaluate((s) => window.filo.message({ type: 'update_settings', settings: s }), settings);
  await expect.poll(crediti, { timeout: 15_000 }).toBeGreaterThan(0);
  const veloce = await crediti();
  await cambia({ modelliScelti: { image_gen: 'flux-alta' } });
  await expect.poll(async () => (await crediti()) / veloce, { timeout: 10_000 }).toBeCloseTo(2, 1);
  // Con la chiave propria paga l'utente, in dollari.
  await cambia({ apiKeys: { openrouter: 'sk-or-v1-mia' } });
  await expect(stima).toHaveText(/^\(circa 0,6[78] \$ al mese con una al giorno, ognuna in 5-8 s\)$/, { timeout: 10_000 });
  await pref.locator('#creaImmagini').scrollIntoViewIfNeeded();
  await pref.screenshot({ path: join(SHOTS, '3497-preferenze-stima.png') });
});

test('in Opzioni ogni modello che disegna porta costo e attesa', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await coiCrediti(app);
  const o = await openTab('filo://options/options.html');
  await expect(o.locator('#aggiungiScelta')).toBeVisible({ timeout: 20_000 });
  await o.locator('#aggiungiScelta').selectOption('image_gen');
  const riga = o.locator('.sn-scelta-row[data-action="image_gen"]');
  await expect(riga).toContainText(/crediti · 5-8 s/, { timeout: 15_000 });
  await riga.scrollIntoViewIfNeeded();
  await o.screenshot({ path: join(SHOTS, '3497-opzioni.png') });
  await riga.locator('.sn-chain-input').first().fill('flux-klein');
  await o.keyboard.press('Tab');
  await expect.poll(async () => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).modelliScelti.image_gen), { timeout: 8000 }).toMatch(/^flux-klein/);
});
