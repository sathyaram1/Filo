// #1589.9, giro 3 — le schede aperte nel messaggio che la home scrive da sola. r1: un referto che il portale apre in una
// scheda sua (blob:, about:blank) porta il titolo al modello. r2: dove il livello chiede prima, della rete di casa parte
// il nome del sito.

import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';

const SANITA = 'fascicolosanitario.regione-di-prova.test';
test.use({ hostInPiu: [SANITA] });

async function modelloHome(app) {
  await app.evaluate(async ({ BrowserWindow, powerMonitor }) => {
    BrowserWindow.getFocusedWindow = () => BrowserWindow.getAllWindows().find((w) => w._filoTabs) || null;
    powerMonitor.getSystemIdleTime = () => 0;
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.FILO_DASHBOARD]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__home = [];
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages }) => {
      const tutto = messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n');
      if (!tutto.includes('preparare la dashboard')) throw new Error('solo la home ha un modello finto');
      globalThis.__home.push(tutto);
      return { text: JSON.stringify({ message: 'Ciao.', suggestions: [] }), model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
  });
}
// Le righe delle schede aperte, come le legge il modello della home dopo un avviso qualunque.
async function schedeNelPrompt(app) {
  const prima = await app.evaluate(() => globalThis.__home.length);
  await app.evaluate(() => globalThis.SN_FILO_MEMORY.addNotification({ kind: 'info', text: 'Aggiornamento pronto' }));
  await expect.poll(() => app.evaluate(() => globalThis.__home.length), { timeout: 15_000 }).toBeGreaterThan(prima);
  const prompt = await app.evaluate(() => globalThis.__home.at(-1));
  return prompt.split('\n').filter((r) => /^\d+\. .*ultima attività/.test(r)).join('\n');
}
const titoli = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoTabs)
  .flatMap((w) => w._filoTabs.tabs.map((t) => t.title)));

for (const [come, apri] of [
  ['blob', "window.open(URL.createObjectURL(new Blob(['<title>Referto Mario Rossi</title><p>Esito'], { type: 'text/html' })))"],
  ['about:blank', "const w = window.open('', '_blank'); w.document.write('<title>Referto Mario Rossi</title><p>Esito'); w.document.close()"],
]) {
  test(`r1: il referto che il portale apre in una scheda sua (${come}) non porta il titolo al modello della home`, async ({ app, openTab, testServer }) => {
    test.setTimeout(90_000);
    await home(app);
    await modelloHome(app);
    const page = await openTab(testServer.html(`<!doctype html><title>Portale</title><body style="padding:40px">
      <button id="b">Vedi il referto</button><script>document.getElementById('b').onclick = () => { ${apri}; };</script></body>`).replace('127.0.0.1', SANITA));
    await page.locator('#b').click();
    await expect.poll(() => titoli(app), { timeout: 15_000 }).toContain('Referto Mario Rossi');
    const schede = await schedeNelPrompt(app);
    expect(schede).toContain(SANITA);
    expect(schede).not.toContain('Mario Rossi');
  });
}

test('r2: a «Chiedi sulle delicate» e a «Chiedi sempre» la scheda del router non porta il suo indirizzo al modello della home', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await home(app);
  await modelloHome(app);
  const page = await openTab(testServer.html('<!doctype html><title>Router</title><body style="padding:40px"><input id="p" type="password" style="width:200px;height:30px"></body>'));
  await page.locator('#p').click();
  const casa = new URL(page.url()).hostname;
  for (const livello of ['anticipo', 'delicate', 'sempre']) {
    await app.evaluate((_e, livello) => globalThis.SN_STORAGE.updateSettings({ security: { privacy: { livello } } }), livello);
    expect.soft(await schedeNelPrompt(app), livello).not.toContain(casa);
  }
});
