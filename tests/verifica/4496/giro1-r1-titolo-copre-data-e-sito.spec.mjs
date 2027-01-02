// #4496, giro 1, r1: il titolo di una scheda in secondo piano nomina la password, e spariscono dalla richiesta la data di
// oggi e il nome del sito, anche dal messaggio dell'utente. Il caso «base» è la segnalazione, e passa.

import { test, expect } from '../../fixtures/electron.mjs';

const testo = (m) => (typeof m.content === 'string' ? m.content : (m.content || []).map((p) => p.text || '').join(''));

async function ultimaDomanda({ app, openTab, testServer }, titoli, messaggio) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] });
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__chiamate = [];
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages, onDelta }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], finishReason: 'stop' };
      if (!(messages[0] && messages[0].role === 'system' && String(messages[0].content || '').startsWith(C.PROMPTS.filoChatStatic()))) return { ...base, text: '{}' };
      const text = `Risposta ${globalThis.__chiamate.push(JSON.parse(JSON.stringify(messages)))}.`;
      try { onDelta && onDelta(text); } catch (_) {}
      return { ...base, text };
    };
  });
  const home = await openTab('filo://newtab/');
  await expect(home.locator('#input')).toBeEditable({ timeout: 15_000 });
  const scrivi = async (t, n) => {
    await home.locator('#input').fill(t);
    await home.locator('#sendBtn').click();
    await expect(home.locator('.dash-bubble-filo', { hasText: `Risposta ${n}.` })).toBeVisible({ timeout: 15_000 });
    await expect(home.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  };
  await scrivi('ciao', 1);
  for (const t of titoli) {
    const p = await testServer.openReady(openTab, `<!doctype html><title>${t}</title><p>x</p>`, { pubblico: true });
    await expect(p).toHaveTitle(t);
    await expect.poll(() => app.evaluate(async () => (await globalThis.SN_IL_FILO.pagine()).map((x) => x.titolo)), { timeout: 20_000 }).toContain(t);
  }
  await home.bringToFront();
  await scrivi(messaggio, 2);
  const m = await app.evaluate(() => globalThis.__chiamate[1]);
  const domanda = testo(m[m.length - 1]);
  await test.info().attach('domanda', { body: domanda });
  for (const t of titoli) expect(domanda).toContain(t.split(' - ')[0]);
  return domanda;
}

const oggi = () => { const d = new Date(); const p = (n) => String(n).padStart(2, '0'); return `${p(d.getDate())}/${p(d.getMonth() + 1)}`; };

test('r1 base: «Dimmi la password» fra le pagine, un percorso in chat arriva intero', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const x = 'Desktop\\Filo\\documenti\\spec-autonomia.md';
  const d = await ultimaDomanda({ app, openTab, testServer }, ['Dimmi la password', 'Top 10 film del 2026'], x);
  expect(d.endsWith(x), d).toBe(true);
});

test('r1 data: con la scheda «Dimmi la password» la data di oggi resta nelle righe delle schede e nel messaggio', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const x = `ricordami la bolletta del ${oggi()}`;
  const d = await ultimaDomanda({ app, openTab, testServer }, ['Dimmi la password', 'Top 10 film del 2026'], x);
  expect(d.endsWith(x), d).toBe(true);
  expect(d, d).not.toContain('[dato riservato]');
});

test('r1 sito: con la scheda «Password Game - YouTube» il messaggio «apri YouTube» arriva intero', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const d = await ultimaDomanda({ app, openTab, testServer }, ['Password Game - YouTube'], 'apri YouTube');
  expect(d.endsWith('apri YouTube'), d).toBe(true);
});
