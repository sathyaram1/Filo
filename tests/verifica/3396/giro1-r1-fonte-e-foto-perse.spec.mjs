// #3396 giro 1, r1: la risposta scritta col bottone porta una fonte o una foto; il giro dopo la ripete senza il
// marcatore e aggiunge una frase. La copia che resta è la nuova: la fonte e la foto della prima non si devono perdere.

import { test, expect } from '../../fixtures/electron.mjs';
import { NEWTAB, preparaImmagini, chiedi } from '../../helpers/chatImmagini.mjs';

const CONCERTO = 'Il concerto è il 5 marzo alle 21 al teatro Verdi.';
const EVENTO = { id: 'e1', name: 'EVENTO_CALENDARIO', arguments: JSON.stringify({ titolo: 'Concerto', inizio: '2027-03-05T21:00', fine: '2027-03-05T23:00' }) };

// `giri`: testo e chiamate di ogni giro; $URL e $ID0 diventano l'indirizzo e la foto che il modello ha avuto dagli esiti.
async function modello(app, giri) {
  await app.evaluate(async (_e, giri) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    let n = 0;
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts }) => ({
      text: JSON.stringify({ text: '', actions: [] }), model: attempts[0].model, provider: attempts[0].provider, usage: {},
    });
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta, onToolCall }) => {
      const giro = giri[Math.min(n++, giri.length - 1)];
      const esiti = messages.filter((m) => m.role !== 'system').map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n');
      const url = (/http:\/\/sito-pubblico\.test:\d+\/\d+/.exec(esiti) || [''])[0];
      const id = (esiti.match(/\b[ig]\d+\b(?=:|,|\))/g) || [''])[0];
      const metti = (s) => s.split('$URL').join(url).split('$ID0').join(id);
      const toolCalls = (giro.toolCalls || []).map((c) => ({ ...c, arguments: metti(c.arguments) }));
      for (const c of toolCalls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      const text = metti(giro.text || '');
      try { if (text) onDelta && onDelta(text); } catch (_) {}
      return { text, toolCalls, reasoningDetails: [], usage: {}, model: attempts[0].model, provider: attempts[0].provider, finishReason: toolCalls.length ? 'tool_calls' : 'stop' };
    };
  }, giri);
}

const DOPO = ' Ti ho messo il bottone per il calendario.';

for (const ripete of [false, true]) {
  test(`${ripete ? 'r1 ' : 'controllo: '}la fonte della risposta resta se il giro dopo ${ripete ? 'la ripete senza fonte e aggiunge una frase' : 'aggiunge solo la frase'}`, async ({ app, openTab, testServer }) => {
    test.setTimeout(90_000);
    const url = testServer.html(`<!doctype html><title>Concerto</title><main><article><h1>Concerto</h1><p>${CONCERTO}</p></article></main>`, { pubblico: true });
    await app.evaluate(({ net }, u) => {
      globalThis.SN_WEB_SEARCH.search = async () => ({ ok: true, provider: 'stub', results: [{ title: 'Concerto', url: u, snippet: 'Il concerto.' }] });
      globalThis.SN_LETTURA_PAGINE._cache.clear();
      globalThis.SN_LETTURA_PAGINE._dip.scarica = (x, o) => net.fetch(x, o);
    }, url);
    await modello(app, [
      { toolCalls: [{ id: 'c0', name: 'CERCA_WEB', arguments: '{"query":"concerto teatro verdi"}' }] },
      { toolCalls: [{ id: 'c1', name: 'LEGGI_PAGINA', arguments: '{"url":"$URL"}' }] },
      { text: `${CONCERTO} [[fonte: $URL | ${CONCERTO}]]`, toolCalls: [EVENTO] },
      { text: `${ripete ? CONCERTO : ''}${DOPO}` },
    ]);
    const page = await openTab(NEWTAB);
    await chiedi(page, 'quando è il concerto? mettilo in calendario');
    const bolla = page.locator('.dash-bubble-filo', { hasText: 'Ti ho messo il bottone' });
    await expect(bolla).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.dash-bubble-streaming')).toHaveCount(0);
    expect((await bolla.textContent()).split('Il concerto è').length - 1).toBe(1);
    await expect(bolla.locator('.filo-fonte')).toHaveCount(1);
  });

  test(`${ripete ? 'r1 ' : 'controllo: '}la foto della risposta resta se il giro dopo ${ripete ? 'la ripete senza foto e aggiunge una frase' : 'aggiunge solo la frase'}`, async ({ app, openTab }) => {
    test.setTimeout(90_000);
    await preparaImmagini(app, 1);
    await modello(app, [
      { toolCalls: [{ id: 'c0', name: 'web', arguments: '{"azione":"immagini","query":"antilope"}' }] },
      { text: `${CONCERTO}\n\n[[immagine: $ID0]]`, toolCalls: [EVENTO] },
      { text: `${ripete ? CONCERTO : ''}${DOPO}` },
    ]);
    const page = await openTab(NEWTAB);
    await chiedi(page, 'quando è il concerto? fammi vedere la locandina e mettilo in calendario');
    const bolla = page.locator('.dash-bubble-filo', { hasText: 'Ti ho messo il bottone' });
    await expect(bolla).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.dash-bubble-streaming')).toHaveCount(0);
    expect((await bolla.textContent()).split('Il concerto è').length - 1).toBe(1);
    await expect(bolla.locator('.filo-galleria-img')).toHaveCount(1);
  });
}
