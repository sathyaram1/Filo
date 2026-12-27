// #3495 — ciò che il lettore dei fogli dice di un file deve essere vero: somme, zeri davanti, date, righe nascoste.
// Il cammino nell'app: tests/foglio.spec.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { xlsx } from '../helpers/fogliFinti.mjs';

const require = createRequire(import.meta.url);
const SHARED = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'shared');
for (const m of ['Zip', 'Formati', 'Xlsx', 'Ods', 'Xls', 'Testo', 'Tipi', 'Lettura', 'Vista']) require(join(SHARED, `foglio${m}.js`));
const apri = async (dati, nome) => globalThis.SN_FOGLIO_VISTA.crea(await globalThis.SN_FOGLIO_LETTURA.leggi(dati, nome));
const celle = (v, n = 20) => v.finestra(0, 0, n).righe.map((r) => r.celle.map((c) => c.t));

test('CSV all\'italiana: la somma è quella giusta, il totale scritto in fondo non si conta due volte', async () => {
  const v = await apri('Voce;Euro\nb;1.200,50\na;€ 30,00\nc;(10,50)\nTotale;1.220,00\n', 'spese.csv');
  const s = v.vista(0, {});
  assert.equal(s.titoli, 0);
  const conti = v.contiColonna(0, 1);
  assert.equal(conti.somma, 1220);
  assert.equal(conti.quanti ?? conti.numeri ?? conti.quante, 3, JSON.stringify(conti));
  v.vista(0, { ordine: { c: 1, verso: 1 } });
  assert.deepEqual(celle(v).map((r) => r[0]), ['c', 'a', 'b', 'Totale'], 'il totale resta in fondo');
});

test('codici, CAP e telefoni tengono lo zero davanti; una data che si legge in due modi resta com\'è scritta', async () => {
  const v = await apri('nome;cap;tel;il\nAnna;00100;049800001;03/04/2026\nBeppe;20100;049800002;05/06/2026\n', 'soci.csv');
  v.vista(0, {});
  assert.deepEqual(celle(v)[0], ['Anna', '00100', '049800001', '03/04/2026']);
});

test('xlsx: date e importi come nel foglio, formule col loro valore, righe nascoste contate e fuori dalla vista', async () => {
  const v = await apri(xlsx([{ nome: 'Lavori', nascoste: [2], righe: [
    ['Voce', 'Prezzo', 'Il'],
    ['Scavo', { n: 1234.5, s: 1 }, { n: 46054, s: 2 }],
    ['Segreta', { n: 99, s: 1 }, { n: 46055, s: 2 }],
    ['Doppio', { n: 2469, s: 1, f: 'B2*2' }, { n: 46056, s: 2 }],
  ] }]), 'p.xlsx');
  const s = v.vista(0, {});
  assert.equal(s.righeNascoste, 1);
  assert.equal(s.totale, 2);
  assert.deepEqual(celle(v), [['Scavo', '1.234,50 €', '01/02/2026'], ['Doppio', '2.469,00 €', '03/02/2026']]);
  assert.equal(v.contiColonna(0, 1).somma, 3703.5);
  assert.equal(v.vista(0, { nascoste: true }).totale, 3);
});

test('un file che non è un foglio dice perché, invece di una tabella inventata', async () => {
  await assert.rejects(apri(Buffer.from('PK\u0003\u0004 rotto'), 'x.xlsx'), (e) => e.motivo === 'rovinato');
});
