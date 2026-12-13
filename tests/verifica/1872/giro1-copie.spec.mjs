// Verifica #1872 giro 1: una riga di memoria dimenticata (tre strade) e una chat cancellata per sempre a parole non
// restano in Cronologia AI, nella cache delle risposte né, per la chat, in nessun file della cartella dati.

import { test, expect } from '../../fixtures/electron.mjs';
import { clickConfirm, fillConfirmInput, scrollConfirmToEnd, CONFIRM_HOST } from '../../helpers/confirm.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';

async function newtabPage(app) {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const win = app.windows().find((w) => w.url().startsWith('filo://newtab'));
    if (win) { await win.waitForLoadState('domcontentloaded'); return win; }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('newtab non trovata');
}

async function configura(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] });
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.FILO_DASHBOARD]: 'deepseek-flash', [C.ACTIONS.FILO_CHAT_TRIAGE]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
  });
  await livelloAutonomia(app, 'conservativo');
}

// Una risposta per giro della chat; le altre chiamate (titoli, home) rispondono senza consumare giri.
async function fakeProvider(app, giri) {
  await app.evaluate(async (_electron, g) => {
    let n = 0;
    const f = async ({ attempts, messages, onDelta, onToolCall }) => {
      const sys = (messages.find((m) => m.role === 'system') || {}).content || '';
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [] };
      if (!String(sys).includes('═══ CONTENUTO ESTERNO ═══')) return { ...base, text: '{"tipo":"conversazione","titolo":"Varie"}', toolCalls: [], finishReason: 'stop' };
      const giro = g[Math.min(n, g.length - 1)];
      n += 1;
      const calls = giro.toolCalls || [];
      for (const c of calls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      if (giro.text) { try { onDelta && onDelta(giro.text); } catch (_) {} }
      return { ...base, text: giro.text || '', toolCalls: calls, finishReason: calls.length ? 'tool_calls' : 'stop' };
    };
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = f;
    globalThis.SN_PROVIDERS.completeWithFallback = f;
  }, giri);
}

// Copie scritte come le scriveva Filo prima: memoria in chiaro nei campi della richiesta, nelle uscite di chi scrive
// la memoria, e in cache.
async function copieVecchie(app, memoria) {
  return app.evaluate(async (_e, mem) => {
    const C = globalThis.SN_CONST;
    const H = globalThis.SN_HISTORY;
    const elenco = mem.split('\n').map((r) => `- ${r}`).join('\n');
    const compact = await H.append({ action: 'filo_compact', input: {}, output: `CHI È L'UTENTE:\n${elenco}` });
    const lesson = await H.append({ action: 'filo_lesson', input: {}, output: mem.split('\n').map((r) => `LEZIONE: ${r}`).join('\n') });
    const compattazione = await H.append({ action: C.ACTIONS.FILO_COMPATTAZIONE, input: {}, output: JSON.stringify({ memorie: mem.split('\n').map((t) => ({ testo: t })) }) });
    const chat = await H.append({ action: C.ACTIONS.FILO_CHAT, input: { userMessage: 'ciao a tutti' }, output: 'Ciao!' });
    const ids = [compact.id, lesson.id, compattazione.id, chat.id];
    await H.redigi((it) => (it.id === chat.id ? { ...it, input: { ...it.input, profilo: mem, preferenze: mem, lezioni: elenco } } : it));
    const r = await chrome.storage.local.get(C.STORAGE_KEYS.AI_CACHE);
    const map = r[C.STORAGE_KEYS.AI_CACHE] || {};
    const ora = Date.now();
    map.vecchiaLesson = { text: mem.split('\n').map((x) => `LEZIONE: ${x}`).join('\n'), action: 'filo_lesson', ts: ora, lastUsed: ora };
    map.vecchiaCompact = { text: JSON.stringify({ profilo: mem }), action: 'filo_compact', ts: ora, lastUsed: ora };
    map.altra = { text: 'Una spiegazione qualunque.', action: C.ACTIONS.FILO_CHAT, ts: ora, lastUsed: ora };
    await chrome.storage.local.set({ [C.STORAGE_KEYS.AI_CACHE]: map });
    return ids;
  }, memoria);
}

