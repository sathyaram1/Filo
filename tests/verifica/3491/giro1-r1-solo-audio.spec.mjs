// Giro 1, rilievo 1: un .mp4 o .webm del computer con dentro solo l'audio (un memo vocale, una registrazione) suona.
// Si apre dalla chat col percorso scritto dall'utente: la strada che c'era già prima del lettore.
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { ffmpegDiProva } from '../../helpers/ffmpegDiProva.mjs';
import { aspetta, ff, scritte, video } from './aiuti.mjs';

const ffmpeg = await ffmpegDiProva();
const base = cartellaInCasa('filo-test-r1-');
test.use({ envInPiu: { FILO_FFMPEG: ffmpeg } });

for (const [nome, codec] of [['memo.mp4', 'aac'], ['memo.webm', 'libopus']]) {
  test(`r1: ${nome} con solo audio suona`, async ({ app, openTab }) => {
    test.setTimeout(90_000);
    const file = join(base, nome);
    ff(ffmpeg, '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '30', '-c:a', codec, '-ar', '48000', file);
    await app.evaluate(async (_e, url) => {
      const C = globalThis.SN_CONST;
      await globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] });
      await globalThis.SN_STORAGE.setSettings({
        useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, modelRegistry: { ...globalThis.SN_TEST_MODELS.registry },
        models: { ...globalThis.SN_TEST_MODELS.models, [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      });
      const b = (attempts) => ({ model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [] });
      globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts }) => ({ ...b(attempts), text: JSON.stringify({ text: '', actions: [] }) });
      globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages }) => (messages.some((m) => m.role === 'tool')
        ? { ...b(attempts), text: 'Ecco.', toolCalls: [], finishReason: 'stop' }
        : { ...b(attempts), text: '', toolCalls: [{ id: 'n1', name: 'NAVIGA', arguments: JSON.stringify({ url }) }], finishReason: 'tool_calls' });
    }, pathToFileURL(file).href);
    const home = await openTab('filo://newtab/');
    await home.locator('#input').click();
    await home.keyboard.insertText(`apri ${file}`);
    await home.keyboard.press('Enter');
    const p = await aspetta(async () => {
      const w = app.windows().find((x) => x.url().endsWith(nome));
      if (w) return w;
      const s = home.locator('button', { hasText: 'Aprire il file' }).last();
      if (await s.isVisible().catch(() => false)) await s.click({ timeout: 1000 }).catch(() => {});
      return null;
    }, 25000);
    expect(p, 'il file non si è aperto').toBeTruthy();
    const suona = await aspetta(async () => (await video(p)).t > 1, 12000);
    expect((await scritte(p)).join(' · ')).not.toContain('non si legge');
    expect(suona, 'l’audio non parte').toBe(true);
  });
}
