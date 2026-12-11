// Esplorazione: le clip col video della segnalazione, programmi veri scaricati dall'app (yt-dlp e ffmpeg).
import { test, expect } from '../../fixtures/electron.mjs';
import { readdirSync } from 'node:fs';

const URL_SEGNALATO = 'https://www.youtube.com/watch?v=Ytv8CmYK12c';

test('esplora: clip reale dal video della segnalazione', async ({ app }) => {
  test.setTimeout(600_000);
  const dir = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
  const r = await app.evaluate(async (_e, { url }) => {
    const rq = process.mainModule.require;
    const path = rq('node:path');
    const C = rq(path.join(process.cwd(), 'src', 'main', 'services', 'clipVideo.js'));
    const t0 = Date.now();
    const esito = await C.perLaChat({ url, pezzi: ['0:10-0:20 Prima prova'] });
    return { esito, ms: Date.now() - t0 };
  }, { url: URL_SEGNALATO });
  console.log(JSON.stringify(r, null, 2));
  console.log('download:', readdirSync(dir));
  expect(r.esito.executed).toBe(true);
});
