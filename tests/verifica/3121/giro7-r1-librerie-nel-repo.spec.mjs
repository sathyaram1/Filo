// Giro 7, rilievo 1: la cartella dell'SDK dentro il progetto viene rifiutata, quella delle librerie (GRADLE_USER_HOME) no,
// e il salvataggio automatico spedirebbe il deposito. Aiuto: tests/helpers/androidFinto.mjs.

import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { togliCartella } from '../../helpers/percorsi.mjs';
import { androidFinto } from '../../helpers/androidFinto.mjs';

test.skip(process.platform === 'win32', 'i programmi finti sono script di sh');

test('r1 la cartella di Gradle dentro il progetto si rifiuta come quella dell\'SDK, prima di scaricare', () => {
  const f = androidFinto({});
  try {
    const repo = join(f.casa, 'repo');
    const dentro = join(repo, '.gradle-mio');
    const lancia = (env) => spawnSync(process.execPath, [join(repo, 'scripts', 'android.mjs'), 'prepara'], {
      encoding: 'utf8',
      env: { ...process.env, PATH: `${join(f.casa, 'bin')}${delimiter}${process.env.PATH}`, JAVA_HOME: join(f.casa, 'java'), ANDROID_HOME: f.sdk, GRADLE_USER_HOME: join(f.casa, 'gradle'), ...env },
    });
    expect(lancia({ ANDROID_HOME: join(repo, 'sdk') }).stderr).toContain('è dentro il repo');
    const r = lancia({ GRADLE_USER_HOME: dentro });
    expect(existsSync(join(dentro, 'filo-android')), `${r.stdout}${r.stderr}`).toBe(false);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('dentro il repo');
  } finally { togliCartella(f.casa); }
});
