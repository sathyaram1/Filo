// #3494: un .doc dato a Filo da «Apri con» dice che è il formato vecchio di Word e offre di aprirlo col suo programma.
import { test, expect, lancia, join, writeFileSync, cartellaTemporanea } from './comune.mjs';
import { spiaAvvisiDellaBarra } from '../../helpers/avvisiDellaBarra.mjs';

test('r5 un .doc dice cos’è e offre il suo programma', async ({ app }) => {
  const percorso = join(cartellaTemporanea('filo-documento-'), 'modulo.doc');
  writeFileSync(percorso, Buffer.concat([Buffer.from('d0cf11e0a1b11ae1', 'hex'), Buffer.alloc(4096)]));
  const avvisi = await spiaAvvisiDellaBarra(app);
  await lancia(app, percorso);
  await expect.poll(async () => (await avvisi.tutti()).find((a) => a.text.includes('modulo.doc'))).toBeTruthy();
  const avviso = (await avvisi.tutti()).find((a) => a.text.includes('modulo.doc'));
  expect(avviso.text).toMatch(/Word/);
  expect(avviso.tasti.length).toBeGreaterThan(0);
});
