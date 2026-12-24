// #3357: gli unit rossi che il ramo porta sulla fusione, visti da finish:check, arrivano al server con la critica in
// forma chiusa, per il commit provato o per uno che aggiunge solo prove del giro; un lancio verde o di un altro commit
// non lascia niente. Il server poi non lascia passare né mettere da parte (functions/test/rossi-della-verifica-3357).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import {
  campoUnitRossi, conRossiDelServer, fileUnitDelRamo, registroDellaProva, ROSSI_SENZA_NOMI, segnaUnitDelRamo, UNIT_IN_CORSO, unitRossiPerIlVerdetto,
} from '../../scripts/lib/unit-del-ramo.mjs';
import { TETTO_ROSSI } from '../../scripts/lib/unit-sulla-fusione.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const A = 'a'.repeat(40);
const B = 'b'.repeat(40);
const ROSSO = 'tests/unit/cambioDelValore.test.mjs › il pin non funziona e il prezzo diventa 4821';
const PROVA_ROSSA = { esito: 'rosso_sulla_fusione', mainSha: B, rossi: [ROSSO] };

test('il registro nasce solo da un rosso che il cancello rifiuterebbe', () => {
  assert.deepEqual(registroDellaProva(A, PROVA_ROSSA), { sha: A, mainSha: B, rossi: [ROSSO] });
  for (const prova of [
    { esito: 'verde', mainSha: B }, { esito: 'rosso_anche_su_main', mainSha: B }, { esito: 'conflitto', file: ['x'] },
    { errore: 'rete' }, { saltata: true }, null,
  ]) assert.equal(registroDellaProva(A, prova), null, JSON.stringify(prova));
  assert.equal(registroDellaProva('corto', PROVA_ROSSA), null);
  assert.deepEqual(registroDellaProva(A, { esito: 'rosso_sulla_fusione', mainSha: B, rossi: [] }), { sha: A, mainSha: B, rossi: [ROSSI_SENZA_NOMI] },
    'una fusione rossa senza nomi resta un rosso per il server');
});

test('unit ancora senza esito: la critica non parte come se fossero verdi', () => {
  assert.deepEqual(campoUnitRossi({ sha: A, inCorso: true }, A, []), { inCorso: true });
  assert.deepEqual(campoUnitRossi({ sha: A, inCorso: true }, B, ['tests/verifica/3357/a.spec.mjs']), { inCorso: true });
  assert.equal(campoUnitRossi({ sha: A, inCorso: true }, B, ['src/a.js']), null, 'un lancio su un altro codice non vale');
  assert.match(UNIT_IN_CORSO, /^critica non registrata: finish:check sta ancora correndo gli unit/);
});

test('il campo vale per il commit provato, o per uno che cambia solo prove del giro', () => {
  const reg = { sha: A, rossi: [ROSSO] };
  assert.deepEqual(campoUnitRossi(reg, A, []), { rossi: [ROSSO] });
  assert.deepEqual(campoUnitRossi(reg, B, ['tests/verifica/2714/giro3-r1-pin.spec.mjs']), { rossi: [ROSSO] });
  assert.equal(campoUnitRossi(reg, B, ['tests/verifica/2714/a.spec.mjs', 'src/shared/pavimento.js']), null, 'codice cambiato: gli unit vanno rifatti');
  assert.equal(campoUnitRossi(reg, B, null), null, 'confronto non riuscito');
  assert.equal(campoUnitRossi(reg, B, ['tests/verifica/../src/a.js']), null, 'un percorso che esce dalla cartella non è una prova del giro');
  assert.equal(campoUnitRossi({ sha: A, rossi: [] }, A, []), null);
  assert.equal(campoUnitRossi(null, A, []), null);
});

const git = (dir, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, encoding: 'utf8' }).trim();
const scrivi = (dir, rel, testo) => { mkdirSync(dirname(join(dir, rel)), { recursive: true }); writeFileSync(join(dir, rel), testo); };

