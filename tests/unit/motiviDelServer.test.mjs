// GitHub che non risponde al server, dai motivi del server (#2810.1): una regola sola per la consegna e la fusione.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { githubNonRisponde, pausaDelLimite, rigaDelLimite, testoDelLimite } from '../../scripts/lib/motivi-del-server.mjs';
import { esitoDaAspettare } from '../../scripts/routine-channel.mjs';
import { classifyOwnerMerge, classifyServerMerge } from '../../scripts/lib/owner-merge.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

test('irraggiungibile, in 5xx o a richieste finite sì; un no di GitHub (403 per permessi, 404, 422) o un altro motivo no', () => {
  for (const r of ['github_unreachable', 'github_500', 'github_502', 'github_503', 'github_limite']) assert.equal(githubNonRisponde(r), true, r);
  for (const r of ['github_403', 'github_404', 'github_422', 'github_no_token', 'network', '', undefined]) assert.equal(githubNonRisponde(r), false, String(r));
});

test('consegna e fusione la leggono uguale', () => {
  for (const r of ['github_unreachable', 'github_504', 'github_limite', 'github_404']) {
    const giu = githubNonRisponde(r);
    assert.equal(esitoDaAspettare(503, { ok: false, reason: r }) === 'github', giu, `consegna ${r}`);
    assert.equal(classifyServerMerge(200, { result: { ok: false, reason: r } }).outcome === 'unreachable', giu, `fusione del server ${r}`);
    assert.equal(classifyOwnerMerge(200, { result: { ok: false, reason: r } }).outcome === 'unreachable', giu, `fusione dell'owner ${r}`);
  }
});

test('il limite si aspetta fino all\'ora che porta, se sta nel tempo dato; gli altri motivi non hanno un\'ora', () => {
  const ora = Date.parse('2026-12-22T15:40:00Z');
  const limite = (riparteAlle) => ({ ok: false, reason: 'github_limite', riparteAlle });
  const min = 60000;
  assert.equal(pausaDelLimite(limite('2026-12-22T15:48:00Z'), 15 * min, ora), 8 * min);
  assert.equal(pausaDelLimite(limite('2026-12-22T16:07:00Z'), 15 * min, ora), -1, 'lontana: decide chi lavora');
  assert.equal(pausaDelLimite(limite('2026-12-22T15:39:00Z'), 15 * min, ora), 5000, 'già passata, per l\'orologio di qui');
  assert.equal(pausaDelLimite(limite(''), 15 * min, ora), min, 'senza ora: un minuto');
  for (const reason of ['github_unreachable', 'github_403', '']) assert.equal(pausaDelLimite({ reason, riparteAlle: '2026-12-22T15:41:00Z' }, 15 * min, ora), -1, reason);
  assert.equal(testoDelLimite({ reason: 'github_unreachable' }), '');
});

test('#3850 una pausa per richieste ravvicinate si dice com\'è; senza il tipo resta la frase di prima', () => {
  const r = (limiteTipo) => ({ ok: false, reason: 'github_limite', riparteAlle: '2026-12-22T15:48:00Z', ...(limiteTipo ? { limiteTipo } : {}) });
  assert.match(rigaDelLimite(r('secondario'), 8000), /^GitHub ha chiesto al server una pausa per troppe richieste ravvicinate\. Ripartono alle 15:48 UTC\. Niente è registrato: riprovo da solo fra 8 s/);
  assert.match(testoDelLimite(r('secondario')), /^GITHUB HA CHIESTO UNA PAUSA AL SERVER, .*Ripartono alle 15:48 UTC\.\nRilascia il biglietto senza --guasto: /);
  for (const tipo of ['conto', '']) {
    assert.match(rigaDelLimite(r(tipo), 8000), /^GitHub ha finito le richieste concesse al server\. /, tipo);
    assert.match(testoDelLimite(r(tipo)), /^GITHUB HA FINITO LE RICHIESTE DEL SERVER: /, tipo);
  }
});

test('sentinella: negli strumenti nessuna copia della regola fuori dal suo modulo', () => {
  const copie = [];
  const giro = (dir) => {
    for (const nome of readdirSync(dir)) {
      if (nome === 'node_modules') continue;
      const f = join(dir, nome);
      if (statSync(f).isDirectory()) { giro(f); continue; }
      if (!/\.m?js$/.test(nome)) continue;
      const rel = relative(REPO, f).split('\\').join('/');
      if (rel === 'scripts/lib/motivi-del-server.mjs') continue;
      if (readFileSync(f, 'utf8').includes('/^github_5/')) copie.push(rel);
    }
  };
  giro(resolve(REPO, 'scripts'));
  assert.deepEqual(copie, [], 'chiamano githubNonRisponde (scripts/lib/motivi-del-server.mjs)');
});
