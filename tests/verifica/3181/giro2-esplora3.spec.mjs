// Verifica #3181, giro 2: esplorazione, gesti che non chiudono niente nelle superfici fuori dalle pagine.

import { test, expect } from '../../fixtures/electron.mjs';
import { superficieDelMenu, menuDi } from '../../helpers/menuContestuale.mjs';
import { premiNellaBarra } from '../../helpers/barra.mjs';
import { nelMondoDiFilo, clicca } from '../../helpers/riquadri.mjs';

const gesti = (app) => app.evaluate(async () => {
  const s = await globalThis.SN_CONTATORI_MAIN.letto();
  const out = {};
  for (const ora of Object.values(s.ore || {})) {
    if (!ora || !ora.tempi) continue;
    for (const [k, n] of Object.entries(ora.tempi.gesti || {})) out[k] = (out[k] || 0) + n;
  }
  return out;
});
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

test('menu: una freccia nel menu aperto', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const sito = await openTab(testServer.html('<title>T</title><p id="p" style="height:300px">testo</p>'));
  await sito.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 10_000 });
  await sito.locator('#p').click({ button: 'right' });
  await expect(menuDi(sito).principale).toBeVisible({ timeout: 8_000 });
  const sup = superficieDelMenu(sito);
  console.log('superficie', sup.url());
  await pausa(800);
  const b = await sup.locator('.sn-menu:not(.sn-menu-sub)').first().boundingBox();
  await sup.mouse.click(b.x + b.width - 3, b.y + b.height - 3);
  await sup.keyboard.press('ArrowDown');
  await pausa(4000);
  console.log('menu', JSON.stringify(await gesti(app)));
});

test('barra laterale: premuta un’icona', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  await openTab(testServer.html('<title>B</title><p>testo</p>'));
  await premiNellaBarra(app, 'saveForLater');
  await pausa(4000);
  console.log('barra', JSON.stringify(await gesti(app)));
});

test('avvisi: tasto destro sull’avviso', async ({ app, shell, avvisi }) => {
  test.setTimeout(60_000);
  await shell.evaluate(() => {
    window.filoNotify('Scaricato: report.pdf', { durationSec: 0, actions: [{ label: 'Apri file', onClick: () => {} }] });
  });
  const vista = await avvisi();
  await expect(vista.locator('.shell-notif.show')).toHaveCount(1);
  await pausa(800);
  await vista.locator('.shell-notif-msg').click({ button: 'right' });
  await pausa(4000);
  console.log('avvisi', JSON.stringify(await gesti(app)));
});

test('riquadri: clic nel testo della segnalazione sopra un sito', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const sito = await openTab(testServer.html('<title>T</title><p id="p" style="height:300px">testo</p>'));
  await sito.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 10_000 });
  await nelMondoDiFilo(app, sito, () => { globalThis.SN_FEEDBACK_UI.open({ testo: '' }); });
  await pausa(2500);
  const dove = await clicca(app, sito, '.sn-fb-text');
  console.log('dove', dove.url());
  await pausa(4000);
  console.log('riquadri', JSON.stringify(await gesti(app)));
  console.log('ha lo script', await dove.evaluate(() => typeof window.SN_TEMPI_RISPOSTA + ' ' + (window.SN_TEMPI_RISPOSTA && window.SN_TEMPI_RISPOSTA.pagina) + ' ' + typeof window.filoTempi).catch((e) => String(e)));
});
