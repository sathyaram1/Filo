// #2750 — sotto ogni errore di una chat c'è «Riprova», e lo stesso c'è nel tasto destro sul messaggio d'errore: la
// home, l'Aiuto, i Mazzi, il riquadro, «Modifica». Riprovare rifà lo stesso turno: la domanda non si raddoppia, e la
// risposta arriva al posto dell'errore. Il modello finto fallisce coi crediti finiti quante volte gli si dice.

import { test, expect } from './fixtures/electron.mjs';
import { home } from './helpers/chatFinta.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { apriAiuto, chiediAllAiuto } from './helpers/strumentiEditor.mjs';
import { statoDi, clicca, scrivi } from './helpers/riquadri.mjs';

const SHOTS = 'tests/.shots';

async function prepara(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    const A = C.ACTIONS;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [A.HELP]: 'deepseek-flash', [A.DECKS_CHAT]: 'deepseek-flash', [A.FILO_CHAT]: 'deepseek-flash', [A.EXPLAIN_DEEP]: 'deepseek-flash', [A.EDIT_TEXT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__guasti = 0;
    globalThis.__chiamate = [];
    const risposta = (messages) => {
      const tutto = JSON.stringify(messages || []);
      const sistema = String(((messages || []).find((m) => m.role === 'system') || {}).content || '');
      if (tutto.includes('preparare la dashboard')) return '{"message":"","suggestions":[]}';
      // Le chiamate di sottofondo (titoli, riassunti) non consumano i guasti: contano solo quelle con la domanda.
      const mia = !!globalThis.__bersaglio && tutto.includes(globalThis.__bersaglio);
      if (mia) globalThis.__chiamate.push(tutto);
      if (mia && globalThis.__guasti > 0) {
        globalThis.__guasti -= 1;
        const e = new Error('OpenRouter 402: {"error":{"message":"Insufficient credits"}}');
        e.status = 402; e.provider = 'openrouter';
        throw e;
      }
      if (sistema.includes('# Protocollo di risposta')) return JSON.stringify({ text: 'Risposta arrivata.', status: 'done' });
      return 'Risposta arrivata.';
    };
    const P = globalThis.SN_PROVIDER_OPENROUTER;
    globalThis.SN_PROVIDER_OPENROUTER = {
      ...P,
      complete: async ({ messages }) => ({ text: risposta(messages), usage: {}, toolCalls: [], finishReason: 'stop' }),
      streamComplete: async ({ messages, onDelta }) => {
        const text = risposta(messages);
        try { onDelta && onDelta(text); } catch (_) {}
        return { text, usage: {}, toolCalls: [], finishReason: 'stop' };
      },
    };
  });
}
// Le prossime `n` chiamate che portano `testo` falliscono coi crediti finiti.
const guasti = (app, n, testo) => app.evaluate((_, [k, t]) => { globalThis.__guasti = k; globalThis.__bersaglio = t; }, [n, testo]);
// Quante volte la domanda arriva al modello nell'ultima chiamata: riprovare non la raddoppia.
const volteNellUltima = (app, testo) => app.evaluate((_, t) => {
  const c = globalThis.__chiamate.at(-1) || '';
  return c.split(t).length - 1;
}, testo);

test('la home: «Riprova» dal tasto destro sulla bolla d’errore rifà la domanda, e la risposta prende il suo posto', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await prepara(app);
  const page = await home(app);
  await guasti(app, 1, 'che tempo fa domani?');
  await page.locator('#input').fill('che tempo fa domani?');
  await page.locator('#sendBtn').click();
  const errore = page.locator('.dash-bubble-filo', { has: page.locator('.dash-bubble-actions') });
  await expect(errore).toBeVisible({ timeout: 20_000 });
  const volte = await volteNellUltima(app, 'che tempo fa domani?');
  // Al passaggio la barra non ripete il tasto che la bolla ha già a schermo.
  await errore.hover();
  await expect(errore.locator('.dash-msg-azioni')).toBeVisible();
  await expect(errore.locator('.dash-msg-azioni [data-azione="riprova"]')).toHaveCount(0);
  await expect(errore.locator('.dash-bubble-actions .dash-action-btn', { hasText: 'Riprova' })).toBeVisible();

  await errore.click({ button: 'right' });
  await page.screenshot({ path: `${SHOTS}/2750-home-menu.png` }).catch(() => {});
  await menuDi(page).voce('Riprova').first().click();
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Risposta arrivata.' })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.dash-bubble-actions')).toHaveCount(0);
  await expect(page.locator('.dash-bubble-user', { hasText: 'che tempo fa domani?' })).toHaveCount(1);
  expect(await volteNellUltima(app, 'che tempo fa domani?')).toBe(volte);
});

