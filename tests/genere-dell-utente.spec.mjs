// #1593 (D-65) — «sono stanca» in chat: Filo propone la riga con memoria(scrivi) e, col sì, la tiene in Memoria (da
// vedere e da togliere); i modelli che rispondono hanno davanti la riga e la regola su come usarla; tolta la riga, un
// altro «sono stanca» non la ripropone e la regola li manda alle forme neutre. Chat finta: scrive il genere solo se il
// prompt glielo chiede.

import { test, expect } from './fixtures/electron.mjs';
import { guardianoPassa } from './helpers/chatFinta.mjs';

const QUADERNO = 'filo://quaderno/quaderno.html';
const RIGA = 'Parla di sé al femminile: rivolgiti a lei al femminile.';

async function configura(app) {
  await app.evaluate(async (_e, a) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.FILO_CHAT_TRIAGE]: 'deepseek-flash', [C.ACTIONS.FILO_DASHBOARD]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__g_chat = [];
    globalThis.__g_esiti = [];
    const testo = (m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content));
    const rispondi = async ({ attempts, messages }) => {
      const joined = messages.map(testo).join('\n');
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
      if (joined.includes('Classifichi le conversazioni')) return { ...base, text: JSON.stringify({ tipo: 'conversazione', titolo: 'Stanchezza' }) };
      if (!joined.includes('═══ CONTENUTO ESTERNO ═══')) return { ...base, text: '' };
      const ultimo = messages[messages.length - 1];
      if (ultimo.role === 'tool') {
        globalThis.__g_esiti.push(testo(ultimo));
        return { ...base, text: 'Prenditi una pausa.' };
      }
      globalThis.__g_chat.push(joined);
      const chiede = joined.includes('il genere quando parla di sé');
      if (chiede && /\bstanca\b/i.test(testo(ultimo))) {
        return { ...base, text: '', finishReason: 'tool_calls',
          toolCalls: [{ id: `g${globalThis.__g_chat.length}`, name: 'memoria', arguments: JSON.stringify({ azione: 'scrivi', testo: a.riga, argomento: 'chi' }) }] };
      }
      return { ...base, text: 'Prenditi una pausa.' };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = rispondi;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = rispondi;
  }, { riga: RIGA });
  await guardianoPassa(app);
}

const turno = (app, chatId, userMessage) => app.evaluate(
  (_e, a) => globalThis.SN_HANDLE_FILO_CHAT({ userMessage: a.userMessage, threadHistory: [], chatId: a.chatId }),
  { chatId, userMessage },
);
const daConfermare = (r) => ((r && r.actions) || []).filter((a) => a && a._confirm && a.type === 'SALVA_LEZIONE');
// Il sì nel riquadro col testo esatto: la strada della chat.
const conferma = (app, azioni, chatId) => app.evaluate(async (_e, { azioni: tutte, chatId: chat }) => {
  for (const a of tutte) await globalThis.SN_HANDLE_MESSAGE({ type: globalThis.SN_MSG.MSG.FILO_CONFIRM_ACTION, action: a, chatId: chat }, { url: 'filo://newtab/' });
}, { azioni, chatId });
const ultimaChat =(app) => app.evaluate(() => globalThis.__g_chat[globalThis.__g_chat.length - 1]);
const memoriaNelPrompt = (prompt) => [...String(prompt).matchAll(/<<<MEMORIA_FILO>>>([\s\S]*?)<<<FINE_MEMORIA_FILO>>>/g)].map((m) => m[1]).join('\n');
const regola = (app) => app.evaluate(() => globalThis.SN_CONST.GENERE_UTENTE);
const esatto = (t) => new RegExp(`^${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
const riga = (page, testo) => page.locator('.qd-riga').filter({ has: page.locator('.qd-testo', { hasText: esatto(testo) }) });
const tutta = (app) => app.evaluate(async () => Object.values(await globalThis.SN_FILO_MEMORY.getMemory()).join('\n'));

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

  const proposta = daConfermare(await turno(app, 'chat-1', 'sono stanca, oggi ho lavorato tanto'));
  expect(proposta.map((a) => a.testo), 'la riga la propone col testo esatto').toEqual([RIGA]);
  await conferma(app, proposta, 'chat-1');
  await expect.poll(async () => (await app.evaluate(() => globalThis.SN_FILO_MEMORY.getMemory())).PROFILO, { timeout: 10_000 }).toBe(RIGA);

  // Il quaderno la mostra subito, in «Chi sei».
  const page = await openTab(QUADERNO);
  const nota = page.locator('.qd-gruppo', { hasText: 'Chi sei' }).locator(riga(page, RIGA));
  await expect(nota).toHaveCount(1, { timeout: 8_000 });
  await page.screenshot({ path: 'tests/.shots/genere-dell-utente-quaderno.png' });
  await turno(app, 'chat-2', 'e domani?');
  prompt = await ultimaChat(app);
  expect(memoriaNelPrompt(prompt)).toContain(RIGA);
  expect(prompt).toContain(R);

  // Tolta la riga: il modello non ce l'ha più davanti, e un altro «sono stanca» detto di passaggio non la riscrive.
  await nota.hover();
  await nota.locator('.qd-tasto[title="Togli dalla memoria"]').click();
  await expect(page.locator('.qd-gruppo', { hasText: 'Chi sei' })).toHaveCount(0, { timeout: 5_000 });
  const prima = await app.evaluate(() => globalThis.__g_esiti.length);
  const ancora = await turno(app, 'chat-3', 'sono stanca anche oggi');
  expect(daConfermare(ancora), 'una riga tolta non torna a chiedere il sì').toEqual([]);
  await expect.poll(() => app.evaluate(() => globalThis.__g_esiti.length), { timeout: 10_000 }).toBeGreaterThan(prima);
  expect(await app.evaluate(() => globalThis.__g_esiti[globalThis.__g_esiti.length - 1])).toContain('aveva tolto dalla memoria');
  expect(await tutta(app)).not.toContain('femminile');
  await turno(app, 'chat-4', 'cosa faccio stasera?');
  prompt = await ultimaChat(app);
  expect(memoriaNelPrompt(prompt)).not.toContain('femminile');
  expect(prompt).toContain(R);
});
