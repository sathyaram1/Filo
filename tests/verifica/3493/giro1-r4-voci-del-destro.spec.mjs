// #3493 giro 1 — il tasto destro mostra tutte le sue voci, anche due che copiano o più versioni.
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { apri, vociDelDestro } from './aiuti.mjs';

test('r4 su una voce del JSON c\'è «Copia il percorso della voce»', async ({ app }) => {
  const file = join(cartellaTemporanea('filo-3493-'), 'dati.json');
  writeFileSync(file, '{\n  "opzioni": { "tema": "scuro" }\n}\n');
  const page = await apri(app, file);
  const voci = await vociDelDestro(page, page.locator('.lf-v-riga', { hasText: 'tema' }));
  expect(voci).toEqual(expect.arrayContaining([expect.stringMatching(/^Copia il valore/), expect.stringMatching(/^Copia il percorso/)]));
});

test('r4 di una tabella si sceglie ogni separatore', async ({ app }) => {
  const file = join(cartellaTemporanea('filo-3493-'), 'misure.csv');
  writeFileSync(file, 'nome;peso\nA;12\nB;9\n');
  const page = await apri(app, file);
  const voci = await vociDelDestro(page, page.locator('#colonna [data-elemento="forma"]'));
  for (const v of ['virgola', 'tabulazione', 'barra verticale']) expect(voci).toContainEqual(expect.stringContaining(v));
});

test('r4 di un file con tre versioni si torna a ognuna', async ({ app }) => {
  const file = join(cartellaTemporanea('filo-3493-'), 'nota.txt');
  writeFileSync(file, 'uno\n');
  // Quattro sedute di scrittura a un'ora l'una dall'altra: ognuna tiene la versione di prima.
  await app.evaluate(async (_e, f) => {
    const rq = process.mainModule.require;
    const O = rq(rq('node:path').join(process.cwd(), 'src/main/services/originaliFile.js'));
    const fs = rq('node:fs');
    const t = Date.now() - 6 * 3600_000;
    for (let i = 0; i < 4; i++) { const b = Buffer.from(`versione ${i}\n`); await O.primaDiScrivere(f, b, { adesso: t + i * 3600_000 }); fs.writeFileSync(f, b); }
  }, file);
  const page = await apri(app, file);
  const voci = await vociDelDestro(page, page.locator('#colonna [data-elemento="cambi"]'));
  expect(voci.filter((v) => v.startsWith('Torna alla versione'))).toHaveLength(3);
});