test('l’Aiuto: sotto l’errore c’è «Riprova», col clic e dal tasto destro, e la domanda non si raddoppia', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await prepara(app);
  const editor = await openTab('filo://editor/editor.html');
  await editor.waitForSelector('#doc');
  await apriAiuto(app, editor);
  await guasti(app, 1, 'di cosa parla il capitolo?');
  await chiediAllAiuto(editor, 'di cosa parla il capitolo?');
  const errore = editor.locator('.sn-sidebar-msg-assistant.sn-sidebar-msg-error');
  await expect(errore).toHaveCount(1, { timeout: 30_000 });
  // Prima delle attese sul tasto: su main la stessa schermata, per il confronto.
  await editor.screenshot({ path: `${SHOTS}/2750-aiuto.png` }).catch(() => {});
  const volte = await volteNellUltima(app, 'di cosa parla il capitolo?');
  const tasto = editor.locator('.sn-sidebar-riprova');
  await expect(tasto).toHaveText('Riprova');
  // Il tasto del rimedio resta, prima di «Riprova», nella stessa riga.
  await expect(editor.locator('.sn-sidebar-choices .sn-sidebar-choice').first()).toHaveText('Apri Uso di Filo');
  await tasto.click();
  await expect(editor.locator('.sn-sidebar-msg-assistant', { hasText: 'Risposta arrivata.' })).toBeVisible({ timeout: 30_000 });
  await expect(errore).toHaveCount(0);
  await expect(tasto).toHaveCount(0);
  await expect(editor.locator('.sn-sidebar-msg-user')).toHaveCount(1);
  expect(await volteNellUltima(app, 'di cosa parla il capitolo?')).toBe(volte);

  // La seconda volta dal tasto destro sul messaggio d'errore.
  await guasti(app, 1, 'e il secondo?');
  await chiediAllAiuto(editor, 'e il secondo?');
  await expect(errore).toHaveCount(1, { timeout: 30_000 });
  await errore.click({ button: 'right' });
  await menuDi(editor).voce('Riprova').first().click();
  await expect(editor.locator('.sn-sidebar-msg-assistant:not(.sn-sidebar-msg-error)')).toHaveCount(2, { timeout: 30_000 });
  await expect(errore).toHaveCount(0);
  await expect(editor.locator('.sn-sidebar-msg-user')).toHaveCount(2);
});

test('l’Aiuto: una domanda nuova dopo l’errore spegne il «Riprova» di prima', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await prepara(app);
  const editor = await openTab('filo://editor/editor.html');
  await editor.waitForSelector('#doc');
  await apriAiuto(app, editor);
  await guasti(app, 1, 'prima domanda');
  await chiediAllAiuto(editor, 'prima domanda');
  await expect(editor.locator('.sn-sidebar-riprova')).toHaveCount(1, { timeout: 30_000 });
  await chiediAllAiuto(editor, 'seconda domanda');
  await expect(editor.locator('.sn-sidebar-msg-assistant', { hasText: 'Risposta arrivata.' })).toBeVisible({ timeout: 30_000 });
  await expect(editor.locator('.sn-sidebar-riprova')).toHaveCount(0);
  await editor.locator('.sn-sidebar-msg-error').click({ button: 'right' });
  await expect(menuDi(editor).voce('Copia il messaggio').first()).toBeVisible();
  await expect(menuDi(editor).voce('Riprova')).toHaveCount(0);
});

test('i Mazzi: «Riprova» dal tasto destro sulla bolla fallita', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await prepara(app);
  await home(app);
  const mazzi = await openTab('filo://decks/decks.html');
  await mazzi.waitForLoadState('domcontentloaded');
  await mazzi.click('#newDeck');
  await expect(mazzi.locator('#screenBuilder')).toBeVisible();
  await guasti(app, 1, 'che ne pensi del mazzo?');
  await mazzi.fill('#chatInput', 'che ne pensi del mazzo?');
  await mazzi.press('#chatInput', 'Enter');
  const bolla = mazzi.locator('.dk-msg-bot').last();
  await expect(bolla.locator('.dk-msg-error')).toBeVisible({ timeout: 30_000 });
  await bolla.locator('.dk-msg-error').click({ button: 'right' });
  await menuDi(mazzi).voce('Riprova').first().click();
  await expect(mazzi.locator('.dk-msg-bot').last()).toContainText('Risposta arrivata.', { timeout: 30_000 });
  await expect(mazzi.locator('.dk-msg-error')).toHaveCount(0);
  await expect(mazzi.locator('.dk-msg-user')).toHaveCount(1);
});

