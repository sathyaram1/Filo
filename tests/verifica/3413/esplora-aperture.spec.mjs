// Esplorazione: quanto dura riaprire la Gestione, più volte, nella stessa sessione e dopo un riavvio.
import { test } from '@playwright/test';
import { join } from 'node:path';
import { chiudiApp } from '../../fixtures/electron.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { gestioneGrande, avviaGrande, apriGestione } from '../../helpers/gestioneGrande.mjs';

test('aperture', async () => {
  test.setTimeout(600_000);
  const userData = cartellaTemporanea('filo-aperture-');
  const dati = gestioneGrande(Number(process.env.QUANTI || 6000), join(userData, 'documenti-finti.json'));
  let app = await avviaGrande(userData, dati);
  const m = { stessa: [], riavvio: [] };
  const una = async (dove) => {
    const g = await apriGestione(app);
    if (dove) m[dove].push([g.lista, g.main]);
    await g.page.waitForTimeout(3000);
    await g.chiudi();
  };
  try {
    await una(null);
    for (let i = 0; i < 6; i += 1) await una('stessa');
    for (let i = 0; i < 4; i += 1) {
      await app.evaluate(() => globalThis.__filoChiaroGestione.scritto());
      await chiudiApp(app);
      app = await avviaGrande(userData, dati);
      await app.evaluate(() => new Promise((r) => setTimeout(r, 2000)));
      await una('riavvio');
    }
  } finally {
    console.log(`[aperture] ${JSON.stringify(m)}`);
    await chiudiApp(app).catch(() => {});
    togliCartella(userData);
  }
});
