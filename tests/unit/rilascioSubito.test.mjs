// #3487 — un rilascio a notte, con una riserva che non raddoppia, e una priorità 3 che esce appena è verde.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { fusioniUrgenti, ultimaVersione, RIGA } from '../../scripts/rilascio-subito.mjs';
import { perchePassaLaMano, ORA_DELLA_NOTTE_UTC } from '../../scripts/ultima-suite-verde.mjs';

const RADICE = resolve(import.meta.dirname, '..', '..');
const leggi = (p) => readFileSync(join(RADICE, p), 'utf8');

test('due corse a notte, la prima all\'ora da cui la riserva conta una versione come già uscita', () => {
  const cron = [...leggi('.github/workflows/release.yml').matchAll(/^\s*- cron: '([^']+)'/gm)].map((m) => m[1])
    .filter((c) => !c.endsWith(' 0')); // quello della domenica è la minor del canale stabile (canaleStabileRilascio.test.mjs)
  assert.equal(cron.length, 2);
  const [prima, riserva] = cron.map((c) => c.split(' '));
  for (const c of [prima, riserva]) assert.match(c.join(' '), /^\d+ \d+ \* \* \*$/, 'una volta al giorno');
  assert.equal(Number(prima[1]), ORA_DELLA_NOTTE_UTC);
  assert.ok(Number(riserva[1]) > Number(prima[1]));
});

test('la riserva non pubblica se stanotte è già uscita; pubblica se la prima non è partita', () => {
  const adesso = Date.parse('2026-12-24T05:20:00Z');
  const con = (corsa, esito = 'success', evento = 'schedule') => perchePassaLaMano({ evento,
    notte: notteUscita([{ event: 'schedule', created_at: '2026-12-24T05:19:00Z', id: 'questa' }, corsa],
      (r) => [{ name: 'release', conclusion: r.id === 'questa' ? null : esito }], adesso) });
  const stanotte = { event: 'schedule', created_at: '2026-12-24T01:07:00Z' };
  assert.equal(con(stanotte), 'gia-uscita');
  assert.equal(con(stanotte, 'skipped'), '', 'è partita ma non aveva niente di verde');
  assert.equal(con({ ...stanotte, created_at: '2026-12-23T01:07:00Z' }), '', 'quella di ieri');
  assert.equal(con({ ...stanotte, event: 'workflow_dispatch' }), '', 'un\'uscita immediata non toglie quella della notte');
  assert.equal(con(stanotte, 'success', 'workflow_dispatch'), '', 'l\'avvio a mano pubblica sempre');
});

test('un avvio per una priorità 3 pubblica finché ce n\'è una da far uscire, anche di giorno', () => {
  const base = { evento: 'workflow_dispatch', soloUrgenti: true, pubblicataIl: '2026-12-24T01:52:00Z', adesso: Date.parse('2026-12-24T14:00:00Z') };
  assert.equal(perchePassaLaMano({ ...base, urgenti: 1 }), '');
  assert.equal(perchePassaLaMano({ ...base, urgenti: 0 }), 'niente-di-urgente');
});

test('conta la riga nel corpo di una fusione su main dopo l\'ultima versione, non altrove', () => {
  const cwd = cartellaTemporanea('filo-subito-');
  const git = (...a) => execFileSync('git', a, { cwd, encoding: 'utf8' }).trim();
  let n = 0;
  const commit = (msg) => {
    writeFileSync(join(cwd, `f${n += 1}.txt`), 'x\n');
    git('add', '.');
    git('commit', '-qm', msg);
    return git('rev-parse', 'HEAD');
  };
  try {
    git('init', '-q', '-b', 'main');
    git('config', 'user.email', 'p@f');
    git('config', 'user.name', 'p');
    commit(`merge-gate: #1 via server\n\n${RIGA}`);
    git('tag', 'v0.3.1');
    assert.equal(ultimaVersione('HEAD', cwd), 'v0.3.1');
    // Il commit di un ramo può contenere qualunque testo: solo il primo genitore è scritto dal server.
    git('checkout', '-q', '-b', 'ramo');
    commit(`lavoro\n\n${RIGA}`);
    git('checkout', '-q', 'main');
    commit(`merge-gate: #2 via server (${RIGA})`);
    git('merge', '-q', '--no-ff', '-m', 'merge-gate: #3 via server', 'ramo');
    assert.deepEqual(fusioniUrgenti({ da: 'v0.3.1', cwd }), []);
    const sha = commit(`merge-gate: #4 via server\n\n${RIGA}`);
    assert.deepEqual(fusioniUrgenti({ da: 'v0.3.1', cwd }), [{ sha, oggetto: 'merge-gate: #4 via server' }]);
    assert.equal(fusioniUrgenti({ cwd }).length, 2, 'senza una versione prima, tutta la storia');
  } finally {
    togliCartella(cwd);
  }
});

test('il lavoro parte solo dal verde di main, senza segreti, e lancia la pubblicazione con un ingresso che esiste', () => {
  const yml = leggi('.github/workflows/rilascio-subito.yml');
  const nome = leggi('.github/workflows/importanti.yml').match(/^name: (.+)$/m)[1];
  assert.ok(yml.includes(`workflows: ['${nome}']`), 'il nome del lavoro da seguire è quello di importanti.yml');
  assert.match(yml, /branches: \[main\]/);
  assert.match(yml, /conclusion == 'success'/);
  assert.match(yml, /head_repository\.full_name == github\.repository/);
  assert.doesNotMatch(yml, /secrets\./);
  assert.match(leggi('scripts/rilascio-subito.mjs'), /'solo_urgenti=true'/);
  assert.match(leggi('.github/workflows/release.yml'), /^ {6}solo_urgenti:$/m);
  assert.match(leggi('.github/workflows/release.yml'), /SOLO_URGENTI: \$\{\{ inputs\.solo_urgenti \}\}/);
});
