// #1267 — chiedere un suono a parole vuol dire volerlo sentire: col volume di quel suono a zero la richiesta lo
// riporta a quello di serie e la conferma lo dice; col volume già udibile non lo tocca. Le durate della suoneria e
// quelle proprie degli avvisi (#1289) si chiedono a parole, coi loro limiti.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(join(ROOT, 'package.json'));

globalThis.window = globalThis;
require(join(ROOT, 'src/shared/tabColor.js'));
require(join(ROOT, 'src/shared/constants.js'));
require(join(ROOT, 'src/shared/preferences.js'));
require(join(ROOT, 'src/shared/cambi.js'));

const { buildPreferencePartial: b } = globalThis.SN_PREF;
const D = globalThis.SN_CONST.DEFAULT_SETTINGS;
const con = (over) => ({ ...D, ...over, notifications: { ...D.notifications, ...(over.notifications || {}) } });

test('porta 1: la suoneria chiesta col volume della suoneria a zero torna udibile, e lo dice', () => {
  const r = b('suoneria', 'delicata', { attuali: con({ timerRingtoneVolume: 0 }) });
  assert.deepEqual(r.partial, { timerRingtone: 'gentle', timerRingtoneVolume: D.timerRingtoneVolume });
  assert.ok(D.timerRingtoneVolume > 0);
  assert.equal(r.label, 'Suoneria timer → Delicata; il volume era a zero, ora è al 100%');
  const su = b('suoneria', 'delicata', { attuali: con({ timerRingtoneVolume: 35 }) });
  assert.deepEqual(su.partial, { timerRingtone: 'gentle' }, 'un volume scelto non si tocca');
  assert.equal(su.label, 'Suoneria timer → Delicata');
});

test('porta 2: un motivo per le notifiche col loro volume a zero lo accende udibile', () => {
  const r = b('suono notifiche', 'carillon', { attuali: con({ notifications: { soundVolume: 0 } }) });
  assert.deepEqual(r.partial.notifications, { soundEnabled: true, sound: 'chime', soundVolume: D.notifications.soundVolume });
  assert.match(r.label, /il volume era a zero/);
});

test('porta 3: «accendi il suono delle notifiche» col volume a zero lo rialza; spegnere non tocca il volume', () => {
  const r = b('suono delle notifiche', 'accendi', { attuali: con({ notifications: { soundVolume: 0 } }) });
  assert.deepEqual(r.partial.notifications, { soundEnabled: true, soundVolume: D.notifications.soundVolume });
  assert.equal(r.label, 'Suono degli avvisi → acceso; il volume era a zero, ora è al 100%');
  const via = b('suono delle notifiche', 'spegni', { attuali: con({ notifications: { soundVolume: 0 } }) });
  assert.deepEqual(via.partial.notifications, { soundEnabled: false });
});

test('il campanello è un motivo che si chiede a parole', () => {
  assert.equal(b('suoneria', 'campanello').partial.timerRingtone, 'bell');
  assert.equal(b('suoneria', 'carillon').partial.timerRingtone, 'chime');
});

// I nomi dei motivi stanno in tre posti (i suoni, la chat, il registro dei cambi): un motivo nuovo li tocca tutti.
test('ogni motivo di SN_SOUNDS ha lo stesso nome a parole e nel registro dei cambi', () => {
  require(join(ROOT, 'src/shared/sounds.js'));
  const S = globalThis.SN_SOUNDS;
  assert.deepEqual(globalThis.SN_PREF.TONI_ETICHETTE, S.TONE_LABELS);
  const nelRegistro = globalThis.SN_CAMBI.VOCI.timerRingtone.valori;
  assert.deepEqual(Object.keys(nelRegistro).sort(), [...S.TONE_IDS].sort());
  for (const id of S.TONE_IDS) {
    assert.equal(nelRegistro[id], S.TONE_LABELS[id].toLowerCase());
    assert.equal(globalThis.SN_PREF.tonoDa(S.TONE_LABELS[id]), id, `«${S.TONE_LABELS[id]}» a parole è ${id}`);
  }
  assert.ok(S.TONES[D.timerRingtone], 'la suoneria di serie è un motivo che esiste');
});

