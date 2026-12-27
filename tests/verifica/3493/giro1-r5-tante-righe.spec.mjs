// #3493 giro 1 — un file con molte righe si apre in pochi secondi. Il metro è lo stesso contenuto aperto come codice,
// così la misura regge anche su una macchina carica.
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { apri } from './aiuti.mjs';

const TESTO = `id;nome;valore;luogo;data\n${Array.from({ length: 100_000 }, (_, i) => `${i};nome ${i};${(i * 1.7).toFixed(2).replace('.', ',')};Trento;2026-01-01`).join('\n')}`;

for (const nome of ['misure.csv', 'elenco.txt']) {
  test(`r5 ${nome} con centomila righe si apre in un tempo vicino a quello del codice`, async ({ app }) => {
    test.setTimeout(240_000);
    const dir = cartellaTemporanea('filo-3493-');
    const tempo = async (n) => {
      writeFileSync(join(dir, n), TESTO);
      const da = Date.now();
      const page = await apri(app, join(dir, n));
      await page.waitForFunction(() => window.__filoCodice.vista().valore().length > 1e6, null, { timeout: 90_000 });
      return Date.now() - da;
    };
    const codice = await tempo('metro.py');
    const questo = await tempo(nome);
    console.log(`[misura] metro ${codice} ms, ${nome} ${questo} ms`);
    expect(questo).toBeLessThan(Math.max(6000, codice * 2));
  });
}
