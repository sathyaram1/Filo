// #1541 — dimenticare per sempre una riga di memoria (a parole, dal quaderno, «dimentica tutto») la toglie anche dalle
// copie: Cronologia AI e cache delle risposte, file compresi. Le voci di prima, con la memoria in chiaro, la prova le
// scrive a mano; il messaggio in cui l'utente l'aveva detta resta nella sua chat.

import { test, expect } from './fixtures/electron.mjs';
import { clickConfirm, fillConfirmInput, scrollConfirmToEnd, CONFIRM_HOST } from './helpers/confirm.mjs';
import { livelloAutonomia } from './helpers/autonomia.mjs';

const QUADERNO = 'filo://quaderno/quaderno.html';
const RIGA = 'È vegetariano';
const DETTO = 'Sono vegetariano da anni, ricordalo';

async function newtabPage(app) {
  let win = null;
  await expect.poll(() => Boolean(win = app.windows().find((w) => w.url().startsWith('filo://newtab'))), { timeout: 10_000 }).toBe(true);
  await win.waitForLoadState('domcontentloaded');
  return win;
}

// Una risposta per giro della chat; le altre chiamate (titoli, home) non consumano i giri.
async function configura(app, giri) {
  await app.evaluate(async (_e, g) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    let n = 0;
    const rispondi = async ({ attempts, messages, onDelta, onToolCall }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [] };
      const sys = (messages.find((m) => m.role === 'system') || {}).content || '';
      if (!String(sys).includes('═══ CONTENUTO ESTERNO ═══')) return { ...base, text: 'Ok', toolCalls: [], finishReason: 'stop' };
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

// La memoria con la riga, il messaggio da cui era nata nella sua chat, e le copie come le lasciava la versione di prima.
async function semina(app) {
  await app.evaluate(async (_e, { riga, detto }) => {
    const C = globalThis.SN_CONST;
    const H = globalThis.SN_HISTORY;
    await globalThis.SN_FILO_MEMORY.setMemory({ PROFILO: `Si chiama Marta\n${riga}`, PREFERENZE: 'Risposte brevi' });
    await globalThis.SN_FILO_CHATS.append('chat-cibo', [{ role: 'user', text: detto }, { role: 'filo', text: 'Me lo ricordo.' }]);
    const scrivi = async (action, input, output) => {
      const v = await H.append({ action, input: {}, output: '' });
      await H.redigi((it) => (it.id === v.id ? { ...it, input, output } : it));
    };
    await scrivi(C.ACTIONS.FILO_CHAT, { profilo: `Si chiama Marta\n${riga}`, preferenze: 'Risposte brevi', userMessage: detto }, 'Me lo ricordo.');
    await scrivi('filo_compact', { moduli: `PROFILO:\n- ${riga}`, lezioni: `- ${riga}` }, `PROFILO:\n- Si chiama Marta\n- ${riga}`);
    await scrivi('filo_lesson', { profilo: `Si chiama Marta\n${riga}`, interazione: `UTENTE: ${detto}` }, `LEZIONE: ${riga}`);
    const ora = Date.now();
    const voce = (action, text) => ({ text, action, usage: {}, provider: 'openrouter', model: 'm', ts: ora, lastUsed: ora });
    // La cache di prima stava nel file dei dati: la si rimette lì e la si riapre, così la migrazione la sposta nel suo file (#1258).
    await chrome.storage.local.set({ [C.STORAGE_KEYS.AI_CACHE]: {
      a: voce('filo_compact', `PROFILO:\n- ${riga}`), b: voce('filo_lesson', `LEZIONE: ${riga}`), c: voce(C.ACTIONS.FILO_CHAT, 'Ciao Marta'),
    } });
    await globalThis.SN_AI_CACHE.riapri();
    await globalThis.SN_AI_CACHE.scritto();
  }, { riga: RIGA, detto: DETTO });
}

// Dove la riga resta: nei file della Cronologia AI, nelle voci, in cache. E se il messaggio dell'utente c'è ancora.
const copie = (app, testo) => app.evaluate(async (_e, t) => {
  const fs = process.mainModule.require('fs');
  const path = process.mainModule.require('path');
  const H = globalThis.SN_HISTORY;
  const C = globalThis.SN_AI_CACHE;
  const file = [];
  const giro = (d) => { for (const n of fs.existsSync(d) ? fs.readdirSync(d) : []) { const p = path.join(d, n); if (fs.statSync(p).isDirectory()) giro(p); else if (fs.readFileSync(p, 'utf8').includes(t)) file.push(n); } };
  giro(H.cartella());
  const cache = Object.values(await C.esporta());
  // La cache ha un file suo (#1258): la riga non deve restarci nemmeno in una riga vecchia non ancora compattata.
  await C.scritto();
  if (fs.existsSync(C.file()) && fs.readFileSync(C.file(), 'utf8').includes(t)) file.push(path.basename(C.file()));
  const chat = await globalThis.SN_FILO_CHATS.get('chat-cibo');
  // Nelle voci contano i campi di memoria e le uscite di chi la scrive: i messaggi delle chat restano. I file, interi.
  const scrive = (a) => ['filo_compact', 'filo_lesson', globalThis.SN_CONST.ACTIONS.FILO_COMPATTAZIONE].includes(a);
  const sua = (it) => JSON.stringify([...H.memoriaDi(it.input), scrive(it.action) ? it.output : '']).includes(t);
  return {
    file,
    voci: (await H.list()).filter(sua).map((it) => it.action),
    cache: cache.filter((e) => String(e.text).includes(t)).map((e) => e.action),
    cacheChat: cache.filter((e) => e.action === globalThis.SN_CONST.ACTIONS.FILO_CHAT).length,
    messaggio: !!(chat && chat.messages.some((m) => m.text === globalThis.__detto)),
  };
}, testo);

// Da qui in poi le richieste della chat si tengono: `scriviEAscolta` manda un messaggio e ritorna quello che il modello riceve.
async function ascolta(app) {
  await app.evaluate(() => {
    globalThis.__visti = [];
    const P = globalThis.SN_PROVIDERS;
    const vero = P.streamCompleteWithFallback;
    P.streamCompleteWithFallback = (o) => { globalThis.__visti.push(JSON.stringify(o.messages)); return vero(o); };
  });
}
async function scriviEAscolta(app, page, testo, risposta) {
  await app.evaluate(() => { globalThis.__visti = []; });
  await page.locator('#input').fill(testo);
  await page.locator('#sendBtn').click();
  const visti = () => app.evaluate(() => globalThis.__visti.join('\n'));
  await expect.poll(visti, { timeout: 30_000 }).toContain(testo);
  await expect(page.locator('.dash-bubble-filo', { hasText: risposta }).last()).toBeVisible({ timeout: 15_000 });
  return visti();
}

test.beforeEach(async ({ app }) => { await app.evaluate((_e, d) => { globalThis.__detto = d; }, DETTO); });

test('«dimentica per sempre che sono vegetariano»: la riga se ne va da Cronologia AI e cache, la chat tiene il messaggio', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await configura(app, [{ toolCalls: [{ id: 'd1', name: 'DIMENTICA', arguments: JSON.stringify({ testo: 'vegetariano', per_sempre: true }) }] }, { text: 'Dimenticato.' }]);
  await semina(app);
  const prima = await copie(app, RIGA);
  expect(prima.voci.sort()).toEqual(['filo_chat', 'filo_compact', 'filo_lesson']);
  expect(prima.cache.sort()).toEqual(['filo_compact', 'filo_lesson']);

  await page.locator('#input').fill('dimentica per sempre che sono vegetariano');
  await page.locator('#sendBtn').click();
  await page.locator('.dash-action-btn', { hasText: 'cancellare per sempre' }).click({ timeout: 15_000 });
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  await fillConfirmInput(page, 'conferma');
  await scrollConfirmToEnd(page);
  const t0 = Date.now();
  await clickConfirm(page, 'danger');
  await expect.poll(() => copie(app, RIGA), { timeout: 15_000 }).toEqual({ file: [], voci: [], cache: [], cacheChat: 1, messaggio: true });
  console.log(`[1541] copie pulite ${Date.now() - t0} ms dopo la conferma`);
  expect((await copie(app, 'Si chiama Marta')).voci, 'il resto della memoria resta dov’è nelle uscite').toEqual(['filo_compact']);
  expect((await app.evaluate(() => globalThis.SN_FILO_MEMORY.getMemory())).PROFILO).toBe('Si chiama Marta');

  // Il resoconto dell'azione non riporta la riga (#1872): il turno dopo non la manda al modello né in Cronologia AI.
  await ascolta(app);
  const visto = await scriviEAscolta(app, page, 'Che tempo fa domani?', 'Dimenticato.');
  expect(visto, 'la riga cancellata non torna al modello').not.toContain(RIGA);
  expect(visto, 'il modello sa che la cancellazione è fatta').toContain('Cancellato per sempre dalla memoria: una riga');
  await expect.poll(async () => (await copie(app, RIGA)).file, { timeout: 5_000 }).toEqual([]);
  await expect(page.locator('.dash-bubble-filo', { hasText: RIGA })).toHaveCount(0);
});

test('«Cancella per sempre» dal quaderno toglie la riga anche dalle copie; il fumetto di «Togli» dice dove resta', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await semina(app);
  const page = await openTab(QUADERNO);
  const riga = () => page.locator('.qd-riga').filter({ has: page.locator('.qd-testo', { hasText: /^È vegetariano$/ }) });
  await expect(riga()).toHaveCount(1, { timeout: 8_000 });
  await riga().hover();
  // Per nome e non per `title`: sotto il puntatore il fumetto di Filo lo toglie.
  const togli = riga().locator('.qd-tasto[aria-label="Togli dalla memoria"]');
  await togli.hover();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: 'tests/.shots/1541-fumetto-togli.png' });
  expect(await togli.evaluate((el) => window.SN_SUGGERIMENTO.testoPer(el))).toBe('Togli dalla memoria\nResta fra le nascoste, così Filo non la reimpara. Per toglierla del tutto: «Cancella per sempre».');
  await togli.click();
  // Solo tolta: resta nel quaderno, e quindi nelle copie.
  expect((await copie(app, RIGA)).voci.sort()).toEqual(['filo_chat', 'filo_compact', 'filo_lesson']);

  await page.locator('.qd-nascoste').evaluate((d) => { d.open = true; });
  await riga().hover();
  await page.locator('.qd-gruppo[data-gruppo="nascoste"] .qd-tasto[aria-label="Cancella per sempre"]').click();
  await clickConfirm(page, 'ok');
  await expect(page.locator('.qd-gruppo[data-gruppo="nascoste"]')).toHaveCount(0, { timeout: 5_000 });
  await expect.poll(() => copie(app, RIGA), { timeout: 15_000 }).toEqual({ file: [], voci: [], cache: [], cacheChat: 1, messaggio: true });
});

