// #2557 giro 1 — «Copia il messaggio» su una risposta di Filo mette negli appunti tutte le forme, come le altre copie.

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const INDIRIZZO = 'https://ricette.test/pasta';

async function rispostaDiFilo(app, openTab) {
  await app.evaluate(async (_e, url) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] });
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages, onDelta }) => {
      const chat = !!messages[0] && String(messages[0].content || '').startsWith(C.PROMPTS.filoChatStatic());
      const text = chat ? `La ricetta è **qui**: [Pasta al forno](${url}), prova.` : '{}';
      if (chat) try { onDelta && onDelta(text); } catch (_) {}
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
    };
  }, INDIRIZZO);
  const home = await openTab('filo://newtab/');
  await expect(home.locator('#input')).toBeEditable({ timeout: 15_000 });
  await home.locator('#input').fill('una ricetta?');
  await home.locator('#input').press('Enter');
  const risposta = home.locator('#bubbles > .dash-bubble-filo', { hasText: 'Pasta al forno' });
  await expect(risposta).toBeVisible({ timeout: 20_000 });
  await expect(risposta).toHaveAttribute('data-key', /^m:/, { timeout: 10_000 });
  await expect(risposta.locator('a')).toHaveCount(1);
  return { home, risposta };
}

async function incollataInUnaMail(app, openTab, testServer) {
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toContain('Pasta al forno');
  const mail = await testServer.openReady(openTab, '<!doctype html><html><body style="padding:24px"><div id="ricco" contenteditable="true" style="min-height:60px;border:1px solid"></div></body></html>');
  await mail.locator('#ricco').click({ button: 'right' });
  await menuDi(mail).incolla.click();
  await expect(mail.locator('#ricco')).toContainText('Pasta al forno');
  await expect(mail.locator('#ricco a')).toHaveAttribute('href', INDIRIZZO, { timeout: 3_000 });
}

test('r1 il tasto Copia sotto la risposta porta il collegamento in una mail', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const { risposta } = await rispostaDiFilo(app, openTab);
  await risposta.hover();
  await risposta.locator('.dash-msg-azioni').getByRole('button', { name: 'Copia' }).click();
  await incollataInUnaMail(app, openTab, testServer);
});

test('r1 «Copia il messaggio» del tasto destro porta il collegamento in una mail', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const { home, risposta } = await rispostaDiFilo(app, openTab);
  await risposta.click({ button: 'right', position: { x: 8, y: 8 } });
  await menuDi(home).icona('copy').first().click();
  await incollataInUnaMail(app, openTab, testServer);
});
