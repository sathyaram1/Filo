// Dentro un turno (#1563.1, SPEC-CONTESTO § Gli esiti degli strumenti): il limite è il budget in token, non i 12 giri, e
// un esito oltre il tetto arriva a pagine col modo di chiedere il seguito. La logica pura: tests/unit/esitiAPagine.test.mjs.

import { test, expect } from './fixtures/electron.mjs';
import { home, chiedi } from './helpers/chatFinta.mjs';

// Il modello della chat a copione: `giro(n, messaggi)` dà la risposta del giro n (da 1) vedendo i messaggi che riceve.
async function modello(app, giro) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.FILO_CHAT_TRIAGE]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
  });
  await app.evaluate(async (_e, sorgente) => {
    const P = globalThis.SN_PROVIDERS;
    if (!globalThis.__giri_orig) globalThis.__giri_orig = { stream: P.streamCompleteWithFallback, secca: P.completeWithFallback };
    // eslint-disable-next-line no-new-func
    const giro = new Function(`return (${sorgente});`)();
    globalThis.__giri = [];
    const chat = async ({ attempts, messages, onDelta, onToolCall }) => {
      const n = globalThis.__giri.push(JSON.parse(JSON.stringify(messages)));
      const g = giro(n, messages) || {};
      const calls = g.toolCalls || [];
      for (const c of calls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      if (g.text) { try { onDelta && onDelta(g.text); } catch (_) {} }
      return {
        model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [],
        text: g.text || '', toolCalls: calls, finishReason: calls.length ? 'tool_calls' : 'stop',
      };
    };
    P.streamCompleteWithFallback = chat;
    P.completeWithFallback = async (o) => {
      if (Array.isArray(o.tools) && o.tools.length) return chat(o);
      return { model: o.attempts[0].model, provider: o.attempts[0].provider, usage: {}, text: '', toolCalls: [], finishReason: 'stop' };
    };
  }, giro.toString());
}

test.afterEach(async ({ app }) => {
  await app.evaluate(() => {
    const o = globalThis.__giri_orig;
    if (o) { globalThis.SN_PROVIDERS.streamCompleteWithFallback = o.stream; globalThis.SN_PROVIDERS.completeWithFallback = o.secca; }
  }).catch(() => {});
});

const esitiDelGiro = (app, n) => app.evaluate((_e, k) => globalThis.__giri[k - 1].filter((m) => m.role === 'tool').map((m) => String(m.content)), n);

test('quattordici giri di strumenti e poi la risposta: col budget di serie Filo non si ferma più al dodicesimo', async ({ app }) => {
  test.setTimeout(120_000);
  const page = await home(app);
  await modello(app, (n) => (n <= 14
    ? { toolCalls: [{ id: `k${n}`, name: 'CAPACITA_DETTAGLIO', arguments: '{"ids":["contatori-anonimi"]}' }] }
    : { text: 'Finito dopo quattordici passi.' }));
  const inizio = Date.now();
  await chiedi(page, 'leggi tutto quello che serve');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Finito dopo quattordici passi.' })).toBeVisible({ timeout: 60_000 });
  console.log(`[misura] 15 giri col modello finto: ${Date.now() - inizio} ms`);
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Mi sono fermato' })).toHaveCount(0);
  expect(await app.evaluate(() => globalThis.__giri.length)).toBe(15);
});

test('con un budget piccolo il turno si ferma prima di sforarlo, lo dice e «Continua» riparte con un budget nuovo', async ({ app }) => {
  test.setTimeout(120_000);
  const page = await home(app);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ contestoFilo: { budget: 100000 } }));
  await modello(app, (n, messaggi) => (JSON.stringify(messaggi).includes('continuare il lavoro che si era fermato')
    ? { text: 'Ripreso da dove ero.' }
    : { toolCalls: [{ id: `b${n}`, name: 'CAPACITA_DETTAGLIO', arguments: '{"ids":["contatori-anonimi"]}' }] }));
  await chiedi(page, 'non finire mai');
  const fermo = page.locator('.dash-bubble-filo', { hasText: 'Mi sono fermato' });
  await expect(fermo).toBeVisible({ timeout: 60_000 });
  const giri = await app.evaluate(() => globalThis.__giri.length);
  expect(giri, 'centomila token non bastano a dodici giri da una richiesta vera').toBeLessThan(12);
  await expect(fermo).toContainText(`Mi sono fermato dopo ${giri === 1 ? 'un passo' : `${giri} passi`} senza arrivare a una risposta.`);
  await fermo.locator('.dash-continua').click();
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Ripreso da dove ero.' })).toBeVisible({ timeout: 30_000 });
});

test('un documento più lungo del tetto arriva a pagine, e il modello ne legge il seguito con filo(esito)', async ({ app }) => {
  test.setTimeout(120_000);
  const page = await home(app);
  await modello(app, (n, messaggi) => {
    if (n === 1) return { toolCalls: [{ id: 'd1', name: 'LEGGI_TRASPARENZA', arguments: '{"doc":"privacy-completa"}' }] };
    if (n === 2) {
      const esito = String(messaggi.filter((m) => m.role === 'tool').pop().content);
      const id = (esito.match(/filo\(esito\) id "([^"]+)"/) || [])[1] || 'manca';
      return { toolCalls: [{ id: 'd2', name: 'LEGGI_ESITO', arguments: JSON.stringify({ id, da: 2 }) }] };
    }
    return { text: 'Ho letto le prime due pagine.' };
  });
  await chiedi(page, 'cosa raccogli di preciso?');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Ho letto le prime due pagine.' })).toBeVisible({ timeout: 60_000 });
  const [prima] = await esitiDelGiro(app, 2);
  expect(prima.length, 'la prima pagina sta nel tetto di 20.000 token').toBeLessThanOrEqual(40000);
  expect(prima).toMatch(/\[Esito lungo circa [\d.]+ token: pagina 1 di 3\. Il seguito con filo\(esito\) id "esito-[0-9a-f]+" e da 2, se ti serve\.\]$/);
  const seconda = (await esitiDelGiro(app, 3)).pop();
  expect(seconda).toMatch(/pagina 2 di 3\. Il seguito con filo\(esito\) id "esito-[0-9a-f]+" e da 3/);
  expect(seconda.length).toBeLessThanOrEqual(40000);
  expect(seconda).not.toContain('non è più tenuto');
  const attivita = page.locator('.dash-activity').last();
  await expect(attivita).toHaveAttribute('data-phase', 'done');
  await expect(attivita.locator('.dash-activity-label')).toContainText('letto il seguito di un esito lungo');
  await expect(attivita.locator('.dash-activity-row', { hasText: 'pagina 2 di 3' })).toHaveCount(1);
  await attivita.locator('.dash-activity-head').click();
  await expect(attivita.locator('.dash-activity-row', { hasText: 'pagina 2 di 3' })).toBeVisible();
  await page.screenshot({ path: 'tests/.shots/chat-esito-a-pagine.png' });
});
