// Le due impostazioni del tasto destro a icone (#2555): grandezza e icone per riga. Fuori dai limiti un valore salvato
// torna dentro, uno chiesto a parole è un rifiuto col numero; i limiti detti al modello sono quelli che l'app rispetta.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'i18n.js'));
require(join(ROOT, 'src', 'shared', 'constants.js'));
require(join(ROOT, 'src', 'shared', 'preferences.js'));
const C = globalThis.SN_CONST;
const P = globalThis.SN_PREF;
const L = C.MENU_ICONE_LIMITI;

test('un valore salvato fuori dai limiti torna dentro, uno mancante prende quello di serie', () => {
  const serie = C.DEFAULT_SETTINGS.menuIcone;
  assert.deepEqual(C.opzioniMenuIcone(undefined), serie);
  assert.equal(C.opzioniMenuIcone({ icona: L.icona[0] - 5 }).icona, L.icona[0]);
  assert.equal(C.opzioniMenuIcone({ icona: L.icona[1] + 50 }).icona, L.icona[1]);
  assert.equal(C.opzioniMenuIcone({ colonne: 0 }).colonne, L.colonne[0]);
  assert.equal(C.opzioniMenuIcone({ colonne: '99' }).colonne, L.colonne[1]);
  assert.equal(C.opzioniMenuIcone({ colonne: '' }).colonne, serie.colonne);
  assert.equal(C.opzioniMenuIcone({ icona: 'boh' }).icona, serie.icona);
});

test('a parole: dentro i limiti si scrive, fuori è un rifiuto col numero e coi limiti', () => {
  assert.deepEqual(P.buildPreferencePartial('menu_icone_icona', '24').partial, { menuIcone: { icona: 24 } });
  assert.deepEqual(P.buildPreferencePartial('icone per riga', '4').partial, { menuIcone: { colonne: 4 } });
  const r = P.buildPreferencePartial('menu_icone_icona', String(L.icona[1] + 8)).rifiuto;
  assert.match(r, new RegExp(`${L.icona[1] + 8} è fuori dai limiti: da ${L.icona[0]} a ${L.icona[1]}`));
  assert.match(P.buildPreferencePartial('menu_icone_colonne', '1').rifiuto, new RegExp(`da ${L.colonne[0]} a ${L.colonne[1]}`));
});

test('a parole: il menu si chiude subito o resta un attimo per la conferma (#3136)', () => {
  const s = (v) => P.buildPreferencePartial('menu_icone_chiusura', v)?.partial?.menuIcone?.chiusura;
  for (const v of ['subito', 'si chiude subito', 'no', 'non resta aperto']) assert.equal(s(v), 'subito', v);
  for (const v of ['conferma', 'resta un attimo', 'dopo la conferma', 'sì']) assert.equal(s(v), 'conferma', v);
  assert.equal(s('boh'), undefined);
});

test('l\'aiuto per il modello dice i limiti che l\'app rispetta', () => {
  const voci = [P.setterDellaChiave('menu_icone_icona'), P.setterDellaChiave('menu_icone_colonne')];
  const testo = JSON.stringify(voci.map((v) => v && v.aiuto));
  assert.ok(testo.includes(`${L.icona[0]}-${L.icona[1]}`), testo);
  assert.ok(testo.includes(`${L.colonne[0]}-${L.colonne[1]}`), testo);
});
