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
