// L'interruttore delle altre applicazioni si offre solo quando un'azione di Filo usa il componente (#779, arriva con #781):
// fino ad allora né la pagina né la chat lo mostrano, e un'impostazione accesa da prima non scarica niente.
// Nelle prove lo offre un elenco di pacchetti di prova (FILO_ALTRE_APP_PACCHETTI con FILO_USER_DATA).

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { existsSync } from 'node:fs';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const dir = cartellaTemporanea('filo-altreapp-offerta-');
delete process.env.FILO_ALTRE_APP_PACCHETTI;
process.env.FILO_USER_DATA = dir;
require(join(ROOT, 'src/shared/constants.js'));
require(join(ROOT, 'src/shared/preferences.js'));
require(join(ROOT, 'src/shared/vociImpostazioni.js'));
const C = globalThis.SN_CONST;
const P = globalThis.SN_PREF;
const V = globalThis.SN_VOCI_IMPOSTAZIONI;
// Le chiavi la chat le legge da impostazioni(leggi), voce per voce (#1564).
const voceDellaChat = () => V.voci().find((v) => v.chiave === 'altre_applicazioni');

after(() => togliCartella(dir));

function conElencoDiProva(fn) {
  process.env.FILO_ALTRE_APP_PACCHETTI = join(dir, 'pacchetti.json');
  try { return fn(); } finally { delete process.env.FILO_ALTRE_APP_PACCHETTI; }
}

test('fuori dalle prove non è offerta: nessuna azione usa ancora il componente', () => {
  assert.equal(C.altreAppOfferta({}), false);
  assert.equal(C.altreAppOfferta({ FILO_ALTRE_APP_PACCHETTI: '/x.json' }), false, 'l\'elenco di prova vale solo con i dati isolati delle prove');
  assert.equal(C.altreAppOfferta({ FILO_USER_DATA: '/d', FILO_ALTRE_APP_PACCHETTI: '/x.json' }), true);
});

test('la chat non vede né risolve la voce finché non è offerta; offerta, la accende con la conferma', () => {
  assert.equal(P.setterDellaChiave('altre_applicazioni'), null);
  assert.equal(P.buildPreferencePartial('altre_applicazioni', true), null);
  assert.ok(!P.righeDescrizione().some((r) => r.includes('altre_applicazioni')));
  conElencoDiProva(() => {
    assert.deepEqual(P.buildPreferencePartial('altre_applicazioni', true).partial, { altreApp: { enabled: true } });
    assert.ok(P.righeDescrizione().some((r) => r.startsWith('• altre_applicazioni:') && r.endsWith('[conferma]')));
  });
});

test('un\'impostazione accesa da prima non scarica niente finché la voce non è offerta, e lo stato lo dice alla pagina', async () => {
  const A = require(join(ROOT, 'src/main/services/altreApp/index.js'));
  try {
    await A.seguiImpostazioni({ altreApp: { enabled: true } });
    const s = await A.statoPerPagina({ verifica: true });
    assert.equal(s.offerta, false);
    assert.equal(s.attiva, false);
    assert.equal(s.fase, 'assente');
    assert.equal(existsSync(join(dir, 'componenti')), false);
    const w = await A.computerDriver.windows();
    assert.equal(w.ok, false);
    assert.match(w.motivo, /nessuna azione/);
  } finally { A.allUscita(); }
});
