// #2815.1 giro 1, r2 — la cancellazione di un sito arrivata con un backup toglie le pagine e lascia lo zoom.
import { test, expect, chiudiApp } from '../../fixtures/electron.mjs';
import { rmSync } from 'node:fs';
import { prepara, apri, zoom, percentuale } from './aiuto.mjs';

test('r2 un backup che cancella la cronologia di un sito ne toglie anche lo zoom', async () => {
  test.setTimeout(120_000);
  const f = await prepara();
  try {
    await apri(f, f.url('uno.test', 'a'));
    await zoom(f, f.url('uno.test', 'a'), 150);
    // La riga del filo di un altro computer dove il sito è stato cancellato, dalla stessa porta dell'importazione.
    const restano = await f.app.evaluate(async () => {
      const F = globalThis.SN_IL_FILO;
      const riga = JSON.stringify({ v: 1, id: 'altro-computer-1', ts: new Date().toISOString(), dispositivo: 'altro', autore: 'utente', tipo: 'cancellazione', pagine: { da: null, a: null, sito: 'uno.test' } });
      await F.importa(`${riga}\n`);
      return (await F.pagine()).length;
    });
    expect(restano, 'le pagine del sito se ne vanno').toBe(0);
    await expect.poll(() => percentuale(f.app, f.url('uno.test', 'a')), { timeout: 5_000 }).toBe(100);
  } finally {
    await chiudiApp(f.app);
    await f.chiudiSiti();
    rmSync(f.userData, { recursive: true, force: true });
  }
});
