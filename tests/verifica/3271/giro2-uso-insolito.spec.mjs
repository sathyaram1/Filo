// #3271, verifica: usi insoliti della preparazione mentre si scrive e delle letture fresche.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { semina } from '../../helpers/filoSeminato.mjs';

const VECCHIE = ['la strada per Geber', 'una lista di dizionari', 'la bolletta della luce', 'il compleanno di mia sorella',
  'i treni per Torino', 'la scheda della palestra', 'la partita di domenica', 'un romanzo da leggere', 'il corso di chitarra', 'la gomma della bici']
  .map((s, i) => ({ id: `vecchia-${i}`, oreFa: (6 + i) * 24, scambi: [[`parliamo di ${s}`, 'Certo.']] }));

async function prepara(app, { giri = [{ text: 'dal modello' }], ms = 0, regole = [], vettoriMs = 0 } = {}) {
  await app.evaluate(async (_e, { giri, ms, regole, vettoriMs }) => {
    const A = globalThis.SN_CONST.ACTIONS;
    await globalThis.SN_STORAGE.updateSettings({
      theme: 'light', useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [A.FILO_CHAT]: 'deepseek-flash', [A.FILO_CHAT_TRIAGE]: 'deepseek-flash', [A.FILO_CHAT_CORSIA]: 'jev' },
      modelRegistry: { ...globalThis.SN_TEST_MODELS.registry, jev: { label: 'Jev', provider: 'openrouter', model: 'typesafe/jev-1.14' } },
    });
    const attesa = (n) => new Promise((r) => setTimeout(r, n));
    const P = globalThis.__v = { chat: [], corsia: [], vettori: [], vettoriMs };
    const O = globalThis.SN_PROVIDER_OPENROUTER;
    const TEMI = [/ricett/i, /\bsito\b/i];
    O.embed = async ({ texts }) => {
      P.vettori.push(texts.slice());
      await attesa(P.vettoriMs);
      return { vectors: texts.map((t) => [...TEMI.map((r) => (r.test(t) ? 1 : 0)), 0.05]) };
    };
    O.decisions = async ({ model, questions, state }) => {
      const testo = String((state && state.messaggio) || '');
      const voce = { testo, fatta: false };
      P.corsia.push(voce);
      const r = regole.find((x) => new RegExp(x.se, 'i').test(testo)) || {};
      await attesa(ms);
      voce.fatta = true;
      if (r.cade && !P.caduta) { P.caduta = true; throw new Error('rete'); }
      const answers = {};
      for (const nome of Object.keys(questions || {})) {
        let p = 0.02;
        if (nome === 'i_nessuna') p = r.intenzione ? 0.02 : 0.95;
        else if (nome === `i_${r.intenzione}`) p = 0.98;
        else if (nome === 'r_ricordi') p = r.ricordi ?? 0.04;
        answers[nome] = { type: 'noul', noul: p };
      }
      return { answers, model, servedBy: 'TypeSafe', usage: { promptTokens: 300, completionTokens: 0, costUsd: 0.00001 } };
    };
    const testoDi = (m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content));
    let n = 0;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages, onDelta }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [], toolCalls: [], finishReason: 'stop' };
      if (!testoDi(messages[0] || {}).startsWith(globalThis.SN_CONST.PROMPTS.filoChatStatic())) return { ...base, text: '{}' };
      P.chat.push({ alle: Date.now(), testo: messages.map(testoDi).join('\n'), ultimo: testoDi(messages[messages.length - 1]) });
      const giro = giri[Math.min(n, giri.length - 1)];
      n += 1;
      if (giro.ms) await attesa(giro.ms);
      if (giro.text) { try { onDelta && onDelta(giro.text); } catch (_) {} }
      const toolCalls = (giro.toolCalls || []).map((c) => ({ id: c.id, name: c.name, arguments: JSON.stringify(c.args) }));
      return { ...base, text: giro.text || '', toolCalls, finishReason: toolCalls.length ? 'tool_calls' : 'stop' };
    };
  }, { giri, ms, regole, vettoriMs });
}
const stato = (app) => app.evaluate(() => globalThis.__v);
const timers = (app) => app.evaluate(async () => (await globalThis.SN_FILO_MEMORY.listTimers()).length);
const letta = (app, testo) => expect.poll(async () => (await stato(app)).corsia.some((c) => c.testo === testo && c.fatta), { timeout: 8_000 }).toBe(true);
const fermo = (page) => expect(page.locator('#sendBtn')).toHaveAttribute('data-modo', 'invia', { timeout: 15_000 });

