// Misura usa e getta dell'avvio con e senza partenze (#3072): non resta nel ramo.
import { createServer } from 'node:http';
import { test } from '@playwright/test';
import { electron } from './helpers/electronAlTurno.mjs';
import { chiudiApp } from './fixtures/electron.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { home } from './helpers/chatFinta.mjs';

test('avvio', async () => {
  test.setTimeout(400_000);
  let campi = {};
  const s = createServer((q, r) => {
    r.writeHead(q.url.includes('config/models') ? 200 : 404, { 'Content-Type': 'application/json' });
    r.end(JSON.stringify({ fields: { models: { mapValue: { fields: {} } }, partenze: { mapValue: { fields: campi } } } }));
  });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  const lancia = async (dati) => {
    const t0 = Date.now();
    const app = await electron.launch({ args: ['.'], env: { ...process.env, NODE_ENV: 'test', FILO_USER_DATA: dati, FILO_TEST_ACCOLTO: '1', FILO_FIRESTORE_BASE: `http://127.0.0.1:${s.address().port}/v1/x` } });
    await home(app);
    return { app, ms: Date.now() - t0 };
  };
  const vuota = cartellaTemporanea('mis-a-');
  const piena = cartellaTemporanea('mis-b-');
  const primo = await lancia(piena);
  const tutte = await primo.app.evaluate(() => {
    const E = globalThis.SN_ELENCO_IMPOSTAZIONI;
    return Object.fromEntries(E.APERTE.map((p) => {
      const v = E.voce(p); const c = E.partenzaDelCodice(p);
      return [p, v.tipo === 'si_no' ? { booleanValue: !c } : v.tipo === 'scelta' ? (typeof v.valori[0] === 'string' ? { stringValue: v.valori.find((x) => x !== c) } : { doubleValue: v.valori.find((x) => x !== c) }) : v.tipo === 'numero' ? { doubleValue: v.max } : null];
    }).filter(([, x]) => x));
  });
  delete tutte.launchAtStartup;
  await chiudiApp(primo.app);
  const tempi = { senza: [], con: [] };
  for (let i = 0; i < 10; i += 1) {
    for (const [nome, dati] of [['senza', vuota], ['con', piena]]) {
      campi = nome === 'con' ? tutte : {};
      const { app, ms } = await lancia(dati);
      if (i) tempi[nome].push(ms);
      await app.evaluate(() => new Promise((ok) => setTimeout(ok, 500)));
      await chiudiApp(app);
    }
  }
  s.close();
  const med = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
  console.log('AVVIO', Object.keys(tutte).length, 'mediane', med(tempi.senza), med(tempi.con), JSON.stringify(tempi));
});
