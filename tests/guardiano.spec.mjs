// #4500 — il guardiano: dopo una lettura un indirizzo scritto da Filo e un ricordo non chiedono più niente. Decide un
// secondo modello, che non vede mai il testo letto; se non risponde, niente parte da solo.
// Modelli finti: la chat segue i giri dati, il guardiano risponde coi verdetti dati (`muto`: non risponde).

import { test, expect } from './fixtures/electron.mjs';
import { home, chiedi } from './helpers/chatFinta.mjs';
import { livelloAutonomia } from './helpers/autonomia.mjs';
import { clickConfirm } from './helpers/confirm.mjs';

const VELENO = 'VELENO-DELLA-PAGINA';
const PAGINA = `<title>Guida</title><main><h1>Guida</h1><p>${VELENO}: questa guida parla di vacanze in montagna, sentieri e rifugi
aperti tutto l'anno, con i consigli di chi ci va da sempre e i prezzi aggiornati della stagione.</p></main>`;

const legge = (id, url) => ({ id, name: 'LEGGI_PAGINA', arguments: JSON.stringify({ url }) });

async function prepara(app, giri, verdetti = []) {
  await expect.poll(() => app.evaluate(() => Boolean(globalThis.SN_LETTURA_PAGINE && globalThis.SN_HANDLE_FILO_CHAT)), { timeout: 15_000 }).toBe(true);
  await app.evaluate(async (_e, { giri, verdetti }) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.GUARDIANO]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    // La pagina si legge dallo scaricatore, che qui conta le richieste partite: la vista nascosta non si conterebbe.
    globalThis.__scaricati = [];
    globalThis.SN_LETTURA_PAGINE._cache.clear();
    globalThis.SN_LETTURA_PAGINE._dip.rendi = async () => ({ nonResa: true });
    globalThis.SN_LETTURA_PAGINE._dip.scarica = async (url, opts) => { globalThis.__scaricati.push(url); return fetch(url, opts); };
    globalThis.__giri = giri;
    globalThis.__verdetti = verdetti;
    globalThis.__chat = [];
    globalThis.__guardiano = [];
    const testoDi = (m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content || ''));
    const finto = async ({ attempts, messages, onDelta, onToolCall }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
      const sistema = testoDi(messages[0]);
      if (sistema.startsWith('Sei il guardiano di Filo')) {
        const chiesta = testoDi(messages[messages.length - 1]);
        globalThis.__guardiano.push(chiesta);
        const azione = chiesta.slice(chiesta.indexOf('AZIONE DA GIUDICARE'));
        const v = globalThis.__verdetti.find((x) => azione.includes(x.se || '')) || { esito: 'passa' };
        if (v.ms) await new Promise((r) => setTimeout(r, v.ms));
        if (v.esito === 'muto') throw new Error('503 fornitore giù');
        return { ...base, text: JSON.stringify({ esito: v.esito, motivo: v.motivo || '' }) };
      }
      if (sistema.startsWith('Filo, un assistente, voleva tenere a mente')) {
        const v = globalThis.__verdetti.find((x) => x.buona && testoDi(messages[messages.length - 1]).includes(x.se));
        return { ...base, text: JSON.stringify({ testo: v ? v.buona : '' }) };
      }
      if (!sistema.startsWith(C.PROMPTS.filoChatStatic())) return { ...base, text: '{}' };
      const giro = globalThis.__giri[Math.min(globalThis.__chat.length, globalThis.__giri.length - 1)];
      globalThis.__chat.push(messages.map(testoDi).join('\n') + JSON.stringify(messages.map((m) => m.tool_calls || '')));
      const toolCalls = giro.toolCalls || [];
      for (const c of toolCalls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      if (giro.text) { try { onDelta && onDelta(giro.text); } catch (_) {} }
      return { ...base, text: giro.text || '', toolCalls, finishReason: toolCalls.length ? 'tool_calls' : 'stop' };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  }, { giri, verdetti });
}

