// Diagnosi temporanea di #3000.1: si toglie prima della consegna.
import { test, expect } from './fixtures/electron.mjs';

async function primaScheda(app) {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const [win] = app.windows().filter((w) => { try { return w.url().startsWith('filo://newtab'); } catch (_) { return false; } });
    if (win) { await win.waitForLoadState('domcontentloaded'); return win; }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('newtab non trovata');
}

test('diag lezioni', async ({ app }) => {
  test.setTimeout(90_000);
  await primaScheda(app);
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.SN_PROVIDER_OPENROUTER.embed = async ({ texts }) => ({ vectors: texts.map(() => [1, 0.05]) });
    globalThis.__copione = [{ text: 'In bocca al lupo!' }, { text: 'Ciao!' }];
    globalThis.__home = []; globalThis.__lezioni = []; globalThis.__altre = []; globalThis.__diag = [];
    const A = globalThis.SN_AUTONOMIA;
    const prima = A.parteSenzaChiedere;
    A.parteSenzaChiedere = (d, s, ...r) => { const out = prima(d, s, ...r); globalThis.__diag.push({ t: Date.now(), out, s, fonte: d && d.stato && d.stato.fonte, risposta: d && d.risposta }); return out; };
    globalThis.SN_PROVIDERS.completeWithFallback = globalThis.SN_PROVIDERS.streamCompleteWithFallback = async (args) => {
      const messages = args.messages || [];
      const tutto = messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n');
      const base = { model: args.attempts[0].model, provider: args.attempts[0].provider, usage: {}, toolCalls: [], finishReason: 'stop' };
      if (tutto.includes('analizzare l\'ultima interazione')) { globalThis.__lezioni.push(tutto); return { ...base, text: 'NULLA DA IMPARARE' }; }
      const chat = !!messages[0] && messages[0].role === 'system' && String(messages[0].content || '').startsWith(C.PROMPTS.filoChatStatic());
      if (!chat) { globalThis.__altre.push({ t: Date.now(), inizio: tutto.slice(0, 160) }); return { ...base, text: '{}' }; }
      const r = globalThis.__copione.shift() || { text: 'ok' };
      if (r.text) { try { args.onDelta && args.onDelta(r.text); } catch (_) {} }
      return { ...base, text: r.text };
    };
  });
  const r1 = await app.evaluate(() => globalThis.SN_HANDLE_FILO_CHAT({ userMessage: 'domani ho l\'esame di fisica alle nove', threadHistory: [], chatId: 'scheda-esame' }));
  const r2 = await app.evaluate(() => globalThis.SN_HANDLE_FILO_CHAT({ userMessage: 'ciao', threadHistory: [], chatId: 'scheda-altra' }));
  await new Promise((r) => setTimeout(r, 3000));
  const stato = await app.evaluate(async () => ({
    lezioni: globalThis.__lezioni.map((l) => (l.match(/UTENTE: .*/) || [''])[0]),
    diag: globalThis.__diag, altre: globalThis.__altre,
    eventi: (await globalThis.SN_IL_FILO.leggi?.().catch?.(() => null)) || null,
  }));
  const ok = stato.lezioni.filter((l) => l.includes('UTENTE: ciao')).length === 1;
  if (!ok) console.log('DIAG', JSON.stringify({ r1: { text: r1.text, a: r1.actions }, r2: { text: r2.text, a: r2.actions }, ...stato }, null, 1).slice(0, 20000));
  expect(ok).toBe(true);
});
