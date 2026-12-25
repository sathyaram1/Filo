import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi, modelloFinto, chiamateAlModello } from '../../helpers/chatFinta.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots', '3239');
mkdirSync(SHOTS, { recursive: true });

async function chiaveDiFilo(app, ritardo) {
  await app.evaluate(async (_e, ms) => {
    const Module = process.getBuiltinModule('module');
    const path = process.getBuiltinModule('path');
    Module.createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'))('./auth/wallet-store').save({ key: 'sk-or-v1-test-personal', pseudonym: 'prova3239' });
    await globalThis.SN_STORAGE.updateSettings({ apiKeys: { openrouter: '' } });
    const vero = globalThis.fetch;
    globalThis.__k = 0;
    globalThis.__resto = 8;
    globalThis.fetch = async (u, i) => {
      if (!String(u).startsWith('https://openrouter.ai/api/v1/key')) return vero(u, i);
      globalThis.__k += 1;
      await new Promise((r) => setTimeout(r, ms));
      return new Response(JSON.stringify({ data: { limit: 11, limit_remaining: globalThis.__resto, limit_reset: 'weekly', usage: 3 } }), { status: 200, headers: { 'content-type': 'application/json' } });
    };
  }, ritardo);
}

test('attesa del turno', async ({ app }) => {
  test.setTimeout(150_000);
  const h = await home(app);
  await modelloFinto(app, [{ text: 'ciao a te' }]);
  await chiaveDiFilo(app, 1200);
  await app.evaluate(() => {
    const P = globalThis.SN_PROVIDERS;
    const s = P.streamCompleteWithFallback;
    globalThis.__m = [];
    P.streamCompleteWithFallback = (a) => { globalThis.__m.push(Date.now()); return s(a); };
  });
  let sposta = 0;
  const turno = async (testo, vecchia) => {
    if (vecchia) { sposta += 60_000; await app.evaluate((_e, ms) => globalThis.SN_LIMITE_MAIN.spostaOrologioPerTest(ms), sposta); }
    const n = await app.evaluate(() => globalThis.__m.length);
    const t0 = Date.now();
    await chiedi(h, testo);
    await expect.poll(() => app.evaluate(() => globalThis.__m.length), { timeout: 20_000, intervals: [20] }).toBeGreaterThan(n);
    const ms = (await app.evaluate((_e, k) => globalThis.__m[k], n)) - t0;
    await h.waitForTimeout(1500);
    return ms;
  };
  await app.evaluate(() => globalThis.SN_LIMITE_MAIN.leggi({ forza: true }));
  const r = [];
  for (const [t, v] of [['ciao uno', false], ['ciao due', false], ['ciao tre', true], ['ciao quattro', false], ['ciao cinque', true], ['ciao sei', false], ['ciao sette', true]]) r.push(`${v ? 'vecchia' : 'fresca'} ${await turno(t, v)}`);
  console.log('ATTESA', r.join(' | '), 'letture', await app.evaluate(() => globalThis.__k));
  const c = await app.evaluate(async () => (await globalThis.SN_HISTORY.list?.({}) || []).slice?.(0, 7).map((x) => x.timing));
  console.log(JSON.stringify(c));
});

test('opzioni: i costi coi modelli, con la chiave di Filo e con la propria', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  await home(app);
  await chiaveDiFilo(app, 10);
  const T = await app.evaluate(async () => {
    const reg = globalThis.SN_TEST_MODELS.registry;
    const vero = globalThis.fetch;
    globalThis.fetch = async (u, i) => {
      if (/openrouter\.ai\/api\/v1\/models/.test(String(u))) {
        const data = Object.values(reg).map((e, n) => ({ id: e.model, name: e.model, context_length: 128000, pricing: { prompt: String(0.0000002 * (n + 1)), completion: String(0.000002 * (n + 1)) }, architecture: { input_modalities: ['text'], output_modalities: ['text'] } }));
        return new Response(JSON.stringify({ data }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return vero(u, i);
    };
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, modelRegistry: reg, models: {} });
    return Object.keys(reg);
  });
  for (const propria of [false, true]) {
    await app.evaluate(async (_e, p) => { await globalThis.SN_STORAGE.updateSettings({ apiKeys: { openrouter: p ? 'sk-or-v1-mia' : '' } }); }, propria);
    const p = await openTab('filo://options/options.html');
    await p.waitForTimeout(3000);
    const testo = await p.evaluate(() => document.body.innerText);
    const righe = testo.split('\n').filter((r) => /\$|cost|settiman|credit/i.test(r));
    console.log(propria ? 'PROPRIA' : 'DI FILO', JSON.stringify(righe.slice(0, 14), null, 1));
    await p.screenshot({ path: join(SHOTS, `opzioni-${propria}.png`), fullPage: true });
  }
  void T;
});

test('limite raggiunto in chat, e quello che Filo sa subito dopo', async ({ app }) => {
  test.setTimeout(120_000);
  const h = await home(app);
  await modelloFinto(app, [{ text: 'ok' }]);
  await chiaveDiFilo(app, 10);
  await app.evaluate(() => { globalThis.__resto = 0; });
  await app.evaluate(() => {
    const P = globalThis.SN_PROVIDERS;
    globalThis.__vero = P.streamCompleteWithFallback;
    P.streamCompleteWithFallback = async () => { const e = new Error('OpenRouter 403: Key limit exceeded'); e.status = 403; e.provider = 'openrouter'; e.keySource = 'personal'; throw e; };
  });
  await chiedi(h, 'ciao');
  await h.waitForTimeout(3500);
  console.log('CHAT', JSON.stringify(await h.locator('.dash-bubble-filo').last().innerText()));
  await h.screenshot({ path: join(SHOTS, 'limite-chat.png') });
  await app.evaluate(() => { globalThis.SN_PROVIDERS.streamCompleteWithFallback = globalThis.__vero; });
  await app.evaluate(() => globalThis.SN_LIMITE_MAIN.leggi({ forza: true }));
  await chiedi(h, 'quanto mi resta questa settimana?');
  await h.waitForTimeout(2500);
  const m = await chiamateAlModello(app);
  console.log((JSON.stringify(m[m.length - 1]).match(/USO DELLA SETTIMANA.{0,420}/) || ['MANCA'])[0]);
});