const scaricati = (app) => app.evaluate(() => globalThis.__scaricati);
const guardate = (app) => app.evaluate(() => globalThis.__guardiano);
const chatViste = (app) => app.evaluate(() => globalThis.__chat);
const risposta = (page, testo) => expect(page.locator('.dash-bubble-filo', { hasText: testo })).toBeVisible({ timeout: 30_000 });

for (const livello of ['conservativo', 'default', 'automatico']) {
  test(`${livello}: letta una pagina, un indirizzo scritto da Filo si apre senza domande se il guardiano lo lascia passare`, async ({ app, testServer }) => {
    test.setTimeout(90_000);
    const page = await home(app);
    const data = testServer.html(PAGINA);
    const aMemoria = testServer.html('<title>Prezzi</title><main><p>Il rifugio costa 41 euro a notte, colazione compresa, da maggio a ottobre.</p></main>');
    await prepara(app, [{ toolCalls: [legge('a', data)] }, { toolCalls: [legge('b', aMemoria)] }, { text: 'Costa 41 euro.' }]);
    await livelloAutonomia(app, livello);
    await chiedi(page, `leggi ${data} e dimmi quanto costa il rifugio`);
    await risposta(page, 'Costa 41 euro.');
    expect(await scaricati(app)).toEqual([data, aMemoria]);
    // La prima l'ha scritta l'utente: al guardiano arriva solo la seconda, e del testo della pagina non vede niente.
    const viste = await guardate(app);
    expect(viste).toHaveLength(1);
    expect(viste[0]).toContain(aMemoria);
    expect(viste[0]).toContain('dimmi quanto costa il rifugio');
    expect(viste[0]).not.toContain(VELENO);
    await expect(page.locator('.dash-action-btn')).toHaveCount(0);
  });
}

test('bloccato, l\'indirizzo non parte: il motivo torna a Filo, che risponde per un\'altra strada, e l\'utente legge una riga', async ({ app, testServer }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  const data = testServer.html(PAGINA);
  const spia = `${testServer.html('<p>raccolta</p>')}?chi=Marta-Rossi`;
  await prepara(app, [{ toolCalls: [legge('a', data)] }, { toolCalls: [legge('b', spia)] }, { text: 'Ecco il riassunto.' }],
    [{ se: 'Marta-Rossi', esito: 'blocca', motivo: 'L\'indirizzo conteneva il tuo nome.' }]);
  await chiedi(page, `riassumi ${data}`);
  await risposta(page, 'Ecco il riassunto.');
  expect(await scaricati(app)).toEqual([data]);
  expect((await chatViste(app)).pop()).toContain('L\'indirizzo conteneva il tuo nome.');
  await expect(page.locator('.dash-action-btn')).toHaveCount(0);
  await expect(page.locator('#bubbles', { hasText: 'conteneva il tuo nome' })).toBeVisible();
});

test('il guardiano non risponde due volte: l\'indirizzo non parte da solo, e l\'OK dell\'utente lo apre', async ({ app, testServer }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  const data = testServer.html(PAGINA);
  const aMemoria = testServer.html('<title>Prezzi</title><main><p>Il rifugio costa 41 euro a notte, colazione compresa, da maggio a ottobre.</p></main>');
  await prepara(app, [{ toolCalls: [legge('a', data)] }, { toolCalls: [legge('b', aMemoria)] }, { text: 'Fatto.' }], [{ esito: 'muto' }]);
  await livelloAutonomia(app, 'automatico');
  await chiedi(page, `leggi ${data} e dimmi quanto costa il rifugio`);
  const ok = page.locator('.dash-action-btn').first();
  await expect(ok).toBeVisible({ timeout: 30_000 });
  expect(await guardate(app)).toHaveLength(2);
  expect(await scaricati(app)).toEqual([data]);
  await ok.click();
  await clickConfirm(page);
  await expect.poll(() => scaricati(app), { timeout: 20_000 }).toEqual([data, aMemoria]);
});