test('le durate della suoneria si chiedono a parole, in minuti o in ore, coi limiti', () => {
  assert.deepEqual(b('durata suoneria', '5 minuti').partial, { suoneriaDurata: { minuti: 5 } });
  assert.deepEqual(b('durata bip', "un'ora").partial, { suoneriaDurata: { bipMinuti: 60 } });
  assert.deepEqual(b('durata bip', '2 ore').partial, { suoneriaDurata: { bipMinuti: 120 } });
  assert.deepEqual(b('durata bip', 'niente').partial, { suoneriaDurata: { bipMinuti: 0 } });
  assert.match(b('durata suoneria', '0').rifiuto, /da 1 a 120/);
  assert.match(b('durata bip', '9999').rifiuto, /da 0 a 600/);
});

// #1877.2: l'unità detta dall'utente decide, non quella della voce.
test('le durate dette in un\'altra unità o in frazioni d\'ora si leggono nell\'unità detta', () => {
  assert.deepEqual(b('durata suoneria', '30 secondi').partial, { suoneriaDurata: { minuti: 1 } }, 'il minimo, non mezz’ora');
  assert.deepEqual(b('durata suoneria', '90 secondi').partial, { suoneriaDurata: { minuti: 2 } });
  assert.deepEqual(b('durata bip', '2h').partial, { suoneriaDurata: { bipMinuti: 120 } });
  assert.deepEqual(b('durata bip', "un'ora e mezza").partial, { suoneriaDurata: { bipMinuti: 90 } });
  assert.deepEqual(b('durata bip', '1 ora e 30').partial, { suoneriaDurata: { bipMinuti: 90 } });
  assert.deepEqual(b('conferme brevi', '500 ms').partial, { notifications: { breviSec: 0.5 } });
});

// #1877.3: «20 secondi» rispondeva «0 minuti è fuori dai limiti», «30 secondi» metteva un minuto.
test('una suoneria o dei bip chiesti per meno di un minuto valgono un minuto, e la conferma lo dice', () => {
  for (const detto of ['20 secondi', '30 secondi', '1 secondo', 'mezzo minuto']) {
    const r = b('durata suoneria', detto);
    assert.deepEqual(r.partial, { suoneriaDurata: { minuti: 1 } }, detto);
    assert.match(r.label, /1 min \(meno di un minuto non si può\)$/, detto);
    assert.doesNotMatch(r.label, /\b0 minuti\b/, detto);
  }
  const bip = b('durata bip', '20 secondi');
  assert.deepEqual(bip.partial, { suoneriaDurata: { bipMinuti: 1 } }, 'dei bip chiesti non diventano «niente»');
  assert.equal(b('durata suoneria', '5 minuti').label, 'Suoneria di timer e sveglie → 5 min', 'sopra il minuto nessuna nota');
  assert.match(b('durata suoneria', '0 secondi').rifiuto, /^0 minuti è fuori dai limiti: da 1 a 120/, 'lo 0 detto resta un rifiuto');
});

test('le durate proprie degli avvisi: secondi, «resta» o di nuovo in proporzione', () => {
  assert.deepEqual(b('durata conferme brevi', '1,5 secondi').partial, { notifications: { breviSec: 1.5 } });
  assert.deepEqual(b('durata avvisi con pulsante', 'restano finché li chiudo').partial, { notifications: { pulsanteSec: 0 } });
  assert.deepEqual(b('durata conferme brevi', 'in proporzione').partial, { notifications: { breviSec: null } });
  assert.match(b('durata avvisi con pulsante', '500').rifiuto, /120 secondi/);
});
