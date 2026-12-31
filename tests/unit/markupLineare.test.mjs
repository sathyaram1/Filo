// #3781 — un documento o una pagina scritti male, anche apposta, non fermano Filo: le letture del main costano quanto è
// lungo il testo. Senza la cura ognuno di questi casi dura da decine di secondi a ore.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const S = join(import.meta.dirname, '..', '..', 'src', 'main', 'services');
const { tag, dopoPreambolo, descrizioneDellaPagina } = require(join(S, 'markupLineare.js'));
const { testoDaXml, vociZip, testoDocumento } = require(join(S, 'testoOffice.js'));
const { moduloDiRicerca } = require(join(S, 'moduloDiRicerca.js'));

const MB = 1024 * 1024;
const riempi = (pezzo, n) => pezzo.repeat(Math.ceil(n / pezzo.length));

// Un archivio con le voci date, anche due con lo stesso nome.
function zip(voci) {
  const locali = []; const indice = []; let da = 0;
  for (const [nome, testo] of voci) {
    const n = Buffer.from(nome); const dati = deflateRawSync(Buffer.from(testo));
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(8, 8); l.writeUInt32LE(dati.length, 18); l.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(dati.length, 20); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(da, 42);
    locali.push(l, n, dati); indice.push(c, n); da += 30 + n.length + dati.length;
  }
  const i = Buffer.concat(indice); const f = Buffer.alloc(22);
  f.writeUInt32LE(0x06054b50, 0); f.writeUInt16LE(voci.length, 8); f.writeUInt16LE(voci.length, 10); f.writeUInt32LE(i.length, 12); f.writeUInt32LE(da, 16);
  return Buffer.concat([...locali, i, f]);
}
const dir = cartellaTemporanea('filo-3781-office-');
const documento = async (nome, voci, opzioni) => {
  const p = join(dir, nome);
  writeFileSync(p, zip(voci));
  return testoDocumento(p, opzioni);
};

test('documenti e pagine che non chiudono i tag si leggono sotto il secondo', async () => {
  const casi = {
    'xml mai chiuso': () => testoDaXml(riempi('<w:tab ', MB), /^<\/w:p>$/),
    'righe vuote': () => testoDaXml(riempi('\n\r \t', MB)),
    'moduli mai chiusi': () => moduloDiRicerca(riempi('<form ', 2 * MB), 'https://a.example/'),
    'moduli senza fine': () => moduloDiRicerca(riempi('<form>', 2 * MB), 'https://a.example/'),
    'campi mai chiusi': () => moduloDiRicerca(`<form>${riempi('<input ', 2 * MB)}</form>`, 'https://a.example/'),
    'collegamenti mai chiusi': () => [...tag(riempi('<link ', MB), 'link')],
    'titoli mai chiusi': () => descrizioneDellaPagina(riempi('<title', MB)),
    'descrizioni a metà': () => descrizioneDellaPagina(riempi('<meta property="og:title"', MB)),
    'commenti in fila': () => dopoPreambolo(`${riempi('<!---->', MB)}x`),
    'foglio di celle a metà': () => documento('f.xlsx', [['xl/worksheets/sheet1.xml', riempi('<c><f>', MB)]], { intero: true }),
    'nomi di fogli a metà': () => documento('n.xlsx', [['xl/workbook.xml', riempi('<sheet ', MB)]]),
  };
  for (const [nome, fn] of Object.entries(casi)) {
    const t0 = performance.now();
    await fn();
    const ms = performance.now() - t0;
    assert.ok(ms < 1000, `${nome}: ${Math.round(ms)} ms`);
  }
});

test('voci con lo stesso nome: se ne apre una sola; oltre il tetto si dice che manca qualcosa', () => {
  const grande = 'a'.repeat(1000);
  const omonime = Array.from({ length: 50 }, (_, i) => ['x', `${grande}${i}`]);
  // Con un tetto che ne lascia aprire una sola, cinquanta aperte lo supererebbero.
  assert.deepEqual(vociZip(zip(omonime), () => true, { max: 1500 }), { voci: { x: `${grande}49` }, oltre: false });
  const due = vociZip(zip([['a', grande], ['b', grande]]), () => true, { max: 1500 });
  assert.deepEqual([Object.keys(due.voci), due.oltre], [['a'], true]);
});

test('i documenti normali danno il loro testo', async () => {
  const titolo = ['docProps/core.xml', '<cp:coreProperties><dc:title>Rossi &amp; figli</dc:title></cp:coreProperties>'];
  assert.deepEqual(await documento('a.docx', [titolo, ['word/document.xml',
    '<w:document><w:p><w:r><w:t>Canone</w:t><w:tab/><w:t xml:space="preserve">750 &#8364; &#x20AC;</w:t></w:r></w:p><w:p/><w:p><w:t>a &lt; b</w:t></w:p></w:document>']]),
  { testo: 'Rossi & figli\nCanone 750 € €\na < b', parziale: false });
  assert.equal((await documento('a.odt', [['content.xml', '<office:text><text:h>Verbale</text:h><text:p>Via<text:s/>Roma</text:p><table:table-row><t>1</t></table:table-row></office:text>']])).testo,
    'Verbale\nVia Roma\n1');
  const foglio = [['xl/workbook.xml', '<sheets><sheet name="Gennaio" sheetId="1"/><sheet sheetId="2" name="Conti 2"/></sheets>'],
    ['xl/sharedStrings.xml', '<sst><si><t>Spesa</t></si><si><t>Resto</t></si></sst>'],
    ['xl/worksheets/sheet1.xml', '<cols><col min="1"/></cols><c r="A1" t="s"><v>0</v></c><c r="B1"><v>12.5</v></c><c r="C1"><f>B1*2</f><v>25</v></c><c r="D1"><f si="0"/><v>7</v></c><c r="E1"/><c r="F1"><v>8</v></c>']];
  assert.equal((await documento('a.xlsx', foglio, { intero: true })).testo, 'Fogli: Gennaio, Conti 2\nSpesa\nResto\n12.5 25 7 8');
  const diapositive = Array.from({ length: 5 }, (_, i) => [`ppt/slides/slide${i + 1}.xml`, `<a:p><a:t>pagina ${i + 1}</a:t></a:p>`]);
  assert.equal((await documento('a.pptx', diapositive)).testo.split('\n').length, 3);
  assert.equal((await documento('a.pptx', diapositive, { intero: true })).testo.split('\n').length, 5);
});

test('titolo e descrizione di una pagina normale si leggono com\'erano', () => {
  assert.deepEqual(descrizioneDellaPagina('<title>Uno</title><meta name="description" content="due"><meta property="og:title" content=" Tre ">'), { ogTitle: 'Tre', ogDescription: 'due' });
  assert.deepEqual(descrizioneDellaPagina('<title lang="it">Uno</title>'), { ogTitle: 'Uno', ogDescription: '' });
});