test('in un repo vero: finish:check segna, la critica legge; un commit di codice o un lancio verde lo spengono', () => {
  const dir = cartellaTemporanea('filo-3357-unit-del-ramo-');
  try {
    git(dir, 'init', '-q', '-b', 'worker/w1');
    scrivi(dir, 'src/a.js', '1\n');
    git(dir, 'add', '-A'); git(dir, 'commit', '-q', '-m', 'lavoro');
    const provato = git(dir, 'rev-parse', 'HEAD');
    segnaUnitDelRamo(dir, provato, PROVA_ROSSA);
    assert.ok(existsSync(fileUnitDelRamo(dir)), 'il registro sta nella cartella git, fuori dai commit');
    assert.deepEqual(JSON.parse(readFileSync(fileUnitDelRamo(dir), 'utf8')).rossi, [ROSSO]);
    assert.equal(git(dir, 'status', '--porcelain'), '', 'nessun file nuovo nel ramo');
    assert.deepEqual(unitRossiPerIlVerdetto(dir, provato), { rossi: [ROSSO] });

    scrivi(dir, 'tests/verifica/2714/giro3-r1-pin.spec.mjs', 'x\n');
    git(dir, 'add', '-A'); git(dir, 'commit', '-q', '-m', 'verifica #2714 giro 3: prove');
    assert.deepEqual(unitRossiPerIlVerdetto(dir, git(dir, 'rev-parse', 'HEAD')), { rossi: [ROSSO] }, 'le prove del giro non cambiano gli unit');

    scrivi(dir, 'src/a.js', '2\n');
    git(dir, 'add', '-A'); git(dir, 'commit', '-q', '-m', 'altro');
    assert.equal(unitRossiPerIlVerdetto(dir, git(dir, 'rev-parse', 'HEAD')), null, 'un commit di codice dopo la corsa la rende vecchia');

    segnaUnitDelRamo(dir, provato);
    assert.deepEqual(unitRossiPerIlVerdetto(dir, provato), { inCorso: true }, 'un lancio nuovo toglie l’esito di prima, e finché corre non ce n’è uno');
    segnaUnitDelRamo(dir, provato, null);
    assert.equal(existsSync(fileUnitDelRamo(dir)), false, 'unit finiti senza rossi del ramo: niente registro');
    assert.equal(unitRossiPerIlVerdetto(dir, provato), null);
  } finally {
    togliCartella(dir);
  }
});

test('le due strade usano il registro: finish:check lo segna prima e dopo gli unit, la critica lo manda', () => {
  const finish = readFileSync(join(ROOT, 'scripts', 'finish-local.mjs'), 'utf8');
  assert.match(finish, /segnaUnitDelRamo\(ROOT, shaProvato\);\s*\n\s*if \(run\(process\.execPath, \[join\(albero\.dir, 'scripts', 'run-unit-tests\.mjs'\)\][^\n]*\n\s*segnaUnitDelRamo\(ROOT, shaProvato, null\);/);
  assert.match(finish, /segnaUnitDelRamo\(ROOT, puntaProvata, prova\);/);
  assert.match(finish, /if \(!schermo\.ok && !checkOnly\)/, 'coi soli controlli, senza schermo gli unit girano lo stesso');
  const record = readFileSync(join(ROOT, 'scripts', 'lib', 'dispatch-record.mjs'), 'utf8');
  assert.match(record, /const unitRossi = unitRossiPerIlVerdetto\(ROOT, shaProvato\);\s*\n\s*if \(unitRossi && unitRossi\.inCorso\) return \{ rejected: true[^\n]*UNIT_IN_CORSO/);
  assert.match(record, /const rossiDelRamo = conRossiDelServer\(unitRossi, rossiServer\);/);
  assert.match(record, /deliverToChannel\('verdict', \{[\s\S]*?\.\.\.\(rossiDelRamo \? \{ unitRossi: rossiDelRamo \} : \{\}\),\s*\}\);/);
});

test('i rossi oltre il tetto arrivano al server come conto, e quelli del server si uniscono agli unit', () => {
  const tanti = Array.from({ length: TETTO_ROSSI + 3 }, (_, i) => `tests/unit/x.test.mjs › ${i}`);
  const reg = registroDellaProva(A, { esito: 'rosso_sulla_fusione', mainSha: B, rossi: tanti });
  assert.deepEqual(campoUnitRossi(reg, A, []), { rossi: tanti.slice(0, TETTO_ROSSI), altriRossi: 3 });
  assert.deepEqual(conRossiDelServer({ rossi: [ROSSO], altriRossi: 3 }, ['functions/test/a.test.js › x']), { rossi: ['functions/test/a.test.js › x', ROSSO], altriRossi: 3 });
  assert.deepEqual(conRossiDelServer(null, ['functions/test/a.test.js › x']), { rossi: ['functions/test/a.test.js › x'] });
  assert.equal(conRossiDelServer(null, []), null);
  assert.equal(conRossiDelServer(null, undefined), null);
});
