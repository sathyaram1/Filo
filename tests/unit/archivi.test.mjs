// #3496 — estrarre da un archivio non scrive mai fuori dalla cartella scelta e non sovrascrive mai un file dell'utente,
// qualunque nome o dimensione dichiari chi l'ha fatto; un file si riconosce dal contenuto; un .p7m dà il documento e chi
// ha firmato. L'uso in Filo: tests/archivi.spec.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';
import { archivio, rarGrezzo, zipGrezzo } from '../helpers/archivi.mjs';
import { pdf, docx } from '../helpers/documentiFinti.mjs';

const require = createRequire(import.meta.url);
require('../../src/shared/eseguibili.js');
require('../../src/shared/numeri.js');
require('../../src/shared/nomiFile.js');
const Estrazione = require('../../src/main/services/archivi/estrazione.js');
const { riconosci } = require('../../src/main/services/archivi/riconosci.js');
const firmato = require('../../src/main/services/archivi/firmato.js');

const aperto = (percorso) => ({ id: 'prova', percorso, da: null, ambito: '', provenienza: null });
const tutti = (dir) => readdirSync(dir, { recursive: true }).map((n) => n.replace(/\\/g, '/')).filter((n) => !statSync(join(dir, n)).isDirectory()).sort();
const estrai = (zip, o = {}) => Estrazione.estrai(aperto(zip), { confermato: true, ...o });

// 7-Zip lo costruiamo noi (#4394): una ricetta che perde la parte di unRAR, o la cifratura, si vede solo usandolo.
test('un .rar e un .7z con la password si estraggono', async () => {
  const dir = cartellaTemporanea('filo-arc-');
  const rar = await estrai(rarGrezzo(join(dir, 'pratica.rar'), 'perché.txt', 'dal rar'));
  assert.equal(rar.ok && readFileSync(rar.percorso, 'utf8'), 'dal rar', rar.frase);
  const chiuso = await archivio(join(dir, 'segreto.7z'), { 'uno.txt': 'dal 7z' }, ['-pgiusta', '-mhe=on']);
  assert.equal((await estrai(chiuso)).ok, false);
  const aperta = await Estrazione.estrai({ ...aperto(chiuso), password: 'giusta' }, { confermato: true });
  assert.equal(aperta.ok && readFileSync(aperta.percorso, 'utf8'), 'dal 7z', aperta.frase);
});

// Una versione nuova di 7-Zip entra da sola a prove verdi (#4394): questi due comportamenti li dà lui.
test('un archivio diviso in più file si estrae dal primo, e un nome con un segno di controllo esce pulito', async () => {
  const dir = cartellaTemporanea('filo-arc-');
  const byte = readFileSync(await archivio(join(dir, 'intero', 'a.7z'), { 'uno.txt': 'diviso in due' }));
  const meta = Math.floor(byte.length / 2);
  writeFileSync(join(dir, 'tesi.7z.001'), byte.subarray(0, meta));
  writeFileSync(join(dir, 'tesi.7z.002'), byte.subarray(meta));
  const r = await estrai(join(dir, 'tesi.7z.001'));
  assert.equal(r.ok && readFileSync(r.percorso, 'utf8'), 'diviso in due', r.frase);
  // Le cartelle con un'icona fatte su un Mac hanno davvero un file che si chiama «Icon» più un a capo.
  const mac = await estrai(zipGrezzo(join(dir, 'mac.zip'), [{ nome: 'Icon\r', dati: 'icona' }, { nome: 'b.txt', dati: 'b' }]));
  assert.equal(mac.ok && readFileSync(join(mac.percorso, 'Icon'), 'utf8'), 'icona', mac.frase);
});

test('un nome che prova a uscire dalla cartella resta dentro', async () => {
  const fuori = cartellaTemporanea('filo-arc-');
  const dir = join(fuori, 'a', 'b');
  mkdirSync(dir, { recursive: true });
  const zip = zipGrezzo(join(dir, 'cattivo.zip'), [
    { nome: '../../scappato.txt', dati: 'x' }, { nome: '/assoluto.txt', dati: 'x' }, { nome: '..\\..\\indietro.txt', dati: 'x' }, { nome: 'buono.txt', dati: 'bene' },
  ]);
  const r = await estrai(zip);
  assert.equal(r.ok, true, r.frase);
  assert.equal(readFileSync(join(r.percorso, 'buono.txt'), 'utf8'), 'bene');
  const lista = tutti(fuori);
  assert.equal(lista.filter((n) => n.startsWith('a/b/cattivo/')).length, lista.length - 1, `fuori dalla cartella: ${lista}`);
  assert.equal(existsSync('/assoluto.txt'), false);
});