// #3267 — la memoria riletta in un turno resta davanti al modello nei turni dopo: la cancellazione la toglie anche da lì,
// da qualunque strada arrivi.
test('una riga riletta in chat e poi cancellata dal quaderno non torna al modello al messaggio dopo; il resto della memoria sì', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await configura(app, [{ toolCalls: [{ id: 'l1', name: 'LEGGI_MEMORIA', arguments: '{}' }] }, { text: 'Ecco cosa so di te.' }, { text: 'Va bene.' }]);
  await semina(app);
  await ascolta(app);
  expect(await scriviEAscolta(app, page, 'cosa sai di me?', 'Ecco cosa so di te.'), 'prima il modello la vede').toContain(RIGA);

  const quaderno = await openTab(QUADERNO);
  const riga = () => quaderno.locator('.qd-riga').filter({ has: quaderno.locator('.qd-testo', { hasText: /^È vegetariano$/ }) });
  await riga().hover();
  await riga().locator('.qd-tasto[aria-label="Togli dalla memoria"]').click();
  await quaderno.locator('.qd-nascoste').evaluate((d) => { d.open = true; });
  await riga().hover();
  await quaderno.locator('.qd-gruppo[data-gruppo="nascoste"] .qd-tasto[aria-label="Cancella per sempre"]').click();
  await clickConfirm(quaderno, 'ok');
  await expect(quaderno.locator('.qd-gruppo[data-gruppo="nascoste"]')).toHaveCount(0, { timeout: 5_000 });

  await shell.locator('.tab').first().click();
  const visto = await scriviEAscolta(app, page, 'E adesso?', 'Va bene.');
  expect(visto, 'la riga cancellata non torna al modello').not.toContain(RIGA);
  expect(visto.split('Si chiama Marta').length - 1, 'il resto resta nel CONTESTO e nella rilettura').toBeGreaterThanOrEqual(2);
  expect(visto).toContain('[ricordo cancellato]');
});

