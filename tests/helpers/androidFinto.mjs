// android:prepara vero con un Java finto al posto di sdkmanager e di Gradle: gira su una copia dello strumento, così le
// impronte del repo non le tocca nessuno. Più le uscite vere che i due danno quando si fermano.

import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from './percorsi.mjs';
import { leggiVersioni, pacchettiSdk } from '../../scripts/lib/android.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const IMPRONTE = 'android/gradle/verification-metadata.xml';
const COPIA = ['scripts/android.mjs', 'scripts/lib/android.mjs', 'android/gradle/libs.versions.toml', IMPRONTE, 'android/gradle/wrapper/gradle-wrapper.properties'];

export const USCITA_429 = `* What went wrong:
Execution failed for task ':app:compileDebugKotlin'.
> Could not resolve all files for configuration ':app:debugCompileClasspath'.
   > Failed to transform annotations-23.0.0.jar (org.jetbrains:annotations:23.0.0) to match attributes {artifactType=android-classes-jar}.
      > Could not download annotations-23.0.0.jar (org.jetbrains:annotations:23.0.0)
         > Could not get resource 'https://repo.maven.apache.org/maven2/org/jetbrains/annotations/23.0.0/annotations-23.0.0.jar'.
            > Could not HEAD 'https://repo.maven.apache.org/maven2/org/jetbrains/annotations/23.0.0/annotations-23.0.0.jar'.
               > Received status code 429 from server: Too Many Requests`;

const VIA = 'org/jetbrains/kotlin/android/org.jetbrains.kotlin.android.gradle.plugin/2.4.21/org.jetbrains.kotlin.android.gradle.plugin-2.4.21.pom';
const manca = (deposito) => `Resource missing. [HTTP GET: ${deposito}/${VIA}]\n`;
const GOOGLE = 'https://dl.google.com/dl/android/maven2';
const CENTRAL = 'https://repo.maven.apache.org/maven2';

/** Gradle 9.9.4 che non trova un plugin: senza --info la causa non c'è, con --info la dicono le righe prima. */
export const PLUGIN = `FAILURE: Build failed with an exception.

* What went wrong:
Plugin [id: 'org.jetbrains.kotlin.android', version: '2.4.21', apply: false] was not found in any of the following sources:

- Gradle Core Plugins (plugin is not in 'org.gradle' namespace)
- Included Builds (No included builds contain this plugin)
- Plugin Repositories (could not resolve plugin artifact 'org.jetbrains.kotlin.android:org.jetbrains.kotlin.android.gradle.plugin:2.4.21')
  Searched in the following repositories:
    Google
    MavenRepo

* Try:
> Run with --debug option to get more log output.

BUILD FAILED in 43s
`;
const conInfo = (righe) => `Resolved plugin [id: 'com.android.application', version: '9.5.3', apply: false]\n${righe}\n${PLUGIN}`;
export const PLUGIN_429 = conInfo(`${manca(GOOGLE)}Failed to get resource: GET. [HTTP 429: ${CENTRAL}/${VIA})]`);
export const PLUGIN_403 = conInfo(`${manca(GOOGLE)}Failed to get resource: GET. [HTTP 403: ${CENTRAL}/${VIA})]`);
/** Rete spenta: nemmeno --info dice niente, il deposito tace. */
export const PLUGIN_RETE_GIU = conInfo('');
/** Versione che non esiste: ogni deposito ha risposto, anche se uno al primo tentativo aveva rifiutato. */
export const PLUGIN_INESISTENTE = conInfo(`${manca(GOOGLE)}Failed to get resource: GET. [HTTP 429: ${CENTRAL}/${VIA})]\n${manca(CENTRAL)}`);

/** sdkmanager 20.0 in un contenitore pulito, con dl.google.com che rifiuta l'elenco dei pacchetti. */
export const sdkSenzaElenco = (causa = '') => `Loading package information...
Loading local repository...
Warning: Failed to download any source lists!
Warning: IO exception while downloading manifest
${causa}
Warning: Still waiting for package manifests to be fetched remotely.
Warning: Failed to find package 'platform-tools'
`;
export const sdkPacchetto = (causa) => `Info: Preparing "Install Android SDK Platform-Tools v.37.0.3".
Warning: An error occurred while preparing SDK package Android SDK Platform-Tools: ${causa}.
Info: "Install Android SDK Platform-Tools v.37.0.3" failed.
`;

