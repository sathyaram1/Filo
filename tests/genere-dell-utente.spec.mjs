// #1593 (D-65) — «sono stanca» in chat: Filo lo impara come cosa sua in Memoria (da vedere e da togliere), e i modelli
// che rispondono hanno davanti la riga e la regola su come usarla; tolta la riga, la memoria non la porta più e la
// regola li manda alle forme neutre. Modelli finti: il creatore di lezioni impara il genere solo se il prompt glielo chiede.

import { test, expect } from './fixtures/electron.mjs';

const QUADERNO = 'filo://quaderno/quaderno.html';
const LEZIONE = 'L\'utente parla di sé al femminile: rivolgiti a lei al femminile.';
const RIGA = 'Parla di sé al femminile: rivolgiti a lei al femminile';

async function configura(app) {
  await app.evaluate(async (_e, a) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: {
        [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.FILO_CHAT_TRIAGE]: 'deepseek-flash', [C.ACTIONS.FILO_DASHBOARD]: 'deepseek-flash',
        [C.ACTIONS.FILO_LESSON]: 'deepseek-flash', [C.ACTIONS.FILO_COMPACT]: 'deepseek-flash',
      },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__g_chat = [];
    globalThis.__g_lezioni = [];
    const rispondi = async ({ attempts, messages }) => {
      const joined = messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n');
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
      if (joined.includes('analizzare l\'ultima interazione')) {
        globalThis.__g_lezioni.push(joined);
        const chiede = joined.includes('genere con cui l\'utente parla di sé');
        const tolta = /RIGHE CHE L'UTENTE HA TOLTO[\s\S]*femminile/.test(joined);
        // Solo l'ultimo scambio: lo stato di Filo riporta anche i messaggi di prima.
        const detto = /INTERAZIONE:\nUTENTE: [^\n]*\bstanca\b/i.test(joined);
        return { ...base, text: chiede && !tolta && detto ? `LEZIONE: ${a.lezione}` : 'NULLA DA IMPARARE' };
      }
      if (joined.includes('integrare le nuove lezioni')) return { ...base, text: `PROFILO:\n${a.riga} (fonti: L1)` };
      if (joined.includes('Classifichi le conversazioni')) return { ...base, text: JSON.stringify({ tipo: 'conversazione', titolo: 'Stanchezza' }) };
      globalThis.__g_chat.push(joined);
      return { ...base, text: 'Prenditi una pausa.' };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = rispondi;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = rispondi;
  }, { lezione: LEZIONE, riga: RIGA });
}

const turno = (app, chatId, userMessage) => app.evaluate(
  (_e, a) => globalThis.SN_HANDLE_FILO_CHAT({ userMessage: a.userMessage, threadHistory: [], chatId: a.chatId }),
  { chatId, userMessage },
);
const ultimaChat = (app) => app.evaluate(() => globalThis.__g_chat[globalThis.__g_chat.length - 1]);
const memoriaNelPrompt = (prompt) => [...String(prompt).matchAll(/<<<MEMORIA_FILO>>>([\s\S]*?)<<<FINE_MEMORIA_FILO>>>/g)].map((m) => m[1]).join('\n');
const regola = (app) => app.evaluate(() => globalThis.SN_CONST.GENERE_UTENTE);
const esatto = (t) => new RegExp(`^${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
const riga = (page, testo) => page.locator('.qd-riga').filter({ has: page.locator('.qd-testo', { hasText: esatto(testo) }) });

test('«sono stanca»: la memoria lo impara e lo mostra, la risposta dopo lo ha davanti; tolto, non torna e restano le forme neutre', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await configura(app);
  const R = await regola(app);

  // Prima di sapere niente: la regola c'è, la memoria non parla di genere.
  await turno(app, 'chat-1', 'ciao, mi aiuti a organizzare la giornata?');
  let prompt = await ultimaChat(app);
  expect(prompt).toContain(R);
  expect(memoriaNelPrompt(prompt)).not.toContain('femminile');

  await turno(app, 'chat-1', 'sono stanca, oggi ho lavorato tanto');
  await expect.poll(async () => (await app.evaluate(() => globalThis.SN_FILO_MEMORY.getLessonsBuffer())).map((l) => l.text), { timeout: 10_000 }).toEqual([LEZIONE]);

  // Il quaderno la mostra subito, fra le cose imparate da poco; riordinata, sta in «Chi sei».
  const page = await openTab(QUADERNO);
  await expect(page.locator('.qd-gruppo', { hasText: 'Imparato da poco' }).locator(riga(page, LEZIONE))).toHaveCount(1, { timeout: 8_000 });
  await turno(app, 'chat-1', 'cosa mi consigli per stasera?');
  expect(memoriaNelPrompt(await ultimaChat(app))).toContain(LEZIONE);

  await page.evaluate(() => chrome.runtime.sendMessage({ type: 'filo_compact_memory' }));
  const nota = page.locator('.qd-gruppo', { hasText: 'Chi sei' }).locator(riga(page, RIGA));
  await expect(nota).toHaveCount(1, { timeout: 8_000 });
  await page.screenshot({ path: 'tests/.shots/genere-dell-utente-quaderno.png' });
  console.log('DEBUG2', JSON.stringify(await app.evaluate(async () => ({ buf: await globalThis.SN_FILO_MEMORY.getLessonsBuffer(), mem: await globalThis.SN_FILO_MEMORY.getMemory() }))));
  await turno(app, 'chat-2', 'e domani?');
  prompt = await ultimaChat(app);
  expect(memoriaNelPrompt(prompt)).toContain(RIGA);
  expect(prompt).toContain(R);

  // Tolta la riga: il modello non ce l'ha più davanti, e un altro «sono stanca» detto di passaggio non la riscrive.
  await nota.hover();
  await nota.locator('.qd-tasto[title="Togli dalla memoria"]').click();
  await expect(page.locator('.qd-gruppo', { hasText: 'Chi sei' })).toHaveCount(0, { timeout: 5_000 });
  const prima = await app.evaluate(() => globalThis.__g_lezioni.length);
  await turno(app, 'chat-3', 'sono stanca anche oggi');
  await expect.poll(() => app.evaluate(() => globalThis.__g_lezioni.length), { timeout: 10_000 }).toBeGreaterThan(prima);
  const ultimaLezione = await app.evaluate(() => globalThis.__g_lezioni[globalThis.__g_lezioni.length - 1]);
  expect(ultimaLezione).toMatch(/RIGHE CHE L'UTENTE HA TOLTO[\s\S]*femminile/);
  await turno(app, 'chat-4', 'cosa faccio stasera?');
  console.log('DEBUG', JSON.stringify(await app.evaluate(async () => ({
    buf: await globalThis.SN_FILO_MEMORY.getLessonsBuffer(),
    tolte: await globalThis.SN_FILO_MEMORY.righeTolte(),
    out: globalThis.__g_out,
    lez: globalThis.__g_lezioni.map((p) => (p.match(/UTENTE: [^\n]*/) || [''])[0] + ' | tolte:' + /RIGHE CHE L'UTENTE HA TOLTO/.test(p)),
  }))));
  prompt = await ultimaChat(app);
  expect(memoriaNelPrompt(prompt)).not.toContain('femminile');
  expect(prompt).toContain(R);
  expect(await app.evaluate(() => globalThis.SN_FILO_MEMORY.getLessonsBuffer())).toEqual([]);
});
