// #3487 giro 1: la notte del primo del mese. Il server scrive il numero della minor su main e sveglia subito il redattore; le
// prove importanti di quel commit durano più di mezz'ora. Il redattore deve comunque ricevere la minor col suo mese: i punti
// per il numero di prima, che su main non c'è più, il server li rifiuta.

import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { bloccoDaRiscrivere } from '../../../scripts/lib/manutentore-novita.mjs';

const registro = (versione) => `(function (global) {
  const NOTES = [
    {
      version: '${versione}', date: '2027-01-01',
      features: ['Una cosa del 31 dicembre.'],
      fixes: [],
    },
  ];
  global.SN_PATCH_NOTES = { NOTES };
})(globalThis);
`;

test('r2 appena scritta la minor del mese, il redattore lavora sulla minor e non sul numero di prima', async () => {
  const radice = cartellaTemporanea('filo-mese-');
  const g = (...a) => execFileSync('git', ['-C', radice, '-c', 'user.name=p', '-c', 'user.email=p@p', '-c', 'commit.gpgsign=false', ...a], { encoding: 'utf8' }).trim();
  const scrivi = (versione) => {
    mkdirSync(join(radice, 'src', 'shared'), { recursive: true });
    writeFileSync(join(radice, 'src', 'shared', 'patchNotes.js'), registro(versione));
    g('add', '-A');
    g('commit', '-qm', versione, '--no-verify');
    return g('rev-parse', 'HEAD');
  };
  execFileSync('git', ['init', '-q', radice]);
  const verde = scrivi('0.3.45');
  scrivi('0.4.0'); // il commit del server delle 00:05, con le prove importanti ancora in corsa
  g('update-ref', 'refs/remotes/origin/main', 'HEAD');
  // Un indirizzo che somiglia a GitHub e non esce di qui: lo scarico fallisce e vale il main già scaricato.
  g('remote', 'add', 'origin', join(radice, 'github.com', 'prova', 'filo'));

  const finti = join(radice, 'bin');
  mkdirSync(finti);
  const corse = JSON.stringify({ workflow_runs: [{ id: 1, head_sha: verde, conclusion: 'success', status: 'completed', event: 'push', head_branch: 'main' }] });
  const lavori = JSON.stringify({ jobs: [{ name: 'unit-windows', conclusion: 'success' }] });
  writeFileSync(join(finti, 'gh'), `#!/bin/sh\ncase "$2" in\n  *jobs*) echo '${lavori}' ;;\n  *) echo '${corse}' ;;\nesac\n`);
  chmodSync(join(finti, 'gh'), 0o755);
  const prima = process.env.PATH;
  process.env.PATH = `${finti}${delimiter}${prima}`;
  try {
    const b = await bloccoDaRiscrivere(radice);
    // Il giro è davvero passato da GitHub finto, non dal ripiego sulla cartella.
    expect(b.motivo || '', 'il commit verde non si è letto').toBe('');
    expect(b.blocco && b.blocco.version).toBe('0.4.0');
  } finally {
    process.env.PATH = prima;
  }
});