const voci = (app, ids) => app.evaluate(async (_e, ids) => (await globalThis.SN_HISTORY.list()).filter((it) => ids.includes(it.id)), ids);
const cache = (app) => app.evaluate(async () => {
  const C = globalThis.SN_CONST;
  return (await chrome.storage.local.get(C.STORAGE_KEYS.AI_CACHE))[C.STORAGE_KEYS.AI_CACHE] || {};
});

// I file della cartella dati che contengono `ago`, col pezzo intorno.
const fileCon = (app, ago) => app.evaluate((_e, ago) => {
  const rq = process.mainModule.require;
  const fs = rq('fs');
  const path = rq('path');
  const dir = process.env.FILO_USER_DATA || rq('electron').app.getPath('userData');
  const out = [];
  const giro = (d) => {
    for (const n of fs.readdirSync(d)) {
      const p = path.join(d, n);
      let st;
      try { st = fs.statSync(p); } catch (_) { continue; }
      if (st.isDirectory()) giro(p);
      else if (st.size < 50e6) {
        try {
          const s = fs.readFileSync(p, 'utf8');
          const i = s.indexOf(ago);
          if (i >= 0) out.push(`${path.relative(dir, p)} … ${s.slice(Math.max(0, i - 160), i + 60)}`);
        } catch (_) {}
      }
    }
  };
  giro(dir);
  return out;
}, ago);

test('dimenticata per sempre a parole, la riga lascia Cronologia AI e cache; la domanda resta nella chat', async ({ app, shell }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await configura(app);
  await app.evaluate(() => globalThis.SN_FILO_MEMORY.setMemory({ PROFILO: 'Si chiama Marta\nVive a Roma', PREFERENZE: '' }));
  await fakeProvider(app, [
    { text: 'Ciao Marta.' },
    { toolCalls: [{ id: 'd1', name: 'DIMENTICA', arguments: JSON.stringify({ testo: 'Roma', per_sempre: true }) }] },
    { text: 'Fatto.' },
  ]);
  await page.locator('#input').fill('ciao, come va oggi?');
  await page.locator('#sendBtn').click();
  await expect(page.locator('.dash-bubble-filo').first()).toBeVisible({ timeout: 20_000 });
  const ids = await copieVecchie(app, 'Si chiama Marta\nVive a Roma');

  await page.locator('#input').fill('dimentica per sempre dove abito');
  await page.locator('#sendBtn').click();
  await page.locator('.dash-action-btn', { hasText: 'cancellare per sempre' }).click({ timeout: 15_000 });
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  await fillConfirmInput(page, 'conferma');
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'danger');
  await expect.poll(async () => JSON.stringify(await app.evaluate(() => globalThis.SN_FILO_MEMORY.getMemory())), { timeout: 10_000 }).not.toContain('Vive a Roma');

  await expect.poll(async () => JSON.stringify(await voci(app, ids)), { timeout: 10_000 }).not.toContain('Vive a Roma');
  const dopo = await voci(app, ids);
  expect(dopo.length, 'le voci restano, ripulite').toBe(4);
  expect(JSON.stringify(dopo), 'le altre righe restano').toContain('Si chiama Marta');
  expect(JSON.stringify(dopo)).toContain('ciao a tutti');
  const c = await cache(app);
  expect(Object.values(c).filter((e) => String(e.text).includes('Vive a Roma'))).toEqual([]);
  expect(c.altra).toBeTruthy();
});

