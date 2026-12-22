// Nomi sensati per i file (#950): la pulizia del nome proposto non cambia mai l'estensione, non lascia
// caratteri che il disco rifiuta, non sovrascrive; «senza senso» riconosce i nomi da scanner e fotocamera.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
require(join(__dirname, '..', '..', 'src', 'shared', 'nomiFile.js'));
const N = globalThis.SN_NOMI_FILE;

test('il nome proposto perde virgolette, etichette ed estensione riscritta dal modello', () => {
  assert.equal(N.pulisci('«Bolletta luce marzo 2026.pdf»', { ext: '.pdf' }), 'Bolletta luce marzo 2026');
  assert.equal(N.pulisci('Nome: "Contratto affitto via Roma"\nSpero vada bene', { ext: '.pdf' }), 'Contratto affitto via Roma');
  assert.equal(N.pulisci('**Fattura Enel 03-2026**', { ext: '.PDF' }), 'Fattura Enel 03-2026');
  assert.equal(N.pulisci('Ricevuta.PDF', { ext: '.pdf' }), 'Ricevuta');
  // un'estensione diversa scritta dal modello non diventa parte del nome
  assert.equal(N.pulisci('Foto gatto sul divano.jpg', { ext: '.png' }), 'Foto gatto sul divano');
  // un punto che fa parte del nome resta
  assert.equal(N.pulisci('Verbale n. 12.2026', { ext: '.pdf' }), 'Verbale n. 12.2026');
});

test('caratteri che un disco rifiuta o che girano il testo non arrivano al nome', () => {
  assert.equal(N.pulisci('Bolletta 03/2026: luce', { ext: '.pdf' }), 'Bolletta 03-2026 - luce');
  assert.equal(N.pulisci('a<b>c|d?e*f"g', {}), 'abcdefg');
  assert.equal(N.pulisci('fattura\u202Efdp.exe', { ext: '.pdf' }), 'fatturafdp.exe');
  assert.equal(N.pulisci('...nascosto', {}), 'nascosto');
  assert.equal(N.pulisci('Fine con punti...  ', {}), 'Fine con punti');
  assert.equal(N.pulisci('CON', {}), 'CON (file)');
  assert.equal(N.pulisci('<script>alert(1)</script>', { ext: '.pdf' }), 'scriptalert(1)-script');
});

test('vuoto, soli spazi e «nessun nome» danno stringa vuota; un nome lunghissimo si accorcia alla parola', () => {
  assert.equal(N.pulisci('', {}), '');
  assert.equal(N.pulisci('   \n  ', {}), '');
  assert.equal(N.pulisci('NESSUN NOME', {}), '');
  assert.equal(N.pulisci('Nessun nome: il file è vuoto', {}), '');
  const lungo = N.pulisci('parola '.repeat(60), { ext: '.pdf' });
  assert.ok(Array.from(lungo).length <= N.MAX_BASE);
  assert.ok(!lungo.endsWith(' '));
  assert.match(lungo, /parola$/);
  // le emoji restano intere
  const emoji = N.pulisci('😀'.repeat(200), {});
  assert.equal(Array.from(emoji).length, N.MAX_BASE);
  assert.ok(!/[\uD800-\uDBFF]$/.test(emoji));
});

test('mai sovrascrivere: il nome occupato prende un numero', () => {
  const presenti = new Set(['Bolletta.pdf', 'Bolletta (2).pdf']);
  assert.equal(N.nomeLibero('Bolletta.pdf', (n) => presenti.has(n)), 'Bolletta (3).pdf');
  assert.equal(N.nomeLibero('Altro.pdf', (n) => presenti.has(n)), 'Altro.pdf');
});

test('tipi che Filo sa leggere per dare un nome', () => {
  assert.equal(N.tipoDi('/a/scan_00231.pdf'), 'pdf');
  assert.equal(N.tipoDi('C:\\x\\IMG_1.JPG'), 'immagine');
  assert.equal(N.tipoDi('lettera.docx'), 'documento');
  assert.equal(N.tipoDi('note.txt'), 'testo');
  assert.equal(N.tipoDi('setup.exe'), null);
  assert.equal(N.tipoDi('archivio.zip'), null);
  assert.equal(N.tipoDi('.bashrc'), null);
  assert.equal(N.tipoDi('config.ini'), null);
});

test('nomi senza senso: scanner, fotocamere, codici, «documento (3)»', () => {
  for (const n of ['scan_00231.pdf', 'IMG_20260301_101233.jpg', 'DSC0001.JPG', 'document (3).pdf', 'download.pdf',
    'Untitled.docx', 'Senza titolo 2.odt', 'WhatsApp Image 2026-03-01 at 10.00.00.jpeg',
    'Screenshot 2026-03-01 at 10.00.00.png', '3f2504e0-4f89-11d3-9a0c-0305e82c3301.pdf', 'a1b2c3.pdf',
    'Scansione 12 mar 2026.pdf', 'PXL_20260101_123456789.jpg', '12345.pdf']) {
    assert.equal(N.nomeSenzaSenso(n), true, n);
  }
  for (const n of ['fattura_123.pdf', 'Contratto affitto.pdf', 'CV.pdf', 'Bolletta luce marzo 2026.pdf',
    'Foto matrimonio.jpg', 'tesi-finale-rossi.docx', 'face.png']) {
    assert.equal(N.nomeSenzaSenso(n), false, n);
  }
});

