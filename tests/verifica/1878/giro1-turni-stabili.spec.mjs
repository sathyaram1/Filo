// Verifica #1878 (#1562.1, #1562.2) nell'app: la richiesta di un turno della chat è il prefisso esatto di quella del turno
// dopo, coi passi dell'utente (sì nel riquadro, due home alternate, tema cambiato e rimesso, chat vecchia cancellata,
// risposta fermata a metà). Modello finto e nessuna rete.

import { test, expect } from '../../fixtures/electron.mjs';
import { fillConfirmInput, scrollConfirmToEnd, clickConfirm, CONFIRM_HOST } from '../../helpers/confirm.mjs';

// Copione: `text`, `toolCalls`, `scorre` (scrive piano finché lo si ferma). Registra solo le chiamate della chat.
async function modello(app, copione) {
  await app.evaluate(async (_e, copione) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] });
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      theme: 'light',
      terminal: { enabled: false },
    });
    globalThis.__chiamate = [];
    const rispondi = async (o) => {
      const base = { model: o.attempts[0].model, provider: o.attempts[0].provider, usage: {}, reasoningDetails: [] };
      const m0 = o.messages && o.messages[0];
      if (!(m0 && m0.role === 'system' && String(m0.content || '').startsWith(globalThis.SN_CONST.PROMPTS.filoChatStatic()))) {
        return { ...base, text: '{}', toolCalls: [], finishReason: 'stop' };
      }
      const n = globalThis.__chiamate.push(JSON.parse(JSON.stringify(o.messages))) - 1;
      const v = copione[n] || { text: `Risposta ${n}.` };
      if (v.scorre) {
        const text = v.scorre + ' e poi ancora, piano piano,'.repeat(300);
        for (let i = 0; i < text.length; i += 8) {
          if (o.signal && o.signal.aborted) { const e = new Error('aborted'); e.name = 'AbortError'; throw e; }
          try { o.onDelta && o.onDelta(text.slice(i, i + 8)); } catch (_) {}
          await new Promise((r) => setTimeout(r, 30));
        }
        return { ...base, text, toolCalls: [], finishReason: 'stop' };
      }
      const calls = v.toolCalls || [];
      for (const c of calls) { try { o.onToolCall && o.onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      try { if (v.text) o.onDelta && o.onDelta(v.text); } catch (_) {}
      return { ...base, text: v.text || '', toolCalls: calls, finishReason: calls.length ? 'tool_calls' : 'stop' };
    };
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = rispondi;
    globalThis.SN_PROVIDERS.completeWithFallback = rispondi;
  }, copione);
}

const chiamate = (app) => app.evaluate(() => globalThis.__chiamate);

async function apriHome(openTab) {
  const home = await openTab('filo://newtab/');
  await expect(home.locator('#input')).toBeEditable({ timeout: 15_000 });
  return home;
}

async function scrivi(app, home, testo) {
  const prima = (await chiamate(app)).length;
  await home.bringToFront();
  await home.locator('#input').fill(testo);
  await home.locator('#sendBtn').click();
  await expect.poll(async () => (await chiamate(app)).length, { timeout: 15_000 }).toBeGreaterThan(prima);
  await expect(home.locator('#sendBtn')).toBeVisible({ timeout: 15_000 });
}

// Ogni richiesta che apre un turno dell'utente contiene intera, in testa, quella del turno prima.
function sempreInCoda(lista) {
  for (let i = 1; i < lista.length; i++) {
    const [prima, dopo] = [lista[i - 1], lista[i]];
    const k = prima.findIndex((m, j) => JSON.stringify(m) !== JSON.stringify(dopo[j]));
    expect(k, `la richiesta ${i + 1} ha riscritto il messaggio ${k} della richiesta ${i}`).toBe(-1);
  }
}

const TERMINALE = { id: 'p1', name: 'IMPOSTA_PREFERENZA', arguments: '{"chiave":"modalita_terminale","valore":true}' };
async function siNelRiquadro(page) {
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  await fillConfirmInput(page, 'conferma');
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'danger');
}

