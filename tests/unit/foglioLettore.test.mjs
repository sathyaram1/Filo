// #3495 — ciò che il lettore dei fogli dice di un file deve essere vero: somme, zeri davanti, date, righe nascoste.
// Il cammino nell'app: tests/foglio.spec.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LAVORI_XLS, ods, xlsx } from '../helpers/fogliFinti.mjs';

const require = createRequire(import.meta.url);
const SHARED = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'shared');
for (const m of ['Zip', 'Formati', 'Xlsx', 'Ods', 'Xls', 'Testo', 'Tipi', 'Lettura', 'Totali', 'Vista']) require(join(SHARED, `foglio${m}.js`));
require(join(SHARED, 'novita.js'));
const apri = async (dati, nome) => globalThis.SN_FOGLIO_VISTA.crea(await globalThis.SN_FOGLIO_LETTURA.leggi(dati, nome));
const celle = (v, n = 20) => v.finestra(0, 0, n).righe.map((r) => r.celle.map((c) => c.t));

test('CSV all\'italiana: la somma è quella giusta, il totale scritto in fondo non si conta due volte', async () => {
  const v = await apri('Voce;Euro\nb;1.200,50\na;€ 30,00\nc;(10,50)\nTotale;1.220,00\n', 'spese.csv');
  const s = v.vista(0, {});
  assert.equal(s.titoli, 0);
  const conti = v.contiColonna(0, 1);
  assert.equal(conti.somma, 1220);
  assert.equal(conti.numeri, 3);
  v.vista(0, { ordine: { c: 1, verso: 1 } });
  assert.deepEqual(celle(v).map((r) => r[0]), ['c', 'a', 'b', 'Totale'], 'il totale resta in fondo');
});

const DUE_VALUTE = `Data;Descrizione;Importo;Valuta;Saldo;Valuta\n${Array.from({ length: 20 }, (_, i) => `${String(i + 1).padStart(2, '0')}/01/2025;Mov ${i};${100 - i},50;EUR;${1000 + i},00;EUR`).join('\n')}\n`;
for (const [cosa, testo, c, atteso] of [
  ['i totali di capitolo in mezzo al foglio restano fuori', 'Voce;Euro\nMurature;100\nIntonaci;50\nTotale edilizia;150\nCaldaia;400\nTubi;30\nTotale impianti;430\nPorte;20\nFinestre;200\nVetri;10\nSoglie;15\nTotale serramenti;245\nTotale;825\n', 1, { titoli: 0, somma: 825 }],
  ['«Rossi Totale», come li scrive Excel, resta fuori', 'Cliente;Euro\nRossi;10\nRossi;20\nRossi Totale;30\nBianchi;5\nBianchi Totale;5\nTotale complessivo;35\n', 1, { titoli: 0, somma: 35 }],
  ['un movimento da «TOTAL ENERGIES» conta', 'Data;Descrizione;Importo\n01/02/2025;CONAD;-10,00\n14/02/2025;Affitto;-500,00\n15/02/2025;TOTAL ENERGIES Milano;-52,00\n16/02/2025;Farmacia;-12,00\n17/02/2025;Bar;-8,00\n', 2, { titoli: 0, somma: -582 }],
  ['un prezzo che manca, scritto con un trattino, non toglie la somma', 'Voce;Prezzo\nA;1.200,00\nB;3,50\nC;-\nD;4,00\nE;n.d.\n', 1, { titoli: 0, somma: 1207.5 }],
  ['due colonne che si chiamano uguale hanno i loro titoli', DUE_VALUTE, 2, { titoli: 0, somma: 1820 }],
  ['la testata della banca, più larga del solito, non è la riga dei titoli', 'Banca Popolare;Filiale Roma;Conto corrente;;\n;;;;\nData;Descrizione;Dare;Avere;Saldo\n01/01/2025;Mov;10,5;;100\n02/01/2025;Mov b;;10,5;110,5\n', 4, { titoli: 2, somma: 210.5 }],
  ['una tabella senza titoli non perde la prima riga', '1;2;3\n4;5;6\n7;8;9\n', 0, { titoli: -1, somma: 12 }],
]) {
  test(`la somma di una colonna: ${cosa}`, async () => {
    const v = await apri(testo, 'x.csv');
    assert.deepEqual({ titoli: v.vista(0, {}).titoli, somma: v.contiColonna(0, c).somma }, atteso);
  });
}

