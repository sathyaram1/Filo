// #663 — la frase che spiega perché Filo non può rispondere è scritta una
// volta sola e deve arrivare INTERA a ogni superficie, con la strada per
// toglierlo di mezzo. Prima ogni riquadro decideva per conto suo: la chat
// della home la mostrava col tasto «Apri Crediti», il riquadro della
// spiegazione su una pagina web stampava la riga grezza del servizio
// («OpenRouter 402: {…}»), e l'Aiuto nominava la pagina Crediti senza portarci.

import { test, expect } from './fixtures/electron.mjs';
import { statoDi, clicca, paginaDellAiuto } from './helpers/riquadri.mjs';

// Sui siti la spiegazione sta in uno shadow root chiuso (#1071): la bolla si legge dal mondo dei content script.
const BOLLA = '.sn-popup .sn-msg-assistant .sn-msg-text';
const testoBolla = async (app, page) => (await statoDi(app, page, BOLLA))?.testo || '';
const rimedioVisibile = async (app, page) => !!(await statoDi(app, page, '.sn-popup .sn-msg-rimedio'))?.visibile;

const PAGINA = '<!doctype html><meta charset="utf-8"><title>Pagina</title><p id="p">Una frase con dentro la parola sonda.</p>';

async function configModelli(app, chiave) {
  await app.evaluate(async (_e, k) => {
    const C = globalThis.SN_CONST;
    const D = globalThis.__filoDefaults;
    const orig = globalThis.__filoDefaultsOrigGet || D.get;
    globalThis.__filoDefaultsOrigGet = orig;
    const models = {};
    for (const a of Object.values(C.ACTIONS)) models[a] = 'testo';
    D.get = () => ({
      ...orig(), provider: 'openrouter', models,
      modelRegistry: { testo: { provider: 'openrouter', model: 'deepseek/deepseek-v4-flash-0731' } },
      ...(k ? {} : { apiKeys: {} }),
    });
    await globalThis.SN_STORAGE.updateSettings({ apiKeys: { openrouter: k }, openWeightsOnly: false });
  }, chiave);
}

// Il fornitore risponde 402: i crediti del giorno sono finiti, che capita a
// chiunque usi Filo coi crediti di Filo.
async function creditiFiniti(app) {
  await app.evaluate(async () => {
    const P = globalThis.SN_PROVIDER_OPENROUTER;
    const boom = () => {
      const e = new Error('OpenRouter 402: {"error":{"message":"Insufficient credits"}}');
      e.status = 402; e.provider = 'openrouter';
      throw e;
    };
    globalThis.SN_PROVIDER_OPENROUTER = { ...P, streamComplete: boom, complete: boom };
  });
}

// La strada dell'utente: selezione più la scorciatoia della spiegazione, la
// stessa che aziona il menu del tasto destro. Dalla pagina i moduli di Filo non
// si vedono (vivono nel mondo isolato del preload), quindi il comando arriva
// dal main come glielo manda la scorciatoia vera.
async function chiediSpiegazione(app, page) {
  await page.evaluate(() => {
    const n = document.getElementById('p').firstChild;
    const r = document.createRange();
    r.setStart(n, 26); r.setEnd(n, 31);
    const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
  });
  await comandoAllaPagina(app, { type: 'shortcut_triggered', command: 'explain-selection' });
}

async function comandoAllaPagina(app, msg) {
  await app.evaluate(({ BrowserWindow }, m) => {
    for (const w of BrowserWindow.getAllWindows()) {
      if (!w._filoTabs) continue;
      for (const t of w._filoTabs.tabs) {
        const wc = t.view.webContents;
        if (!wc.getURL().startsWith('http')) continue;
        wc.mainFrame.send('filo:broadcast', m);
      }
    }
  }, msg);
}

test('credito della chiave finito: il riquadro della spiegazione lo dice, non mostra la riga grezza del servizio', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  await configModelli(app, 'k-test');
  await creditiFiniti(app);
  const page = await testServer.openReady(openTab, PAGINA);
  await chiediSpiegazione(app, page);

  await expect.poll(() => testoBolla(app, page), { timeout: 40_000 }).toMatch(/non ha più credito/i);
  expect(await testoBolla(app, page)).not.toContain('402');
  expect(await testoBolla(app, page)).not.toMatch(/insufficient/i);
  // Il rimedio sta in Uso di Filo: da un sito qualunque ci si deve poter
  // andare, come fa la chat della home.
  await expect.poll(() => rimedioVisibile(app, page), { timeout: 10_000 }).toBe(true);
});

test('nessuna chiave: il riquadro della spiegazione dice cosa manca e porta a Uso di Filo', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  await configModelli(app, '');
  const page = await testServer.openReady(openTab, PAGINA);
  await chiediSpiegazione(app, page);

  await expect.poll(() => testoBolla(app, page), { timeout: 40_000 }).toMatch(/il tuo accesso|in lista/i);

  // Il tasto non descrive il problema: lo toglie. Cliccarlo apre la pagina.
  await expect.poll(() => rimedioVisibile(app, page), { timeout: 10_000 }).toBe(true);
  await clicca(app, page, '.sn-popup .sn-msg-rimedio');
  await expect.poll(
    () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
      .flatMap((w) => (w._filoTabs ? w._filoTabs.tabs : []))
      .map((t) => t.view.webContents.getURL())
      .some((u) => u.startsWith('filo://credits'))),
    { timeout: 15_000 },
  ).toBe(true);
});

test('senza chiave, l’Aiuto su una pagina web dice cosa manca e porta a Uso di Filo', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  await configModelli(app, '');
  const page = await testServer.openReady(openTab, PAGINA);
  await comandoAllaPagina(app, { type: 'top_frame_command', surface: 'help' });
  const aiuto = await paginaDellAiuto(app, page);
  await aiuto.waitForSelector('.sn-sidebar-input textarea', { timeout: 20_000 });
  await aiuto.fill('.sn-sidebar-input textarea', 'cosa posso fare qui?');
  await aiuto.press('.sn-sidebar-input textarea', 'Enter');

  const bolla = aiuto.locator('.sn-sidebar-msg-error').last();
  await expect(bolla).toBeVisible({ timeout: 30_000 });
  await expect(bolla).toContainText(/il tuo accesso|in lista/i, { timeout: 15_000 });

  const via = aiuto.locator('.sn-sidebar-choice').filter({ hasText: /uso di filo/i });
  await expect(via.first()).toBeVisible({ timeout: 10_000 });
  await via.first().click();
  await expect.poll(
    () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
      .flatMap((w) => (w._filoTabs ? w._filoTabs.tabs : []))
      .map((t) => t.view.webContents.getURL())
      .some((u) => u.startsWith('filo://credits'))),
    { timeout: 15_000 },
  ).toBe(true);
});