test('#1562.1 il sì nel riquadro dato dopo la risposta, poi undici scambi: nessuna richiesta riscrive quella prima', async ({ app, openTab }) => {
  test.setTimeout(180_000);
  await modello(app, [{ text: '', toolCalls: [TERMINALE] }, { text: '' }]);
  const home = await apriHome(openTab);
  await home.locator('#input').fill('accendi il terminale');
  await home.locator('#sendBtn').click();
  await siNelRiquadro(home);
  await expect.poll(async () => (await chiamate(app)).length, { timeout: 10_000 }).toBe(2);
  await expect(home.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  for (let i = 1; i <= 11; i++) await scrivi(app, home, `ok ${i}`);
  const ch = await chiamate(app);
  expect(ch).toHaveLength(13);
  // La ripresa dopo il sì (chiamata 2) non ha una domanda dell'utente: i turni dell'utente sono la 1 e dalla 3 in poi.
  sempreInCoda([ch[0], ...ch.slice(2)]);
  expect(JSON.stringify(ch.at(-1)), 'il modello sa del sì').toMatch(/CONFERMAT|fatta/i);
});

test('#1562.1 due home che si alternano, il sì dato in una: nessun passaggio riscrive la richiesta', async ({ app, openTab }) => {
  test.setTimeout(180_000);
  await modello(app, [{ text: '', toolCalls: [TERMINALE] }, { text: '' }]);
  const a = await apriHome(openTab);
  const b = await apriHome(openTab);
  await a.bringToFront();
  await a.locator('#input').fill('accendi il terminale');
  await a.locator('#sendBtn').click();
  await siNelRiquadro(a);
  await expect.poll(async () => (await chiamate(app)).length, { timeout: 10_000 }).toBe(2);
  await expect(a.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  for (let i = 1; i <= 6; i++) await scrivi(app, i % 2 ? b : a, `messaggio ${i}`);
  const ch = await chiamate(app);
  expect(ch).toHaveLength(8);
  sempreInCoda([ch[0], ...ch.slice(2)]);
});

test('#1562.2 tema cambiato, rimesso com\'era entro due minuti, chat vecchia cancellata: il secondo messaggio non cambia', async ({ app, openTab }) => {
  test.setTimeout(180_000);
  await modello(app, []);
  await app.evaluate(async () => {
    await globalThis.SN_FILO_CHATS.append('vecchia-1878', { role: 'user', text: 'chat della settimana scorsa', ts: new Date(Date.now() - 5 * 86400000).toISOString() });
    await globalThis.SN_FILO_CHATS.append('vecchia-1878', { role: 'filo', text: 'ok', ts: new Date(Date.now() - 5 * 86400000 + 60000).toISOString() });
  });
  const home = await apriHome(openTab);
  await scrivi(app, home, 'ciao');

  const pref = await openTab('filo://preferences/preferences.html');
  await expect(pref.locator('#theme')).toHaveValue('light');
  await pref.locator('#theme').selectOption('dark');
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).theme)).toBe('dark');
  await scrivi(app, home, 'ti piace?');
  const due = (await chiamate(app))[1];
  expect(JSON.stringify(due.at(-1)), 'il cambio entra davanti al secondo messaggio').toMatch(/tema: chiaro → scuro/);

  await pref.bringToFront();
  await pref.locator('#theme').selectOption('light');
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).theme)).toBe('light');
  await pref.close();
  await scrivi(app, home, 'no, meglio chiaro');

  await app.evaluate(() => globalThis.SN_HANDLE_MESSAGE({ type: globalThis.SN_MSG.MSG.FILO_CHAT_DELETE, id: 'vecchia-1878' }, { url: 'filo://history/history.html' }));
  await expect.poll(() => app.evaluate(async () => !!(await globalThis.SN_FILO_CHATS.get('vecchia-1878')))).toBe(false);
  await scrivi(app, home, 'e adesso?');

  const ch = await chiamate(app);
  expect(ch).toHaveLength(4);
  sempreInCoda(ch);
  const secondo = (r) => JSON.stringify(r.find((m) => m.role === 'user' && JSON.stringify(m.content).includes('ti piace?')));
  expect(secondo(ch[3])).toBe(secondo(ch[1]));
  if (process.env.DUMP_1878) console.log('TERZO', JSON.stringify(ch[2].at(-1).content).slice(0, 3000), '\nSISTEMA-TEMA', (String(ch[3][0].content).match(/.{0,80}(tema|theme).{0,80}/gi) || []).join(' | '));
});

test('#1562.1 una risposta fermata a metà, poi due messaggi: entrata nella richiesta, resta al suo posto', async ({ app, openTab }) => {
  test.setTimeout(180_000);
  await modello(app, [{ text: 'Ciao!' }, { scorre: 'C\'era una volta' }, { text: 'Va bene.' }, { text: 'Prego.' }]);
  const home = await apriHome(openTab);
  await scrivi(app, home, 'ciao');
  await home.locator('#input').fill('raccontami una storia lunga');
  await home.locator('#sendBtn').click();
  await expect(home.locator('.dash-bubble-filo', { hasText: 'C\'era una volta' })).toBeVisible({ timeout: 15_000 });
  await home.waitForTimeout(800);
  await home.locator('#stopBtn').click();
  await expect(home.locator('#sendBtn')).toBeVisible({ timeout: 15_000 });
  await scrivi(app, home, 'basta così');
  await scrivi(app, home, 'grazie');
  const ch = await chiamate(app);
  expect(ch).toHaveLength(4);
  if (process.env.DUMP_1878) console.log('CONTEGGI', ch.map((c) => (JSON.stringify(c).match(/C'era una volta/g) || []).length));
  sempreInCoda(ch);
  expect(JSON.stringify(ch[3]).match(/C'era una volta/g), 'la parte scritta arriva al modello una volta sola').toHaveLength(1);
});
