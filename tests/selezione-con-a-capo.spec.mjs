// Il testo della selezione che il tasto destro passa alle sue azioni tiene gli a capo della pagina (#2633): un <br> o
// un confine di blocco non attacca le parole ai due lati, né nella spiegazione né in Cerca.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const PAGINA = `<!doctype html><meta charset="utf-8"><body style="padding:40px;font:18px sans-serif">
<p id="ind">Via Roma 12<br>20121 Milano</p>
<ul id="el"><li>Mele</li><li>Pere</li><li>Uva <b>nera</b></li></ul>
<p id="br-nascosto">Prima<span style="display:none"><br>nascosto</span>dopo</p>
</body>`;

async function spiegazioneFinta(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.EXPLAIN]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__spiegazioni = [];
    const finto = async ({ messages }) => {
      const t = JSON.stringify(messages);
      if (t.includes('ha selezionato un testo')) globalThis.__spiegazioni.push(t);
      return { text: 'Spiegazione di prova', model: 'finto', provider: 'openrouter', costEur: 0, usage: {} };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  });
}

const seleziona = (page, id) => page.evaluate((i) => getSelection().selectAllChildren(document.getElementById(i)), id);

async function spiegaAlTastoDestro(app, page, id) {
  await app.evaluate(() => { globalThis.__spiegazioni = []; });
  await seleziona(page, id);
  const inizio = Date.now();
  await page.locator(`#${id}`).click({ button: 'right', position: { x: 10, y: 8 } });
  await expect(menuDi(page).locator('.sn-menu .sn-menu-inline-explain')).toContainText('Spiegazione di prova', { timeout: 10_000 });
  const ms = Date.now() - inizio;
  await page.keyboard.press('Escape');
  return { prompt: (await app.evaluate(() => globalThis.__spiegazioni.join('\n'))), ms };
}

test('la spiegazione del tasto destro riceve la selezione con gli a capo, non le parole attaccate', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  await spiegazioneFinta(app);
  const page = await testServer.openReady(openTab, PAGINA, { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });

  const indirizzo = await spiegaAlTastoDestro(app, page, 'ind');
  await page.screenshot({ path: 'tests/.shots/selezione-con-a-capo-spiega.png' }).catch(() => {});
  expect(indirizzo.prompt).toContain('Via Roma 12 20121 Milano');
  expect(indirizzo.prompt).not.toContain('1220121');
  console.log(`[misura] spiegazione al tasto destro su un indirizzo: ${indirizzo.ms} ms`);

  const elenco = await spiegaAlTastoDestro(app, page, 'el');
  expect(elenco.prompt).toContain('Mele Pere Uva nera');
  expect(elenco.prompt).not.toMatch(/MelePere|PereUva/);

  // Un <br> dentro una parte nascosta non è un a capo che l'utente vede.
  const nascosto = await spiegaAlTastoDestro(app, page, 'br-nascosto');
  expect(nascosto.prompt).toContain('Primadopo');
  expect(nascosto.prompt).not.toContain('nascosto');
});

test('Cerca del tasto destro cerca l\'indirizzo con lo spazio dove la pagina va a capo', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const page = await testServer.openReady(openTab, PAGINA);
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await app.evaluate(async ({ webContents }, url) => {
    const ses = webContents.getAllWebContents().find((w) => w.getURL() === url).session;
    ses.protocol.handle('https', async (req) => (/(^|\.)google\.com$/.test(new URL(req.url).hostname)
      ? new Response('<!doctype html><title>risultati</title><p>risultati</p>', { headers: { 'content-type': 'text/html' } })
      : new Response('', { status: 404 })));
  }, page.url());
  const cercato = () => app.evaluate(({ webContents }) => {
    const w = webContents.getAllWebContents().find((x) => /google\.com\/search/.test(x.getURL()));
    return w ? new URL(w.getURL()).searchParams.get('q') : null;
  });

  await seleziona(page, 'ind');
  await page.locator('#ind').click({ button: 'right', position: { x: 10, y: 8 } });
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible({ timeout: 8_000 });
  await menu.voce('Cerca').first().click();
  await expect.poll(cercato, { timeout: 15_000 }).toBe('Via Roma 12 20121 Milano');
});
