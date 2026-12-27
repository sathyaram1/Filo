import { test, expect } from '../../fixtures/electron.mjs';
import * as A from './aiuti.mjs';

test('r5: l\'email scritta in un riquadro incorporato della pagina si trova sul computer, o Filo dice che resta da cercare', async ({ app, openTab, testServer, avvisi }) => {
  test.setTimeout(120_000);
  // Nessun modello risponde: è il caso in cui i dati si devono riconoscere dalla forma.
  await A.modello(app, {});
  await app.evaluate(() => { globalThis.SN_PROVIDERS.completeWithFallback = async () => { throw new Error('rete assente'); }; });
  const page = await testServer.openReady(openTab, `<!doctype html><title>Posta</title><h2>Posta in arrivo</h2>
  <iframe width="700" height="260" srcdoc="<body style='font:18px sans-serif'><p>Da: lucia.ferrandi@example.it</p><p>Telefono 347 555 0142</p><p>Il mio IBAN: IT60X0542811101000000123456</p></body>"></iframe>`);
  await page.waitForTimeout(500);
  const p = await A.catturaEApri(app, page, avvisi, 'Posta');
  await p.waitForTimeout(3000);
  await p.screenshot({ path: `${A.SHOTS}/r5.png` });
  expect((await A.proposte(p)).filter((t) => /Copri|Cerca dati/.test(t))).toHaveLength(1);
});
