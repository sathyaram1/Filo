import { test } from '@playwright/test';
import { join } from 'node:path';
import { chiudiApp } from '../../fixtures/electron.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { gestioneGrande, avviaGrande, apriGestione, fermoMax, azzeraBattito } from '../../helpers/gestioneGrande.mjs';

test('aperture', async () => {
  test.setTimeout(600_000);
  const userData = cartellaTemporanea('filo-ap-');
  const dati = gestioneGrande(6000, join(userData, 'documenti-finti.json'));
  const aperte = (app) => app.evaluate(() => globalThis.__filoChiaroGestione.aperteInTutto());
  const m = [];
  let app = await avviaGrande(userData, dati);
  for (const giro of ['prima', 'riavvio', 'riavvio2']) {
    await app.evaluate(() => new Promise((r) => setTimeout(r, 2000)));
    const p = await apriGestione(app);
    const buste = await aperte(app);
    await azzeraBattito(app);
    await p.page.waitForTimeout(6000);
    m.push({ giro, lista: p.lista, main: p.main, buste, busteDopo: await aperte(app), fermoDopo: await fermoMax(app) });
    await p.chiudi();
    const q = await apriGestione(app);
    m.push({ giro: `${giro}, riaperta`, lista: q.lista, main: q.main, buste: await aperte(app) });
    await q.chiudi();
    await app.evaluate(() => globalThis.__filoChiaroGestione.scritto());
    await chiudiApp(app);
    if (giro !== 'riavvio2') app = await avviaGrande(userData, dati);
  }
  console.log(`MISURA ${JSON.stringify(m, null, 1)}`);
  togliCartella(userData);
});
