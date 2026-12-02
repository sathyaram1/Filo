// #2092.1 — i nomi dei permessi di un sito stanno in un posto solo: tasto destro della scheda, pagina Sicurezza e
// chat dicono la stessa scelta con le stesse parole, accordate («Notifiche: negate»).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const N = require(join(ROOT, 'src', 'shared', 'nomiPermessi.js'));
require(join(ROOT, 'src', 'shared', 'menuLinguetta.js'));
const M = globalThis.SN_MENU_LINGUETTA;
const leggi = (...p) => readFileSync(join(ROOT, ...p), 'utf8');

test('la riga accorda l\'esito col nome; una parte sconosciuta resta col suo codice', () => {
  assert.equal(N.etichetta({ parte: 'audio', si: true }), 'Microfono: consentito');
  assert.equal(N.etichetta({ parte: 'posizione', si: false }), 'Posizione: negata');
  assert.equal(N.etichetta({ parte: 'notifiche', si: false }), 'Notifiche: negate');
  assert.equal(N.etichetta({ parte: 'scaricamenti', si: true }), 'Più file senza un tuo clic: consentiti');
  assert.equal(N.etichetta({ parte: 'nuova', si: true }), 'nuova: consentito');
});

test('il tasto destro della scheda scrive la stessa riga della pagina Sicurezza e della chat', () => {
  for (const parte of Object.keys(N.PARTI)) {
    for (const si of [true, false]) assert.equal(M.rigaPermesso({ parte, si }).label, N.etichetta({ parte, si }), parte);
  }
  assert.equal(M.PARTI, N.PARTI);
});

test('pagina Sicurezza e chat prendono i nomi da qui, e nessuno ne tiene una copia', () => {
  assert.match(leggi('src', 'pages', 'security', 'security.js'), /SN_NOMI_PERMESSI\.etichetta\(s\)/);
  assert.match(leggi('src', 'main', 'services', 'permessiPagine.js'), /NomiPermessi\.etichetta\(s\)/);
  for (const html of [['src', 'pages', 'security', 'security.html'], ['src', 'renderer', 'shell.html']]) {
    const testo = leggi(...html);
    const qui = testo.indexOf('shared/nomiPermessi.js');
    assert.ok(qui > 0, `${html.join('/')} non carica nomiPermessi.js`);
    const chi = html[1] === 'renderer' ? 'shared/menuLinguetta.js' : 'security.js"';
    assert.ok(testo.indexOf(chi) > qui, `${html.join('/')}: nomiPermessi.js va prima di chi lo usa`);
  }
  for (const f of [['src', 'shared', 'i18n.js'], ['src', 'shared', 'menuLinguetta.js'], ['src', 'pages', 'security', 'security.js'],
    ['src', 'main', 'services', 'permessiPagine.js']]) {
    const testo = leggi(...f);
    assert.doesNotMatch(testo, /options_site_perms_(part_|yes|no)|'Presenza al computer'|senza un tuo clic', g:/, f.join('/'));
  }
});
