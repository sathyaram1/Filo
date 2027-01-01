// L'agente "Aiuto" (la sidebar on-page) deve poter fare ciò che l'utente fa col
// menu tasto destro — a partire dall'INVIARE UN FEEDBACK agli sviluppatori — con
// lo stesso popup di conferma del resto di Filo.
//
// Feedback alpha #192: "voglio che filo dal pannello aiuto possa fare qualsiasi
// cosa possa fare l'utente con tasto destro (con popup di sicurezza coerente)".
// La conversazione allegata mostrava l'agente che dichiarava di NON poter
// inviare un feedback. Qui asseriamo che ora PUÒ, passando per lo stesso
// registro dei livelli di sicurezza della chat dashboard (INVIA_FEEDBACK è
// livello 2 → popup di conferma con anteprima, invio solo dopo l'OK).

import { test, expect } from './fixtures/electron.mjs';
import { CONFIRM_HOST, confirmText, confirmState, clickConfirm, aspettaConfermaPronta } from './helpers/confirm.mjs';
import { paginaDellAiuto, confermaNelloStrato } from './helpers/riquadri.mjs';

const NEWTAB = 'filo://newtab/';

// Esegue il PRIMO dispatch (non confermato) come fa la sidebar dell'agente,
// passando dallo stesso ponte IPC delle pagine.
const runAction = (page, action) =>
  page.evaluate(async (a) =>
    chrome.runtime.sendMessage({ type: 'filo_run_action', action: a }), action);

test('FILO_RUN_ACTION: inviare un feedback è livello 2 → conferma richiesta, niente invio finché non si conferma', async ({ openTab }) => {
  const page = await openTab(NEWTAB);
  const action = { type: 'INVIA_FEEDBACK', testo: 'Lo schermo intero lascia la barra in alto', titolo: 'Schermo intero' };

  // Senza conferma: il feedback NON parte; torna livello + spiegazione (con
  // l'anteprima del testo) per il popup.
  const r = await runAction(page, action);
  expect(r.executed).toBe(false);
  expect(r.kept).toBe(true);
  expect(r.needsConfirm).toBe(2);
  expect(r.describe).toContain('schermo intero'.toLowerCase());
});

test('azione fuori registro chiesta dalla sidebar è rifiutata (nessun canale privilegiato)', async ({ openTab }) => {
  const page = await openTab(NEWTAB);
  const r = await runAction(page, { type: 'FORMATTA_DISCO', target: 'C:' });
  expect(r.executed).toBe(false);
  expect(r.kept).toBe(false);
});

test('il modulo di conferma di Filo (SN_CONFIRM_UI) è disponibile nel contesto della pagina', async ({ openTab }) => {
  const page = await openTab(NEWTAB);
  expect(await page.evaluate(() => typeof window.SN_CONFIRM_UI?.confirm === 'function')).toBe(true);
  // E la sidebar espone l'hook del ponte azioni-Filo.
  expect(await page.evaluate(() => typeof window.__filoSidebarTest?.runFiloAction === 'function')).toBe(true);
});

test('dalla sidebar: il popup di conferma compare; Annulla NON invia; OK invia davvero il feedback', async ({ app, openTab }) => {
  const page = await openTab(NEWTAB);

  // Stub del submit feedback nel main: registra le chiamate e NON tocca la rete
  // (asseriamo il SUCCESSO — il feedback parte — senza scrivere su Firestore).
  await app.evaluate(() => {
    const FB = globalThis.SN_FEEDBACK;
    globalThis.__origFbSubmit = FB.submit;
    globalThis.__fbCalls = [];
    FB.submit = async (payload) => { globalThis.__fbCalls.push(payload); return { id: 'test-fb' }; };
  });

  // Apri la sidebar così la riga di log compare nella conversazione.
  await page.evaluate(() => window.SN_SIDEBAR.open());

  const action = { type: 'INVIA_FEEDBACK', testo: 'Bug nel pulsante schermo intero', titolo: 'Schermo intero' };

  // 1) Annulla → nessun invio.
  await page.evaluate((a) => { window.__filoSidebarTest.runFiloAction(a); }, action);
  const host = page.locator(CONFIRM_HOST);
  await expect(host).toBeVisible();
  await expect.poll(() => confirmText(page)).toContain('feedback');
  await clickConfirm(page, 'cancel');
  await expect(host).toHaveCount(0);
  expect(await app.evaluate(() => globalThis.__fbCalls.length)).toBe(0);
  await expect(page.locator('.sn-sidebar-log').last()).toContainText('annullata');

  // 2) OK → il feedback parte davvero (lo stub registra il testo).
  await page.evaluate((a) => { window.__filoSidebarTest.runFiloAction(a); }, action);
  await expect(host).toBeVisible();
  await clickConfirm(page, 'ok');
  await expect(host).toHaveCount(0);
  await expect.poll(() => app.evaluate(() => globalThis.__fbCalls.length)).toBe(1);
  const sent = await app.evaluate(() => globalThis.__fbCalls[0]);
  expect(sent.text).toContain('schermo intero');
  expect(sent.clientId).toBe('filo:chat');
  await expect(page.locator('.sn-sidebar-log').last()).toContainText('fatto');

  // Ripristina il submit reale.
  await app.evaluate(() => { globalThis.SN_FEEDBACK.submit = globalThis.__origFbSubmit; });
});

