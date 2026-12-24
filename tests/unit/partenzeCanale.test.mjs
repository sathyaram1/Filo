// #3072 — il canale delle partenze dell'owner: cosa parte verso il server, cosa si scarta di ciò che arriva, il registro.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { ROOT, caricaCondivisi } from '../helpers/condivisi.mjs';

const require = createRequire(import.meta.url);
caricaCondivisi();
const Canale = require(join(ROOT, 'src/main/services/partenze.js'));
const { toFsValue } = globalThis.SN_FIRESTORE_VALORI;
const { DEFAULT_SETTINGS } = globalThis.SN_CONST;

let doc;
let commit;
let righe;
let rifiuto;
const risposta = (body, status = 200) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });
beforeEach(() => {
  doc = { provider: 'openrouter' };
  commit = [];
  righe = {};
  rifiuto = 0;
  globalThis.fetch = async (url, o = {}) => {
    const u = String(url);
    if (u.includes(':commit')) {
      if (rifiuto) return risposta({}, rifiuto);
      commit.push(JSON.parse(o.body).writes);
      return risposta({});
    }
    const riga = u.match(/partenzeRegistro\/([\w-]+)/);
    if (riga) return risposta({ name: `x/${riga[1]}`, fields: toFsValue(righe[riga[1]]).mapValue.fields });
    if (u.includes('/config/models')) return risposta({ fields: toFsValue(doc).mapValue.fields });
    return risposta({}, 404);
  };
});

test('ciò che arriva si valida voce per voce: il resto si scarta col perché', () => {
  const { valide, scartate } = Canale.daDocumento({ partenze: {
    'tts.rate': 1.5, 'tts.pitch': 'forte', theme: 'viola', 'security.blockPopups': false, 'autonomia.livello': 'libero', inventata: 1,
  } });
  assert.deepEqual(valide, { 'tts.rate': 1.5 });
  assert.deepEqual(scartate.map((s) => s.percorso).sort(), ['autonomia.livello', 'inventata', 'security.blockPopups', 'theme', 'tts.pitch']);
  assert.ok(scartate.every((s) => s.perche));
  assert.deepEqual(Canale.daDocumento({ partenze: 'rotte' }).valide, {});
  assert.equal(Canale.daDocumento({ partenze: 'rotte' }).scartate.length, 1);
  assert.deepEqual(Canale.daDocumento(null), { grezze: undefined, valide: {}, scartate: [] });
});

test('un cambio scrive la sola voce e la sua riga di registro, insieme', async () => {
  const r = await Canale.cambia({ voce: 'tts.rate', valore: 1.5 }, 'tok');
  assert.equal(r.ok, true);
  assert.equal(commit.length, 1);
  const [voce, riga] = commit[0];
  assert.deepEqual(voce.updateMask.fieldPaths, ['partenze.`tts.rate`']);
  assert.deepEqual(voce.update.fields.partenze, { mapValue: { fields: { 'tts.rate': { doubleValue: 1.5 } } } });
  assert.match(voce.update.name, /config\/models$/);
  assert.match(riga.update.name, new RegExp(`partenzeRegistro/${r.id}$`));
  assert.equal(riga.update.fields.voce.stringValue, 'tts.rate');
  assert.equal(riga.update.fields.da.mapValue.fields.codice.booleanValue, true);
  assert.equal(riga.update.fields.a.mapValue.fields.valore.doubleValue, 1.5);
  assert.deepEqual(riga.updateTransforms, [{ fieldPath: 'quando', setToServerValue: 'REQUEST_TIME' }]);
});

test('una difesa, un valore sbagliato e una voce sconosciuta non partono nemmeno', async () => {
  for (const [voce, valore] of [['security.blockPopups', false], ['security.blockPopups', undefined], ['terminal.enabled', true],
    ['tts.rate', 40], ['inventata', 1], ['models', undefined]]) {
    const r = await Canale.cambia({ voce, valore }, 'tok');
    assert.equal(r.ok, false, voce);
    assert.ok(r.error);
  }
  assert.equal((await Canale.cambia({ voce: 'tts.rate', valore: 1.5 }, '')).ok, false);
  assert.equal(commit.length, 0);
});

