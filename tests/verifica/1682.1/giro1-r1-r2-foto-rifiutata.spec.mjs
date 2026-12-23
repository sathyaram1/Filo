// Giro 1 di #1682.1: nella chat, una foto rifiutata dal servizio con le frasi della segnalazione (verde), una GIF
// rifiutata col suo formato (r1) e un rifiuto del tipo che adesso dà la colpa alla foto (r2).

import { test, expect } from '../../fixtures/electron.mjs';

async function prepara(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      openWeightsOnly: false,
      apiKeys: { openrouter: 'k-test' },
      modelRegistry: { ...globalThis.SN_TEST_MODELS.registry },
      models: { ...globalThis.SN_TEST_MODELS.models, [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
    });
    globalThis.SN_PROVIDER_OPENROUTER.forgetModelHosts();
    const vero = globalThis.fetch;
    const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
    globalThis.fetch = async (url, init) => {
      const u = String(url);
      if (/openrouter\.ai\/api\/v1\/models\/.+\/endpoints$/.test(u)) {
        return json({ data: { endpoints: [{ provider_name: 'DeepInfra', tag: 'deepinfra', supported_parameters: ['tools', 'reasoning', 'max_tokens'] }] } });
      }
      if (!u.includes('openrouter.ai/api/v1/chat/completions')) return vero(url, init);
      const body = JSON.parse(init.body);
      const foto = (body.messages || []).flatMap((m) => (Array.isArray(m.content) ? m.content : [])).find((p) => p && p.type === 'image_url');
      if (foto) {
        globalThis.__tipoMandato = String(foto.image_url.url).slice(0, 15);
        return json({ error: { code: 400, message: globalThis.__rifiuto } }, 400);
      }
      if (body.stream) {
        const sse = `data: ${JSON.stringify({ provider: 'DeepInfra', choices: [{ delta: { content: 'Ecco fatto.' } }] })}\n\ndata: [DONE]\n\n`;
        return new Response(sse, { status: 200, headers: { 'content-type': 'text/event-stream' } });
      }
      return json({ provider: 'DeepInfra', choices: [{ message: { content: 'Ecco fatto.' } }], usage: {} });
    };
  });
}

const GIF = 'R0lGODlhAQABAIAAAP///wAAACH5BAAAAAAALAAAAAABAAEAAAICRAEAOw==';
async function rispostaA(app, openTab, rifiuto, { gif = false } = {}) {
  await app.evaluate((_e, r) => { globalThis.__rifiuto = r; globalThis.__tipoMandato = ''; }, rifiuto);
  const home = await openTab('filo://newtab/');
  await expect(home.locator('#input')).toBeVisible({ timeout: 10_000 });
  await home.evaluate(async (dati) => {
    const dt = new DataTransfer();
    if (dati) {
      dt.items.add(new File([Uint8Array.from(atob(dati), (c) => c.charCodeAt(0))], 'foto.gif', { type: 'image/gif' }));
    } else {
      const cv = new OffscreenCanvas(16, 16);
      cv.getContext('2d').fillRect(0, 0, 16, 16);
      dt.items.add(new File([await cv.convertToBlob({ type: 'image/png' })], 'foto.png', { type: 'image/png' }));
    }
    document.getElementById('inputForm').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, gif ? GIF : '');
  await expect(home.locator('#imgPreviews .dash-img-preview img')).toHaveCount(1, { timeout: 5000 });
  await home.locator('#input').fill('cosa c’è qui?');
  await home.locator('#sendBtn').click();
  const bolla = home.locator('.dash-bubble-filo', { hasText: /servizio|modello|Filo/ }).last();
  await expect(bolla).toBeVisible({ timeout: 15_000 });
  await home.waitForTimeout(500);
  const testo = await bolla.innerText();
  console.log(JSON.stringify({ rifiuto, mandato: await app.evaluate(() => globalThis.__tipoMandato), testo }));
  return testo;
}

const FILE = /non è riuscito a leggere un'immagine/;

test('le frasi della segnalazione: la chat parla di quella foto, non del modello', async ({ app, openTab }) => {
  test.setTimeout(180_000);
  await prepara(app);
  for (const r of ['Cannot process image: decoding failed', 'Unsupported content type: image/bmp', 'Images are only supported in JPEG, PNG, GIF and WEBP formats',
    'Cannot read image file', 'This model does not support images larger than 2048x2048']) {
    const t = await rispostaA(app, openTab, r);
    expect(t, r).toMatch(FILE);
    expect(t, r).not.toMatch(/modello/);
  }
  expect(await rispostaA(app, openTab, 'This model does not support image input')).toMatch(/modello scelto non legge le immagini/);
});

test('r1 una GIF rifiutata per il suo formato: la chat parla di quella foto, non del modello', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await prepara(app);
  const t = await rispostaA(app, openTab, 'Unsupported content type: image/gif', { gif: true });
  expect(await app.evaluate(() => globalThis.__tipoMandato)).toBe('data:image/gif;');
  expect(t).toMatch(FILE);
  expect(t).not.toMatch(/modello/);
});

test('r2 un modello che accetta solo testo: la chat non chiede di rimandare la foto in un altro formato', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await prepara(app);
  for (const r of ["Invalid value: 'image_url'. Supported values are: 'text'.", 'Invalid message content type: image_url']) {
    expect(await rispostaA(app, openTab, r), r).not.toMatch(FILE);
  }
});
