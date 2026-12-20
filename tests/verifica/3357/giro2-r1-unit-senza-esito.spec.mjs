// Verifica #3357, giro 2, rilievo 1: una critica senza nessun esito degli unit su quel commit (finish:check mai arrivato
// agli unit, o prova sulla fusione non riuscita) arriva al server uguale a una con gli unit verdi.
import { test, expect } from './../../fixtures/electron.mjs';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { segnaUnitDelRamo, unitRossiPerIlVerdetto } from '../../../scripts/lib/unit-del-ramo.mjs';

const git = (dir, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, encoding: 'utf8' }).trim();

function ramo() {
  const dir = cartellaTemporanea('filo-3357-g2r1-');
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

test('r1 commit su cui finish:check non ha mai corso gli unit: non vale come unit verdi', () => {
  const { dir, sha } = ramo();
  try {
    expect(unitRossiPerIlVerdetto(dir, sha)).not.toEqual(rispostaDopoUnitVerdi());
  } finally { togliCartella(dir); }
});

test('r1 unit rossi sul ramo e prova sulla fusione non riuscita: non vale come unit verdi', () => {
  const { dir, sha } = ramo();
  try {
    segnaUnitDelRamo(dir, sha);
    segnaUnitDelRamo(dir, sha, { errore: 'git fetch di main non riuscito' });
    expect(unitRossiPerIlVerdetto(dir, sha)).not.toEqual(rispostaDopoUnitVerdi());
  } finally { togliCartella(dir); }
});
