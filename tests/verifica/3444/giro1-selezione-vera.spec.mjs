// Verifica #3444 giro 1: la selezione fatta col mouse (l'anticipo alla selezione, non solo quello del tasto destro),
// coi modelli predefiniti e coi rifiuti che il servizio manda davvero.

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const CREDITO = JSON.stringify({
  error: {
    message: 'Provider returned error', code: 400,
    metadata: { raw: JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.' } }), provider_name: 'Anthropic' },
  },
});
const PARAMETRO = JSON.stringify({
  error: {
    message: 'Provider returned error', code: 400,
    metadata: { raw: JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'thinking.budget_tokens: Input should be greater than or equal to 1024' } }), provider_name: 'Anthropic' },
  },
});
const GENERICO_404 = JSON.stringify({ error: { message: 'Not Found', code: 404 } });

const PAGINA = `<!doctype html><meta charset="utf-8"><title>Post</title>
<body style="font:20px sans-serif;padding:30px;margin:0">
<p id="p1">Il teorema di Pitagora vale per tutti i triangoli rettangoli del piano.</p>
<p id="p2">La fotosintesi clorofilliana trasforma la luce in energia chimica dentro le foglie.</p>
</body>`;

async function router(app, { predefiniti, corpo, status }) {
  await app.evaluate(async (_e, { predefiniti, corpo, status }) => {
    const C = globalThis.SN_CONST;
    const T = globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings(predefiniti
      ? { useDefaultModels: true, openWeightsOnly: false, apiKeys: { openrouter: 'k-test' } }
      : { useDefaultModels: false, openWeightsOnly: false, apiKeys: { openrouter: 'k-test' },
        modelRegistry: T.registry, models: { ...T.models, [C.ACTIONS.EXPLAIN]: 'deepseek-flash' } });
    globalThis.__chiamate = 0;
    globalThis.__rifiuta = true;
    const vero = globalThis.__fetchVero || globalThis.fetch;
    globalThis.__fetchVero = vero;
    globalThis.fetch = async (url, init) => {
      const u = String(url);
      if (/openrouter\.ai\/api\/v1\/models\/.+\/endpoints$/.test(u)) {
        const endpoints = [{ provider_name: 'Anthropic', tag: 'anthropic', supported_parameters: ['max_tokens', 'reasoning', 'tools', 'temperature'], max_completion_tokens: 65536 }];
        return new Response(JSON.stringify({ data: { endpoints } }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (!u.includes('openrouter.ai/api/v1/chat/completions')) return vero(url, init);
      globalThis.__chiamate += 1;
      if (globalThis.__rifiuta) return new Response(corpo, { status, headers: { 'content-type': 'application/json' } });
      const body = JSON.parse(init.body);
      if (body.stream) {
        const sse = `data: ${JSON.stringify({ provider: 'Anthropic', choices: [{ delta: { content: 'Spiegazione arrivata.' }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`;
        return new Response(sse, { status: 200, headers: { 'content-type': 'text/event-stream' } });
      }
      return new Response(JSON.stringify({ provider: 'Anthropic', choices: [{ message: { content: 'Spiegazione arrivata.' }, finish_reason: 'stop' }], usage: {} }), { status: 200, headers: { 'content-type': 'application/json' } });
    };
  }, { predefiniti, corpo, status });
}
const chiamate = (app) => app.evaluate(() => globalThis.__chiamate);

function punto(page, id, parola) {
  return page.evaluate(([i, w]) => {
    const nodo = document.getElementById(i).firstChild;
    const da = nodo.textContent.indexOf(w);
    const r = document.createRange();
    r.setStart(nodo, da); r.setEnd(nodo, da + w.length);
    const b = r.getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  }, [id, parola]);
}

async function apri(openTab, testServer) {
  const page = await testServer.openReady(openTab, PAGINA, { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  return page;
}

// Il cammino dell'owner: seleziona col mouse (parte l'anticipo), poi tasto destro sulla selezione.
async function selezionaEApri(page, app, id, parola) {
  const p = await punto(page, id, parola);
  const prima = await chiamate(app);
  await page.mouse.dblclick(p.x, p.y);
  await page.waitForTimeout(1500);
  await page.mouse.click(p.x, p.y, { button: 'right' });
  return { p, prima };
}

test('credito finito, selezione col mouse coi predefiniti: niente rosso; chiesta dice il credito e ha Riprova; la selezione dopo non paga', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await router(app, { predefiniti: true, corpo: CREDITO, status: 400 });
  const page = await apri(openTab, testServer);
  const menu = menuDi(page);
  const sezione = menu.locator('.sn-menu-inline-explain');
  const tasto = sezione.locator('.sn-menu-inline-chiedi-tasto');

  await selezionaEApri(page, app, 'p2', 'fotosintesi');
  await expect.poll(() => chiamate(app), { timeout: 20_000 }).toBeGreaterThan(0);
  await expect(tasto).toBeVisible({ timeout: 20_000 });
  await expect(tasto).toHaveText('Spiega');
  await expect(sezione).not.toHaveClass(/sn-menu-inline-error/);
  await expect(sezione).not.toContainText(/credito|non è riuscito|modello scelto/);
  const dopoPrima = await chiamate(app);

  // Un'altra selezione col mouse: l'anticipo è sospeso, nessuna chiamata, nessun rosso.
  await page.keyboard.press('Escape');
  await selezionaEApri(page, app, 'p1', 'Pitagora');
  await expect(tasto).toBeVisible({ timeout: 20_000 });
  await expect(sezione).not.toHaveClass(/sn-menu-inline-error/);
  await page.waitForTimeout(800);
  expect(await chiamate(app), 'sospeso: nessuna chiamata nuova alla seconda selezione').toBe(dopoPrima);

  // Chiesta: la causa vera, senza mandare a cambiare il modello scelto, e con Riprova.
  await tasto.click();
  await expect(sezione).toHaveClass(/sn-menu-inline-error/, { timeout: 20_000 });
  await expect(sezione).toContainText('il credito con cui Filo lo paga è finito');
  await expect(sezione).not.toContainText('modello scelto nelle Impostazioni');
  await expect(sezione.locator('.sn-msg-riprova')).toHaveText('Riprova');
  // Coi predefiniti una richiesta può fare più tentativi: conta solo che la chiesta sia partita.
  expect(await chiamate(app)).toBeGreaterThan(dopoPrima);
});

test('404 generico coi modelli predefiniti: chiesta, la frase non nomina il modello scelto', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await router(app, { predefiniti: true, corpo: GENERICO_404, status: 404 });
  const page = await apri(openTab, testServer);
  const sezione = menuDi(page).locator('.sn-menu-inline-explain');
  const tasto = sezione.locator('.sn-menu-inline-chiedi-tasto');
  await selezionaEApri(page, app, 'p2', 'fotosintesi');
  await expect(tasto).toBeVisible({ timeout: 20_000 });
  await expect(sezione).not.toHaveClass(/sn-menu-inline-error/);
  await tasto.click();
  await expect(sezione).toHaveClass(/sn-menu-inline-error/, { timeout: 20_000 });
  await expect(sezione).not.toContainText('modello scelto nelle Impostazioni');
  await expect(sezione).toContainText(/Filo non è riuscito a rispondere|Riprova tra poco/);
  await expect(sezione.locator('.sn-msg-riprova')).toHaveText('Riprova');
});

test('parametro rifiutato con un modello scelto: chiesta, è un errore di Filo e non manda a cambiare modello', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await router(app, { predefiniti: false, corpo: PARAMETRO, status: 400 });
  const page = await apri(openTab, testServer);
  const sezione = menuDi(page).locator('.sn-menu-inline-explain');
  const tasto = sezione.locator('.sn-menu-inline-chiedi-tasto');
  await selezionaEApri(page, app, 'p2', 'fotosintesi');
  await expect(tasto).toBeVisible({ timeout: 20_000 });
  await tasto.click();
  await expect(sezione).toHaveClass(/sn-menu-inline-error/, { timeout: 20_000 });
  await expect(sezione).toContainText('errore di Filo');
  await expect(sezione).not.toContainText('modello scelto nelle Impostazioni');
  await expect(sezione).not.toContainText('altro modello');
});
