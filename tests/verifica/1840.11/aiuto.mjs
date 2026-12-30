import { paginaDellAiuto } from '../../helpers/riquadri.mjs';
import { turnoDellAiuto, partiDellUtente } from '../../helpers/turniDellAiuto.mjs';

// Una domanda all'Aiuto col modello finto: torna la foto arrivata al modello.
export async function chiediAllAiuto(app, shell, page) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.HELP]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__visti = [];
    const finto = async ({ attempts, messages }) => {
      globalThis.__visti.push(JSON.parse(JSON.stringify(messages)));
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: JSON.stringify({ text: 'Premi «Vai».', status: 'done' }) };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  });
  const id = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
  await shell.evaluate((t) => window.filoShell.tabs.help(t), id);
  const aiuto = await paginaDellAiuto(app, page);
  await aiuto.waitForSelector('.sn-sidebar-input textarea', { timeout: 60_000 });
  await aiuto.fill('.sn-sidebar-input textarea', 'aiutami col modulo');
  await aiuto.press('.sn-sidebar-input textarea', 'Enter');
  const parti = partiDellUtente(await turnoDellAiuto(app, 'aiutami col modulo'));
  const img = parti.find((p) => p.type === 'image_url');
  return { immagine: img ? img.image_url.url : null };
}

// I pixel rosa della foto da `daX` in poi.
export const pixelRosa = (app, dataUrl, daX = 0) => app.evaluate(({ nativeImage }, { u, x }) => {
  const img = nativeImage.createFromDataURL(u);
  const b = img.toBitmap();
  const largo = img.getSize().width;
  let n = 0;
  for (let i = 0; i < b.length; i += 4) {
    if ((i / 4) % largo >= x && Math.abs(b[i + 2] - 201) <= 40 && Math.abs(b[i + 1] - 37) <= 40 && Math.abs(b[i] - 133) <= 40) n++;
  }
  return n;
}, { u: dataUrl, x: daX });
