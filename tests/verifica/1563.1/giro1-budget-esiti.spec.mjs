// #1563.1 giro 1: dentro un turno il limite è il budget in token, non 12 passi; un esito oltre il tetto arriva a pagine
// e il modello legge il seguito. Modello finto, nessuna rete.
import { test, expect } from '../../fixtures/electron.mjs';
import { newtabPage, configureModel } from '../../helpers/copione.mjs';

async function modelloACopione(app, { passiPrimaDiRispondere = 0, strumento, chiamataDopo } = {}) {
  await app.evaluate(async (_e, { passiPrimaDiRispondere, strumento, chiamataDopo: dopoTesto }) => {
    const chiamataDopo = dopoTesto ? (0, eval)(`(${dopoTesto})`) : null;
    const P = globalThis.SN_PROVIDERS;
    const orig = [P.streamCompleteWithFallback, P.completeWithFallback];
    globalThis.__v_restore = () => { [P.streamCompleteWithFallback, P.completeWithFallback] = orig; };
    globalThis.__v_calls = [];
    P.streamCompleteWithFallback = P.completeWithFallback = async ({ attempts, messages, onDelta }) => {
      const chat = !!messages[0] && messages[0].role === 'system' && String(messages[0].content || '').startsWith(globalThis.SN_CONST.PROMPTS.filoChatStatic());
      if (!chat) return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: '{}', toolCalls: [], finishReason: 'stop' };
      const testi = messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content)));
      const n = globalThis.__v_calls.push({ testi, ultimo: testi[testi.length - 1] || '', tutto: testi.join('\n') });
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [] };
      let call = null;
      if (n === 1 && strumento) call = strumento;
      else if (chiamataDopo) call = chiamataDopo(n, testi);
      else if (n <= passiPrimaDiRispondere) call = { name: 'filo_su_di_se', arguments: JSON.stringify({ azione: 'capacita', ids: ['save-for-later'] }) };
      if (!call) {
        try { onDelta && onDelta('Ecco quello che ho trovato.'); } catch (_) {}
        return { ...base, text: 'Ecco quello che ho trovato.', toolCalls: [], finishReason: 'stop' };
      }
      return { ...base, text: '', finishReason: 'tool_calls', toolCalls: [{ id: `k${n}`, ...call }] };
    };
  }, { passiPrimaDiRispondere, strumento, chiamataDopo: chiamataDopo ? String(chiamataDopo) : null });
}

test('r1 venticinque passi di strumenti dentro un turno: la risposta arriva, Filo non si ferma a 12', async ({ app, shell }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await configureModel(app);
  await modelloACopione(app, { passiPrimaDiRispondere: 25 });
  const t0 = Date.now();
  await page.locator('#input').fill('controlla tutto con calma');
  await page.locator('#sendBtn').click();
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Ecco quello che ho trovato.' })).toBeVisible({ timeout: 90_000 });
  console.log(`[misura] 26 giri finti in ${Date.now() - t0} ms`);
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Mi sono fermato' })).toHaveCount(0);
  expect(await app.evaluate(() => globalThis.__v_calls.length)).toBe(26);
  await app.evaluate(() => globalThis.__v_restore?.());
});

test('r2 budget al minimo: il turno si ferma prima, lo dice, e «Continua» riparte con un budget nuovo', async ({ app, shell }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await configureModel(app);
  await app.evaluate(async () => { await globalThis.SN_STORAGE.updateSettings({ contestoFilo: { budget: 100000 } }); });
  await modelloACopione(app, { passiPrimaDiRispondere: 1000 });
  await page.locator('#input').fill('non finire mai');
  await page.locator('#sendBtn').click();
  const bolla = page.locator('.dash-bubble-filo', { hasText: 'Mi sono fermato' });
  await expect(bolla).toBeVisible({ timeout: 60_000 });
  const giri = await app.evaluate(() => globalThis.__v_calls.length);
  const stime = await app.evaluate(() => globalThis.__v_calls.map((c) => Math.ceil(c.tutto.length / 2)));
  console.log(`[misura] giri col budget a 100.000: ${giri}, stime: ${stime.join(',')}`);
  expect(giri).toBeGreaterThan(1);
  expect(giri).toBeLessThan(1000);
  await expect(bolla.locator('.dash-continua')).toHaveText('Continua');
  await page.screenshot({ path: 'tests/.shots/verifica-1563-1-budget.png' });
  await app.evaluate(() => { globalThis.__v_calls.length = 0; });
  await modelloACopione(app, { passiPrimaDiRispondere: 0 });
  await bolla.locator('.dash-continua').click();
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Ecco quello che ho trovato.' })).toBeVisible({ timeout: 20_000 });
  await app.evaluate(() => globalThis.__v_restore?.());
});