// La domanda dell'utente non contiene la riga: dopo «dimentica per sempre» la riga non torna al modello nel turno dopo
// della stessa chat, e nessuna voce della Cronologia AI la tiene.
test('r1 dimenticata per sempre a parole, la riga non torna al modello né in Cronologia AI coi turni dopo', async ({ app, shell }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await configura(app);
  await app.evaluate(() => globalThis.SN_FILO_MEMORY.setMemory({ PROFILO: 'Si chiama Marta\nVive a Roma', PREFERENZE: '' }));
  await fakeProvider(app, [
    { toolCalls: [{ id: 'd1', name: 'DIMENTICA', arguments: JSON.stringify({ testo: 'Roma', per_sempre: true }) }] },
    { text: 'Fatto.' },
  ]);
  await page.locator('#input').fill('dimentica per sempre dove abito');
  await page.locator('#sendBtn').click();
  await page.locator('.dash-action-btn', { hasText: 'cancellare per sempre' }).click({ timeout: 15_000 });
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  await fillConfirmInput(page, 'conferma');
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'danger');
  await expect.poll(async () => JSON.stringify(await app.evaluate(() => globalThis.SN_FILO_MEMORY.getMemory())), { timeout: 10_000 }).not.toContain('Vive a Roma');
  await page.waitForTimeout(2000);

  await app.evaluate(() => {
    globalThis.__visti = [];
    const P = globalThis.SN_PROVIDERS;
    const vero = P.streamCompleteWithFallback;
    P.streamCompleteWithFallback = (o) => { globalThis.__visti.push(JSON.stringify(o.messages)); return vero(o); };
  });
  await page.locator('#input').fill('Che tempo fa domani?');
  await page.locator('#sendBtn').click();
  await expect.poll(() => app.evaluate(() => globalThis.__visti.join('\n')), { timeout: 30_000 }).toContain('Che tempo fa domani?');
  await page.waitForTimeout(2000);
  expect(await app.evaluate(() => globalThis.__visti.join('\n')), 'la riga dimenticata non torna al modello').not.toContain('Vive a Roma');
  const conLaRiga = await app.evaluate(async () => (await globalThis.SN_HISTORY.list()).filter((it) => JSON.stringify(it).includes('Vive a Roma')).length);
  expect(conLaRiga, 'nessuna voce della Cronologia AI tiene la riga dimenticata').toBe(0);
});

test('«Cancella per sempre» dal quaderno, riga di 11 caratteri: via da Cronologia AI e cache', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await configura(app);
  await app.evaluate(() => globalThis.SN_FILO_MEMORY.setMemory({ PROFILO: 'Si chiama Marta\nAma i gatti', PREFERENZE: '' }));
  const ids = await copieVecchie(app, 'Si chiama Marta\nAma i gatti');
  // Una frase di chat che contiene la riga dentro un'altra non si tocca: le chat restano.
  const id = await app.evaluate(async () => {
    const M = globalThis.SN_FILO_MEMORY;
    const [r] = await M.findLines('Ama i gatti');
    return M.hideLine(r.via);
  });
  expect(id).toBeTruthy();
  const r = await page.evaluate((id) => chrome.runtime.sendMessage({ type: 'filo_memory_forever', id }), id);
  expect(r.cancellata).toBe(true);
  await expect.poll(async () => JSON.stringify(await voci(app, ids)), { timeout: 10_000 }).not.toContain('Ama i gatti');
  expect(JSON.stringify(await voci(app, ids))).toContain('Si chiama Marta');
  expect(Object.values(await cache(app)).filter((e) => String(e.text).includes('Ama i gatti'))).toEqual([]);
  await page.waitForTimeout(2000);
  expect(await fileCon(app, 'Ama i gatti'), 'la riga non resta in nessun file').toEqual([]);
});

