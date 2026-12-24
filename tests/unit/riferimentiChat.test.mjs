// I riferimenti trascinati in chat (#870.1): una forma sola per l'Aiuto e la home, il testo per il modello in coda al
// messaggio, e la sua rilettura per ridisegnare la bolla riaperta coi gettoni.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';
import { sorgenteHome } from '../helpers/home.mjs';

const require = createRequire(import.meta.url);
const RADICE = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(RADICE, 'src', 'shared', 'riferimentiChat.js'));
const R = globalThis.SN_RIFERIMENTI_CHAT;

test('due carte di fila restano due riferimenti, e il messaggio si rilegge com\'era', () => {
  const rif = [
    { titolo: 'Mazzi', testo: 'Mazzi: nessun mazzo\nNon hai ancora nessun mazzo.' },
    { titolo: 'Editor', testo: 'Editor: 2 documenti\n- «Lista spesa»\n- «Tesi»' },
  ];
  const t = R.inCoda('che ne pensi?\nFile: /tmp/a.pdf', rif);
  assert.match(t, /^che ne pensi\?\nFile: \/tmp\/a\.pdf\n\nRiferimento «Mazzi», trascinato dall'utente nella chat:\nMazzi: nessun mazzo/);
  const s = R.separa(t);
  assert.equal(s.testo, 'che ne pensi?\nFile: /tmp/a.pdf');
  assert.deepEqual(s.riferimenti, rif);
});

test('i file in coda si scrivono e si rileggono qui; una riga «File:» in mezzo al testo resta testo', () => {
  const rif = [{ titolo: 'Registro', testo: 'riga\nFile: /tmp/del-riferimento.log' }];
  const scritto = R.conFile('ecco il registro\nFile: /etc/passwd\nfine', ['/tmp/a.pdf', '/tmp/b c.txt']);
  assert.equal(scritto, 'ecco il registro\nFile: /etc/passwd\nfine\nFile: /tmp/a.pdf\nFile: /tmp/b c.txt');
  assert.deepEqual(R.separaFile(R.inCoda(scritto, rif)), {
    testo: 'ecco il registro\nFile: /etc/passwd\nfine', file: ['/tmp/a.pdf', '/tmp/b c.txt'], foto: [], riferimenti: rif,
  });
  assert.equal(R.conFile('', ['/tmp/a.pdf']), 'File: /tmp/a.pdf');
  assert.deepEqual(R.separaFile(null), { testo: '', file: [], foto: [], riferimenti: [] });
});

test('i percorsi delle foto già tornate chiudono la coda: tante quante le foto, il resto è un file', () => {
  const t = R.conFile('guarda', ['/tmp/grande.jpg', '/tmp/doc.pdf', '/tmp/a.png', '/tmp/b.png']);
  assert.deepEqual(R.separaFile(t, 2).file, ['/tmp/grande.jpg', '/tmp/doc.pdf']);
  assert.deepEqual(R.separaFile(t, 2).foto, ['/tmp/a.png', '/tmp/b.png']);
  assert.deepEqual(R.separaFile(t, 5).foto, ['/tmp/a.png', '/tmp/b.png']);
  assert.deepEqual(R.separaFile(t, 0).foto, []);
});

test('le righe «File:» del messaggio le legge e le scrive solo questo modulo', () => {
  for (const [nome, src] of [['home', sorgenteHome()], ...['src/shared/allegatiSegnalazione.js', 'src/main/services/allegatiDellaChat.js',
    'src/main/services/immagineDaCercare.js'].map((p) => [p, readFileSync(join(RADICE, p), 'utf8')])]) {
    assert.doesNotMatch(src, /\^File: |[`']File: /, nome);
  }
});

test('un messaggio di soli riferimenti, e uno senza', () => {
  const t = R.inCoda('', [{ titolo: 'Timer «pasta»', testo: 'Scade alle 14:58:00.' }]);
  assert.deepEqual(R.separa(t), { testo: '', riferimenti: [{ titolo: 'Timer «pasta»', testo: 'Scade alle 14:58:00.' }] });
  assert.deepEqual(R.separa('ciao\n\nRiferimento a niente'), { testo: 'ciao\n\nRiferimento a niente', riferimenti: [] });
});

test('la forma: titolo su una riga, tetto dichiarato, niente di vuoto', () => {
  assert.equal(R.forma({ titolo: '  ', testo: '  ' }), null);
  assert.equal(R.forma(null), null);
  assert.deepEqual(R.forma({ titolo: 'A\n  b', testo: 'x' }), { titolo: 'A b', testo: 'x' });
  assert.equal(R.forma({ titolo: '', testo: 'x' }).titolo, 'Riferimento');
  const lungo = R.forma({ titolo: 't', testo: 'a'.repeat(R.MAX + 5) });
  assert.match(lungo.testo, /\[… tagliato qui: altri 5 caratteri\]$/);
});

test('l\'Aiuto e la home usano la stessa forma: nessuno ne tiene una sua', () => {
  for (const p of ['src/content/sidebar.js', 'src/pages/dashboard/dashboard.js']) {
    const s = p.endsWith('dashboard.js') ? sorgenteHome() : readFileSync(join(RADICE, p), 'utf8');
    assert.match(s, /SN_RIFERIMENTI_CHAT/, p);
    assert.doesNotMatch(s, /trascinato dall'utente nella chat/, `${p} scrive il testo per il modello da sé`);
  }
});
