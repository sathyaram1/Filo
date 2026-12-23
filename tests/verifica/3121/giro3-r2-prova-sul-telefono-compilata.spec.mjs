// Giro 3, rilievo 2: a cache pronta i due comandi che finish:check lancia (prepara e test) non compilano più la prova sul
// telefono, che in routine non ha altro controllo. Il Java finto (tests/helpers/androidFinto.mjs) scrive cosa gli si chiede.

import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { togliCartella } from '../../helpers/percorsi.mjs';
import { androidFinto } from '../../helpers/androidFinto.mjs';

test.skip(process.platform === 'win32', 'il Java finto è uno script di sh');

test('r2 a cache pronta, preparazione e prove insieme compilano ancora la prova sul telefono', () => {
  const f = androidFinto();
  try {
    expect(f.prepara().codice).toBe(0);
    const prima = f.lanci().length;
    expect(f.prepara().codice).toBe(0);
    const r = spawnSync(process.execPath, [join(f.casa, 'repo', 'scripts', 'android.mjs'), 'test'], {
      encoding: 'utf8',
      env: { ...process.env, JAVA_HOME: join(f.casa, 'java'), ANDROID_HOME: join(f.casa, 'sdk'), GRADLE_USER_HOME: join(f.casa, 'gradle') },
    });
    expect(r.status, `${r.stdout}${r.stderr}`).toBe(0);
    const dopo = f.lanci().slice(prima);
    expect(dopo.join('\n')).toContain('testDebugUnitTest');
    // scaldaCache dipende da assembleDebugAndroidTest: va bene uno qualunque dei tre.
    expect(dopo.join('\n')).toMatch(/scaldaCache|assembleDebugAndroidTest|compileDebugAndroidTestKotlin/);
  } finally {
    togliCartella(f.casa);
  }
});
