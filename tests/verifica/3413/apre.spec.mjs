// Esplorazione: si cancella prima della critica.
import { test } from '@playwright/test';
import { join } from 'node:path';
import { chiudiApp } from '../../fixtures/electron.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { gestioneGrande, avviaGrande, apriGestione } from '../../helpers/gestioneGrande.mjs';

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
async function spia(app) {
  await app.evaluate(({ ipcMain }) => {
    globalThis.__fetch = [];
    const orig = ipcMain._invokeHandlers.get('filo:message');
    ipcMain.removeHandler('filo:message');
    ipcMain.handle('filo:message', async (event, msg) => {
      const da = Date.now();
      const r = await orig(event, msg);
      if (msg && msg.type === 'feedback_fetch') globalThis.__fetch.push([msg.op, da, Date.now()]);
      return r;
    });
  });
}
test('apre', async () => {
  test.setTimeout(400_000);
  for (const n of [6000, 60]) {
    const userData = cartellaTemporanea('filo-apre-');
    const dati = gestioneGrande(n, join(userData, 'documenti-finti.json'));
    let app = await avviaGrande(userData, dati);
    try {
      for (let giro = 0; giro < 3; giro += 1) {
        await spia(app);
        await pausa(2500);
        for (let k = 0; k < 2; k += 1) {
          await app.evaluate(() => { globalThis.__fetch.length = 0; });
          const t0 = Date.now();
          const a = await apriGestione(app);
          const org = await a.page.evaluate(() => { const e = performance.getEntriesByType('navigation')[0]; return [Math.round(performance.timeOrigin), Math.round(e.domContentLoadedEventEnd)]; });
          const f = (await app.evaluate(() => globalThis.__fetch)).filter((x) => x[0] === 'listAll')[0] || [0, t0, t0];
          console.log('·', n, `avvio ${giro}`, `apertura ${k}`, JSON.stringify({ lista: a.lista, main: a.main, nav: org[0] - t0, dcl: org[0] + org[1] - t0, chiede: f[1] - t0, risponde: f[2] - t0 }));
          await pausa(3500);
          await a.chiudi();
        }
        await chiudiApp(app);
        app = await avviaGrande(userData, dati);
      }
    } finally {
      await chiudiApp(app).catch(() => {});
      togliCartella(userData);
    }
  }
});
