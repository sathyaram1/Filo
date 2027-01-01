// Le partenze a parole (#3072): «torna alla partenza» detto da chi usa Filo, «mettilo per tutti» detto dall'owner.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { ROOT, caricaCondivisi } from '../helpers/condivisi.mjs';

const require = createRequire(import.meta.url);
await caricaCondivisi();
const auth = require(join(ROOT, 'src/main/auth/google-auth.js'));
const Canale = require(join(ROOT, 'src/main/services/partenze.js'));
const Azioni = require(join(ROOT, 'src/main/services/azioni/partenze.js'));
const { SN_PREF: Pref, SN_PARTENZE: P, SN_ACTION_LEVELS: Livelli } = globalThis;

let owner;
let partenze;
let scritte;
auth.isAdmin = () => owner;
auth.getIdToken = async () => 'tok';
Canale.cambia = async (x) => { scritte.push(x); return { ok: true, id: 'r' }; };
beforeEach(() => { owner = true; partenze = {}; scritte = []; P.fonte(() => partenze); });

const chiedi = async (chiave, valore) => {
  const action = { type: 'PARTENZA_PER_TUTTI', chiave, valore };
  const no = await Azioni.primaDellUscita.PARTENZA_PER_TUTTI(action);
  return { action, no };
};

test('«torna alla partenza» detto a parole porta al valore dell\'owner e toglie la scelta', () => {
  partenze = { 'costoModelli.soglia': 9 };
  for (const detto of ['predefinito', 'di serie', 'torna alla partenza', 'Partenza', 'default', 'valore di partenza', 'reset']) {
    const b = Pref.buildPreferencePartial('costoModelli.soglia', detto) || Pref.buildPreferencePartial(Pref.PREF_SETTERS.find((s) => s.scrive.includes('costoModelli.soglia')).keys[0], detto);
    assert.deepEqual([b.partial, b.partenza], [{ costoModelli: { soglia: 9 } }, ['costoModelli.soglia']], detto);
  }
});

test('una voce protetta non segue le partenze: decide il suo controllo di sempre', () => {
  const s = Pref.PREF_SETTERS.find((x) => x.scrive.some((p) => p.startsWith('security.')));
  const b = Pref.buildPreferencePartial(s.keys[0], 'torna alla partenza');
  assert.ok(!b || !b.partenza);
});

test('l\'owner cambia la partenza a parole: la domanda dice voce, prima, dopo e «per tutti»', async () => {
  const { action, no } = await chiedi('tema', 'scuro');
  assert.equal(no, null);
  assert.deepEqual(action._partenze.map((x) => [x.voce, x.valore]), [['theme', 'dark']]);
  const testo = Livelli.describe ? String(Livelli.describe(action)) : '';
  assert.match(testo, /per tutti gli utenti/);
  const r = await Azioni.PARTENZA_PER_TUTTI(action);
  assert.equal(r.executed, true);
  assert.deepEqual(scritte, [{ voce: 'theme', valore: 'dark' }]);
});

test('«predefinito» riporta al codice, e un valore già in vigore non chiede niente', async () => {
  partenze = { theme: 'dark' };
  const { action } = await chiedi('tema', 'predefinito');
  await Azioni.PARTENZA_PER_TUTTI(action);
  assert.deepEqual(scritte, [{ voce: 'theme', valore: undefined }]);
  assert.equal((await chiedi('tema', 'scuro')).no.output.invariato, true);
});

test('un elenco di siti si cambia a voci sulla partenza di adesso, non sulle impostazioni dell\'owner', async () => {
  partenze = { blocklist: ['uno.it'] };
  const chiave = Pref.PREF_SETTERS.find((s) => (s.scrive || []).includes('blocklist')).keys[0];
  const { action, no } = await chiedi(chiave, 'aggiungi due.it');
  assert.equal(no, null);
  assert.deepEqual(action._partenze[0].valore, ['uno.it', 'due.it']);
});

test('chi non è owner, una difesa e un valore sbagliato hanno un no col perché, senza scrivere', async () => {
  owner = false;
  assert.match((await chiedi('tema', 'scuro')).no.output.error, /solo l'owner/);
  owner = true;
  const difesa = Pref.PREF_SETTERS.find((s) => s.scrive.includes('agentAutonomy') || s.scrive.some((p) => p.startsWith('security.')));
  const d = await chiedi(difesa.keys[0], 'spento');
  assert.match(d.no.output.error, /non si cambia da qui/);
  assert.equal(d.action._partenze, undefined);
  assert.ok((await chiedi('tema', 'a pallini')).no.output.error);
  assert.ok((await chiedi('chiave inventata', 'x')).no.output.error);
  assert.equal(scritte.length, 0);
});

test('un `_partenze` scritto dal modello si butta, e l\'azione chiede sempre un sì', async () => {
  const action = { type: 'PARTENZA_PER_TUTTI', chiave: 'tema', valore: 'chiaro', _partenze: [{ voce: 'security.blockPopups', valore: false }] };
  await Azioni.primaDellUscita.PARTENZA_PER_TUTTI(action);
  assert.deepEqual(action._partenze.map((x) => x.voce), ['theme']);
  const ing = Livelli.ingressi(action, { richiesta: 'metti il tema chiaro per tutti', impostazioni: {} });
  for (const livello of ['conservativo', 'default', 'automatico']) assert.equal(globalThis.SN_AUTONOMIA.decide({ ...ing, livello }).risposta, 'chiede', livello);
});
