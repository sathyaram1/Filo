// Foto nelle risposte della chat della home senza rete (#2272): immagini finte ma vere scaricate «dal web» dal main e un
// modello finto che chiama lo strumento immagini. Le usano tests/chat-immagini.spec.mjs e tests/foto-ritocco.spec.mjs.

import { expect } from '../fixtures/electron.mjs';

export const NEWTAB = 'filo://newtab/';

// PNG che il browser disegna, di colori diversi.
export async function preparaImmagini(app, quante, { w = 320, h = 220 } = {}) {
  await app.evaluate(({ nativeImage }, { quante, w, h }) => {
    const png = (k) => {
      const buf = Buffer.alloc(w * h * 4);
      for (let i = 0; i < w * h; i++) { buf[i * 4] = (40 * k) % 255; buf[i * 4 + 1] = 120; buf[i * 4 + 2] = 200 - 20 * k; buf[i * 4 + 3] = 255; }
      return nativeImage.createFromBitmap(buf, { width: w, height: h }).toPNG();
    };
    const C = globalThis.__filoImmaginiDelleRisposte;
    C._dip.tavily = async () => [];
    C._dip.commons = async () => Array.from({ length: quante }, (_, k) => ({
      immagine: `https://upload.wikimedia.org/antilope-${k}.png`, titolo: `Antilope ${k + 1}`, sito: 'commons.wikimedia.org',
      pagina: `https://commons.wikimedia.org/wiki/File:Antilope_${k + 1}.png`,
    }));
    globalThis.__scaricate = [];
    C._dip.scarica = async (url) => {
      globalThis.__scaricate.push(url);
      const k = Number((/antilope-(\d+)/.exec(url) || [])[1]);
      return new Response(png(k), { status: 200 });
    };
  }, { quante, w, h });
}

// Il modello finto: al primo giro chiama lo strumento dato, poi risponde col testo, dove $ID0, $ID1… sono gli id
// che l'esito gli ha dato.
export async function stubModello(app, { chiamata, finale, conPittore = true }) {
  await app.evaluate(async ({ nativeImage }, { chiamata, finale, conPittore }) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.IMAGE_GEN]: conPittore ? 'pittore' : '' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__chiamate = 0;
    globalThis.__disegni = [];
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, modalities, messages }) => {
      if (Array.isArray(modalities) && modalities.includes('image')) {
        globalThis.__disegni.push({ modello: attempts[0].model, testo: messages.map((m) => m.content).join('\n') });
        const w = 256; const h = 256;
        const buf = Buffer.alloc(w * h * 4, 180);
        return { text: '', images: [`data:image/png;base64,${nativeImage.createFromBitmap(buf, { width: w, height: h }).toPNG().toString('base64')}`], model: attempts[0].model, provider: attempts[0].provider, usage: {} };
      }
      return { text: JSON.stringify({ text: '', actions: [] }), model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta, onToolCall }) => {
      const n = globalThis.__chiamate++;
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [] };
      if (n === 0) {
        const c = { id: 'c0', name: 'web', arguments: JSON.stringify(chiamata) };
        try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {}
        return { ...base, text: '', toolCalls: [c], finishReason: 'tool_calls' };
      }
      const esiti = messages.filter((m) => m.role !== 'system').map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n');
      globalThis.__vistoDalModello = esiti;
      const ids = [...new Set(esiti.match(/\b[ig]\d+\b(?=:|,|\))/g) || [])];
      let text = finale;
      ids.forEach((id, k) => { text = text.split(`$ID${k}`).join(id); });
      for (let i = 0; i < text.length; i += 9) { try { onDelta && onDelta(text.slice(i, i + 9)); } catch (_) {} }
      return { ...base, text, toolCalls: [], finishReason: 'stop' };
    };
  }, { chiamata, finale, conPittore });
}

export async function chiedi(page, testo) {
  await page.locator('#input').fill(testo);
  await page.locator('#sendBtn').click();
}

export async function fotoInRisposta(app, openTab, { quante = 2, finale = 'Ecco.\n\n[[immagini: $ID0, $ID1]]\n\nFine.', w, h } = {}) {
  await preparaImmagini(app, quante, { w, h });
  await stubModello(app, { chiamata: { azione: 'immagini', query: 'antilope' }, finale });
  const page = await openTab(NEWTAB);
  await chiedi(page, 'antilope immagine');
  const imgs = page.locator('.dash-bubble-filo .filo-galleria-img');
  await expect(imgs.first()).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => imgs.evaluateAll((els) => els.every((e) => e.complete && e.naturalWidth > 0)), { timeout: 15_000 }).toBe(true);
  return { page, imgs };
}
