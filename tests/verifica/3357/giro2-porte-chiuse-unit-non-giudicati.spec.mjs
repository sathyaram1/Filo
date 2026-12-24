// Verifica #3357, giro 2: le porte del rilievo 1 del giro 1 che la correzione ha chiuso (la sua prova era stata tolta
// dal ramo): unit ancora in corsa e fusione rossa senza nomi non arrivano al server come unit verdi.
import { test, expect } from './../../fixtures/electron.mjs';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { segnaUnitDelRamo, unitRossiPerIlVerdetto } from '../../../scripts/lib/unit-del-ramo.mjs';

const MAIN = 'b'.repeat(40);
const git = (dir, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, encoding: 'utf8' }).trim();

function ramo() {
  const dir = cartellaTemporanea('filo-3357-g2-');
  git(dir, 'init', '-q', '-b', 'worker/w1');
  writeFileSync(join(dir, 'a.js'), '1\n');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'lavoro');
  return { dir, sha: git(dir, 'rev-parse', 'HEAD') };
}

function rispostaDopoUnitVerdi() {
  const { dir, sha } = ramo();
  try {
    segnaUnitDelRamo(dir, sha);
    segnaUnitDelRamo(dir, sha, null);
    return unitRossiPerIlVerdetto(dir, sha);
  } finally { togliCartella(dir); }
}

test('critica registrata mentre finish:check corre ancora gli unit: non vale come unit verdi', () => {
  const { dir, sha } = ramo();
  try {
    segnaUnitDelRamo(dir, sha);
    expect(unitRossiPerIlVerdetto(dir, sha)).not.toEqual(rispostaDopoUnitVerdi());
  } finally { togliCartella(dir); }
});

test('fusione rossa con main verde ma senza nomi di test: non vale come unit verdi', () => {
  const { dir, sha } = ramo();
  try {
    segnaUnitDelRamo(dir, sha);
    segnaUnitDelRamo(dir, sha, { esito: 'rosso_sulla_fusione', mainSha: MAIN, rossi: [] });
    expect(unitRossiPerIlVerdetto(dir, sha)).not.toEqual(rispostaDopoUnitVerdi());
  } finally { togliCartella(dir); }
});

test('unit rossi visti su un commit, poi la verifica aggiunge solo le sue prove: i rossi arrivano ancora', () => {
  const { dir, sha } = ramo();
  try {
    segnaUnitDelRamo(dir, sha);
    segnaUnitDelRamo(dir, sha, { esito: 'rosso_sulla_fusione', mainSha: MAIN, rossi: ['tests/unit/x.test.mjs › caso'] });
    mkdirSync(join(dir, 'tests', 'verifica', '9'), { recursive: true });
    writeFileSync(join(dir, 'tests', 'verifica', '9', 'giro1-r1-x.spec.mjs'), '// prova\n');
    git(dir, 'add', '-A');
    git(dir, 'commit', '-q', '-m', 'prove del giro');
    const punta = git(dir, 'rev-parse', 'HEAD');
    expect(unitRossiPerIlVerdetto(dir, punta)).toEqual({ rossi: ['tests/unit/x.test.mjs › caso'] });
  } finally { togliCartella(dir); }
});
