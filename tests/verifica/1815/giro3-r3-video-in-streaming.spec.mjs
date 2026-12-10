// #1815 giro 3, rilievo 3: su un video in streaming a segmenti «Trascrivi» non promette quello che non fa, o l'avviso
// dice cosa si può fare (la trascrizione della pagina, come in chat).

import { test, expect } from '../../fixtures/electron.mjs';
import { statoDi } from '../../helpers/riquadri.mjs';
import { trascrittoreFinto, apriMenu } from './aiuti-giro3.mjs';

test('r3 su un video in streaming «Trascrivi» non porta a un vicolo cieco', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  await trascrittoreFinto(app);
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:24px">
    <video id="v" width="320" height="180" style="background:#000"></video>
    <script>document.getElementById('v').src = URL.createObjectURL(new MediaSource());</script></body></html>`);
  const menu = await apriMenu(page, '#v');
  if (!(await menu.voce('Trascrivi').count())) return;
  await menu.scegli('Trascrivi');
  // L'avviso può stare in un toast o nel riquadro della trascrizione: conta quello che l'utente legge.
  const avviso = async () => [
    await page.evaluate(() => Array.from(document.querySelectorAll('.sn-toast')).map((t) => t.innerText).join(' ')),
    (await statoDi(app, page, '.sn-popup-body'))?.testo || '',
  ].join(' ').trim();
  await expect.poll(avviso, { timeout: 30_000 }).toMatch(/sottotitoli|trascrizione scritta|chiedi a Filo|Salva/i);
});
