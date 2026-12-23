// #3121, giro 1, rilievo 1: android:prepara deve rilanciare quando è la rete a rifiutare, anche se lo strumento non lo scrive.
// Java finto al posto di sdkmanager e di Gradle: il primo lancio dà l'uscita vera di un rifiuto di rete, il secondo riesce.

import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { leggiVersioni, pacchettiSdk } from '../../../scripts/lib/android.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

// Gradle 9.9.4 con Maven Central che risponde 429 a ogni tentativo sul descrittore di un plugin.
const GRADLE_429 = `FAILURE: Build failed with an exception.

* Where:
Build file 'android/build.gradle.kts' line: 1

* What went wrong:
Plugin [id: 'org.jetbrains.kotlin.android', version: '2.4.21', apply: false] was not found in any of the following sources:

- Gradle Core Plugins (plugin is not in 'org.gradle' namespace)
- Included Builds (No included builds contain this plugin)
- Plugin Repositories (could not resolve plugin artifact 'org.jetbrains.kotlin.android:org.jetbrains.kotlin.android.gradle.plugin:2.4.21')
  Searched in the following repositories:
    Google
    MavenRepo

BUILD FAILED in 43s`;

// sdkmanager 20.0 in un contenitore pulito, con dl.google.com che non risponde all'elenco dei pacchetti.
const SDK_SENZA_ELENCO = `Loading package information...
Loading local repository...
Warning: Failed to download any source lists!
Warning: IO exception while downloading manifest
Warning: IO exception while downloading manifest
Warning: Still waiting for package manifests to be fetched remotely.
Warning: Failed to find package 'platform-tools'`;

// sdkmanager 20.0 con l'elenco già in cache e l'indirizzo chiuso: riprovare non serve.
const SDK_VIETATO = `Loading package information...
Loading local repository...
Warning: An error occurred while preparing SDK package Android SDK Build-Tools 37: Unable to tunnel through proxy. Proxy returns "HTTP/1.1 403 Forbidden".`;

function prepara({ sdkCade = false, gradleCade = false, uscitaSdk = SDK_SENZA_ELENCO, tempo = 100000 }) {
  const base = cartellaTemporanea('android-rete-');
  try {
    const [java, sdk, casa] = ['java', 'sdk', 'gradle'].map((d) => join(base, d));
    mkdirSync(join(java, 'bin'), { recursive: true });
    mkdirSync(join(sdk, 'cmdline-tools', '20.0', 'lib'), { recursive: true });
    writeFileSync(join(sdk, 'cmdline-tools', '20.0', 'lib', 'sdkmanager-classpath.jar'), '');
    const nome = readFileSync(join(ROOT, 'android', 'gradle', 'wrapper', 'gradle-wrapper.properties'), 'utf8').match(/distributions\/(.+)\.zip/)[1];
    mkdirSync(join(casa, 'wrapper', 'dists', nome, 'x'), { recursive: true });
    mkdirSync(join(casa, 'caches', 'modules-2', 'files-2.1', 'g'), { recursive: true });
    writeFileSync(join(casa, 'caches', 'modules-2', 'files-2.1', 'g', 'a.jar'), '');
    writeFileSync(join(base, 'sdk.txt'), uscitaSdk);
    writeFileSync(join(base, 'gradle.txt'), GRADLE_429);
    const versioni = leggiVersioni(readFileSync(join(ROOT, 'android', 'gradle', 'libs.versions.toml'), 'utf8'));
    const installa = pacchettiSdk(versioni).map((p) => join(sdk, ...p.split(';')));
    const cade = (chi, si) => (si ? `if [ ! -e "${base}/${chi}.gia" ]; then touch "${base}/${chi}.gia"; cat "${base}/${chi}.txt"; exit 1; fi` : ':');
    writeFileSync(join(java, 'bin', 'java'), `#!/bin/sh
case "$*" in
  -version) echo 'openjdk version "21.0.1"' >&2; exit 0;;
  *SdkManagerCli*)
    ${cade('sdk', sdkCade)}
    ${installa.map((d) => `mkdir -p "${d}"; touch "${d}/package.xml"`).join('\n    ')}
    exit 0;;
esac
${cade('gradle', gradleCade)}
echo 'BUILD SUCCESSFUL'
`);
    chmodSync(join(java, 'bin', 'java'), 0o755);
    const r = spawnSync(process.execPath, [join(ROOT, 'scripts', 'android.mjs'), 'prepara'], {
      encoding: 'utf8', timeout: tempo, env: { ...process.env, JAVA_HOME: java, ANDROID_HOME: sdk, GRADLE_USER_HOME: casa },
    });
    return { codice: r.status, uscita: `${r.stdout}${r.stderr}` };
  } finally {
    togliCartella(base);
  }
}

test.describe('android:prepara insiste quando è la rete a rifiutare', () => {
  test.skip(process.platform === 'win32', 'il Java finto è uno script di shell');

  test('r1 Maven Central rifiuta il descrittore di un plugin: si rilancia, e al secondo lancio è pronto', () => {
    const { codice, uscita } = prepara({ gradleCade: true });
    expect(uscita).toContain('✓ Android è pronto');
    expect(codice).toBe(0);
  });

  test('r1 l\'elenco dei pacchetti dell\'SDK non arriva: si rilancia, e al secondo lancio è pronto', () => {
    const { codice, uscita } = prepara({ sdkCade: true });
    expect(uscita).toContain('✓ Android è pronto');
    expect(codice).toBe(0);
  });

  test('r1 l\'indirizzo dell\'SDK è vietato: si ferma al primo lancio e lo dice, senza riprovare', () => {
    const { codice, uscita } = prepara({ sdkCade: true, uscitaSdk: SDK_VIETATO, tempo: 20000 });
    expect(uscita).not.toContain('riprovo fra');
    expect(uscita).toContain('vietato');
    expect(codice).toBe(1);
  });
});