test('Invio da tastiera con la lettura ancora in volo: una richiesta sola, un timer solo', async ({ app }) => {
  const page = await home(app);
  await prepara(app, { ms: 1_200, regole: [{ se: '^timer 10 minuti$', intenzione: 'timer' }], giri: [{ text: 'dal modello', ms: 4_000 }] });
  await page.locator('#input').fill('timer 10 minuti');
  await expect.poll(async () => (await stato(app)).corsia.length).toBe(1);
  await page.locator('#input').press('Enter');
  await expect.poll(() => timers(app), { timeout: 15_000 }).toBe(1);
  await page.waitForTimeout(1_500);
  expect(await timers(app)).toBe(1);
  expect((await stato(app)).corsia.length).toBe(1);
});

test('Invio prima della pausa: il comando parte lo stesso, una volta', async ({ app }) => {
  const page = await home(app);
  await prepara(app, { regole: [{ se: '^timer 10 minuti$', intenzione: 'timer' }], giri: [{ text: 'dal modello', ms: 4_000 }] });
  await page.locator('#input').fill('timer 10 minuti');
  await page.locator('#input').press('Enter');
  await expect.poll(() => timers(app), { timeout: 15_000 }).toBe(1);
  await page.waitForTimeout(1_500);
  expect(await timers(app)).toBe(1);
  expect((await stato(app)).corsia.length).toBe(1);
});

test('la lettura della bozza caduta si rifà all\'invio', async ({ app }) => {
  const page = await home(app);
  await prepara(app, { regole: [{ se: '^timer 10 minuti$', intenzione: 'timer', cade: true }], giri: [{ text: 'dal modello', ms: 4_000 }] });
  await page.locator('#input').fill('timer 10 minuti');
  await letta(app, 'timer 10 minuti');
  await page.waitForTimeout(500);
  await page.locator('#input').press('Enter');
  await expect.poll(() => timers(app), { timeout: 15_000 }).toBe(1);
});

test('scritto e cancellato, poi un altro messaggio: niente resta del primo', async ({ app }) => {
  const page = await home(app);
  await prepara(app, { regole: [{ se: '^timer 10 minuti$', intenzione: 'timer' }] });
  await page.locator('#input').fill('timer 10 minuti');
  await letta(app, 'timer 10 minuti');
  await page.locator('#input').fill('');
  await page.waitForTimeout(700);
  await page.locator('#input').fill('raccontami una storia');
  await page.locator('#input').press('Enter');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'dal modello' })).toBeVisible({ timeout: 15_000 });
  expect(await timers(app)).toBe(0);
});

test('il ricordo cercato sulla bozza è già pronto: la chiamata parte subito e lo porta', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await semina(app, [...VECCHIE, { id: 'ric', titolo: 'Ricette', oreFa: 9 * 24, scambi: [['mi consigli un sito di ricette?', 'Prova Cucina di Nonna Pina.']] }]);
  await prepara(app, { regole: [{ se: 'mi avevi consigliato', ricordi: 0.95 }] });
  await app.evaluate(() => globalThis.SN_RICORDI_FILO.completa());
  await app.evaluate(() => { globalThis.__v.vettoriMs = 1_000; globalThis.__v.vettori = []; });
  const D = 'che sito di ricette mi avevi consigliato?';
  await page.locator('#input').fill(D);
  await letta(app, D);
  await page.waitForTimeout(1_500);
  const t0 = Date.now();
  await page.locator('#input').press('Enter');
  await expect.poll(async () => (await stato(app)).chat.length, { timeout: 15_000 }).toBe(1);
  const s = await stato(app);
  console.log(`[ricordo dalla bozza] ${s.chat[0].alle - t0} ms`);
  expect(s.chat[0].testo).toContain('Cucina di Nonna Pina');
  expect(s.vettori.filter((v) => v[0] === D)).toHaveLength(1);
  expect(s.chat[0].alle - t0).toBeLessThan(1_000);
});

