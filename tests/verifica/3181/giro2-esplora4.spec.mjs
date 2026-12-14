// Verifica #3181, giro 2: esplorazione, perché le viste accanto alle schede non contano.

import { test } from '../../fixtures/electron.mjs';
import { premiNellaBarra } from '../../helpers/barra.mjs';
import path from 'node:path';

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

test('diagnosi', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  await openTab(testServer.html('<title>B</title><p>testo</p>'));
  const barra = await premiNellaBarra(app, 'saveForLater');
  console.log('barra stato', await barra.evaluate(() => JSON.stringify({ r: !!window.SN_TEMPI_RISPOSTA, p: window.SN_TEMPI_RISPOSTA && window.SN_TEMPI_RISPOSTA.pagina, t: !!window.SN_CONTATORI_TEMPI, f: typeof window.filoTempi, po: typeof PerformanceObserver, csp: (document.querySelector('meta[http-equiv]') || {}).content, scripts: [...document.scripts].map((s) => s.src).filter((s) => /tempi|Tempi/.test(s)) })));
  for (const w of app.windows()) {
    const u = w.url();
    if (/^filo:\/\/(menu|shell\/avvisi|shell\/shell)/.test(u)) console.log(u, await w.evaluate(() => JSON.stringify({ r: !!window.SN_TEMPI_RISPOSTA, p: window.SN_TEMPI_RISPOSTA && window.SN_TEMPI_RISPOSTA.pagina, t: !!window.SN_CONTATORI_TEMPI, f: typeof window.filoTempi })).catch((e) => String(e)));
  }
  console.log('barra raf', await barra.evaluate(() => new Promise((r) => {
    const t = setTimeout(() => r(`niente rAF in 2 s, visibilita=${document.visibilityState} hidden=${document.hidden}`), 2000);
    requestAnimationFrame(() => { clearTimeout(t); r(`rAF ok, visibilita=${document.visibilityState}`); });
  })));
  await pausa(3000);
  console.log('prima di svuota', JSON.stringify(await gesti(app)));
  await barra.evaluate(() => window.SN_TEMPI_RISPOSTA.svuota());
  await pausa(1000);
  console.log('dopo svuota', JSON.stringify(await gesti(app)));
  await barra.evaluate(() => window.filoTempi([{ e: 'icone.help', g: 'clic', ms: 20 }]));
  await pausa(1000);
  console.log('dopo ipc diretto dalla barra', JSON.stringify(await gesti(app)));
  await barra.evaluate(() => {
    window.__visti = [];
    for (const t of ['pointerdown', 'pointerup', 'click']) window.addEventListener(t, (e) => window.__visti.push(`${t}:${e.isTrusted}`), { capture: true });
  });
  await barra.locator('#nav .ico[data-id="reload"]').click();
  await pausa(3000);
  console.log('visti', await barra.evaluate(() => window.__visti.join(',')), JSON.stringify(await gesti(app)));
  await shell.locator('#tab-new').click();
  await pausa(4000);
  console.log('gesti', JSON.stringify(await gesti(app)));
  const modulo = path.resolve('src/main/services/contatoriTempi.js');
  const viste = await app.evaluate(({ webContents }, m) => {
    const req = process.mainModule.require;
    const { incognitoDelMittente } = req(m);
    return webContents.getAllWebContents().map((wc) => {
      let u = '';
      try { u = wc.getURL(); } catch (_) {}
      return `${u.slice(0, 50)} persistente=${wc.session.isPersistent()} incognito=${incognitoDelMittente(wc)}`;
    });
  }, modulo);
  console.log(viste.join('\n'));
  await app.evaluate(() => globalThis.SN_CONTATORI_TEMPI_MAIN.gesti('barra', [{ e: 'icone.help', g: 'clic', ms: 20 }]));
  await pausa(500);
  console.log('dopo diretto', JSON.stringify(await gesti(app)));
});
