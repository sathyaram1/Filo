// `npm run finish` vero, in un repo usa-e-getta con origin: un unit rosso sul ramo da solo ma già corretto su main
// arriva a chiedere la fusione, uno rotto dal ramo resta fermo (#1009). Le regole stanno in esitoUnitDelRamo
// (scripts/finish-local.mjs).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { togliCartella } from '../helpers/percorsi.mjs';
import { finish, repoFinto, verificato } from '../helpers/repoDelFinish.mjs';

const TEST_VALORE = "import { test } from 'node:test';\nimport assert from 'node:assert';\nimport { readFileSync } from 'node:fs';\n"
  + "test('il valore è uno', () => assert.equal(readFileSync('valore.txt', 'utf8').trim(), 'uno'));\n";

test('finish: un unit rosso già corretto su main arriva a chiedere la fusione senza riallineare il ramo; uno rotto dal ramo resta fermo', () => {
  const r = repoFinto('filo-1009-', { 'valore.txt': 'zero\n', 'tests/unit/valore.test.mjs': TEST_VALORE });
  try {
    // Un file verde che conta le sue corse: dopo un rosso, fusione e main rifanno solo il file rosso (#4168).
    const conto = join(r.casa, 'corse-del-verde');
    const corse = () => { const n = existsSync(conto) ? readFileSync(conto, 'utf8').length : 0; rmSync(conto, { force: true }); return n; };
    r.scrivi('tests/unit/verde.test.mjs', `import { test } from 'node:test';\nimport { appendFileSync } from 'node:fs';\ntest('verde', () => appendFileSync(${JSON.stringify(conto)}, 'x'));\n`);
    r.commit('un verde che si conta');
    r.git('push', '-q', 'origin', 'main');
    r.git('checkout', '-q', '-b', 'claude/vecchio');
    r.scrivi('innocuo.txt', 'x\n');
    const vecchio = r.commit('il ramo nasce prima della correzione');
    r.git('checkout', '-q', 'main');
    r.scrivi('valore.txt', 'uno\n');
    r.commit('main corregge il rosso');
    r.git('push', '-q', 'origin', 'main');
    r.git('checkout', '-q', '-b', 'claude/rompe');
    r.scrivi('valore.txt', 'due\n');
    const rompe = r.commit('il ramo rompe il test');
    verificato(r, [['claude/vecchio', vecchio], ['claude/rompe', rompe]]);

    r.git('checkout', '-q', 'claude/vecchio');
    const base = r.git('merge-base', 'claude/vecchio', 'main').slice(0, 8);
    const mainOra = r.git('rev-parse', 'main').slice(0, 8);
    const v = finish(r);
    assert.equal(corse(), 1, `gli unit interi girano una volta sola, sul ramo:\n${v.out}`);
    assert.match(v.out, /Controlli di logica rossi sul ramo da solo, ma sul risultato della fusione con main [0-9a-f]{8}, che è ciò che arriva su main, sono verdi: non sono del ramo, proseguo\./, v.out);
    assert.ok(v.out.includes(`Il ramo parte da main ${base}, più vecchio`), `la base del ramo, dove il rosso c'è ancora, si nomina:\n${v.out}`);
    assert.ok(v.out.includes(`su main da solo si usa ${mainOra}, non la base del ramo`), v.out);
    assert.doesNotMatch(v.out, /non pubblico/, v.out);
    assert.match(v.out, /Chiedo al server di fondere/, 'arriva alla richiesta di fusione');
    assert.equal(v.out.match(/▸ Unit sul risultato della fusione con main/g).length, 1, 'la prova sulla fusione gira una volta sola, non di nuovo prima della richiesta');
    assert.equal(r.git('rev-parse', 'HEAD'), vecchio, 'il ramo non si è mosso: il verdetto resta legato al suo sha');
    assert.equal(r.git('rev-list', '--count', 'HEAD..origin/main'), '1', 'main non è stato fuso nel ramo');

    const c = finish(r, '--check');
    assert.equal(c.status, 0, c.out);
    assert.match(c.out, /non sono del ramo, proseguo[\s\S]*Controlli passati/);

    corse();
    r.git('checkout', '-q', 'claude/rompe');
    const f = finish(r);
    assert.equal(corse(), 1, `il ramo e main rifanno solo il file rosso:\n${f.out}`);
    assert.equal(f.status, 1, f.out);
    assert.match(f.out, /✗ Unit sul ramo, che contiene già main [0-9a-f]{8}: rossi[\s\S]*tests\/unit\/valore\.test\.mjs › il valore è uno/, f.out);
    assert.match(f.out, /Controlli di logica rossi: rossi sul ramo, che contiene già main, e su main da solo passano; non pubblico/);
    assert.doesNotMatch(f.out, /Chiedo al server/);

    const k = finish(r, '--check');
    assert.equal(k.status, 1, k.out);
    assert.match(k.out, /esito finale resta rosso/);
    assert.doesNotMatch(k.out, /Controlli passati/);
  } finally {
    togliCartella(r.casa);
  }
});
