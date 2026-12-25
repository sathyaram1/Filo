// Aiuto delle prove del giro: un router finto che rifiuta con un testo a scelta ogni richiesta con immagini.
import { expect } from '../../fixtures/electron.mjs';

const GIF = 'R0lGODlhAQABAIAAAP8AAP///yH5BAAAAAAALAAAAAABAAEAAAICRAEAOw==';

export async function rifiutaFoto(app, rifiuto) {
  await app.evaluate(async (_e, rifiuto) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, openWeightsOnly: false, apiKeys: { openrouter: 'k-test' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      models: { ...globalThis.SN_TEST_MODELS.models, [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
    });
    globalThis.__rifiuto = rifiuto;
    globalThis.__partite = [];
    if (globalThis.__vero) return;
    globalThis.__vero = globalThis.fetch;
    const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
    globalThis.fetch = async (url, init) => {
      const u = String(url);
      if (/openrouter\.ai\/api\/v1\/models\/.+\/endpoints$/.test(u)) {
        return json({ data: { endpoints: [{ provider_name: 'DeepInfra', tag: 'deepinfra', supported_parameters: ['tools', 'reasoning', 'max_tokens'] }] } });
      }
      if (!u.includes('openrouter.ai/api/v1/chat/completions')) return globalThis.__vero(url, init);
      const mime = /data:(image\/[\w+.-]+)/.exec(String(init.body));
      if (mime) {
        globalThis.__partite.push(mime[1]);
        // Come il router: il messaggio del produttore sta in una stringa JSON dentro il JSON.
        return json({ error: { code: 400, message: 'Provider returned error', metadata: { provider_name: 'DeepInfra', raw: JSON.stringify({ error: { message: globalThis.__rifiuto } }) } } }, 400);
      }
      if (JSON.parse(init.body).stream) {
        return new Response(`data: ${JSON.stringify({ provider: 'DeepInfra', choices: [{ delta: { content: 'Ecco fatto.' } }] })}\n\ndata: [DONE]\n\n`, { status: 200, headers: { 'content-type': 'text/event-stream' } });
      }
      return json({ provider: 'DeepInfra', choices: [{ message: { content: 'Ecco fatto.' } }], usage: {} });
    };
  }, rifiuto);
}

// Manda in una home nuova una GIF (o una PNG) con una domanda e rende la bolla dell'errore.
export async function mandaFoto(openTab, tipo) {
  const home = await openTab('filo://newtab/');
  await expect(home.locator('#input')).toBeVisible({ timeout: 10_000 });
  await home.evaluate(async ({ tipo, GIF }) => {
    let blob = new Blob([Uint8Array.from(atob(GIF), (c) => c.charCodeAt(0))], { type: 'image/gif' });
    if (tipo === 'png') {
      const cv = new OffscreenCanvas(16, 16);
      cv.getContext('2d').fillRect(0, 0, 16, 16);
      blob = await cv.convertToBlob({ type: 'image/png' });
    }
    const dt = new DataTransfer();
    dt.items.add(new File([blob], `foto.${tipo}`, { type: blob.type }));
    document.getElementById('inputForm').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, { tipo, GIF });
  await expect(home.locator('#imgPreviews .dash-img-preview img')).toHaveCount(1, { timeout: 5000 });
  await home.locator('#input').fill('cosa c’è qui?');
  await home.locator('#sendBtn').click();
  const bolla = home.locator('.dash-bubble-filo', { hasText: /servizio AI|modello scelto/i }).last();
  await expect(bolla).toBeVisible({ timeout: 15_000 });
  return { home, bolla };
}
