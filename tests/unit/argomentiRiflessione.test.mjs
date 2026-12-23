// Sentinella: ogni testo di src/argomenti/ si legge senza errori e ha il suo interruttore col suo titolo (#3450). Senza la
// voce in cambi.js i contatori anonimi non saprebbero quale argomento si spegne.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import '../../src/shared/riflessione.js';
import '../../src/shared/paroleBarra.js';
import '../../src/shared/cambi.js';
import '../../src/shared/actionLevels.js';

const CARTELLA = fileURLToPath(new URL('../../src/argomenti/', import.meta.url));
const R = globalThis.SN_RIFLESSIONE;
const letti = readdirSync(CARTELLA).map((f) => R.leggiArgomento(f.replace(/\.txt$/, ''), readFileSync(CARTELLA + f, 'utf8')));

test('ogni argomento si legge, ha la sua voce col titolo e usa azioni che esistono', () => {
  assert.ok(letti.length > 0);
  for (const a of letti) {
    assert.equal(a.errore, undefined, `${a.id}: ${a.errore}`);
    const voce = globalThis.SN_CAMBI.VOCI[`riflessione.argomenti.${a.id}`];
    assert.ok(voce, `manca riflessione.argomenti.${a.id} in cambi.js`);
    assert.ok(voce.nome.includes(`«${a.titolo}»`), `${a.id}: la voce non porta il titolo di adesso`);
    assert.ok(a.fatto, `${a.id}: senza «fatto» la riga del mattino dice «fatto una cosa»`);
    for (const x of a.azioni) assert.ok(globalThis.SN_ACTION_LEVELS.REGISTRY[x.tipo], `${a.id}: azione ${x.tipo} sconosciuta`);
  }
});

test('nessuna voce in cambi.js resta senza il suo argomento', () => {
  const ids = new Set(letti.map((a) => a.id));
  for (const k of Object.keys(globalThis.SN_CAMBI.VOCI)) {
    const m = /^riflessione\.argomenti\.([a-z0-9-]+)$/.exec(k);
    if (m) assert.ok(ids.has(m[1]), `${k}: l’argomento non c’è più`);
  }
});
