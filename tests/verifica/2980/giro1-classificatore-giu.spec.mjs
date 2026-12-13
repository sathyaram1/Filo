// Verifica #2980, giro 1: ricerca in Gestione col classificatore giù, oltre i due casi della prova della ricerca:
// tanti feedback, risposte lente del servizio giù, ricerche ripetute, e il servizio che torna.
import { test, expect } from '../../fixtures/electron.mjs';

const URL = 'filo://manage/manage.html';

function feedbacks(n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    out.push({
      _id: `fb-${i}`, name: `Feedback qualunque ${i}`, text: `Una richiesta che parla d'altro, numero ${i}.`,
      seq: 500 + i, subSeq: 0, status: 'new', clientId: 't@example.com', createdAt: '2026-06-03T10:00:00Z', images: [],
    });
  }
  out[7] = { ...out[7], name: 'La X non chiude', text: 'Premo la crocetta in alto e la scheda resta lì.' };
  out[23] = { ...out[23], name: 'Pulsante di chiusura morto', text: 'Il tasto per chiudere non risponde.' };
  return out;
}

async function prepara(app, { modo, latenza = 300 }) {
  await app.evaluate(async (electron, { modo, latenza }) => {
    const { createRequire } = process.getBuiltinModule('module');
    const path = process.getBuiltinModule('path');
    const req = createRequire(path.join(electron.app.getAppPath(), 'package.json'));
    const auth = req(path.join(electron.app.getAppPath(), 'src/main/auth/google-auth.js'));
    const g = globalThis.__v2980 = { modo, decisioni: 0, chat: 0 };
    const docs = {
      'config/supportModels': { fields: {
        manageSearchClassifier: { stringValue: 'typesafe/jev-1.13' }, manageSearch: { stringValue: 'vendor/testo' },
      } },
      'config/judgeSecrets': { fields: { openrouterKey: { stringValue: 'sk-giudici' } } },
    };
    auth.getIdToken = async () => 'finto';
    auth.isAdmin = () => true;
    auth.isSignedIn = () => true;
    auth.getProfile = () => ({ email: 'owner@example.com', name: 'Owner' });
    const risposta = (ok, corpo, status) => ({
      ok, status: status || (ok ? 200 : 404), headers: new Map(),
      clone() { return this; }, async json() { return corpo; }, async text() { return JSON.stringify(corpo); },
    });
    const pausa = (ms) => new Promise((ok) => setTimeout(ok, ms));
    globalThis.fetch = async (url, init = {}) => {
      const u = String(url);
      const m = u.match(/documents\/(config\/[A-Za-z]+)/);
      if (m) return docs[m[1]] ? risposta(true, docs[m[1]]) : risposta(false, {}, 404);
      if (u.includes('/endpoints')) return risposta(true, { data: { endpoints: [{ provider_name: 'TypeSafe', tag: 'typesafe' }] } });
      if (u.includes('openrouter.ai/api/alpha/decisions')) {
        g.decisioni++;
        const body = JSON.parse(init.body || '{}');
        await pausa(latenza);
        if (g.modo === 'guasto') return risposta(false, { error: { message: 'upstream error' } }, 503);
        if (g.modo === 'rete') throw new TypeError('fetch failed');
        const answers = {};
        for (const [nome, q] of Object.entries(body.questions || {})) {
          const t = String(q.instructions || '');
          answers[nome] = { type: 'noul', noul: /crocetta/.test(t) ? 0.97 : /chiudere non risponde/.test(t) ? 0.88 : 0.04 };
        }
        return risposta(true, { model: body.model, answers, usage: { input_tokens: 300, output_tokens: 0, cost: 0.00002 } });
      }
      if (u.includes('openrouter.ai/api/v1/chat/completions')) {
        const body = JSON.parse(init.body || '{}');
        if (JSON.stringify(body.messages || []).includes('motore di ricerca semantica')) g.chat++;
        const content = JSON.stringify([{ id: 'fb-23', reason: 'dal modello' }, { id: 'fb-7', reason: 'dal modello' }]);
        return risposta(true, { id: 'x', model: body.model, choices: [{ message: { role: 'assistant', content }, finish_reason: 'stop' }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
      }
      return risposta(false, {}, 503);
    };
    req(path.join(electron.app.getAppPath(), 'src/main/services/supportModelsStore.js')).invalidaCache();
    await globalThis.SN_HANDLE_MESSAGE({
      type: 'update_settings', settings: { apiKeys: { openrouter: 'sk-owner' } },
    }, { url: 'filo://options/options.html' });
  }, { modo, latenza });
}

async function apri(openTab, n) {
  const page = await openTab(URL);
  await page.waitForFunction(() => window.filo && window.__mgTest);
  await page.evaluate((fbs) => window.__mgTest.setData(fbs), feedbacks(n));
  await page.click('#mgSearchToggle');
  return page;
}

async function cerca(page, testo) {
  await page.fill('#mgSearchInput', testo);
  const t0 = Date.now();
  await page.press('#mgSearchInput', 'Enter');
  return t0;
}

for (const modo of ['guasto', 'rete']) {
  test(`classificatore giù (${modo}) su 800 feedback: i risultati del modello arrivano subito, con l'avviso`, async ({ app, openTab }) => {
    await prepara(app, { modo });
    const page = await apri(openTab, 800);
    const t0 = await cerca(page, 'il tasto chiudi');
    await expect(page.locator('#mgSearchMsg')).toContainText('Li ha ordinati il modello della ricerca.', { timeout: 15000 });
    const secondi = (Date.now() - t0) / 1000;
    expect(secondi, `risultati dopo ${secondi.toFixed(1)} s`).toBeLessThan(4);
    await expect(page.locator('.mg-item--result')).toHaveCount(2);
    await expect(page.locator('#mgSearchMsg')).toContainText('Classificatore:');
    await page.screenshot({ path: `tests/.shots/verifica-2980-giu-${modo}.png` });
  });
}

test('classificatore giù che risponde lento (1,5 s per richiesta): i risultati arrivano lo stesso in pochi secondi', async ({ app, openTab }) => {
  await prepara(app, { modo: 'guasto', latenza: 1500 });
  const page = await apri(openTab, 40);
  const t0 = await cerca(page, 'il tasto chiudi');
  await expect(page.locator('#mgSearchMsg')).toContainText('Li ha ordinati il modello della ricerca.', { timeout: 20000 });
  const secondi = (Date.now() - t0) / 1000;
  expect(secondi, `risultati dopo ${secondi.toFixed(1)} s`).toBeLessThan(6);
});

test('classificatore giù, tre ricerche di fila: ognuna dà i risultati del modello subito', async ({ app, openTab }) => {
  await prepara(app, { modo: 'rete' });
  const page = await apri(openTab, 40);
  for (const q of ['il tasto chiudi', 'la crocetta', 'chiusura scheda']) {
    const t0 = await cerca(page, q);
    await expect(page.locator('#mgSearchMsg')).toContainText('Li ha ordinati il modello della ricerca.', { timeout: 15000 });
    const secondi = (Date.now() - t0) / 1000;
    expect(secondi, `«${q}»: risultati dopo ${secondi.toFixed(1)} s`).toBeLessThan(4);
    await page.fill('#mgSearchInput', '');
    await page.press('#mgSearchInput', 'Enter');
    await expect(page.locator('#mgSearchMsg')).toHaveText('');
  }
});

test('il classificatore torna: la ricerca dopo usa di nuovo lui, senza avviso', async ({ app, openTab }) => {
  await prepara(app, { modo: 'guasto' });
  const page = await apri(openTab, 40);
  await cerca(page, 'il tasto chiudi');
  await expect(page.locator('#mgSearchMsg')).toContainText('Classificatore:', { timeout: 15000 });
  await app.evaluate(() => { globalThis.__v2980.modo = 'ok'; });
  await cerca(page, 'la x per chiudere');
  await expect(page.locator('#mgSearchProgress')).toBeHidden({ timeout: 20000 });
  await expect(page.locator('.mg-item--result')).toHaveCount(2);
  const ordine = await page.locator('.mg-item--result').evaluateAll((els) => els.map((e) => e.dataset.id));
  expect(ordine).toEqual(['fb-7', 'fb-23']);
  await expect(page.locator('#mgSearchMsg')).toHaveText('');
});
