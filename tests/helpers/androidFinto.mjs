// android.mjs vero con programmi finti al posto di quelli che lancia (androidProgrammiFinti.mjs): gira su una copia dello
// strumento e su un progetto di cinque librerie. Più le uscite vere che Gradle e sdkmanager danno quando si fermano.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from './percorsi.mjs';
import { leggiGradle, leggiVersioni } from '../../scripts/lib/android.mjs';
import { CENTRAL, COPIA_DI_CENTRAL, GOOGLE } from '../../scripts/lib/android-deposito.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const PROGRAMMI = join(ROOT, 'tests', 'helpers', 'androidProgrammiFinti.mjs');
const IMPRONTE = 'android/gradle/verification-metadata.xml';
const COPIA = ['scripts/android.mjs', 'scripts/lib/android.mjs', 'scripts/lib/android-deposito.mjs', 'scripts/lib/android-rete.mjs', 'scripts/lib/android-riavvio.mjs','scripts/lib/android-edizioni.mjs','scripts/lib/dentro-il-repo.mjs', 'android/gradle/libs.versions.toml', 'android/gradle/wrapper/gradle-wrapper.properties'];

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

/** Gradle 9.9.4 che non trova un plugin: del file che gli manca dice solo le coordinate. */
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

const sha256 = (t) => createHash('sha256').update(t).digest('hex');
const POM = '<project><!-- do_not_remove: published-with-gradle-metadata --></project>';
const modulo = (name, url) => JSON.stringify({ variants: [{ files: [{ name, url }] }] });

/**
 * Le librerie del progetto finto: [deposito, componente, nome fra le impronte, contenuto, nome vero]. Ognuna è una forma
 * che c'è davvero: il plugin, il jar semplice, il file che il .module chiama in un altro modo, quello che sta accanto.
 */
const librerie = (agp) => [
  [CENTRAL, 'org.jetbrains.kotlin.android:org.jetbrains.kotlin.android.gradle.plugin:2.4.21', 'org.jetbrains.kotlin.android.gradle.plugin-2.4.21.pom', '<project/>'],
  [CENTRAL, 'org.ow2.asm:asm-tree:9.9', 'asm-tree-9.9.pom', '<project>asm</project>'],
  [CENTRAL, 'org.ow2.asm:asm-tree:9.9', 'asm-tree-9.9.jar', 'jar di asm'],
  [GOOGLE, 'androidx.compose.ui:ui-android:1.0', 'ui-android-1.0.pom', POM],
  [GOOGLE, 'androidx.compose.ui:ui-android:1.0', 'ui-android-1.0.module', modulo('ui-release.aar', 'ui-android-1.0.aar')],
  [GOOGLE, 'androidx.compose.ui:ui-android:1.0', 'ui-release.aar', 'aar di ui', 'ui-android-1.0.aar'],
  [CENTRAL, 'com.google.guava:guava:33-jre', 'guava-33-jre.pom', POM],
  [CENTRAL, 'com.google.guava:guava:33-jre', 'guava-33-jre.module', modulo('guava-33-android.jar', '../33-android/guava-33-android.jar')],
  [CENTRAL, 'com.google.guava:guava:33-jre', 'guava-33-android.jar', 'jar di guava', '../33-android/guava-33-android.jar'],
  [GOOGLE, `com.android.tools.build:aapt2:${agp}-1`, `aapt2-${agp}-1.pom`, '<project>aapt2</project>'],
  ...['linux', 'windows', 'osx'].map((s) => [GOOGLE, `com.android.tools.build:aapt2:${agp}-1`, `aapt2-${agp}-1-${s}.jar`, `aapt2 per ${s}`]),
].map(([deposito, componente, nome, contenuto, vero = nome]) => {
  const [gruppo, libreria, versione] = componente.split(':');
  return { deposito, gruppo, libreria, versione, nome, contenuto, via: join(gruppo.replaceAll('.', '/'), libreria, versione, vero).replaceAll('\\', '/') };
});

const scriviImpronte = (lista) => `<verification-metadata>\n   <components>\n${[...Map.groupBy(lista, (l) => `group="${l.gruppo}" name="${l.libreria}" version="${l.versione}"`)]
  .map(([c, file]) => `      <component ${c}>\n${file.map((l) => `         <artifact name="${l.nome}">\n            <sha256 value="${sha256(l.contenuto)}" origin="Generated by Gradle"/>\n         </artifact>\n`).join('')}      </component>\n`).join('')}   </components>\n</verification-metadata>\n`;

/**
 * La scena: `sdk`, `gradle` e `zipGradle` (lo scaricamento di Gradle stesso) sono le uscite con cui cadono i primi lanci,
 * una per voce, poi riescono; `sempre`: Gradle cade così ogni volta. `zipSbagliato`, `gradleSbagliato`: l'archivio che
 * arriva non è quello previsto. `rete`: { nome del file: [come risponde il deposito alle prime richieste] }, fra '429',
 * '404 finto' (il rifiuto), '404', 'vietato', 'cade', 'altro file'. `strumenti`: le cadute dello scaricamento
 * dell'SDK, e con quella chiave gli strumenti non sono già installati. `chiede`: cosa vuole Gradle, uno strato per lancio.
 * `tollera`: cosa cerca e, se manca, lo dice solo con --debug e riesce lo stesso (i .pom delle versioni che perdono).
 * `provvisori`: cosa cerca solo finché gli manca altro. `copia`: { nome del file: come risponde la copia di Maven Central },
 * con le voci di `rete`; 'ok' se ce l'ha. Chi non è nominato la copia non ce l'ha.
 */
