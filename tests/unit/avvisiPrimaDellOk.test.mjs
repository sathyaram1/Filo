// #1710 — cosa dice il riquadro prima dell'OK: una voce sotto un blocco spento avvisa che non ha effetto (#835.2), e la
// cancellazione delle pagine nomina le schede chiuse fra quelle tolte (#872.3).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const SHARED = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'shared');
for (const f of ['constants.js', 'nomiSito.js', 'categorieSiti.js', 'preferences.js', 'righeAttivita.js', 'actionLevels.js', 'actionTools.js']) {
  require(join(SHARED, f));
}
const P = globalThis.SN_PREF;
const AL = globalThis.SN_ACTION_LEVELS;

const CASI = [
  ['siti_bloccati', 'aggiungi example.org', { siteBlock: { enabled: false } }, 'Il blocco dei siti in blacklist è spento', 'blocco_siti'],
  ['liste_pubbliche_blocco', 'true', { siteBlock: { enabled: false } }, 'Il blocco dei siti in blacklist è spento', 'blocco_siti'],
  ['controlli_rete_siti', 'true', { safeBrowse: { enabled: false } }, 'L\'avviso sui siti pericolosi è spento', 'navigazione_sicura'],
  ['giudizio_ai_siti', 'true', { safeBrowse: { enabled: false } }, 'L\'avviso sui siti pericolosi è spento', 'navigazione_sicura'],
];

for (const [chiave, valore, security, frase, principale] of CASI) {
  test(`#835.2 — ${chiave} col suo interruttore principale spento: l'utente lo legge nel riquadro, il modello nell'esito`, () => {
    const built = P.buildPreferencePartial(chiave, valore, { attuali: { security } });
    assert.equal(built.avvisoUtente, `${frase}: finché non si riaccende questo cambio non ha effetto.`);
    // Un nome di chiave è per il modello: all'utente non dice niente.
    assert.ok(!built.avvisoUtente.includes(principale));
    assert.ok(built.avviso.toLowerCase().startsWith(frase.toLowerCase()), 'le due strade dicono la stessa cosa');
    assert.ok(built.avviso.includes(`(chiave ${principale})`));
    const riquadro = AL.describe({ type: 'IMPOSTA_PREFERENZA', chiave, valore, _avviso: built.avvisoUtente });
    assert.ok(riquadro.includes(built.avvisoUtente), riquadro);
  });

  test(`#835.2 — ${chiave} col suo interruttore principale acceso: nessun avviso`, () => {
    const acceso = P.buildPreferencePartial(chiave, valore, { attuali: { security: { siteBlock: { enabled: true }, safeBrowse: { enabled: true } } } });
    assert.equal(acceso.avvisoUtente, undefined);
    assert.equal(acceso.avviso, undefined);
  });
}

test('#872.3 — la cancellazione delle pagine dice che le schede chiuse se ne vanno, nella domanda e al modello', () => {
  for (const periodo of ['ultima_ora', 'oggi', 'tutto']) {
    const domanda = AL.describe({ type: 'CANCELLA_PAGINE', periodo, _n: 3, _schede: 2 });
    assert.match(domanda, /Cancellare le 3 pagine visitate e le 2 schede chiuse /);
    assert.match(domanda, /Le chat restano\./);
  }
  const { description } = globalThis.SN_ACTION_TOOLS.TOOLS.CANCELLA_PAGINE;
  assert.match(description, /cancella .*schede chiuse/);
  for (const testo of [description, AL.describe({ type: 'CANCELLA_PAGINE', periodo: 'oggi' })]) {
    assert.doesNotMatch(testo, /schede chiuse[^.]*restano/);
  }
});
