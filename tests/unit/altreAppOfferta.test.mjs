// Da #781 un'azione di Filo usa il componente delle altre applicazioni (computer(usa)): l'interruttore di #779 si offre a
// tutti, in Preferenze e in chat, e accenderlo chiede la conferma. Prima di #781 restava nascosto.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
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
const voceDellaChat = () => V.voci().find((v) => v.chiave === 'altre_applicazioni');

after(() => togliCartella(dir));

test('offerta anche fuori dalle prove: computer(usa) usa il componente', () => {
  assert.equal(C.altreAppOfferta({}), true);
  assert.equal(C.altreAppOfferta(null), true);
});

test('la chat vede e risolve la voce, e accenderla chiede la conferma', () => {
  assert.deepEqual(P.buildPreferencePartial('altre_applicazioni', true).partial, { altreApp: { enabled: true } });
  assert.ok(voceDellaChat());
  assert.ok(P.setterDellaChiave('altre_applicazioni').costo >= 2, 'accenderla chiede la conferma');
  assert.match(P.setterDellaChiave('altre_applicazioni').risk, /ti chiede\s+prima l'OK/);
});