test('«dimentica tutto»: nessuna voce tiene la memoria in chiaro, la cache perde chi la scrive', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await configura(app);
  await app.evaluate(() => globalThis.SN_FILO_MEMORY.setMemory({ PROFILO: 'Si chiama Marta\nVive a Roma', PREFERENZE: 'Beve tè verde' }));
  const ids = await copieVecchie(app, 'Si chiama Marta\nVive a Roma');
  await fakeProvider(app, [{ toolCalls: [{ id: 'c1', name: 'CANCELLA_MEMORIA', arguments: '{}' }] }, { text: 'Fatto.' }]);
  await page.locator('#input').fill('dimentica tutto di me');
  await page.locator('#sendBtn').click();
  const bottone = page.locator('button.dash-action-btn', { hasText: 'Eliminare DEFINITIVAMENTE' });
  await expect(page.locator(CONFIRM_HOST).or(bottone)).toBeVisible({ timeout: 30_000 });
  if (await bottone.isVisible()) await bottone.click();
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  await fillConfirmInput(page, 'conferma');
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'danger');
  await expect.poll(async () => JSON.stringify(await app.evaluate(() => globalThis.SN_FILO_MEMORY.getMemory())), { timeout: 10_000 }).not.toContain('Marta');
  await expect.poll(async () => JSON.stringify(await voci(app, ids)), { timeout: 10_000 }).not.toContain('Marta');
  const dopo = await voci(app, ids);
  for (const v of dopo) for (const k of ['profilo', 'preferenze', 'lezioni']) expect(typeof (v.input || {})[k], k).not.toBe('string');
  const c = await cache(app);
  expect(Object.values(c).filter((e) => ['filo_lesson', 'filo_compact', 'filo_compattazione'].includes(e.action))).toEqual([]);
  expect(c.altra, 'le altre risposte in cache restano').toBeTruthy();
  await page.waitForTimeout(3000);
  console.log('RESTA (dimentica tutto):\n' + (await fileCon(app, 'Vive a Roma')).join('\n'));
  console.log('MARTA (dimentica tutto):\n' + (await fileCon(app, 'Marta')).join('\n'));
});

test('un’altra chat, già chiusa e classificata, cancellata per sempre a parole non resta in nessun file', async ({ app, shell }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await configura(app);
  await fakeProvider(app, [
    { text: 'Va bene, ne parliamo.' },
    { toolCalls: [{ id: 't1', name: 'TOGLI_CHAT', arguments: JSON.stringify({ id: 'c-conti', per_sempre: true }) }] },
    { text: 'Fatto.' },
  ]);
  await app.evaluate(() => globalThis.SN_HANDLE_FILO_CHAT({ userMessage: 'Parliamo dei soldi segretissimi sul conto', threadHistory: [], chatId: 'c-conti' }));
  await app.evaluate(() => globalThis.SN_CLOSE_FILO_CHAT('c-conti'));
  await expect.poll(async () => ((await app.evaluate(() => globalThis.SN_FILO_CHATS.list({ nascoste: true }))).find((c) => c.id === 'c-conti') || {}).kind || null, { timeout: 30_000 }).toBeTruthy();
  await page.locator('#input').fill('cancella per sempre la chat sui conti');
  await page.locator('#sendBtn').click();
  const bottone = page.locator('.dash-action-btn-primary').last();
  await expect(page.locator(CONFIRM_HOST).or(bottone)).toBeVisible({ timeout: 20_000 });
  if (!(await page.locator(CONFIRM_HOST).isVisible())) await bottone.click();
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  await page.evaluate(() => window.SN_CONFIRM_UI._test.fill('conferma'));
  await page.evaluate(() => window.SN_CONFIRM_UI._test.click('danger') || window.SN_CONFIRM_UI._test.click('ok'));
  await expect.poll(async () => (await app.evaluate(() => globalThis.SN_FILO_CHATS.list({ nascoste: true }))).some((c) => c.id === 'c-conti'), { timeout: 20_000 }).toBe(false);
  await page.locator('#input').fill('Che tempo fa domani?');
  await page.locator('#sendBtn').click();
  await page.waitForTimeout(5000);
  expect(await fileCon(app, 'segretissimi'), 'il testo cancellato per sempre non resta su nessun file').toEqual([]);
});