test('una cartella o un file con lo stesso nome non si tocca: ciò che esce riceve un numero', async () => {
  const dir = cartellaTemporanea('filo-arc-');
  const zip = await archivio(join(dir, 'pratica.zip'), { 'uno.txt': 'nuovo', 'due.txt': 'nuovo' });
  mkdirSync(join(dir, 'pratica'));
  writeFileSync(join(dir, 'pratica', 'uno.txt'), 'mio');
  writeFileSync(join(dir, 'due.txt'), 'mio');
  const tutto = await estrai(zip);
  const solo = await estrai(zip, { nomi: ['due.txt'] });
  assert.ok(tutto.ok && tutto.rinominato && solo.ok && solo.rinominato);
  assert.equal(readFileSync(join(dir, 'pratica', 'uno.txt'), 'utf8'), 'mio');
  assert.equal(readFileSync(join(dir, 'due.txt'), 'utf8'), 'mio');
  assert.equal(readFileSync(join(tutto.percorso, 'uno.txt'), 'utf8'), 'nuovo');
  assert.equal(readFileSync(solo.percorso, 'utf8'), 'nuovo');
});

test('due nomi che su questo computer sarebbero lo stesso file escono tutti e due', async () => {
  const dir = cartellaTemporanea('filo-arc-');
  const zip = zipGrezzo(join(dir, 'doppi.zip'), [{ nome: 'Nota.txt', dati: 'prima' }, { nome: 'nota.txt', dati: 'seconda' }]);
  const r = await estrai(zip);
  assert.deepEqual(tutti(r.percorso).map((n) => readFileSync(join(r.percorso, n), 'utf8')).sort(), ['prima', 'seconda']);
});

test('ciò che esce con un altro nome, e i collegamenti che non escono, si dicono', async () => {
  const dir = cartellaTemporanea('filo-arc-');
  const lungo = `${'a'.repeat(230)}.txt`;
  const r = await estrai(zipGrezzo(join(dir, 'a.zip'), [
    { nome: 'n.txt', dati: 'ciao' }, { nome: lungo, dati: 'x' }, { nome: 'con.txt', dati: 'x' }, { nome: 'scorciatoia', dati: '/etc/passwd', collegamento: true },
  ]));
  assert.equal(r.ok, true, r.frase);
  assert.deepEqual(r.cambiati.sort(), [lungo, 'con.txt'].sort());
  assert.deepEqual(r.collegamenti, ['scorciatoia']);
  assert.equal(tutti(r.percorso).length, 3);
  assert.equal(tutti(r.percorso).includes('con.txt'), false, 'Windows non lo accetta');
});

test('un archivio che dichiara meno di quello che scrive si ferma, e non lascia niente', async () => {
  const dir = cartellaTemporanea('filo-arc-');
  const zip = zipGrezzo(join(dir, 'bugiardo.zip'), [{ nome: 'piccolo.bin', dati: Buffer.alloc(8 * 1024 * 1024, 1), dichiarati: 10 }]);
  const r = await estrai(zip);
  assert.equal(r.ok, false);
  assert.ok(r.frase);
  assert.deepEqual(readdirSync(dir), ['bugiardo.zip']);
});

test('un file si riconosce dal contenuto, qualunque nome abbia', async () => {
  const dir = cartellaTemporanea('filo-arc-');
  const di = async (nome, dati) => { writeFileSync(join(dir, nome), dati); return riconosci(join(dir, nome)); };
  const senza = await di('dispense_finali', pdf([['Dispense']]));
  assert.deepEqual([senza.tipo, senza.come, senza.giusto], ['pdf', 'scheda', false]);
  assert.equal((await di('lettera.zip', docx(['Ciao']))).tipo, 'docx', 'un Word non è un archivio');
  const zip = zipGrezzo(join(dir, 'uno.zip'), [{ nome: 'a.pdf', dati: pdf([['Dentro']]) }]);
  assert.equal((await riconosci(zip)).tipo, 'zip', 'il PDF che ha dentro non lo rende un PDF');
  assert.equal((await di('fattura.pdf', `MZ${'\u0001'.repeat(400)}`)).come, 'programma', 'un programma travestito da PDF');
  assert.equal((await di('vuoto.pdf', '')).tipo, 'vuoto');
  assert.equal((await di('bolletta.pdf', '<html><body>Sessione scaduta</body></html>')).giusto, false, 'la pagina d\'errore di un portale');
  assert.equal((await di('pagina.html', '<html><body>Ciao</body></html>')).giusto, true);
  assert.equal((await di('appunti', 'Domani: comprare il pane')).come, 'editor');
});

