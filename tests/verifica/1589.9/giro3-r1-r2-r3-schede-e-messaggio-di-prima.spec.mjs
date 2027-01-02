// #1589.9, giro 3. r1: una pagina di sanità in una scheda aperta dal sito (blob:, about:blank) o nel riquadro di un altro
// sito non conta come delicata. r2: dove il livello chiede prima, della rete di casa parte il nome del sito. r3: la frase
// di prima torna al modello dopo un giro senza messaggio.

import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const SANITA = 'fascicolosanitario.regione-di-prova.test';
const NEUTRO = 'sito-qualunque.test';
test.use({ hostInPiu: [SANITA, NEUTRO] });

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

async function modelloDelCorrettore(app) {
  await app.evaluate(async () => {
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test', tavily: '' },
      models: { ...globalThis.SN_TEST_MODELS.models }, modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__mandato = [];
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ messages }) => {
      globalThis.__mandato.push(JSON.stringify(messages));
      return { text: '[famigla][famiglia][Manca una i.][errore]', model: 'stub', provider: 'openrouter', usage: {} };
    };
  });
}
const mandatiColNome = (app) => app.evaluate(() => globalThis.__mandato.filter((m) => m.includes('Mario Rossi')).length);

test('r1: in un riquadro di sanità dentro un altro sito, il tasto destro su una parola non manda il testo al modello', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await modelloDelCorrettore(app);
  const dentro = testServer.html('<!doctype html><title>Prenota</title><body style="margin:0;padding:30px"><input id="riga" lang="it" style="width:600px;font:22px monospace">').replace('127.0.0.1', SANITA);
  const page = await openTab(testServer.html(`<!doctype html><title>Comune</title><body style="margin:0"><iframe src="${dentro}" style="width:900px;height:400px;border:0"></iframe>`).replace('127.0.0.1', NEUTRO));
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 15_000 });
  const riga = page.frameLocator('iframe').locator('#riga');
  await riga.click();
  await page.keyboard.type('esami Mario Rossi famigla ', { delay: 15 });
  await riga.click({ button: 'right', position: { x: 13.2 * 21, y: 14 } });
  await expect(menuDi(page).voce('Controlla')).toHaveCount(1, { timeout: 10_000 });
  expect(await mandatiColNome(app)).toBe(0);
});

test('r1: in un modulo che il portale apre in una scheda sua, il tasto destro su una parola non manda il testo al modello', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await modelloDelCorrettore(app);
  const page = await openTab(testServer.html(`<!doctype html><title>Portale</title><body style="padding:40px"><button id="b">Apri il modulo</button>
    <script>document.getElementById('b').onclick = () => window.open(URL.createObjectURL(new Blob(['<title>Modulo</title><body style="margin:0;padding:30px"><input id="riga" lang="it" style="width:600px;font:22px monospace;display:block">'], { type: 'text/html' })));</script></body>`).replace('127.0.0.1', SANITA));
  const arriva = page.context().waitForEvent('page', { timeout: 15_000 });
  await page.locator('#b').click();
  const modulo = await arriva;
  await modulo.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 15_000 });
  await modulo.locator('#riga').click();
  await modulo.keyboard.type('esami Mario Rossi famigla ', { delay: 15 });
  // «famigla» comincia al diciottesimo carattere, largo circa 13 px.
  await modulo.locator('#riga').click({ button: 'right', position: { x: 13.2 * 21, y: 14 } });
  await expect(menuDi(modulo).voce('Controlla')).toHaveCount(1, { timeout: 10_000 });
  expect(await app.evaluate(() => globalThis.__mandato.filter((m) => m.includes('Mario Rossi')).length)).toBe(0);
});

test('r3: stretto il livello, il messaggio che Filo aveva scritto prima non torna al modello nemmeno dopo un giro senza messaggio', async ({ app }) => {
  test.setTimeout(90_000);
  await home(app);
  await modelloHome(app);
  await app.evaluate(() => {
    const vero = globalThis.SN_PROVIDERS.completeWithFallback;
    globalThis.SN_PROVIDERS.completeWithFallback = async (o) => ({ ...await vero(o), text: JSON.stringify({ message: globalThis.__frase, suggestions: [] }) });
    globalThis.__frase = 'Hai salvato gli esami di Mario Rossi.';
  });
  await schedeNelPrompt(app);
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_FILO_MEMORY.getDashboardCache())?.message)).toContain('Mario Rossi');
  await app.evaluate(() => { globalThis.__frase = ''; return globalThis.SN_STORAGE.updateSettings({ security: { privacy: { livello: 'sempre' } } }); });
  await schedeNelPrompt(app);
  expect(await app.evaluate(() => globalThis.__home.at(-1)), 'il primo giro dopo il cambio').not.toContain('Mario Rossi');
  await new Promise((r) => setTimeout(r, 1000));
  await schedeNelPrompt(app);
  expect(await app.evaluate(() => globalThis.__home.at(-1)), 'il giro dopo ancora').not.toContain('Mario Rossi');
});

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