test('tornare al codice toglie la voce; metterci il valore del codice è la stessa cosa', async () => {
  doc.partenze = { 'tts.rate': 1.5 };
  for (const valore of [undefined, DEFAULT_SETTINGS.tts.rate]) {
    commit = [];
    assert.equal((await Canale.cambia({ voce: 'tts.rate', valore }, 'tok')).ok, true);
    const [voce, riga] = commit[0];
    assert.deepEqual(voce.updateMask.fieldPaths, ['partenze.`tts.rate`']);
    assert.deepEqual(voce.update.fields.partenze.mapValue.fields || {}, {});
    assert.equal(riga.update.fields.a.mapValue.fields.codice.booleanValue, true);
  }
});

test('un cambio che non cambia niente non scrive nel registro', async () => {
  doc.partenze = { 'tts.rate': 1.5 };
  assert.deepEqual(await Canale.cambia({ voce: 'tts.rate', valore: 1.5 }, 'tok'), { ok: true, invariato: true });
  assert.equal(commit.length, 0);
});

test('due cambi insieme vanno uno alla volta: il secondo parte da dove è arrivato il primo', async () => {
  const vera = globalThis.fetch;
  globalThis.fetch = async (url, o) => {
    const r = await vera(url, o);
    if (String(url).includes(':commit')) doc.partenze = { 'tts.rate': commit.at(-1)[0].update.fields.partenze.mapValue.fields['tts.rate'].doubleValue };
    return r;
  };
  await Promise.all([1.5, 1.2].map((valore) => Canale.cambia({ voce: 'tts.rate', valore }, 'tok')));
  assert.equal(commit.length, 2);
  assert.equal(commit[1][1].update.fields.da.mapValue.fields.valore.doubleValue, 1.5);
});

test('un elenco di siti si scrive pulito, e un valore che non vale su una voce chiusa si può togliere', async () => {
  await Canale.cambia({ voce: 'blocklist', valore: ['https://Uno.it/pagina', 'uno.it', '  ', 'due.it'] }, 'tok');
  const scritti = commit[0][0].update.fields.partenze.mapValue.fields.blocklist.arrayValue.values.map((x) => x.stringValue);
  assert.deepEqual(scritti, ['uno.it', 'due.it']);
  doc.partenze = { 'security.blockPopups': false };
  assert.equal((await Canale.cambia({ voce: 'security.blockPopups' }, 'tok')).ok, true);
  assert.deepEqual(commit[1][0].update.fields.partenze.mapValue.fields || {}, {});
});

test('l\'annullo rimette il valore di prima ed entra nel registro', async () => {
  doc.partenze = { 'tts.rate': 1.5, theme: 'dark' };
  righe = { a1: { voce: 'tts.rate', da: { valore: 1.2 }, a: { valore: 1.5 } }, b2: { voce: 'theme', da: { valore: 'system', codice: true }, a: { valore: 'dark' } } };
  await Canale.annulla('a1', 'tok');
  assert.equal(commit[0][0].update.fields.partenze.mapValue.fields['tts.rate'].doubleValue, 1.2);
  assert.equal(commit[0][1].update.fields.annulla.stringValue, 'a1');
  await Canale.annulla('b2', 'tok');
  assert.deepEqual(commit[1][0].update.fields.partenze.mapValue.fields || {}, {}, 'prima valeva il codice: la voce si toglie');
  assert.equal((await Canale.annulla('../config/models', 'tok')).ok, false);
});

test('il server che rifiuta si dice, senza numeri', async () => {
  rifiuto = 403;
  await assert.rejects(Canale.cambia({ voce: 'tts.rate', valore: 1.5 }, 'tok'), /Questo account/);
  rifiuto = 500;
  await assert.rejects(Canale.cambia({ voce: 'tts.rate', valore: 1.5 }, 'tok'), /riprova/);
});

test('la scheda della Gestione ha ogni voce dell\'elenco, le chiuse col perché e senza valore', async () => {
  await require(join(ROOT, 'src/main/services/defaultsStore.js')).refresh();
  const { gruppi } = Canale.perGestione();
  const voci = gruppi.flatMap((g) => g.voci);
  assert.equal(voci.length, Object.keys(globalThis.SN_ELENCO_IMPOSTAZIONI.VOCI).length);
  const pop = voci.find((v) => v.percorso === 'security.blockPopups');
  assert.ok(pop.protetta && pop.chiusa && !('valore' in pop));
  const vel = voci.find((v) => v.percorso === 'tts.rate');
  assert.deepEqual([vel.tipo, vel.min, vel.max, vel.valore, vel.cambiata], ['numero', 0.5, 2, DEFAULT_SETTINGS.tts.rate, false]);
});
