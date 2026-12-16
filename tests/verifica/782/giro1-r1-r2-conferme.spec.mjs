// Verifica #782 giro 1: il cammino normale, coi gesti che chiedono l'OK uno per uno. r1: «Cosa ho fatto» a compito finito
// elenca anche l'ultimo passo confermato. r2: un passo fatto dopo l'OK non si racconta come «Conferma chiesta».

import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { confirmState, clickConfirm, scrollConfirmToEnd } from '../../helpers/confirm.mjs';
import { driverFinto } from '../../helpers/cuaDriverFinto.mjs';

test.skip(process.platform === 'win32', 'il driver finto è uno script sh');

const D = driverFinto(test, 'filo-verifica782-');
const TITOLO = 'Appunti - Blocco note';
const el = (i, role, label, extra = {}) => ({ element_index: i, element_token: `tok:${i}`, role, depth: i ? 1 : 0, ...(i ? { parent_index: 0 } : {}), label, ...extra });
const PAGINA = 'filo://riquadri/striscia.html';

test.beforeEach(() => {
  D.scena([{ id: 4242, app: 'Blocco note', titolo: TITOLO }], [el(0, 'Window', TITOLO), el(1, 'Button', 'Grassetto'), el(2, 'Edit', 'Testo', { value: '' })]);
  D.azzera();
});

// Il modello propone un clic a ogni messaggio dell'utente (la richiesta, poi ogni «dopo l'OK»), `quanti` in tutto, poi
// chiude con «Fatto.», come un modello vero a lavoro finito.
async function modelloAClic(app, quanti) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
  });
  await app.evaluate(async (_e, { titolo, quanti }) => {
    globalThis.__v782 = { proposti: 0, chiamate: 0, fatto: false };
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta, onToolCall }) => {
      const st = globalThis.__v782;
      st.chiamate += 1;
      const ultimo = messages[messages.length - 1] || {};
      let calls = [];
      let text = '';
      if (ultimo.role === 'user' && st.proposti < quanti) {
        st.proposti += 1;
        calls = [{ id: `c${st.proposti}`, name: 'computer', arguments: JSON.stringify({ azione: 'usa', finestra: titolo, gesto: 'clic', ruolo: 'pulsante', nome: 'Grassetto' }) }];
      } else if (ultimo.role === 'user') { text = 'Fatto.'; st.fatto = true; } else text = 'Ti chiedo l\'OK.';
      for (const c of calls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      if (text) { try { onDelta && onDelta(text); } catch (_) {} }
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text, toolCalls: calls, reasoningDetails: [], finishReason: calls.length ? 'tool_calls' : 'stop' };
    };
  }, { titolo: TITOLO, quanti });
}

async function confermaUnoPerUno(app, page, quanti) {
  await page.evaluate(() => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { altreApp: { enabled: true, applicazioni: { 'Blocco note': 'usa' } } } }));
  await expect.poll(async () => (await page.evaluate(() => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.ALTRE_APP_STATO }))).stato.fase, { timeout: 20_000 }).toBe('pronto');
  await modelloAClic(app, quanti);
  await chiedi(page, 'metti in grassetto nel blocco note');
  const clic = () => D.atti().filter((a) => a.chiamata === 'click').length;
  for (let k = 1; k <= quanti; k += 1) {
    await expect.poll(() => app.evaluate(() => globalThis.__v782.proposti), { timeout: 30_000 }).toBe(k);
    await expect.poll(() => confirmState(page).then((x) => !!x), { timeout: 20_000 }).toBe(true);
    expect(clic(), 'prima dell\'OK niente').toBe(k - 1);
    await scrollConfirmToEnd(page);
    await clickConfirm(page, 'ok');
    await expect.poll(clic, { timeout: 15_000 }).toBe(k);
    // I passi confermati sono dello stesso compito: la striscia li conta.
    let s = null;
    await expect.poll(() => { s = app.windows().find((w) => !w.isClosed() && w.url().startsWith(PAGINA)) || null; return !!s; }, { timeout: 15_000 }).toBe(true);
    await expect(s.locator('#passo')).toHaveText(`Passo ${k}`, { timeout: 10_000 });
  }
  await expect.poll(() => app.evaluate(() => globalThis.__v782.fatto), { timeout: 30_000 }).toBe(true);
  await expect(page.locator('.dash-bubble', { hasText: 'Fatto.' })).toBeVisible({ timeout: 15_000 });
}

for (const quanti of [1, 2]) {
  test(`r1 ${quanti} ${quanti === 1 ? 'clic confermato' : 'clic confermati uno per uno'}: a compito finito «Cosa ho fatto» li elenca tutti`, async ({ app }) => {
    test.setTimeout(150_000);
    const page = await home(app);
    await confermaUnoPerUno(app, page, quanti);
    const riga = page.locator('.dash-fuori').last();
    await expect(riga, 'a compito finito c\'è «Cosa ho fatto»').toBeVisible({ timeout: 10_000 });
    await riga.locator('.dash-fuori-tasto').click();
    await expect(riga.locator('.dash-fuori-elenco li')).toHaveCount(quanti, { timeout: 10_000 });
  });
}

test('r2 un clic fatto dopo l\'OK si racconta come fatto, non come «Conferma chiesta»', async ({ app }) => {
  test.setTimeout(150_000);
  const page = await home(app);
  await confermaUnoPerUno(app, page, 2);
  const voci = page.locator('.dash-fuori .dash-fuori-elenco li');
  await expect.poll(() => voci.count(), { timeout: 10_000 }).toBeGreaterThan(0);
  for (const t of await voci.allTextContents()) {
    expect(t).toContain('Grassetto');
    expect(t).not.toContain('Conferma chiesta');
  }
});
