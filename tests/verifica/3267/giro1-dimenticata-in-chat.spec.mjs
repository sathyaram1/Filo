// #3267 — la strada dell'utente per intero: la riga la scrive e la rilegge Filo in chat, poi si dimentica per sempre a
// parole. Dal messaggio dopo non torna al modello, il resto della memoria e la chat restano, e ridetta torna viva.

import { test, expect } from '../../fixtures/electron.mjs';
import { clickConfirm, fillConfirmInput, scrollConfirmToEnd, CONFIRM_HOST } from '../../helpers/confirm.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';

const RIGA = 'Ama il "jazz" (anni \'50) e l\'opera';
const ALTRA = 'Beve solo tè verde';

async function newtabPage(app) {
  let win = null;
  await expect.poll(() => Boolean(win = app.windows().find((w) => w.url().startsWith('filo://newtab'))), { timeout: 20_000 }).toBe(true);
  await win.waitForLoadState('domcontentloaded');
  return win;
}

async function configura(app, giri) {
  await app.evaluate(async (_e, g) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    let n = 0;
    globalThis.__visti = [];
    const rispondi = async ({ attempts, messages, onDelta, onToolCall }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [] };
      const sys = (messages.find((m) => m.role === 'system') || {}).content || '';
      if (!String(sys).includes('═══ CONTENUTO ESTERNO ═══')) return { ...base, text: 'Ok', toolCalls: [], finishReason: 'stop' };
      globalThis.__visti.push(messages);
      const giro = g[Math.min(n, g.length - 1)];
      n += 1;
      const calls = giro.toolCalls || [];
      for (const c of calls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      if (giro.text) { try { onDelta && onDelta(giro.text); } catch (_) {} }
      return { ...base, text: giro.text || '', toolCalls: calls, finishReason: calls.length ? 'tool_calls' : 'stop' };
    };
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = rispondi;
    globalThis.SN_PROVIDERS.completeWithFallback = rispondi;
  }, giri);
  await livelloAutonomia(app, 'conservativo');
}

const chiama = (id, name, a = {}) => ({ toolCalls: [{ id, name, arguments: JSON.stringify(a) }] });

// Manda un messaggio, aspetta la risposta, e ritorna il testo di tutto quello che il modello ha ricevuto.
async function manda(app, page, testo, risposta) {
  await app.evaluate(() => { globalThis.__visti = []; });
  await page.locator('#input').fill(testo);
  await page.locator('#sendBtn').click();
  await expect(page.locator('.dash-bubble-filo', { hasText: risposta }).last()).toBeVisible({ timeout: 30_000 });
  return visti(app);
}
const visti = (app) => app.evaluate(() => {
  const out = [];
  const giro = (v) => {
    if (typeof v === 'string') { out.push(v); try { const j = JSON.parse(v); if (j && typeof j === 'object') giro(j); } catch (_) {} } else if (v && typeof v === 'object') Object.values(v).forEach(giro);
  };
  giro(globalThis.__visti);
  return out.join('\n').replace(/\\"/g, '"');
});

test('la riga scritta e riletta in chat, dimenticata per sempre a parole, non torna al modello; il resto sì, e ridetta torna viva', async ({ app, shell }) => {
  test.setTimeout(150_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 20_000 });
  const page = await newtabPage(app);
  await configura(app, [
    chiama('l1', 'LEGGI_MEMORIA', { argomento: 'Musica' }), { text: 'Risposta uno.' },
    chiama('l2', 'LEGGI_MEMORIA'), { text: 'Risposta due.' },
    chiama('d1', 'DIMENTICA', { testo: RIGA, per_sempre: true }), { text: 'Risposta tre.' },
    { text: 'Risposta quattro.' },
    { text: 'Risposta cinque.' },
  ]);
  await app.evaluate(async (_e, { riga, altra }) => {
    const M = globalThis.SN_MEMORIE;
    const base = { PROFILO: 'Si chiama Marta', PREFERENZE: 'Risposte brevi' };
    const { modulo } = M.moduloDi('Musica', base);
    await globalThis.SN_FILO_MEMORY.setMemory({ ...base, [modulo]: `${riga}\n${altra}` });
  }, { riga: RIGA, altra: ALTRA });

  expect(await manda(app, page, 'che musica mi piace?', 'Risposta uno.')).toContain(RIGA);
  expect(await manda(app, page, 'e cos\'altro sai di me?', 'Risposta due.')).toContain(RIGA);

  await page.locator('#input').fill('dimentica per sempre la musica che amo');
  await page.locator('#sendBtn').click();
  await page.locator('.dash-action-btn', { hasText: 'cancellare per sempre' }).click({ timeout: 20_000 });
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  await fillConfirmInput(page, 'conferma');
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'danger');
  const memoria = () => app.evaluate(async () => JSON.stringify(Object.values(await globalThis.SN_FILO_MEMORY.getMemory())));
  await expect.poll(memoria, { timeout: 15_000 }).not.toContain('jazz');
  expect(await memoria(), 'le altre righe restano salvate').toMatch(/Beve solo tè verde/);
  expect(await memoria()).toMatch(/Si chiama Marta/);

  const t0 = Date.now();
  const dopo = await manda(app, page, 'consigliami qualcosa', 'Risposta quattro.');
  console.log(`[3267] risposta dopo la cancellazione in ${Date.now() - t0} ms`);
  expect(dopo, 'la riga cancellata non torna al modello').not.toContain('jazz');
  expect(dopo, 'il resto della rilettura resta').toContain(ALTRA);
  expect(dopo).toContain('Cancellato per sempre dalla memoria: una riga');

  // I messaggi dell'utente e di Filo restano nella chat salvata.
  const chat = await app.evaluate(async () => (await globalThis.SN_FILO_CHATS.list()).flatMap((c) => c.messages.map((m) => m.text)));
  for (const t of ['che musica mi piace?', 'dimentica per sempre la musica che amo', 'Risposta uno.', 'Risposta quattro.']) expect(chat).toContain(t);

  // Ridetta, è memoria viva: il modello la rivede.
  await app.evaluate(async (_e, riga) => {
    const mem = await globalThis.SN_FILO_MEMORY.getMemory();
    await globalThis.SN_FILO_MEMORY.setMemory({ ...mem, PREFERENZE: `${mem.PREFERENZE}\n${riga}` });
  }, RIGA);
  expect(await manda(app, page, 'ora la sai di nuovo?', 'Risposta cinque.'), 'ricordata di nuovo, il modello la vede').toContain(RIGA);
});
