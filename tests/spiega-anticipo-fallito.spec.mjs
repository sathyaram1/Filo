// #3444: la spiegazione che il tasto destro prepara da sola, se il servizio la rifiuta, non scrive un errore rosso: al suo
// posto c'è «Spiega». L'errore lo vede chi la chiede, con «Riprova». Dopo un rifiuto che non passa da solo la sezione
// non riparte a ogni apertura finché una risposta non arriva. Il router è un finto nel main che risponde 400.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi, superficieDelMenu } from './helpers/menuContestuale.mjs';

// Il menu sta nello strato sopra la scheda: la foto è sua, la pagina sotto non lo mostra.
const foto = (page, nome) => superficieDelMenu(page).screenshot({ path: `tests/.shots/${nome}.png` }).catch(() => {});

const SHOTS = 'tests/.shots';
// Il credito del produttore finito, come lo passa il router: un 400 col corpo del produttore in metadata.raw.
const CREDITO = JSON.stringify({
  error: {
    message: 'Provider returned error', code: 400,
    metadata: { raw: JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.' } }), provider_name: 'Anthropic' },
  },
});

async function routerFinto(app) {
  await app.evaluate(async (_e, credito) => {
    const C = globalThis.SN_CONST;
    const T = globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, openWeightsOnly: false, apiKeys: { openrouter: 'k-test' },
      modelRegistry: T.registry, models: { ...T.models, [C.ACTIONS.EXPLAIN]: 'deepseek-flash' },
    });
    globalThis.__chiamateSpiega = 0;
    globalThis.__routerRifiuta = true;
    const vero = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      const u = String(url);
      if (/openrouter\.ai\/api\/v1\/models\/.+\/endpoints$/.test(u)) {
        const endpoints = [{ provider_name: 'DeepInfra', tag: 'deepinfra', supported_parameters: ['max_tokens', 'reasoning', 'tools'], max_completion_tokens: 65536 }];
        return new Response(JSON.stringify({ data: { endpoints } }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (!u.includes('openrouter.ai/api/v1/chat/completions')) return vero(url, init);
      globalThis.__chiamateSpiega += 1;
      if (globalThis.__routerRifiuta) return new Response(credito, { status: 400, headers: { 'content-type': 'application/json' } });
      const body = JSON.parse(init.body);
      if (body.stream) {
        const sse = `data: ${JSON.stringify({ provider: 'DeepInfra', choices: [{ delta: { content: 'Spiegazione arrivata.' }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`;
        return new Response(sse, { status: 200, headers: { 'content-type': 'text/event-stream' } });
      }
      return new Response(JSON.stringify({ provider: 'DeepInfra', choices: [{ message: { content: 'Spiegazione arrivata.' }, finish_reason: 'stop' }], usage: {} }), { status: 200, headers: { 'content-type': 'application/json' } });
    };
  }, CREDITO);
}
const chiamate = (app) => app.evaluate(() => globalThis.__chiamateSpiega);

async function seleziona(page, da, a) {
  await page.evaluate(([da, a]) => {
    const n = document.querySelector('#t').firstChild;
    const r = document.createRange();
    r.setStart(n, da); r.setEnd(n, a);
    const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
  }, [da, a]);
}

test('spiegazione partita da sola e rifiutata: niente rosso, «Spiega» la chiede, l’errore ha «Riprova»; non riparte finché non arriva', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await routerFinto(app);
  const page = await testServer.openReady(openTab, '<!doctype html><meta charset="utf-8"><title>Post</title>'
    + '<p id="t" style="font:18px sans-serif;margin:120px 40px">La fotosintesi trasforma la luce in zuccheri dentro le foglie.</p>');
  const menu = menuDi(page);
  const sezione = menu.locator('.sn-menu-inline-explain');
  const tasto = sezione.locator('.sn-menu-inline-chiedi-tasto');

  // Selezione e tasto destro: la richiesta parte da sola e il servizio la rifiuta.
  await seleziona(page, 3, 14);
  await page.locator('#t').click({ button: 'right', position: { x: 60, y: 8 } });
  await expect.poll(() => chiamate(app), { timeout: 20_000 }).toBeGreaterThan(0);
  await expect(sezione).not.toHaveClass(/sn-menu-inline-loading/, { timeout: 20_000 });
  await page.waitForTimeout(400);
  // Prima delle asserzioni: su main la stessa foto mostra il rosso di prima.
  await page.screenshot({ path: `${SHOTS}/3444-anticipo-fallito.png` }).catch(() => {});
  await expect(tasto).toBeVisible();
  await expect(tasto).toHaveText('Spiega');
  await expect(sezione).not.toHaveClass(/sn-menu-inline-error/);
  await expect(sezione).not.toContainText(/credito|non è riuscito|modello scelto/);

  // Chiesta: l'errore dice la causa vera e ha «Riprova».
  await tasto.click();
  await expect(sezione).toHaveClass(/sn-menu-inline-error/, { timeout: 20_000 });
  await expect(sezione).toContainText('il credito con cui Filo lo paga è finito');
  await expect(sezione).not.toContainText('modello scelto nelle Impostazioni');
  const riprova = sezione.locator('.sn-msg-riprova');
  await expect(riprova).toHaveText('Riprova');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/3444-errore-chiesto.png` }).catch(() => {});

  // «Riprova» rifà la richiesta e, rifiutata ancora, rimette lo stesso errore.
  const primaDiRiprova = await chiamate(app);
  await riprova.click();
  await expect.poll(() => chiamate(app), { timeout: 20_000 }).toBeGreaterThan(primaDiRiprova);
  await expect(sezione.locator('.sn-msg-riprova')).toBeVisible({ timeout: 20_000 });
  await expect(sezione).toContainText('il credito con cui Filo lo paga è finito');

  // Riaperto su un'altra selezione: l'anticipo è sospeso, non parte nessuna richiesta e non c'è rosso.
  await page.keyboard.press('Escape');
  const sospese = await chiamate(app);
  await seleziona(page, 15, 30);
  await page.locator('#t').click({ button: 'right', position: { x: 160, y: 8 } });
  await expect(tasto).toBeVisible({ timeout: 20_000 });
  await expect(sezione).not.toHaveClass(/sn-menu-inline-error/);
  await page.waitForTimeout(800);
  expect(await chiamate(app), 'sospesa: la sezione aspetta il clic').toBe(sospese);

  // Il servizio torna a rispondere: chiesta arriva, e da lì le sezioni ripartono da sole.
  await app.evaluate(() => { globalThis.__routerRifiuta = false; });
  await tasto.click();
  await expect(sezione).toContainText('Spiegazione arrivata.', { timeout: 20_000 });
  await page.keyboard.press('Escape');
  const dopo = await chiamate(app);
  await seleziona(page, 31, 50);
  await page.locator('#t').click({ button: 'right', position: { x: 300, y: 8 } });
  await expect(sezione).toContainText('Spiegazione arrivata.', { timeout: 20_000 });
  expect(await chiamate(app)).toBeGreaterThan(dopo);
});