// Quali righe sono un totale e quali una voce: [cosa, righe, voci contate, somma].
const VOCI = 'Pane;10\nLatte;20\nUova;5';
for (const [cosa, righe, voci, somma] of [
  ['TOT', `${VOCI}\nTOT;35`, 3, 35],
  ['Tot. generale', `${VOCI}\nTot. generale;35`, 3, 35],
  ['** TOTALE **', `${VOCI}\n** TOTALE **;35`, 3, 35],
  ['un totale senza nome', `${VOCI}\n;35`, 3, 35],
  ['un totale che non torna', `${VOCI}\nTotale;40`, 3, 35],
  ['il totale in cima', `Totale;35\n${VOCI}`, 3, 35],
  ['il totale in cima a ogni gruppo', 'Rossi Totale;30\nRossi;10\nRossi;20\nBianchi Totale;5\nBianchi;5', 3, 35],
  ['voci aggiunte sotto il totale', 'Pane;10\nLatte;20\nTotale;30\nUova;5\nBurro;7', 4, 42],
  ['IVA e note sotto il totale', `${VOCI}\nTotale;35\nIVA 22%;7,70\nPrezzi validi 30 giorni;`, 3, 35],
  ['imponibile, IVA e totale', `${VOCI}\nImponibile;35\nIVA;7,70\nTotale;42,70`, 4, 42.7],
]) {
  test(`righe di totale: ${cosa}`, async () => {
    const v = await apri(`Voce;Euro\n${righe}\n`, 'x.csv');
    assert.deepEqual({ voci: v.vista(0, {}).totale, somma: v.contiColonna(0, 1).somma }, { voci, somma });
  });
}
test('righe di totale: un pagamento descritto solo «TOTAL» resta un movimento, anche in fondo', async () => {
  const v = await apri('Data;Descrizione;Importo\n13/01/2025;CONAD;-10,00\n14/02/2025;TOTAL;-50,00\n15/02/2025;Bar;-2,00\n16/02/2025;TOTAL;-12,00\n', 'x.csv');
  assert.equal(v.vista(0, {}).totale, 4);
  assert.equal(v.contiColonna(0, 2).somma, -74);
});

test('un importo calcolato che cade a mezzo centesimo si arrotonda come in Excel', () => {
  const { formatta } = globalThis.SN_FOGLIO_FORMATI;
  for (const [n, formato, atteso] of [[34.25 * 763.06, '#,##0.00', '26.134,81'], [3.59 * 447.5, '#,##0.00 €', '1.606,53 €'], [-59.75 * 630.26, '#,##0.00', '-37.658,04'], [0.28745, '0.00%', '28,75%']]) {
    assert.equal(formatta(n, formato), atteso);
  }
});

test('una tabella web chiamata .xls: sotto una cella unita su due righe le altre restano nelle loro colonne', async () => {
  const v = await apri(Buffer.from('<table><tr><th>Reparto</th><th>Voce</th><th>Euro</th></tr><tr><td rowspan=2>Cucina</td><td>Piano</td><td>10,50</td></tr>'
    + '<tr><td>Forno</td><td>20,00</td></tr><tr><td colspan=2>Bagno</td><td>30,00</td></tr></table>'), 'esportato.xls');
  v.vista(0, {});
  assert.deepEqual(celle(v), [['Cucina', 'Piano', '10,50'], ['', 'Forno', '20,00'], ['Bagno', '', '30,00']]);
  v.vista(0, { filtri: { 0: { solo: ['Cucina'] } } });
  assert.equal(v.contiColonna(0, 2).somma, 30.5);
});

test('la ricerca mette davanti la riga con la frase cercata, anche con un refuso e in un foglio lungo', async () => {
  const righe = Array.from({ length: 900 }, (_, i) => `Voce impianti numero ${i + 1};${i < 700 ? '877,13' : '5,00'}`);
  const v = await apri(`Voce;Quantità\n${righe.join('\n')}\n`, 'preventivo.csv');
  v.vista(0, {});
  assert.equal(v.cerca('voce impianti numero 877').righe[0].testo, 'Voce impianti numero 877');
  const conRefuso = v.cerca('voce impiamti numero 877');
  assert.equal(conRefuso.simili, true);
  assert.equal(conRefuso.righe[0].testo, 'Voce impianti numero 877');
});

