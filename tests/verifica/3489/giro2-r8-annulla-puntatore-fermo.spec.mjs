import { test, expect } from '../../fixtures/electron.mjs';
import * as A from './aiuti.mjs';

const HTML = '<!doctype html><title>Q</title><body style="font:30px sans-serif;margin:30px"><p>Tel. 347 555 0142</p>';

test('r8: dopo un clic su «Copri», Ctrl+Z col puntatore fermo riporta la foto e gli appunti com’erano', async ({ app, openTab, testServer, avvisi }) => {
  test.setTimeout(90_000);
  await A.modello(app, {});
  const page = await testServer.openReady(openTab, HTML);
  const p = await A.catturaEApri(app, page, avvisi, 'Q');
  await A.proposta(p, 'Copri').click();
  await A.ferma(p);
  const c = (await A.stato(p)).coperture[0].p;
  // Dentro il riquadro, sul bordo in alto: coperto è scuro, scoperto è il bianco della pagina.
  const punto = [(c[0][0] + c[2][0]) / 2, c[0][1] + 0.002];
  await expect.poll(async () => (await A.negliAppunti(app, punto))?.colore, { timeout: 10_000 }).toEqual([17, 17, 17]);
  await A.premi(app, 'Z', ['control']);
  await expect.poll(async () => (await A.stato(p)).coperture.length).toBe(0);
  await expect.poll(async () => (await A.negliAppunti(app, punto))?.colore, { timeout: 8_000, message: 'gli appunti tornano scoperti' }).toEqual([255, 255, 255]);
});
