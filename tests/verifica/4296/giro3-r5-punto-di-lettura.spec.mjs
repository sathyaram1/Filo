// r5 — dopo un aggiornamento fatto da solo il punto di lettura è quello di prima: nel riquadro che scorre e in una pagina lunga.
import { test, expect, argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { join } from 'node:path';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';
import { ROOT } from './giro3-aiuti.mjs';

const lancia = (dati, inPiu = []) => electron.launch({
  args: [...argomentiScala, '.', ...inPiu], cwd: ROOT, env: { ...process.env, FILO_USER_DATA: dati, NODE_ENV: 'test' },
});
async function pagina(app, url) {
  let p = null;
  await expect.poll(() => { p = app.windows().find((w) => w.url() === url) || null; return !!p; }, { timeout: 20_000 }).toBe(true);
  return p;
}
const attiva = (app, u) => app.evaluate(({ BrowserWindow }, x) => {
  const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  t.activate(t.tabs.find((s) => s.url === x).id);
}, u);

test('r5 riquadro che scorre e pagina lunga tornano dov\'erano', async ({ testServer }) => {
  test.setTimeout(120_000);
  const riquadro = testServer.html('<title>Riquadro</title><body style="margin:0"><div id="s" style="height:100vh;overflow:auto"><div style="height:9000px">alto</div>fine</div>');
  const lunga = testServer.html('<title>Lunga</title><div style="height:120000px">alto</div>');
  const dati = cartellaTemporanea('filo-giro3-r5-');
  let app = await lancia(dati);
  try {
    const shell = await primaFinestra(app);
    for (const u of [riquadro, lunga]) {
      await shell.evaluate((x) => window.filoShell.tabs.open(x), u);
      const p = await pagina(app, u);
      await p.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
      if (u === riquadro) { await p.mouse.move(300, 300); await p.mouse.wheel(0, 4000); } else await p.evaluate(() => scrollTo(0, 50_600));
      await p.waitForTimeout(1500);
    }
    expect(await app.evaluate((_e, f) => process.mainModule.require(f).chiudiBene(process.mainModule.require('electron').app.getVersion()), join(ROOT, 'src', 'main', 'chiusuraPerAggiornare.js'))).toBe(true);
    await chiudiApp(app);
    app = await lancia(dati, ['--updated']);
    await primaFinestra(app);
    const dopo = {};
    for (const [nome, u] of [['lunga', lunga], ['riquadro', riquadro]]) {
      await pagina(app, u);
      await attiva(app, u);
      const p = await pagina(app, u);
      await p.waitForTimeout(5000);
      dopo[nome] = await p.evaluate(() => (window.s ? window.s.scrollTop : window.scrollY));
    }
    console.log('dopo', dopo);
    expect.soft(Math.abs(dopo.lunga - 50_600), 'pagina lunga: pixel di differenza').toBeLessThan(100);
    expect(Math.abs(dopo.riquadro - 4000), 'riquadro: pixel di differenza').toBeLessThan(100);
  } finally { await chiudiApp(app); }
});
