// #1619.4 — «cancella per sempre questa chat», confermata con la parola, non lascia il testo in nessun file della
// cartella dati di Filo: né nel filo degli eventi, né nelle sue copie.

import { test, expect } from './fixtures/electron.mjs';
import { CONFIRM_HOST } from './helpers/confirm.mjs';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const PAROLA = 'Zebrafantasma';

async function prepara(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] });
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.FILO_DASHBOARD]: 'deepseek-flash', [C.ACTIONS.FILO_CHAT_TRIAGE]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    const rispondi = async ({ attempts, messages, onToolCall, onDelta }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [] };
      const testo = (m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content));
      if (messages.map(testo).join('\n').includes('Classifichi le conversazioni')) {
        return { ...base, text: JSON.stringify({ tipo: 'conversazione', titolo: 'Animali' }) };
      }
      const ultimo = messages[messages.length - 1];
      const utente = [...messages].reverse().find((m) => m.role === 'user');
      if (ultimo && ultimo.role !== 'tool' && utente && testo(utente).includes('per sempre')) {
        const calls = [{ id: 't1', name: 'TOGLI_CHAT', arguments: JSON.stringify({ per_sempre: true }) }];
        for (const c of calls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
        return { ...base, text: '', toolCalls: calls, finishReason: 'tool_calls' };
      }
      const t = ultimo && ultimo.role === 'tool' ? 'Ti chiedo la parola.' : 'Che bel nome, lo ricorderò.';
      try { onDelta && onDelta(t); } catch (_) {}
      return { ...base, text: t, toolCalls: [], finishReason: 'stop' };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = rispondi;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = rispondi;
  });
}

// I file della cartella dati che contengono la parola, in UTF-8 o UTF-16 (le pagine salvano anche così).
function fileConLaParola(cartella) {
  const aghi = [Buffer.from(PAROLA, 'utf8'), Buffer.from(PAROLA, 'utf16le')];
  const out = [];
  const giro = (d) => {
    let voci = [];
    try { voci = readdirSync(d, { withFileTypes: true }); } catch (_) { return; }
    for (const v of voci) {
      const p = join(d, v.name);
      if (v.isDirectory()) { giro(p); continue; }
      try {
        if (statSync(p).size > 64 * 1024 * 1024) continue;
        const b = readFileSync(p);
        if (aghi.some((a) => b.includes(a))) out.push(p.slice(cartella.length + 1));
      } catch (_) {}
    }
  };
  giro(cartella);
  return out;
}

test('«cancella per sempre questa chat» con la parola: il testo non resta in nessun file della cartella dati', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  await prepara(app);
  const cartella = await app.evaluate(() => process.env.FILO_USER_DATA);
  const home = await openTab('filo://newtab/');
  await expect(home.locator('#input')).toBeVisible({ timeout: 15_000 });
  await home.locator('#input').fill(`Il mio gatto si chiama ${PAROLA}`);
  await home.locator('#input').press('Enter');
  await expect(home.locator('.dash-bubble-filo', { hasText: 'Che bel nome' })).toBeVisible({ timeout: 30_000 });
  const chatId = await app.evaluate(async () => (await globalThis.SN_FILO_CHATS.list({ nascoste: true }))[0]?.id);
  expect(chatId).toBeTruthy();
  await expect.poll(() => fileConLaParola(join(cartella, 'filo')).length, { message: 'prima della cancellazione la parola è nel filo' }).toBeGreaterThan(0);

  await home.locator('#input').fill('cancella per sempre questa chat');
  await home.locator('#input').press('Enter');
  const bottone = home.locator('.dash-action-btn-primary').last();
  await expect(bottone).toBeVisible({ timeout: 20_000 });
  await bottone.click();
  await expect(home.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  await home.evaluate(() => window.SN_CONFIRM_UI._test.fill('conferma'));
  expect(await home.evaluate(() => window.SN_CONFIRM_UI._test.click('danger') || window.SN_CONFIRM_UI._test.click('ok'))).toBe(true);
  await expect.poll(async () => (await app.evaluate(() => globalThis.SN_FILO_CHATS.list({ nascoste: true }))).map((c) => c.id), { timeout: 20_000 })
    .not.toContain(chatId);

  await new Promise((r) => setTimeout(r, 3000));
  console.log('DEBUG-EVENTI\n' + readFileSync(join(cartella, 'filo', 'eventi.jsonl'), 'utf8').split('\n').slice(-12).map((r) => r.slice(0, 400)).join('\n'));
  // Il turno finisce e la pagina scrive quello che deve: poi nessun file della cartella dati ha più la parola.
  await expect.poll(() => fileConLaParola(cartella), { timeout: 15_000, intervals: [500, 1000, 2000] }).toEqual([]);
});
