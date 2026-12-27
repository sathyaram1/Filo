import { test, expect } from '../../fixtures/electron.mjs';
import * as A from './aiuti.mjs';

const TENDINA = `<!doctype html><title>Modulo</title><style>body{font:16px sans-serif;margin:30px}</style>
<p>Tel. 347 555 0142</p><p>Invia a <select id="chi"><option>lucia.ferrandi@example.it</option><option>altro</option></select></p>`;

test('r2: l’email scelta in un menu a tendina si trova e si copre', async ({ app, openTab, testServer, avvisi }) => {
  await A.modello(app, {});
  const page = await testServer.openReady(openTab, TENDINA);
  const p = await A.catturaEApri(app, page, avvisi, 'Modulo');
  await A.proposta(p, 'Copri').click({ timeout: 15_000 });
  await expect(p.locator('.fp-coperti')).toContainText('telefono');
  await expect(p.locator('.fp-coperti')).toContainText('email');
});

test('r3: coperti i dati e ricopiata la foto, «Si leggono ancora» non resta a schermo', async ({ app, openTab, testServer, avvisi }) => {
  await A.modello(app, {});
  const page = await testServer.openReady(openTab, TENDINA);
  const p = await A.catturaEApri(app, page, avvisi, 'Modulo');
  await expect(A.proposta(p, 'Copri')).toBeVisible({ timeout: 15_000 });
  const avviso = (t) => p.locator('.sn-toast-visible', { hasText: t });
  await A.strumento(p, 'copia').click();
  await expect(avviso('Si leggono ancora')).toBeVisible({ timeout: 10_000 });
  await A.proposta(p, 'Copri').click();
  await A.ferma(p);
  await A.strumento(p, 'copia').click();
  await expect(avviso('1 dato coperto')).toBeVisible({ timeout: 10_000 });
  await p.screenshot({ path: `${A.SHOTS}/giro2-r3.png` });
  await expect(avviso('Si leggono ancora')).toHaveCount(0, { timeout: 1500 });
});
