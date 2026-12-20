// Verifica #3357, giro 1, rilievo 1: la critica che parte senza un esito degli unit su questo commit (corsa ancora sugli
// unit, o fusione rossa senza nomi) arriva al server uguale a una con gli unit verdi, e il lavoro può passare col rosso.
import { test, expect } from './../../fixtures/electron.mjs';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { segnaUnitDelRamo, unitRossiPerIlVerdetto } from '../../../scripts/lib/unit-del-ramo.mjs';

const MAIN = 'b'.repeat(40);
const git = (dir, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, encoding: 'utf8' }).trim();

function ramo() {
  const dir = cartellaTemporanea('filo-3357-r1-');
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
    segnaUnitDelRamo(dir, sha, { esito: 'verde', mainSha: MAIN });
    return unitRossiPerIlVerdetto(dir, sha);
  } finally { togliCartella(dir); }
}

test('r1 critica registrata mentre finish:check corre ancora gli unit: non vale come unit verdi', () => {
  const { dir, sha } = ramo();
  try {
    // L'inizio della fase degli unit in finish:check, senza ancora un esito.
    segnaUnitDelRamo(dir, sha);
    expect(unitRossiPerIlVerdetto(dir, sha)).not.toEqual(rispostaDopoUnitVerdi());
  } finally { togliCartella(dir); }
});

test('r1 fusione rossa con main verde ma senza nomi di test: non vale come unit verdi', () => {
  const { dir, sha } = ramo();
  try {
    segnaUnitDelRamo(dir, sha);
    segnaUnitDelRamo(dir, sha, { esito: 'rosso_sulla_fusione', mainSha: MAIN, rossi: [] });
    expect(unitRossiPerIlVerdetto(dir, sha)).not.toEqual(rispostaDopoUnitVerdi());
  } finally { togliCartella(dir); }
});