// #4501 — il guardiano ferma un'azione: l'Aiuto dice perché all'utente e al modello, e chi insiste con un altro messaggio
// trova il riquadro in cui dire di sì, come nella chat della home.
test('un\'azione fermata dal guardiano dice il motivo, e se l\'utente insiste può farla partire', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const motivo = 'Non avevi chiesto di segnalarlo.';
  await app.evaluate(async (_e, motivo) => {
    const C = globalThis.SN_CONST;
    globalThis.__inviate = [];
    globalThis.SN_FEEDBACK.submit = async (p) => { globalThis.__inviate.push(p.text); return { id: 'finto' }; };
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.GUARDIANO]: 'deepseek-flash', [C.ACTIONS.HELP]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    const invia = JSON.stringify({ action: 'filo', filo: { type: 'INVIA_FEEDBACK', titolo: 'Schermo intero', testo: 'La barra resta in alto.' }, text: 'La preparo.' });
    const giri = [invia, JSON.stringify({ text: 'Non l\'ho mandata.', status: 'done' }), invia];
    globalThis.__lette = [];
    const finto = async ({ attempts, messages }) => {
      const testi = messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content)));
      let text = '{}';
      if (testi[0].startsWith('Sei il guardiano di Filo')) text = JSON.stringify({ esito: 'blocca', motivo });
      else if (testi.some((t) => t.includes('# Protocollo di risposta'))) { text = giri[globalThis.__lette.length] || '{}'; globalThis.__lette.push(testi.slice(1).join('\n')); }
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [], finishReason: 'stop', text };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  }, motivo);
  const page = await testServer.openReady(openTab, '<!doctype html><title>Sito</title><p>Una pagina.</p>');
  await shell.evaluate(async () => window.filoShell.tabs.help((await window.filoShell.tabs.snapshot()).activeId));
  const aiuto = await paginaDellAiuto(app, page);
  await aiuto.waitForSelector('.sn-sidebar-input textarea', { timeout: 15_000 });
  const chiedi = async (testo) => {
    await aiuto.fill('.sn-sidebar-input textarea', testo);
    await aiuto.press('.sn-sidebar-input textarea', 'Enter');
  };
  await chiedi('la barra resta in alto a schermo intero');
  await expect(aiuto.locator('.sn-sidebar-log').last()).toContainText('non fatta, non avevi chiesto di segnalarlo', { timeout: 20_000 });
  await expect(aiuto.getByText('Non l\'ho mandata.')).toBeVisible({ timeout: 20_000 });
  expect(await app.evaluate(() => globalThis.__lette[1])).toContain(motivo);
  expect(await app.evaluate(() => globalThis.__inviate.length)).toBe(0);

  await chiedi('sì, mandala proprio così');
  const strato = await confermaNelloStrato(app, page, { timeout: 20_000 });
  expect((await confirmState(strato)).guardiano).toBe(motivo);
  await aspettaConfermaPronta(strato);
  await clickConfirm(strato, 'ok');
  await expect.poll(() => app.evaluate(() => globalThis.__inviate.length), { timeout: 15_000 }).toBe(1);
});
