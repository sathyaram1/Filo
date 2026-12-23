// #3396 giro 1, r1: la risposta scritta col bottone del file porta la fonte di una pagina letta; il giro dopo la ripete
// senza la fonte e aggiunge una frase. La copia che resta è la nuova: la fonte della prima non si deve perdere.

import { test, expect } from '../../fixtures/electron.mjs';
import { join } from 'node:path';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { NEWTAB, chiedi } from '../../helpers/chatImmagini.mjs';

const SCADENZA = 'La seconda rata della TARI scade il 2 dicembre 2026.';
const DOPO = ' Ti ho messo il bottone per aprire la bolletta.';

// `giri`: testo e chiamate di ogni giro; $URL diventa l'indirizzo che il modello ha avuto dalla ricerca.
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
      const esiti = messages.filter((m) => m.role !== 'system').map((m) => String(m.content || '')).join('\n');
      const url = (/http:\/\/sito-pubblico\.test:\d+\/\d+/.exec(esiti) || [''])[0];
      const metti = (s) => s.split('$URL').join(url);
      const toolCalls = (giro.toolCalls || []).map((c) => ({ ...c, arguments: metti(c.arguments) }));
      for (const c of toolCalls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      const text = metti(giro.text || '');
      try { if (text) onDelta && onDelta(text); } catch (_) {}
      return { text, toolCalls, reasoningDetails: [], usage: {}, model: attempts[0].model, provider: attempts[0].provider, finishReason: toolCalls.length ? 'tool_calls' : 'stop' };
    };
  }, giri);
}

for (const ripete of [false, true]) {
  test(`${ripete ? 'r1 ' : 'controllo: '}la fonte della risposta resta se il giro dopo ${ripete ? 'la ripete senza fonte e aggiunge una frase' : 'aggiunge solo la frase'}`, async ({ app, openTab, testServer }) => {
    test.setTimeout(90_000);
    const dir = join(await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR), 'Tasse');
    mkdirSync(dir, { recursive: true });
    const file = join(dir, 'tari-2026.pdf');
    writeFileSync(file, '%PDF-1.4');
    try {
      const url = testServer.html(`<!doctype html><title>TARI</title><main><article><h1>TARI</h1><p>${SCADENZA}</p></article></main>`, { pubblico: true });
      await app.evaluate(({ net }, u) => {
        globalThis.SN_WEB_SEARCH.search = async () => ({ ok: true, provider: 'stub', results: [{ title: 'TARI', url: u, snippet: 'La TARI.' }] });
        globalThis.SN_LETTURA_PAGINE._cache.clear();
        globalThis.SN_LETTURA_PAGINE._dip.scarica = (x, o) => net.fetch(x, o);
      }, url);
      await modello(app, [
        { toolCalls: [{ id: 'c0', name: 'CERCA_WEB', arguments: '{"query":"scadenza tari"}' }] },
        { toolCalls: [{ id: 'c1', name: 'LEGGI_PAGINA', arguments: '{"url":"$URL"}' }] },
        { text: `${SCADENZA} [[fonte: $URL | ${SCADENZA}]]`, toolCalls: [{ id: 'f1', name: 'APRI_FILE', arguments: JSON.stringify({ percorso: file }) }] },
        { text: `${ripete ? SCADENZA : ''}${DOPO}` },
      ]);
      const page = await openTab(NEWTAB);
      await chiedi(page, 'quando scade la tari? dammi anche la bolletta');
      const bolla = page.locator('.dash-bubble-filo', { hasText: 'Ti ho messo il bottone' });
      await expect(bolla).toBeVisible({ timeout: 30_000 });
      await expect(page.locator('.dash-bubble-streaming')).toHaveCount(0);
      expect((await bolla.textContent()).split('La seconda rata').length - 1).toBe(1);
      await expect(bolla.locator('.dash-file-btn')).toHaveCount(1);
      await expect(bolla.locator('.filo-fonte')).toHaveCount(1);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
}
