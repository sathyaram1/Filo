// Il contratto fra strumenti e server (#2905): ogni consegna dichiara la versione dei campi che questa copia degli
// strumenti sa mandare, e un campo che manca si legge come strumenti vecchi solo se chi consegna è di prima.
// Il server: functions/test/strumenti-vecchi-consegna-2905.test.js di filo-security.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import '../../src/shared/consegna.js';
import { datiPerizia, deliver } from '../../scripts/routine-channel.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const C = globalThis.SN_CONSEGNA;

function fetchFinto(body = { ok: true }) {
  const corpi = [];
  const fetchImpl = async (_url, init) => {
    corpi.push(JSON.parse(init.body));
    return { status: 200, text: async () => JSON.stringify(body) };
  };
  return { fetchImpl, corpi };
}

test('ogni consegna porta il contratto di questi strumenti, accanto ai dati di chi consegna', async () => {
  for (const intent of ['status', 'fixed', 'verdict', 'note']) {
    const f = fetchFinto();
    const r = await deliver('biglietto-finto', intent, { notes: 'Fatto.' }, { fetchImpl: f.fetchImpl, atteseConsegna: [], memoriaIgnote: '' });
    assert.equal(r.outcome, 'ok');
    assert.equal(f.corpi.length, 1);
    const dichiarato = f.corpi[0].data.contratto;
    assert.ok(Number.isInteger(dichiarato) && dichiarato >= 1, `${intent}: contratto ${dichiarato}`);
    assert.equal(dichiarato, C.CONTRATTO, intent);
    assert.equal(f.corpi[0].data.notes, 'Fatto.');
  }
});

test('la perizia arriva coi suoi soli campi: con uno in più il server la rifiuta, e non si richiede', async () => {
  const f = fetchFinto();
  const { dati } = datiPerizia({ classe: '4', area: 'browser-schede', unioni: '812', file: 'src/main/tabs.js' });
  const r = await deliver('biglietto-finto', 'perizia', dati, { fetchImpl: f.fetchImpl, atteseConsegna: [], memoriaIgnote: '' });
  assert.equal(r.outcome, 'ok');
  assert.deepEqual(f.corpi[0].data, { classe: 4, area: 'browser-schede', unioni: ['812'], file: ['src/main/tabs.js'] });
});

test('un dato di chi consegna non sostituisce il contratto: lo dichiara lo strumento', async () => {
  const f = fetchFinto();
  await deliver('biglietto-finto', 'status', { status: 'revision_capability', contratto: 0 }, { fetchImpl: f.fetchImpl, atteseConsegna: [], memoriaIgnote: '' });
  assert.equal(f.corpi[0].data.contratto, C.CONTRATTO);
});

test('il contratto copre ogni campo che il canale attacca da sé, e questi strumenti li mandano tutti', () => {
  assert.ok(Number.isInteger(C.CONTRATTO) && C.CONTRATTO >= 1);
  assert.deepEqual(Object.keys(C.CAMPI_DEGLI_STRUMENTI).sort(), ['consegna', 'provaTest', 'sha']);
  for (const [campo, da] of Object.entries(C.CAMPI_DEGLI_STRUMENTI)) {
    assert.ok(Number.isInteger(da) && da >= 1 && da <= C.CONTRATTO, `${campo}: ${da}`);
    assert.equal(C.campoMancante(campo, C.CONTRATTO), 'incompleta');
    assert.equal(C.campoMancante(campo, undefined), 'strumenti_vecchi', 'gli strumenti di prima del contratto non dichiarano niente');
    assert.equal(C.campoMancante(campo, da - 1), 'strumenti_vecchi');
  }
  assert.equal(C.campoMancante('consegna', '9'), 'strumenti_vecchi', 'un contratto che non è un intero vale come nessuno');
  assert.equal(C.campoMancante('campoDiDomani', 0), '', 'un campo che main non conosce non si pretende');
});

test('il ruolo dice cosa fare di un no per strumenti vecchi: il rilascio che il server scusa, non un guasto', () => {
  const testo = readFileSync(resolve(REPO, 'routines', 'roles', '_contratto-worker.md'), 'utf8');
  assert.match(testo, /Con `strumenti_vecchi`[^]*non è un guasto[^]*--guasto "strumenti_vecchi: <il campo>"/);
});
