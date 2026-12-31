// #2983.1: lo strumento delle domande e quello dei compiti chiamano il server col token del processo, lo stesso delle
// chiamate del biglietto: una lettura ne conia uno solo. Rete finta; file a sé, perché il token vive nel modulo.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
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

test('il comando dopo riusa il token di quello prima finché vale; sul disco non si legge né si usa senza il refresh token (#3290)', async () => {
  const cartella = cartellaTemporanea('token-disco-');
  try {
    let coniati = 0;
    const mint = async () => { coniati += 1; return `id-token-segreto-${coniati}`; };
    const t0 = 10 ** 13;
    const chiedi = (minuti, refresh = 'refresh-uno') => B.coniaDalPc(t0 + minuti * 60_000, { refresh, mint, cartella }).then((r) => r.token);

    assert.equal(await chiedi(0), 'id-token-segreto-1');
    assert.equal(await chiedi(49), 'id-token-segreto-1', 'riusato: nessuno scambio');
    assert.equal(await chiedi(49, 'refresh-due'), 'id-token-segreto-2', 'un’altra credenziale ha il suo');
    assert.equal(await chiedi(51), 'id-token-segreto-3', 'vicino alla scadenza se ne conia uno nuovo');
    assert.equal(await chiedi(40), 'id-token-segreto-4', 'un’ora nel futuro (orologio spostato) non vale');

    const files = readdirSync(cartella).map((n) => join(cartella, n));
    assert.equal(files.length, 2, 'nessun file provvisorio resta');
    for (const f of files) {
      assert.doesNotMatch(readFileSync(f, 'latin1'), /segreto|refresh/);
      if (process.platform !== 'win32') assert.equal(statSync(f).mode & 0o077, 0);
      writeFileSync(f, 'rovinato');
    }
    assert.equal(await chiedi(41), 'id-token-segreto-5', 'un file rovinato non ferma: si conia');
    assert.equal(await chiedi(42), 'id-token-segreto-5');
  } finally {
    togliCartella(cartella);
  }
});