test('«Chiedi sulle delicate» prepara; un messaggio di 600 caratteri aspetta l\'invio', async ({ app }) => {
  const page = await home(app);
  await prepara(app);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ security: { privacy: { livello: 'delicate' } } }));
  await page.locator('#input').fill('che tempo farà domani');
  await letta(app, 'che tempo farà domani');
  await page.locator('#input').fill('parola '.repeat(90));
  await page.waitForTimeout(1_200);
  expect((await stato(app)).corsia.length).toBe(1);
});

test('spenta chiedendolo a Filo, non prepara più; e si riaccende', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await prepara(app, { giri: [
    { toolCalls: [{ id: 'a', name: 'impostazioni', args: { azione: 'imposta', chiave: 'prepara_mentre_scrivo', valore: 'false' } }] },
    { text: 'Spenta.' },
  ] });
  await page.locator('#input').fill('non leggere quello che scrivo prima che lo mando');
  await page.locator('#input').press('Enter');
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).corsiaVeloce.bozza), { timeout: 15_000 }).toBe(false);
  await fermo(page);
  const prima = (await stato(app)).corsia.length;
  await page.locator('#input').fill('una cosa qualunque');
  await page.waitForTimeout(1_200);
  expect((await stato(app)).corsia.length).toBe(prima);
});

test('Wi-Fi, Bluetooth e uso della settimana si rileggono; un valore mai letto si dice sconosciuto', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  const c = (id, cosa) => ({ id, name: 'computer', args: { azione: 'stato', cosa } });
  await prepara(app, { giri: [{ toolCalls: [c('1', 'rete'), c('2', 'bluetooth'), c('3', 'settimana'), c('4', 'batteria')] }, { text: 'Fatto.' }] });
  await app.evaluate(async () => {
    const S = globalThis.SN_SISTEMA_MAIN._perProve;
    S.usaLettore(async () => null);
  });
  await page.locator('#input').fill('come sta il computer?');
  await page.locator('#input').press('Enter');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Fatto.' })).toBeVisible({ timeout: 25_000 });
  const { chat } = await stato(app);
  const sez = chat[0].testo.match(/SISTEMA \([\s\S]{0,500}/);
  console.log('[primo]', sez && sez[0]);
  console.log('[esiti]', chat[1].testo.slice(-2500));
  expect(chat[0].testo).not.toMatch(/Batteria: 0%/);
  await page.locator('.dash-activity .dash-activity-head').click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'tests/.shots/v3271-letture.png' });
});

test('r1 il computer non risponde alla rilettura: l\'attività non dice «Letto lo stato di adesso»', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await prepara(app, { giri: [{ toolCalls: [{ id: 'b', name: 'computer', args: { azione: 'stato', cosa: 'batteria' } }] }, { text: 'Prima era all\'80%.' }] });
  await app.evaluate(async () => {
    const S = globalThis.SN_SISTEMA_MAIN._perProve;
    await S.usaLettore(async () => ({ batteria: { livello: 80, inCarica: false, collegata: false }, rete: { online: true, tipo: 'cavo' }, bluetooth: null }));
    await S.leggiOra();
    S.usaLettore(() => new Promise(() => {}));
    S.invecchia(5 * 60 * 1000);
  });
  await page.locator('#input').fill('quanta batteria ho?');
  await page.locator('#input').press('Enter');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Prima era' })).toBeVisible({ timeout: 25_000 });
  const { chat } = await stato(app);
  console.log('[esito]', chat[1].ultimo.slice(-400));
  await page.locator('.dash-activity .dash-activity-head').click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'tests/.shots/v3271-muto.png' });
  await expect(page.locator('.dash-activity')).not.toContainText(/letto lo stato di adesso/i);
});

test('due home:la bozza di una non serve all\'altra', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const a = await home(app);
  await prepara(app, { regole: [{ se: '^timer 10 minuti$', intenzione: 'timer' }], giri: [{ text: 'dal modello', ms: 3_000 }] });
  await a.locator('#input').fill('timer 10 minuti');
  await letta(app, 'timer 10 minuti');
  const b = await openTab('filo://newtab/');
  expect(b === a).toBe(false);
  await expect(b.locator('#input')).toBeVisible({ timeout: 10_000 });
  await b.locator('#input').fill('timer 10 minuti');
  await expect.poll(async () => (await stato(app)).corsia.length).toBe(2);
  await b.locator('#input').press('Enter');
  await expect.poll(() => timers(app), { timeout: 15_000 }).toBe(1);
  expect(await a.locator('#input').inputValue()).toBe('timer 10 minuti');
});
