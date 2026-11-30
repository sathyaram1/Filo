// #1815 giro 3, rilievo 4: «Salva audio come…» su un vocale col tipo che dichiara il codec (audio/ogg; codecs=opus)
// salva un file con l'estensione giusta, che il computer sa aprire.

import { test, expect } from '../../fixtures/electron.mjs';
import { readdirSync, existsSync } from 'node:fs';
import { wav, apriMenu } from './aiuti-giro3.mjs';

test('r4 il vocale salvato finisce in .ogg o .opus, non in un\'estensione inventata dal codec', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const b64 = wav(4).toString('base64');
  const page = await testServer.openReady(openTab, `<!doctype html><html><head><title>Anna</title></head><body style="padding:24px">
    <div style="width:300px;height:56px;background:#dcf8c6;display:flex;align-items:center;gap:8px;padding:0 12px">
      <span>▶</span><span id="onda" style="flex:1;height:20px;background:#9c9">&nbsp;</span><audio id="h" style="display:none"></audio>
    </div>
    <script>
      document.getElementById('h').src = URL.createObjectURL(new Blob([Uint8Array.from(atob('${b64}'), (c) => c.charCodeAt(0))], { type: 'audio/ogg; codecs=opus' }));
    </script></body></html>`);
  const dir = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
  const prima = new Set(existsSync(dir) ? readdirSync(dir) : []);
  const menu = await apriMenu(page, '#onda');
  await menu.voce('Salva audio come').click();
  let nuovo = '';
  await expect.poll(() => {
    nuovo = (existsSync(dir) ? readdirSync(dir) : []).find((f) => !prima.has(f) && !/\.(part|crdownload)$/.test(f)) || '';
    return nuovo;
  }, { timeout: 20_000 }).not.toBe('');
  expect(nuovo).toMatch(/\.(ogg|opus|oga)$/i);
});
