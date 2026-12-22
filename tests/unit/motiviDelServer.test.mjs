// GitHub che non risponde al server, dai motivi del server (#2810.1): una regola sola per la consegna e la fusione.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { githubNonRisponde } from '../../scripts/lib/motivi-del-server.mjs';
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
