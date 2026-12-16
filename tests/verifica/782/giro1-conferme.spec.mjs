// Verifica #782 giro 1: il cammino normale, coi gesti che chiedono l'OK uno per uno. I passi fatti dopo ogni OK entrano
// nello stesso compito: la striscia li conta e «Cosa ho fatto» li elenca tutti a compito finito.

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

// Il modello propone un clic a ogni messaggio dell'utente (la richiesta, poi ogni «dopo l'OK»), due in tutto, poi chiude.
async function modelloADueClic(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
  });
  await app.evaluate(async (_e, titolo) => {
    globalThis.__v782 = { proposti: 0, chiamate: 0 };
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta, onToolCall }) => {
      const st = globalThis.__v782;
      st.chiamate += 1;
      const ultimo = messages[messages.length - 1] || {};
      let calls = [];
      let text = '';
      if (ultimo.role === 'user' && st.proposti < 2) {
        st.proposti += 1;
        calls = [{ id: `c${st.proposti}`, name: 'computer', arguments: JSON.stringify({ azione: 'usa', finestra: titolo, gesto: 'clic', ruolo: 'pulsante', nome: 'Grassetto' }) }];
      } else text = ultimo.role === 'user' ? 'Fatto.' : 'Ti chiedo l\'OK.';
      for (const c of calls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      if (text) { try { onDelta && onDelta(text); } catch (_) {} }
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text, toolCalls: calls, reasoningDetails: [], finishReason: calls.length ? 'tool_calls' : 'stop' };
    };
  }, TITOLO);
}

test('due clic confermati uno per uno: la striscia conta i passi e «Cosa ho fatto» li elenca entrambi', async ({ app }) => {
  test.setTimeout(150_000);
  const page = await home(app);
  await page.evaluate(() => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { altreApp: { enabled: true, applicazioni: { 'Blocco note': 'usa' } } } }));
  await expect.poll(async () => (await page.evaluate(() => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.ALTRE_APP_STATO }))).stato.fase, { timeout: 20_000 }).toBe('pronto');
  await modelloADueClic(app);
  console.log('DIAGHOOK', await app.evaluate((_e, f) => {
    try {
      const L = process.mainModule.require(f);
      globalThis.__chiavi = [];
      const t = L.turno; L.turno = (k, o) => { globalThis.__chiavi.push(['turno', k, !!(o && o.nuovo)]); return t(k, o); };
      const i = L.inizia; L.inizia = (k, o) => { globalThis.__chiavi.push(['inizia', k]); return i(k, o); };
      return 'ok';
    } catch (e) { return String(e); }
  }, process.cwd() + '/src/main/services/altreApp/lavoroFuori.js'));
  await chiedi(page, 'metti in grassetto due volte nel blocco note');
  const clic = () => D.atti().filter((a) => a.chiamata === 'click').length;
  const passiVisti = [];
  for (let k = 1; k <= 2; k += 1) {
    await expect.poll(() => app.evaluate(() => globalThis.__v782.proposti), { timeout: 30_000 }).toBe(k);
    await expect.poll(() => confirmState(page).then((x) => !!x), { timeout: 20_000 }).toBe(true);
    expect(clic(), 'prima dell\'OK niente').toBe(k - 1);
    await scrollConfirmToEnd(page);
    await clickConfirm(page, 'ok');
    await expect.poll(clic, { timeout: 15_000 }).toBe(k);
    // La striscia dopo il gesto confermato dice il numero del passo del compito.
    let s = null;
    await expect.poll(() => { s = app.windows().find((w) => !w.isClosed() && w.url().startsWith(PAGINA)) || null; return !!s; }, { timeout: 15_000 }).toBe(true);
    await expect.poll(async () => { const t = await s.locator('#passo').textContent().catch(() => ''); if (t) passiVisti.push(t); return t; }, { timeout: 10_000 }).toBe(`Passo ${k}`);
  }
  await expect.poll(() => app.evaluate(() => globalThis.__v782.chiamate), { timeout: 30_000 }).toBeGreaterThanOrEqual(3);
  await page.waitForTimeout(6_000);
  console.log('DIAGK', JSON.stringify(await app.evaluate(() => globalThis.__chiavi)));
  console.log('DIAG', JSON.stringify(await page.evaluate(() => ({
    righe: [...document.querySelectorAll('.dash-fuori')].map((r) => [r.dataset.compito, r.querySelectorAll('li').length, r.textContent]),
    bolle: [...document.querySelectorAll('.dash-bubble')].map((b) => b.textContent.slice(0, 160)),
  }))));
  const riga = page.locator('.dash-fuori').last();
  await expect(riga).toBeVisible({ timeout: 20_000 });
  await riga.locator('.dash-fuori-tasto').click();
  await expect(riga.locator('.dash-fuori-elenco li')).toHaveCount(2);
  await expect(riga.locator('.dash-fuori-elenco li').nth(0)).toContainText('Grassetto');
  await expect(page.locator('.dash-fuori')).toHaveCount(1);
});
