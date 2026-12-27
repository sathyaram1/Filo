import { test, expect } from '../../fixtures/electron.mjs';
import * as A from './aiuti.mjs';

test('r1: un IBAN e una carta scritti a gruppi nella pagina si coprono interi', async ({ app, openTab, testServer, avvisi }) => {
  test.setTimeout(120_000);
  await A.modello(app, { dati: [{ dati: [] }] });
  const page = await testServer.openReady(openTab, `<!doctype html><title>Gruppi</title><style>body{font:18px sans-serif;margin:30px} p{margin:18px 0}</style>
  <p>IBAN: <span id="iban"><span>IT60</span> <span>X054</span> <span>2811</span> <span>1010</span> <span>0000</span> <span>0123</span> <span>456</span></span></p>
  <p>Carta: <span id="carta"><i>4111</i><i> 1111</i><i> 1111</i><i> 1111</i></span></p>`);
  const p = await A.catturaEApri(app, page, avvisi, 'Gruppi');
  await A.proposta(p, 'Copri').click();
  await A.ferma(p);
  // Il centro di ogni gruppo di cifre, in frazioni della finestra catturata.
  const punti = await page.evaluate(() => [...document.querySelectorAll('#iban > span, #carta > i')].map((e) => {
    const r = e.getBoundingClientRect(); return [e.textContent.trim(), (r.left + r.width / 2) / innerWidth, (r.top + r.height / 2) / innerHeight];
  }));
  const { coperture } = await A.stato(p);
  const scoperti = punti.filter(([, x, y]) => !coperture.some((c) => {
    const xs = c.p.map((q) => q[0]); const ys = c.p.map((q) => q[1]);
    return x >= Math.min(...xs) && x <= Math.max(...xs) && y >= Math.min(...ys) && y <= Math.max(...ys);
  })).map(([t]) => t);
  expect(scoperti, 'gruppi di cifre che si leggono ancora, con la riga che li dice coperti').toEqual([]);
});
