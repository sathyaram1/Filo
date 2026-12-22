// #2983.1: lo strumento delle domande e quello dei compiti chiamano il server col token del processo, lo stesso delle
// chiamate del biglietto: una lettura ne conia uno solo. Rete finta; file a sé, perché il token vive nel modulo.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as B from '../../scripts/lib/biglietto-locale.mjs';
import { chiamaOwner as chiamaDomande } from '../../scripts/domanda.mjs';
import { chiamaOwner as chiamaCompiti } from '../../scripts/compito.mjs';

test('domande e compiti usano il token del processo: un comando con quattro chiamate ne conia uno', async () => {
  delete process.env.FILO_ADMIN_REFRESH_TOKEN;
  let coniati = 0;
  const conia = async () => { coniati += 1; return `tok-${coniati}`; };
  assert.equal(await B.tokenOwner(conia), 'tok-1', 'la prima chiamata del biglietto conia il token del processo');
  const visti = [];
  const fetchImpl = async (url, init) => {
    visti.push([String(url).split('/').pop(), init.headers.Authorization]);
    return { ok: true, status: 200, json: async () => ({ result: { ok: true } }) };
  };
  await chiamaDomande({ op: 'elenco' }, { fetchImpl });
  await chiamaDomande({ op: 'chiedi' }, { fetchImpl, funzione: 'ownerSmistamento' });
  await chiamaCompiti({ op: 'elenco' }, { fetchImpl });
  assert.deepEqual(visti, [
    ['ownerDomande', 'Bearer tok-1'], ['ownerSmistamento', 'Bearer tok-1'], ['ownerCompiti', 'Bearer tok-1'],
  ]);
  assert.equal(coniati, 1);
});
