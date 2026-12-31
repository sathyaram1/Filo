// Verifica #534 dopo il riallineamento: main trascrive un video del computer solo se è aperto in una scheda, il ramo a
// interruttore spento toglie le schede. Insieme, un video aperto viene detto non aperto.
import { test, expect } from '../../fixtures/electron.mjs';
import { join } from 'node:path';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { ffmpegDiProva, videoDiProva } from '../../helpers/ffmpegDiProva.mjs';
import { apriCon } from '../../helpers/lettoreVideo.mjs';

const ffmpeg = await ffmpegDiProva();
const base = cartellaInCasa('filo-test-534-');
const saggio = videoDiProva(ffmpeg, join(base, 'saggio.mp4'), { secondi: 5, w: 320, h: 180 });
test.use({ envInPiu: { FILO_FFMPEG: ffmpeg } });

const esegui = (app, a, o = {}) => app.evaluate((_e, { a, o }) => globalThis.SN_EXECUTE_FILO_ACTION(a, o), { a, o });

async function prepara(app, leggere) {
  await home(app);
  await app.evaluate(async (_e, leggere) => {
    await globalThis.SN_STORAGE.setSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, schedeAperte: { leggere },
      modelRegistry: { ...globalThis.SN_TEST_MODELS.registry }, models: { ...globalThis.SN_TEST_MODELS.models },
    });
    globalThis.SN_PROVIDER_OPENROUTER.transcribe = async () => ({ text: ' ecco le parole ', usage: { seconds: 1, costUsd: 0 }, generationId: null });
  }, leggere);
  await apriCon(app, saggio);
}

test('r1 — acceso: il video del computer aperto si trascrive dalla chat, e non dall\'assistente di una pagina', async ({ app }) => {
  test.setTimeout(90_000);
  await prepara(app, true);
  const r = await esegui(app, { type: 'TRASCRIVI_MEDIA', url: saggio }, { confirmed: true, parole: `trascrivi ${saggio}` });
  console.log('ACCESO', JSON.stringify(r).slice(0, 500));
  expect(JSON.stringify(r)).toContain('ecco le parole');
  const no = await esegui(app, { type: 'TRASCRIVI_MEDIA', url: saggio }, { assistente: true, confirmed: true, parole: `trascrivi ${saggio}` });
  console.log('ASSISTENTE', JSON.stringify(no).slice(0, 500));
  expect(JSON.stringify(no)).not.toContain('ecco le parole');
});

test('r1 — spento: di un video aperto non si dice che non è aperto', async ({ app }) => {
  test.setTimeout(90_000);
  await prepara(app, false);
  for (const n of [1, 2]) {
    console.log('SPENTO NUMERO', n, JSON.stringify(await esegui(app, { type: 'TRASCRIVI_MEDIA', scheda: n }, { confirmed: true })).slice(0, 400));
  }
  const r = await esegui(app, { type: 'TRASCRIVI_MEDIA', url: saggio }, { confirmed: true, parole: `trascrivi ${saggio}` });
  console.log('SPENTO PERCORSO', JSON.stringify(r).slice(0, 500));
  expect(JSON.stringify(r)).toMatch(/ecco le parole|spenta nelle Preferenze/);
});