test('il riquadro: «Riprova» sotto la risposta fallita, col clic e dal tasto destro', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await prepara(app);
  const page = await openTab('filo://newtab/');
  await page.waitForFunction(() => !!window.SN_POPUP?.openStreaming, null, { timeout: 8000 });
  await guasti(app, 1, 'parola dentro');
  await page.evaluate(() => {
    window.SN_POPUP.openStreaming({
      action: window.SN_CONST.ACTIONS.EXPLAIN_DEEP,
      payload: { selection: 'parola', sentence: 'una frase con parola dentro' },
      anchor: { x: 120, y: Math.round(window.innerHeight * 0.35) },
      title: 'Approfondisci',
    });
  });
  const errore = page.locator('.sn-popup .sn-msg-assistant.sn-msg-error');
  await expect(errore).toHaveCount(1, { timeout: 20_000 });
  await page.screenshot({ path: `${SHOTS}/2750-riquadro.png` }).catch(() => {});
  await expect(errore.locator('.sn-msg-riprova')).toHaveText('Riprova');
  await errore.locator('.sn-msg-riprova').click();
  await expect(page.locator('.sn-popup .sn-msg-assistant')).toHaveCount(1);
  await expect(page.locator('.sn-popup .sn-msg-assistant')).toContainText('Risposta arrivata.', { timeout: 20_000 });
  await expect(errore).toHaveCount(0);

  await guasti(app, 1, 'e poi?');
  await page.locator('.sn-popup-input').fill('e poi?');
  await page.locator('.sn-popup-input').press('Enter');
  await expect(errore).toHaveCount(1, { timeout: 20_000 });
  await errore.locator('.sn-msg-text').click({ button: 'right' });
  await menuDi(page).voce('Riprova').first().click();
  await expect(page.locator('.sn-popup .sn-msg-assistant')).toHaveCount(2);
  await expect(page.locator('.sn-popup .sn-msg-assistant').last()).toContainText('Risposta arrivata.', { timeout: 20_000 });
  await expect(errore).toHaveCount(0);
  await expect(page.locator('.sn-popup .sn-msg-user')).toHaveCount(1);
});

test('il riquadro «Modifica»: «Riprova» sotto il motivo rifà la stessa richiesta', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await prepara(app);
  // Coi crediti finiti sulla chiave sua la riscrittura riprova da sola sul ripiego: fallisce finché la prova non dice basta.
  await guasti(app, 99, 'rendilo più corto');
  const page = await testServer.openReady(openTab, '<!doctype html><meta charset="utf-8"><title>Modulo</title>'
    + '<textarea id="campo" style="margin:120px 40px;width:400px;height:80px;font:16px sans-serif">Un testo con un erore.</textarea>');
  await page.locator('#campo').click();
  await page.evaluate(() => { const t = document.querySelector('#campo'); t.focus(); t.select(); });
  await page.locator('#campo').click({ button: 'right' });
  await menuDi(page).voce('Modifica').click();
  await expect.poll(async () => (await statoDi(app, page, '.sn-editbox'))?.visibile, { timeout: 10_000 }).toBe(true);
  const dove = await scrivi(app, page, '.sn-editbox-instruction', 'rendilo più corto');
  await dove.keyboard.press('Enter');
  await expect.poll(async () => (await statoDi(app, page, '.sn-editbox-proposed'))?.classi || '', { timeout: 30_000 })
    .toContain('sn-editbox-errore');
  await guasti(app, 0, 'rendilo più corto');
  await dove.screenshot({ path: `${SHOTS}/2750-modifica.png` }).catch(() => {});
  expect((await statoDi(app, page, '.sn-editbox .sn-msg-riprova'))?.testo).toBe('Riprova');
  // Il campo cambiato dopo l'errore non cambia cosa si riprova.
  await scrivi(app, page, '.sn-editbox-instruction', 'un altro ordine');
  await clicca(app, page, '.sn-editbox .sn-msg-riprova');
  await expect.poll(async () => (await statoDi(app, page, '.sn-editbox-proposed'))?.classi || '', { timeout: 30_000 })
    .not.toContain('sn-editbox-errore');
  // La proposta è la differenza col testo di partenza: le parole nuove ci sono, mescolate alle tolte.
  await expect.poll(async () => (await statoDi(app, page, '.sn-editbox-proposed'))?.testo || '', { timeout: 30_000 })
    .toContain('arrivata.');
  const ultima = await app.evaluate(() => globalThis.__chiamate.at(-1) || '');
  expect(ultima).toContain('rendilo più corto');
  expect(ultima).not.toContain('un altro ordine');
});
