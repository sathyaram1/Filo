// #1509 — Gli avvisi di Filo che non riguardano la pagina (crediti, fuori politica, allegati non saliti) stanno nella barra
// della finestra, non nel documento del sito davanti: il sito non li legge. Sentinella: tests/unit/avvisiDiFiloNellaBarra.test.mjs.

import { test, expect } from './fixtures/electron.mjs';
import { nelMondoDiFilo, statoDi, scrivi, clicca } from './helpers/riquadri.mjs';

// Lo script del sito: annota ogni nodo che entra nel suo documento e cerca col trova del browser.
const SITO = `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;padding:40px;font:16px sans-serif">
<p>Una pagina qualunque.</p>
<script>
  window.__nodi = [];
  new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) window.__nodi.push(n.outerHTML || n.textContent || ''); })
    .observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  window.trova = (s) => { try { getSelection().removeAllRanges(); } catch (_) {} return window.find(s, false, false, true); };
  window.visto = () => window.__nodi.join(' ') + ' ' + document.documentElement.outerHTML;
</script></body></html>`;

const davanti = (app) => app.evaluate(({ BrowserWindow }) => {
  const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
  win.show();
  win.focus();
  return BrowserWindow.getFocusedWindow() === win;
});
const avvisoNellaBarra = (shell, testo) => shell.locator('.shell-notif').filter({ hasText: testo });

// Nel sito non c'è: né un avviso di Filo nel suo documento (anche nei riquadri chiusi), né il testo, né col trova.
async function nienteNelSito(app, p, parola) {
  expect(await nelMondoDiFilo(app, p, () => !!globalThis.SN_FILO_UI._test.trova('.sn-toast'))).toBe(false);
  expect(await p.evaluate(() => window.visto())).not.toContain(parola);
  expect(await p.evaluate((s) => window.trova(s), parola)).toBe(false);
}

test('credito della chiave finito e risposta fuori politica: l’avviso è nella barra coi suoi tasti, il sito davanti non lo vede', async ({ app, shell, avvisi, openTab, testServer }) => {
  test.setTimeout(90_000);
  const p = await testServer.openReady(openTab, SITO);
  await expect.poll(() => davanti(app), { timeout: 10_000 }).toBe(true);

  await app.evaluate(() => globalThis.SN_WALLET_MAIN.tettoRaggiunto({ keySource: 'own' }));
  const crediti = avvisoNellaBarra(shell, /chiave/i);
  await expect(crediti).toHaveCount(1, { timeout: 10_000 });
  const pagina = await app.evaluate(() => globalThis.SN_CHAT_ERRORS.rimedioPagina({ keyRefused: true }).label);
  await expect(crediti.locator('.shell-notif-action', { hasText: pagina })).toHaveCount(1);
  await p.waitForTimeout(500);
  await nienteNelSito(app, p, 'chiave');

  await app.evaluate(() => {
    const M = globalThis.SN_MSG.MSG;
    globalThis.SN_AVVISI_FUORI_POLITICA.avvisa('excluded|zibaldone1509', () => ({
      messaggio: { type: M.SHOW_TOAST, text: 'Ha risposto Zibaldone1509, che hai escluso', duration: 8000, segnala: 'Segnalazione zibaldone1509 già scritta' },
    }));
  });
  const fuori = avvisoNellaBarra(shell, 'Zibaldone1509');
  await expect(fuori).toHaveCount(1, { timeout: 10_000 });
  expect(await app.evaluate(() => globalThis.SN_AVVISI_FUORI_POLITICA.inAttesa().length), 'mostrato: non resta in coda').toBe(0);
  await p.waitForTimeout(500);
  await nienteNelSito(app, p, 'Zibaldone1509');

  // «Segnala» apre la segnalazione già scritta in una home nuova, non nel sito. L'avviso si vede nella vista degli avvisi.
  const vista = await avvisi();
  const carta = vista.locator('.shell-notif.show', { hasText: 'Zibaldone1509' });
  await expect(carta).toBeVisible({ timeout: 10_000 });
  await vista.screenshot({ path: 'tests/.shots/1509-avviso-di-filo-nella-barra.png' }).catch(() => {});
  await carta.locator('.shell-notif-action', { hasText: 'Segnala' }).click();
  const segnalazioneAperta = async () => {
    for (const w of app.windows().filter((x) => x.url().startsWith('filo://newtab'))) {
      try { if (/zibaldone1509 già scritta/.test(await w.locator('.sn-fb-text').inputValue({ timeout: 300 }))) return true; } catch (_) {}
    }
    return false;
  };
  await expect.poll(segnalazioneAperta, { timeout: 15_000 }).toBe(true);
  expect(await p.evaluate(() => window.visto())).not.toContain('zibaldone1509');
});

test('un allegato del feedback che non sale: l’avviso è nella barra, non nella pagina davanti', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  await app.evaluate(() => {
    globalThis.SN_FEEDBACK.submit = async () => ({ id: 'fb-1509', seq: 1, failed: [{ name: 'quaderno1509.png', reason: 'rifiutato dal deposito', permanente: true }] });
  });
  const p = await testServer.openReady(openTab, SITO);
  await expect.poll(() => davanti(app), { timeout: 10_000 }).toBe(true);
  await nelMondoDiFilo(app, p, () => globalThis.SN_FEEDBACK_UI.open());
  await expect.poll(() => statoDi(app, p, '.sn-fb-text')).not.toBeNull();
  await scrivi(app, p, '.sn-fb-text', 'Il pulsante non risponde');
  await clicca(app, p, '.sn-fb-send');
  const avviso = avvisoNellaBarra(shell, 'senza un allegato');
  await expect(avviso).toHaveCount(1, { timeout: 20_000 });
  await p.waitForTimeout(500);
  await nienteNelSito(app, p, 'allegato');
});
