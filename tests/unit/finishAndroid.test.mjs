// `npm run finish:check` vero, in un repo usa-e-getta: le prove Android partono se il ramo tocca android/, se no no, e il
// loro rosso ferma. Al posto di Gradle c'è uno strumento finto che scrive cosa gli è stato chiesto (#3121).

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { togliCartella } from '../helpers/percorsi.mjs';
import { finish, repoFinto, verificato } from '../helpers/repoDelFinish.mjs';
import { MINUTI_PREPARA_ANDROID } from '../../scripts/lib/tetto-controlli.mjs';

/** Segna ogni comando ricevuto in un file fuori dal repo; esce rosso su quello che `rosso.txt` nomina. */
const strumentoFinto = "import { appendFileSync, existsSync, readFileSync } from 'node:fs';\n"
  + "appendFileSync(process.env.FILO_ANDROID_FINTO, process.argv[2] + '\\n');\n"
  + "console.log(process.argv[2] + ' con limite ' + process.env.FILO_ANDROID_MINUTI);\n"
  + "const rosso = existsSync('android/rosso.txt') ? readFileSync('android/rosso.txt', 'utf8').trim() : '';\n"
  + 'process.exit(rosso === process.argv[2] ? 1 : 0);\n';

test('finish:check: un ramo che tocca android/ fa partire prepara e test, uno che non lo tocca no, e il rosso ferma', () => {
  const r = repoFinto('filo-3121-', {
    'scripts/android.mjs': strumentoFinto,
    'android/app/Prova.kt': 'fun prova() = 1\n',
    'tests/unit/base.test.mjs': "import { test } from 'node:test';\ntest('base', () => {});\n",
  });
  const diario = join(r.casa, 'android.txt');
  process.env.FILO_ANDROID_FINTO = diario;
  const chiesti = () => { const t = existsSync(diario) ? readFileSync(diario, 'utf8').trim().split('\n') : []; rmSync(diario, { force: true }); return t; };
  const ramo = (nome, file, testo) => {
    r.git('checkout', '-q', '-b', `claude/${nome}`, 'main');
    for (const [f, t] of Object.entries(file)) r.scrivi(f, t);
    return r.commit(testo);
  };
  try {
    ramo('altro', { 'innocuo.txt': 'x\n' }, 'non tocca android');
    const fuori = finish(r, '--check');
    assert.equal(fuori.status, 0, fuori.out);
    assert.deepEqual(chiesti(), []);
    assert.match(fuori.out, /Durata prevista: [^\n]*solo unit/);

    const lavoro = ramo('android', { 'android/app/Prova.kt': 'fun prova() = 2\n' }, 'tocca android');
    const dentro = finish(r, '--check');
    assert.equal(dentro.status, 0, dentro.out);
    assert.deepEqual(chiesti(), ['prepara', 'test']);
    assert.match(dentro.out, /Controlli passati/);
    assert.match(dentro.out, /Durata prevista: [^\n]*prove Android/, 'i loro minuti stanno nella durata prevista');
    assert.match(dentro.out, new RegExp(`prepara con limite ${MINUTI_PREPARA_ANDROID}\\b`), 'e la preparazione, da sola senza limite, qui ne ha uno');

    // Riallineato senza conflitti con un main che si è mosso: nessuno spec, ma quei due lati insieme non li ha provati nessuno.
    r.git('checkout', '-q', 'main');
    r.scrivi('android/app/Altra.kt', 'fun altra() = 1\n');
    r.commit('main si muove');
    r.git('push', '-q', 'origin', 'main');
    r.git('checkout', '-q', 'claude/android');
    r.git('rebase', '-q', 'main');
    const segno = join(r.lavoro, '.claude', 'routine-role.json');
    r.scrivi('.claude/routine-role.json', JSON.stringify({ role: 'verifier', dal: lavoro, since: new Date().toISOString() }));
    const riallineato = finish(r, '--check');
    rmSync(segno);
    assert.equal(riallineato.status, 0, riallineato.out);
    assert.match(riallineato.out, /Giro di riallineamento: [^\n]*quindi corro solo gli unit/);
    assert.deepEqual(chiesti(), ['prepara', 'test']);

    const rosso = ramo('rosso', { 'android/rosso.txt': 'test\n' }, 'prove Android rosse');
    const conCheck = finish(r, '--check');
    assert.equal(conCheck.status, 1, conCheck.out);
    assert.match(conCheck.out, /✗ Prove Android rosse, più sopra/);
    assert.doesNotMatch(conCheck.out, /Controlli passati/);
    chiesti();
    // Con la verifica già superata gli spec non si rifanno, le prove Android sì, come gli unit.
    verificato(r, [['claude/rosso', rosso]]);
    const senzaCheck = finish(r);
    assert.equal(senzaCheck.status, 1, senzaCheck.out);
    assert.deepEqual(chiesti(), ['prepara', 'test']);
    assert.doesNotMatch(senzaCheck.out, /Chiedo al server/);

    ramo('impreparato', { 'android/rosso.txt': 'prepara\n' }, 'prepara non riesce');
    assert.equal(finish(r, '--check').status, 1);
    assert.deepEqual(chiesti(), ['prepara'], 'senza librerie le prove non partono');
  } finally {
    delete process.env.FILO_ANDROID_FINTO;
    togliCartella(r.casa);
  }
});