test('r3 un documento di 45.000 token arriva a pagine: il modello legge la seconda e la terza col seguito', async ({ app, shell }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await configureModel(app);
  const chiamataDopo = (n, testi) => {
    const ultimo = testi[testi.length - 1] || '';
    const m = /filo\(esito\) id "([^"]+)" e da (\d+)/.exec(ultimo);
    if (n >= 2 && m) return { name: 'filo', arguments: JSON.stringify({ azione: 'esito', id: m[1], da: Number(m[2]) }) };
    return null;
  };
  await modelloACopione(app, { strumento: { name: 'filo_su_di_se', arguments: JSON.stringify({ azione: 'documento', doc: 'privacy-completa' }) }, chiamataDopo });
  await page.locator('#input').fill('leggimi tutta la privacy');
  await page.locator('#sendBtn').click();
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Ecco quello che ho trovato.' })).toBeVisible({ timeout: 60_000 });
  const calls = await app.evaluate(() => globalThis.__v_calls.map((c) => ({ ultimo: c.ultimo, lunghezza: c.ultimo.length })));
  console.log(`[misura] chiamate: ${calls.length}, esiti: ${calls.map((c) => c.lunghezza).join(',')}`);
  expect(calls[1].ultimo).toMatch(/pagina 1 di 3/);
  expect(calls[1].lunghezza).toBeLessThanOrEqual(40000 + 2000);
  expect(calls.length).toBe(4);
  expect(calls[2].ultimo).toMatch(/pagina 2 di 3/);
  expect(calls[3].ultimo).toMatch(/pagina 3 di 3/);
  await app.evaluate(() => globalThis.__v_restore?.());
});

test('esplora: nel messaggio dopo, anche dopo un riavvio, l\'esito lungo resta a pagine e il seguito si legge', async ({ app, shell }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await configureModel(app);
  await modelloACopione(app, { strumento: { name: 'filo_su_di_se', arguments: JSON.stringify({ azione: 'documento', doc: 'privacy-completa' }) } });
  await page.locator('#input').fill('leggimi la privacy');
  await page.locator('#sendBtn').click();
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Ecco quello che ho trovato.' })).toBeVisible({ timeout: 60_000 });
  const id = await app.evaluate(() => /filo\(esito\) id "([^"]+)"/.exec(globalThis.__v_calls[1].ultimo)?.[1]);
  expect(id).toBeTruthy();
  // Come dopo un riavvio: le pagine in memoria non ci sono più.
  await app.evaluate(({ app: a }) => {
    const rq = process.mainModule.require;
    rq(rq('node:path').join(a.getAppPath(), 'src', 'main', 'services', 'esitiAPagine.js')).svuota();
  });
  await modelloACopione(app, { chiamataDopo: `(n) => (n === 1 ? { name: 'filo', arguments: JSON.stringify({ azione: 'esito', id: ${JSON.stringify(id)}, da: 2 }) } : null)` });
  await page.locator('#input').fill('e poi cosa dice?');
  await page.locator('#sendBtn').click();
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Ecco quello che ho trovato.' }).nth(1)).toBeVisible({ timeout: 60_000 });
  const calls = await app.evaluate(() => globalThis.__v_calls.map((c) => ({ tutto: c.tutto.length, ultimo: c.ultimo })));
  console.log(`[misura] secondo messaggio: richieste ${calls.map((c) => c.tutto).join(',')} caratteri; esito: ${calls[1]?.ultimo.slice(-200)}`);
  expect(calls[0].tutto).toBeLessThan(90000);
  expect(calls[1].ultimo).toMatch(/pagina 2 di 3/);
  await app.evaluate(() => globalThis.__v_restore?.());
});

test('r4 le pagine di un esito letto in incognito se ne vanno con l\'incognito', async ({ app }) => {
  test.setTimeout(60_000);
  await configureModel(app);
  await modelloACopione(app, { strumento: { name: 'filo_su_di_se', arguments: JSON.stringify({ azione: 'documento', doc: 'privacy-completa' }) } });
  const esito = await app.evaluate(async ({ app: a }) => {
    const rq = process.mainModule.require;
    const p = rq('node:path');
    const S = rq(p.join(a.getAppPath(), 'src', 'main', 'shim', 'storage.js'));
    const E = rq(p.join(a.getAppPath(), 'src', 'main', 'services', 'esitiAPagine.js'));
    await S.runIncognito(() => globalThis.SN_HANDLE_FILO_CHAT({ userMessage: 'leggimi la privacy', threadHistory: [], chatId: 'c-incognito' }));
    const m = /filo\(esito\) id "([^"]+)"/.exec(globalThis.__v_calls[1].ultimo);
    const id = m && m[1];
    const prima = id ? E.pagina(id, 2, { incognito: true }).ok : null;
    // Quello che fa la chiusura dell'ultima finestra in incognito (window.js, 'closed').
    try { S.resetIncognito(); } catch (_) {}
    try { rq(p.join(a.getAppPath(), 'src', 'main', 'services', 'ilFilo.js')).resetIncognito(); } catch (_) {}
    try { rq(p.join(a.getAppPath(), 'src', 'main', 'services', 'contestoFilo.js')).dimenticaIncognito(); } catch (_) {}
    try { globalThis.SN_HISTORY.resetIncognito(); } catch (_) {}
    const dopo = id ? E.pagina(id, 2, { incognito: true }) : null;
    return { id, prima, dopo: dopo && { ok: dopo.ok, lunghezza: String(dopo.testo || '').length } };
  });
  expect(esito.id, 'l\'esito lungo arriva a pagine anche in incognito').toBeTruthy();
  expect(esito.prima).toBe(true);
  expect(esito.dopo, 'chiuso l\'incognito, il seguito del documento letto lì non resta in memoria').toMatchObject({ ok: false });
  await app.evaluate(() => globalThis.__v_restore?.());
});