test('un importo si trova comunque lo si scriva, e solo quello', async () => {
  const v = await apri('Data;Descrizione;Importo\n04/01/2025;Stipendio;1.621,17\n05/01/2025;Affitto;-16,21\n', 'movimenti.csv');
  v.vista(0, {});
  const trova = (parola) => v.cerca(parola).righe.map((t) => t.r);
  for (const parola of ['1621,17', '1.621,17', '1621.17']) assert.deepEqual(trova(parola), [1], parola);
});

test('codici, CAP e telefoni tengono lo zero davanti; una data che si legge in due modi resta com\'è scritta', async () => {
  const v = await apri('nome;cap;tel;il\nAnna;00100;049800001;03/04/2026\nBeppe;20100;049800002;05/06/2026\n', 'soci.csv');
  v.vista(0, {});
  assert.deepEqual(celle(v)[0], ['Anna', '00100', '049800001', '03/04/2026']);
});

const LAVORI = {
  xlsx: () => xlsx([{ nome: 'Lavori', nascoste: [2], righe: [
    ['Voce', 'Prezzo', 'Il'],
    ['Scavo', { n: 1234.5, s: 1 }, { n: 46054, s: 2 }],
    ['Segreta', { n: 99, s: 1 }, { n: 46055, s: 2 }],
    ['Doppio perché', { n: 2469, s: 1, f: 'B2*2' }, { n: 46056, s: 2 }],
  ] }]),
  ods: () => ods({ nome: 'Lavori', nascoste: [2], righe: [
    ['Voce', 'Prezzo', 'Il'],
    ['Scavo', { n: 1234.5, t: '1.234,50 €' }, { data: '2026-02-01', t: '01/02/2026' }],
    ['Segreta', { n: 99, t: '99,00 €' }, { data: '2026-02-02', t: '02/02/2026' }],
    ['Doppio perché', { n: 2469, t: '2.469,00 €' }, { data: '2026-02-03', t: '03/02/2026' }],
  ] }),
  xls: () => LAVORI_XLS,
};
for (const [tipo, dati] of Object.entries(LAVORI)) {
  test(`${tipo}: date e importi come nel foglio, formule col loro valore, righe nascoste contate e fuori dalla vista`, async () => {
    const v = await apri(dati(), `p.${tipo}`);
    const s = v.vista(0, {});
    assert.equal(s.righeNascoste, 1);
    assert.equal(s.totale, 2);
    assert.deepEqual(celle(v), [['Scavo', '1.234,50 €', '01/02/2026'], ['Doppio perché', '2.469,00 €', '03/02/2026']]);
    assert.equal(v.contiColonna(0, 1).somma, 3703.5);
    assert.equal(v.vista(0, { nascoste: true }).totale, 3);
  });
}

for (const [cosa, opzioni] of [['salvato da Excel', {}], ['esportato senza gli indirizzi delle celle', { posti: false }]]) {
  test(`un elenco lungo ${cosa}: ogni testo è nella sua riga fino all'ultima`, async () => {
    const righe = Array.from({ length: 3000 }, (_, i) => [`Cliente ${i + 1}`, `persona${i + 1}@example.it`, i + 1]);
    const v = await apri(xlsx([{ nome: 'Clienti', righe: [['Nome', 'Email', 'Quota'], ...righe] }], opzioni), 'clienti.xlsx');
    assert.equal(v.vista(0, {}).totale, 3000);
    assert.deepEqual(v.finestra(0, 2999, 3000).righe[0].celle.map((c) => c.t), ['Cliente 3000', 'persona3000@example.it', '3000']);
    assert.equal(v.contiColonna(0, 2).somma, 4501500);
  });
}

test('un file che non è un foglio dice perché, invece di una tabella inventata', async () => {
  await assert.rejects(apri(Buffer.from('PK\u0003\u0004 rotto'), 'x.xlsx'), (e) => e.motivo === 'rovinato');
});
