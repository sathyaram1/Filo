// #1680.10: la fusione del lavoro stesso di un feedback si riconosce con una regola sola (src/shared/fusionePropria.js),
// che il server incorpora: lo strumento dell'app e il server dicono lo stesso sugli oggetti dove prima divergevano.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { segnaProprie, fusionePropria, numeroFeedback, regexCitazione } from '../../scripts/lib/su-main.mjs';

createRequire(import.meta.url)('../../src/shared/fusionePropria.js');
const FP = globalThis.SN_FUSIONE_PROPRIA;
const ID = 'fQKUghQyy99qfrg4qSel';

test('l\'oggetto scritto per la fusione chiesta al server si rilegge, col ramo che nomina', () => {
  const o = FP.oggettoFinish(`worker/${ID}-20261101T214313Z`, 'approvazione dell’owner');
  assert.equal(o, `finish: worker/${ID}-20261101T214313Z via server (approvazione dell’owner)`);
  assert.equal(FP.ramoDiFinish(o), `worker/${ID}-20261101T214313Z`);
  assert.equal(FP.propria(o, '77', ID), true);
});

test('un oggetto che il server non scrive non è la fusione del ramo: senza «via server», o con lo stampo storto', () => {
  const proprie = (oggetto) => !!segnaProprie([{ oggetto }], '77', ID)[0].propria;
  assert.equal(proprie(`finish: worker/${ID}-20261101T214313Z`), false);
  assert.equal(proprie(`finish: worker/${ID}-20261101T214313Z-x via server`), false);
  assert.equal(proprie(`finish: origin/worker/${ID}-20261101T214313Z via server`), true);
  assert.equal(proprie(`finish: worker/Altro${ID}-20261101T214313Z via server`), false);
});

test('la fusione del cancello: il numero citato da solo, non un figlio né un numero più lungo', () => {
  assert.equal(fusionePropria('merge-gate: #77 via server', '77'), true);
  assert.equal(fusionePropria('merge-gate: #77. via server', '#77'), true);
  assert.equal(fusionePropria('merge-gate: #77.2 via server', '77'), false);
  assert.equal(fusionePropria('merge-gate: #770 via server', '77'), false);
  assert.equal(fusionePropria('merge-gate: #75 via server (anche #77)', '77'), false);
  assert.equal(fusionePropria('merge-gate: #77 via server', 'storto'), false);
});

test('lo strumento dell\'app usa la regola condivisa, la stessa che legge il server', () => {
  for (const oggetto of ['merge-gate: #77abc', `finish: worker/${ID}-20261101T214313Z`, 'merge-gate: #77 via server']) {
    assert.equal(!!segnaProprie([{ oggetto }], '77', ID)[0].propria, FP.propria(oggetto, '77', ID), oggetto);
  }
  assert.equal(numeroFeedback('#1680.10'), FP.numeroFeedback('#1680.10'));
  assert.equal(regexCitazione('1680'), FP.regexCitazione('1680'));
});