export function androidFinto({ tetto = '', minuti = '', strumenti, zipSbagliato = false, gradleSbagliato = false, impronte = (l) => l, ...scena } = {}) {
  const casa = cartellaTemporanea('android-finto-');
  const [repo, java, sdk, gradle] = ['repo', 'java', 'sdk', 'gradle'].map((d) => join(casa, d));
  const bin = join(casa, 'bin');
  const zip = 'un archivio';
  for (const f of COPIA) {
    mkdirSync(dirname(join(repo, f)), { recursive: true });
    copyFileSync(join(ROOT, f), join(repo, f));
  }
  // L'archivio finto deve poter essere quello giusto: nella copia le impronte degli strumenti sono la sua.
  const strumento = join(repo, 'scripts', 'android.mjs');
  if (!zipSbagliato) writeFileSync(strumento, readFileSync(strumento, 'utf8').replace(/'[0-9a-f]{64}'/g, `'${sha256(zip)}'`));
  const voluto = join(repo, 'android/gradle/wrapper/gradle-wrapper.properties');
  if (!gradleSbagliato) writeFileSync(voluto, readFileSync(voluto, 'utf8').replace(/^distributionSha256Sum=.*$/m, `distributionSha256Sum=${sha256(zip)}`));
  const versioni = leggiVersioni(readFileSync(join(repo, 'android/gradle/libs.versions.toml'), 'utf8'));
  const lib = librerie(versioni.agp);
  writeFileSync(join(repo, IMPRONTE), scriviImpronte(impronte(lib)));
  if (!strumenti) {
    mkdirSync(join(sdk, 'cmdline-tools', '20.0', 'lib'), { recursive: true });
    writeFileSync(join(sdk, 'cmdline-tools', '20.0', 'lib', 'sdkmanager-classpath.jar'), '');
  }
  const serve = lib.filter((l) => !/aapt2.*jar/.test(l.nome)).map((l) => l.via);
  const cambia = (cosa) => {
    Object.assign(scena, cosa);
    writeFileSync(join(casa, 'scena.json'), JSON.stringify({
      rete: {}, copia: {}, chiede: [serve], tollera: [], provvisori: [], telefoni: '', zip, strumenti,
      pubblicati: Object.fromEntries(lib.flatMap((l) => [l.deposito, COPIA_DI_CENTRAL].map((d) => [`${d}/${l.via}`, l.contenuto]))), indirizzoCopia: COPIA_DI_CENTRAL,
      fileImpronte: join(repo, IMPRONTE), impronte: '', ...scena,
    }));
  };
  cambia({});
  for (const [programma, dove] of [['java', join(java, 'bin')], ['jar', join(java, 'bin')], ['curl', bin], ['adb', join(sdk, 'platform-tools')]]) {
    mkdirSync(dove, { recursive: true });
    writeFileSync(join(dove, programma), `#!/bin/sh\nexec "${process.execPath}" "${PROGRAMMI}" "${casa}" ${programma} "$@"\n`);
    chmodSync(join(dove, programma), 0o755);
  }

  const lancia = (comando, ...argomenti) => {
    const r = spawnSync(process.execPath, [strumento, comando, ...argomenti], {
      encoding: 'utf8',
      timeout: 60000,
      env: { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}`, JAVA_HOME: java, ANDROID_HOME: sdk, GRADLE_USER_HOME: gradle, FILO_ANDROID_PAUSA_MASSIMA: '0.01', FILO_ANDROID_TETTO_LANCI: String(tetto), FILO_ANDROID_MINUTI: String(minuti) },
    });
    return { codice: r.status, uscita: `${r.stdout}${r.stderr}` };
  };
  const lanci = () => (existsSync(join(casa, 'lanci.txt')) ? readFileSync(join(casa, 'lanci.txt'), 'utf8').trim().split('\n') : []);
  return {
    casa,
    sdk,
    lib,
    impronte: join(repo, IMPRONTE),
    deposito: join(gradle, 'filo-android', 'deposito'),
    gradle: join(gradle, 'filo-android', `gradle-${leggiGradle(readFileSync(voluto, 'utf8')).versione}`),
    cambia,
    scena: () => ({ ...scena }),
    lancia,
    prepara: (...argomenti) => lancia('prepara', ...argomenti),
    lanci,
    diGradle: () => lanci().filter((l) => l.startsWith('gradle ')),
    /** I nomi dei file chiesti ai depositi, nell'ordine in cui sono partiti. */
    chiesti: () => lanci().filter((l) => [CENTRAL, GOOGLE].some((d) => l.startsWith(`curl ${d}/`))).map((l) => basename(l)),
    /** Quelli chiesti alla copia di Maven Central. */
    chiestiAllaCopia: () => lanci().filter((l) => l.startsWith(`curl ${COPIA_DI_CENTRAL}/`)).map((l) => basename(l)),
  };
}