test('due scaricamenti con lo stesso percorso: per la domanda sui programmi vale il sito dell\'ultimo', () => {
  const DL = require('../../src/main/services/downloads.js');
  const savePath = join(cartellaTemporanea('filo-arc-'), 'giochi.zip');
  const da = (id, giorno, sito) => ({ id, state: 'completed', savePath, filename: 'giochi.zip', url: `https://${sito}/giochi.zip`, site: sito, startedAt: `2026-01-0${giorno}T10:00:00.000Z` });
  for (const lista of [[da('a', 1, 'fidato.it'), da('b', 2, 'altro.it')], [da('b', 2, 'altro.it'), da('a', 1, 'fidato.it')]]) {
    DL._records.clear();
    for (const r of lista) DL._records.set(r.id, r);
    assert.equal(DL.provenienzaDi(savePath).id, 'b');
  }
  DL._records.clear();
});

test('un .p7m dà il documento e il nome di chi ha firmato', async () => {
  const der = (tag, ...figli) => {
    const c = Buffer.concat(figli.map((f) => Buffer.from(f)));
    return Buffer.concat([Buffer.from(c.length < 128 ? [tag, c.length] : [tag, 0x82, c.length >> 8, c.length & 255]), c]);
  };
  const oid = (hex) => der(6, Buffer.from(hex, 'hex'));
  const chi = (nome) => der(0x30, der(0x31, der(0x30, oid('550403'), der(0x0c, nome))));
  const certificato = der(0x30, der(0x30, der(0xa0, der(2, [2])), der(2, [7]), der(0x30), chi('Ente certificatore'), der(0x30), chi('Mario Rossi')));
  const p7m = der(0x30, oid('2a864886f70d010702'), der(0xa0, der(0x30,
    der(2, [1]), der(0x31), der(0x30, oid('2a864886f70d010701'), der(0xa0, der(4, '%PDF-1.4 relazione'))),
    der(0xa0, certificato), der(0x31, der(0x30, der(2, [1]), der(0x30, chi('Ente certificatore'), der(2, [7])))))));
  for (const b of [p7m, Buffer.from(p7m.toString('base64'))]) {
    const file = join(cartellaTemporanea('filo-arc-'), 'relazione.pdf.p7m');
    writeFileSync(file, b);
    assert.equal((await riconosci(file)).tipo, 'p7m', 'non il PDF che contiene');
    const r = firmato.apri(b);
    assert.equal(r.ok && r.contenuto.toString(), '%PDF-1.4 relazione');
    assert.deepEqual(r.firmatari, ['Mario Rossi']);
  }
});

test('un .p7m fatto di milioni di pezzi vuoti si rifiuta, invece di riempire la memoria di Filo', () => {
  const lungo = (tag, c) => { const l = Buffer.alloc(6); l.writeUInt8(tag, 0); l.writeUInt8(0x84, 1); l.writeUInt32BE(c.length, 2); return Buffer.concat([l, c]); };
  const tipo = Buffer.from('06092a864886f70d010702', 'hex');
  const con = (contenuto) => lungo(0x30, Buffer.concat([tipo, lungo(0xa0, lungo(0x30, Buffer.concat([Buffer.from([2, 1, 1, 0x31, 0]), lungo(0x30, Buffer.concat([tipo, lungo(0xa0, contenuto)]))])))]));
  const pezzi = (n) => lungo(0x24, Buffer.alloc(n * 3, Buffer.from([4, 1, 65])));
  assert.equal(firmato.apri(con(pezzi(500_000))).contenuto.length, 500_000, 'un documento grande a pezzi si legge');
  assert.equal(firmato.apri(con(pezzi(1_500_000))).ok, false);
});