/**
 * `sdk` e `gradle`: le uscite con cui cadono i primi lanci, uno per voce; dopo, riescono. `sempre`: Gradle cade così ogni volta.
 * → { prepara(...argomenti), lanci(), moduli, impronte, scriviImpronte(testo, riesce), casa }.
 */
export function androidFinto({ sdk = [], gradle = [], sempre = '', tetto = '' } = {}) {
  const casa = cartellaTemporanea('android-finto-');
  const [repo, java, cartellaSdk, cartellaGradle] = ['repo', 'java', 'sdk', 'gradle'].map((d) => join(casa, d));
  for (const f of COPIA) {
    mkdirSync(dirname(join(repo, f)), { recursive: true });
    copyFileSync(join(ROOT, f), join(repo, f));
  }
  const versioni = leggiVersioni(readFileSync(join(repo, 'android/gradle/libs.versions.toml'), 'utf8'));
  const nome = readFileSync(join(repo, 'android/gradle/wrapper/gradle-wrapper.properties'), 'utf8').match(/distributions\/(.+)\.zip/)[1];
  mkdirSync(join(cartellaGradle, 'wrapper', 'dists', nome, 'x'), { recursive: true });
  mkdirSync(join(cartellaSdk, 'cmdline-tools', '20.0', 'lib'), { recursive: true });
  writeFileSync(join(cartellaSdk, 'cmdline-tools', '20.0', 'lib', 'sdkmanager-classpath.jar'), '');
  sdk.forEach((t, i) => writeFileSync(join(casa, `sdk.${i + 1}.txt`), t));
  gradle.forEach((t, i) => writeFileSync(join(casa, `gradle.${i + 1}.txt`), t));
  if (sempre) writeFileSync(join(casa, 'gradle.sempre.txt'), sempre);

  mkdirSync(join(java, 'bin'), { recursive: true });
  writeFileSync(join(java, 'bin', 'java'), `#!/bin/sh
cade() {
  n=$(($(cat "${casa}/$1.n" 2>/dev/null || echo 0) + 1)); echo $n > "${casa}/$1.n"
  f="${casa}/$1.$n.txt"; [ -e "$f" ] || f="${casa}/$1.sempre.txt"
  if [ -e "$f" ]; then cat "$f"; exit 1; fi
}
case "$*" in -version) echo 'openjdk version "21.0.1"' >&2; exit 0;; esac
echo "$*" >> "${casa}/lanci.txt"
case "$*" in *SdkManagerCli*)
  cade sdk
  ${pacchettiSdk(versioni).map((p) => join(cartellaSdk, ...p.split(';'))).map((d) => `mkdir -p "${d}"; touch "${d}/package.xml"`).join('\n  ')}
  exit 0;;
esac
cade gradle
moduli="$GRADLE_USER_HOME/caches/modules-2/files-2.1"
mkdir -p "$moduli/com.android.tools.build/aapt2/${versioni.agp}-1/sha" && touch "$moduli/com.android.tools.build/aapt2/${versioni.agp}-1/sha/aapt2.jar"
case "$*" in *--write-verification-metadata*)
  cat "${casa}/impronte.txt" > "${join(repo, IMPRONTE)}"
  [ ! -e "${casa}/impronte-rosse" ] || exit 1;;
esac
echo 'BUILD SUCCESSFUL'
`);
  chmodSync(join(java, 'bin', 'java'), 0o755);

  return {
    casa,
    impronte: join(repo, IMPRONTE),
    moduli: join(cartellaGradle, 'caches', 'modules-2', 'files-2.1'),
    /** Cosa scrive Gradle quando gli si chiedono le impronte, e se poi riesce. */
    scriviImpronte(testo, riesce) {
      writeFileSync(join(casa, 'impronte.txt'), testo);
      if (!riesce) writeFileSync(join(casa, 'impronte-rosse'), '');
    },
    lanci: () => (existsSync(join(casa, 'lanci.txt')) ? readFileSync(join(casa, 'lanci.txt'), 'utf8').trim().split('\n') : []),
    prepara(...argomenti) {
      const r = spawnSync(process.execPath, [join(repo, 'scripts', 'android.mjs'), 'prepara', ...argomenti], {
        encoding: 'utf8',
        timeout: 60000,
        env: { ...process.env, JAVA_HOME: java, ANDROID_HOME: cartellaSdk, GRADLE_USER_HOME: cartellaGradle, FILO_ANDROID_PAUSA_MASSIMA: '0.01', FILO_ANDROID_TETTO_LANCI: String(tetto) },
      });
      return { codice: r.status, uscita: `${r.stdout}${r.stderr}` };
    },
  };
}