test('#1266 nomi di serie delle app di scansione, dei sistemi e dei telefoni: non dicono niente', () => {
  for (const n of ['CamScanner 03-01-2026 10.12.pdf', 'Adobe Scan 1 mar 2026.pdf', 'Microsoft Lens 20260301-101233.pdf',
    'Office Lens 20260301-101233.jpg', 'Genius Scan 20260301.pdf', 'GeniusScan_20260301.pdf', 'Nuovo documento di testo.txt',
    'Nuovo documento di testo (2).txt', 'New Text Document.txt', 'New Text Document - Copy.txt', 'Senza nome.png',
    'Nuovo documento di Microsoft Word.docx', 'Documento senza titolo.docx', 'Untitled document.docx',
    'Screenshot_20260301-101233_Chrome.jpg', 'Screenshot_20260301_101233_WhatsApp.jpg', 'VID_20260301_101233.mp4',
    'VID-20260301-WA0001.mp4', 'IMG_1234.HEIC', 'IMG_0007.MOV', 'Screen Recording 2026-03-01 at 10.00.00.mov',
    'scan0001.tif', 'Screenshot_20260301-101233_Samsung Internet.jpg', 'Screenshot_20260301-101233_Google Play Store.jpg',
    'Screenshot_2026-03-01-10-12-33-123_com.android.chrome.jpg', 'Screenshot_20260301-101233_Chrome (1).jpg',
    'Screenshot_20260301-101233_Samsung Internet (2).jpg', 'Screenshot_20260301-101233_Chrome(1).jpg',
    // Gli spazi riscritti dal sito che riceve il file.
    'Adobe_Scan_1_mar_2026.pdf', 'Adobe-Scan-1-mar-2026.pdf', 'Microsoft_Lens_20260301-101233.pdf', 'Genius_Scan_20260301.pdf',
    'Nuovo_documento_di_testo.txt', 'New_Text_Document.txt', 'Senza_nome.png']) {
    assert.equal(N.nomeSenzaSenso(n), true, n);
  }
  for (const n of ['Contratto affitto 2026.pdf', 'CamScanner contratto affitto.pdf', 'Adobe Scan bolletta gas.pdf',
    'Screenshot_20260301-101233_Chrome ricevuta bonifico.jpg', 'Screenshot_20260301-101233_Chrome ricevuta (1).jpg',
    'Nuovo regolamento condominio.pdf', 'Video matrimonio Anna.mp4', 'Screenshot ricevuta bonifico.png',
    'Microsoft fattura marzo.pdf', 'Testo canzone.txt', 'Nome e cognome.txt', 'Adobe_Scan_Bolletta_luce.pdf', 'Contratto_affitto_2026.pdf']) {
    assert.equal(N.nomeSenzaSenso(n), false, n);
  }
});

test('#1266 foto HEIC, TIFF e video sono tipi che Filo legge', () => {
  assert.equal(N.tipoDi('IMG_1234.HEIC'), 'immagine');
  assert.equal(N.tipoDi('foto.heif'), 'immagine');
  assert.equal(N.tipoDi('scan0001.tif'), 'immagine');
  assert.equal(N.tipoDi('scan0001.TIFF'), 'immagine');
  for (const n of ['VID_1.mp4', 'IMG_0007.MOV', 'a.m4v', 'a.3gp', 'a.webm', 'a.mkv', 'a.avi']) assert.equal(N.tipoDi(n), 'video', n);
  assert.equal(N.pulisci('Gatto sul divano.heic', { ext: '.HEIC' }), 'Gatto sul divano');
  assert.equal(N.pulisci('Compleanno Luca.mp4'), 'Compleanno Luca');
});

// #1829 — un video che nessuno qui decodifica (l'HEVC dei telefoni): data e durata dal «moov», anche in fondo al file.
test('#1829 data e durata di un MOV dal suo mvhd, col moov dopo i dati; senza data niente', async () => {
  const { writeFileSync } = await import('node:fs');
  const { cartellaTemporanea, togliCartella } = await import('../helpers/percorsi.mjs');
  const Nomi = require(join(__dirname, '..', '..', 'src', 'main', 'services', 'nomiFile.js'));
  const scatola = (tipo, corpo) => { const h = Buffer.alloc(8); h.writeUInt32BE(8 + corpo.length, 0); h.write(tipo, 4, 'latin1'); return Buffer.concat([h, corpo]); };
  const mov = (secondi1904) => {
    const mvhd = Buffer.alloc(100);
    mvhd.writeUInt32BE(0, 0); // versione 0, niente flag
    mvhd.writeUInt32BE(secondi1904, 4); mvhd.writeUInt32BE(secondi1904, 8);
    mvhd.writeUInt32BE(600, 12); mvhd.writeUInt32BE(600 * 83, 16);
    return Buffer.concat([scatola('ftyp', Buffer.from('qt  \0\0\0\0qt  ', 'latin1')), scatola('mdat', Buffer.alloc(5000, 7)),
      scatola('moov', scatola('mvhd', mvhd))]);
  };
  const dir = cartellaTemporanea('filo-mov-');
  try {
    const p = join(dir, 'IMG_4521.MOV');
    writeFileSync(p, mov(Date.UTC(2026, 2, 1, 12, 0, 0) / 1000 + 2082844800));
    const dati = await Nomi.datiDelVideo(p);
    assert.match(dati, /Girato il 1 marzo 2026 alle/);
    assert.match(dati, /Durata 1 min 23 s/);
    writeFileSync(p, mov(0));
    assert.equal(await Nomi.datiDelVideo(p), '');
  } finally { togliCartella(dir); }
});