test('«dimentica tutto»: nessuna voce tiene la memoria in chiaro e la cache perde le uscite di chi la scriveva', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await configura(app, [
    { toolCalls: [{ id: 'l1', name: 'LEGGI_MEMORIA', arguments: '{}' }] }, { text: 'Ecco cosa so di te.' },
    { toolCalls: [{ id: 'c1', name: 'CANCELLA_MEMORIA', arguments: '{}' }] }, { text: 'Fatto.' },
  ]);
  await semina(app);
  await ascolta(app);
  await scriviEAscolta(app, page, 'cosa sai di me?', 'Ecco cosa so di te.');
  await page.locator('#input').fill('dimentica tutto di me');
  await page.locator('#sendBtn').click();
  const bottone = page.locator('button.dash-action-btn', { hasText: 'Eliminare DEFINITIVAMENTE' });
  await expect(page.locator(CONFIRM_HOST).or(bottone)).toBeVisible({ timeout: 30_000 });
  if (await bottone.isVisible()) await bottone.click();
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 8_000 });
  await fillConfirmInput(page, 'conferma');
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'danger');
  await expect.poll(async () => (await app.evaluate(() => globalThis.SN_FILO_MEMORY.getMemory())).PROFILO, { timeout: 15_000 }).toBe('');
  for (const t of [RIGA, 'Si chiama Marta', 'Risposte brevi']) {
    await expect.poll(() => copie(app, t), { timeout: 15_000 }).toEqual({ file: [], voci: [], cache: [], cacheChat: 1, messaggio: true });
  }
  const tracce = await app.evaluate(async () => (await globalThis.SN_HISTORY.list())
    .filter((it) => ['filo_compact', 'filo_lesson'].includes(it.action)).map((it) => [it.output, typeof it.input.profilo, typeof it.input.moduli]));
  expect(tracce.sort()).toEqual([['', 'object', 'undefined'], ['', 'undefined', 'object']]);
  const visto = await scriviEAscolta(app, page, 'E adesso?', 'Fatto.');
  for (const t of [RIGA, 'Si chiama Marta', 'Risposte brevi']) expect(visto, 'la memoria cancellata non torna al modello').not.toContain(t);
});
