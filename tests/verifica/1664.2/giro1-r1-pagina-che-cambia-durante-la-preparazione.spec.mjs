// r1 — «Invia» premuto con le foto in preparazione, poi la pagina cambia: la segnalazione non parte e nessuno lo dice.
import { test, expect } from '../../fixtures/electron.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { nelMondoDiFilo,paginaDelloStrato } from '../../helpers/riquadri.mjs';

const SITO = '<!doctype html><html><head><meta charset="utf-8"><title>Sito</title></head><body style="margin:0;height:100vh"><p>Un sito.</p></body></html>';

test('r1 su un sito: premuto «Invia» con le foto in preparazione, un cambio di pagina non perde la segnalazione in silenzio', async ({ app, openTab, shell, testServer }) => {
  test.setTimeout(90_000);
  await app.evaluate(() => {
    globalThis.__depositati = [];
    globalThis.SN_FEEDBACK.submit = async (p) => { globalThis.__depositati.push(String(p.text)); return { id: 'fb-1' }; };
  });
  const page = await testServer.openReady(openTab, SITO);
  await nelMondoDiFilo(app, page, () => { globalThis.SN_FEEDBACK_UI.open(); });
  const strato = await paginaDelloStrato(app, page);
  await strato.locator('.sn-fb-text').fill('Il sito si vede male.');
  const foto = Buffer.from(await strato.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = 3000; c.height = 2000;
    const g = c.getContext('2d');
    const im = g.createImageData(c.width, c.height);
    for (let i = 0; i < im.data.length; i++) im.data[i] = (Math.random() * 256) | 0;
    g.putImageData(im, 0, 0);
    return c.toDataURL('image/jpeg', 1).split(',')[1];
  }), 'base64');
  const dir = cartellaTemporanea('filo-verifica-foto-');
  const files = ['a.jpg', 'b.jpg', 'c.jpg'].map((n) => join(dir, n));
  for (const f of files) writeFileSync(f, foto);
  await strato.locator('.sn-fb-file').setInputFiles(files);
  await strato.locator('.sn-fb-send').click();
  await expect(strato.locator('.sn-fb-status')).toContainText('Preparo le foto');
  await page.evaluate(() => { location.href = `${location.pathname}?due`; }).catch(() => {});
  await page.waitForFunction(() => location.search === '?due' && document.documentElement.dataset.filoReady === '1', null, { timeout: 10_000 });

  // Vale una delle due: parte, oppure un avviso dice che non è partita.
  await expect.poll(async () => {
    const partiti = await app.evaluate(() => globalThis.__depositati.length);
    const detto = await nelMondoDiFilo(app, page, () => Array.from(document.querySelectorAll('.sn-toast')).map((t) => t.textContent).join(' ')).catch(() => '');
    const barra = await shell.evaluate(() => document.body.innerText).catch(() => '');
    return partiti > 0 || /feedback|segnalazione/i.test(`${detto} ${barra}`);
  }, { timeout: 15_000, message: 'non è partita e nessun avviso lo dice' }).toBe(true);
});
