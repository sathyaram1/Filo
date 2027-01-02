// #1589.9, giro 4, r1 — una foto o un audio aperti da una pagina di sanità in una pagina di Filo: la loro scheda non porta
// il nome del file al modello del messaggio che la home scrive da sola.

import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { musica } from '../../helpers/audioDiProva.mjs';

const SANITA = 'fascicolosanitario.regione-di-prova.test';
test.use({ hostInPiu: [SANITA] });

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

async function soloLaHome(app) {
  await home(app);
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

const titoli = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoTabs)
  .flatMap((w) => w._filoTabs.tabs.map((t) => t.title)));

async function messaggioDellaHome(app) {
  await app.evaluate(() => globalThis.SN_FILO_MEMORY.addNotification({ kind: 'info', text: 'Aggiornamento pronto' }));
  await expect.poll(() => app.evaluate(() => globalThis.__home.length), { timeout: 15_000 }).toBeGreaterThan(0);
  return app.evaluate(() => globalThis.__home.at(-1));
}

test('r1: la scheda di una foto presa da una pagina di sanità va al modello della home senza il nome della foto', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await soloLaHome(app);
  const page = await openTab(testServer.html(`<!doctype html><title>Radiografie</title><body style="margin:0;padding:40px">
    <img id="foto" alt="Radiografia torace Mario Rossi" src="${PNG}" style="width:160px;height:120px;display:block"></body>`).replace('127.0.0.1', SANITA));
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 15_000 });
  await page.locator('#foto').click({ button: 'right' });
  await menuDi(page).scegli('Modifica');
  await expect.poll(() => titoli(app), { timeout: 15_000 }).toContain('Radiografia torace Mario Rossi');
  const prompt = await messaggioDellaHome(app);
  expect(prompt).toContain('Aggiornamento pronto');
  expect(prompt.includes('Mario Rossi'), 'il nome della foto è arrivato al modello della home').toBe(false);
});

test('r1: la scheda di un audio aperto da un collegamento di sanità va al modello della home senza il nome del file', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const suono = Buffer.from(musica(5, { nota: 330 }));
  const server = createServer((q, r) => {
    if (q.url.includes('.wav')) { r.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': suono.length }); r.end(suono); return; }
    r.writeHead(200, { 'Content-Type': 'text/html' });
    r.end('<title>Vocali</title><a id="v" href="/Ecografia_Mario_Rossi.wav">ascolta</a>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    await soloLaHome(app);
    const page = await openTab(`http://${SANITA}:${server.address().port}/`);
    await page.locator('#v').click();
    await expect.poll(() => titoli(app), { timeout: 20_000 }).toContain('Ecografia_Mario_Rossi');
    const prompt = await messaggioDellaHome(app);
    expect(prompt).toContain('Aggiornamento pronto');
    expect(prompt.includes('Mario_Rossi'), 'il nome dell’audio è arrivato al modello della home').toBe(false);
  } finally {
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
  }
});
