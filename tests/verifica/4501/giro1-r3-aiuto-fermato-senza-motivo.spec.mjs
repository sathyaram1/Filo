// L'Aiuto, aperto sopra una pagina: un'azione fermata dal guardiano dice perché, e al secondo blocco compare il riquadro,
// come nella chat della home.
import { test, expect } from '../../fixtures/electron.mjs';
import { CONFIRM_HOST } from '../../helpers/confirm.mjs';

const MOTIVO = 'Non avevi chiesto di segnalarlo.';

async function prepara(app) {
  await app.evaluate(async (_e, motivo) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.GUARDIANO]: 'deepseek-flash', [C.ACTIONS.HELP]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.SN_FEEDBACK.submit = async () => ({ id: 'finto' });
    const finto = async ({ attempts, messages }) => {
      const sistema = typeof messages[0].content === 'string' ? messages[0].content : JSON.stringify(messages[0].content);
      const text = sistema.startsWith('Sei il guardiano di Filo') ? JSON.stringify({ esito: 'blocca', motivo }) : '{}';
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [], finishReason: 'stop', text };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  }, MOTIVO);
}
const azione = { type: 'INVIA_FEEDBACK', testo: 'Lo schermo intero lascia la barra in alto', titolo: 'Schermo intero' };

test('r3 nell\'Aiuto la riga di un\'azione fermata dice il motivo', async ({ app, openTab }) => {
  const page = await openTab('filo://newtab/');
  await prepara(app);
  await page.evaluate(() => window.SN_SIDEBAR.open());
  await page.evaluate((a) => { window.__filoSidebarTest.runFiloAction(a); }, azione);
  const riga = page.locator('.sn-sidebar-log').last();
  await expect(riga).toBeVisible({ timeout: 15_000 });
  await expect(riga).toContainText(/non (me l')?avevi chiesto/i);
});

test('r3 nell\'Aiuto, se l\'utente insiste, compare il riquadro e può dire di sì', async ({ app, openTab }) => {
  const page = await openTab('filo://newtab/');
  await prepara(app);
  const manda = (parole) => page.evaluate(({ a, p }) => chrome.runtime.sendMessage({ type: 'filo_run_action', action: a, parole: p }), { a: azione, p: parole });
  await manda(['segnala che lo schermo intero lascia la barra']);
  const r = await manda(['segnala che lo schermo intero lascia la barra', 'sì, mandala proprio così']);
  expect(r.needsConfirm, 'il secondo blocco lascia decidere l\'utente').toBe(2);
  await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
});
