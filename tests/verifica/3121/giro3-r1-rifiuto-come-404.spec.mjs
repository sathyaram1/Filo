// Giro 3, rilievo 1 (lo stesso del giro 2, passato a #3121.1 e ancora aperto): Maven Central rifiuta anche con un 404 su
// file che ha, e lo stesso indirizzo un attimo dopo dà 200. Gradle scrive «Could not find» e android:prepara si ferma al
// lancio 1. Le uscite sono quelle vere del 23/12, da cartelle vuote. Il Java finto sta in tests/helpers/androidFinto.mjs.

import { test, expect } from '@playwright/test';
import { togliCartella } from '../../helpers/percorsi.mjs';
import { PLUGIN, PLUGIN_INESISTENTE, androidFinto } from '../../helpers/androidFinto.mjs';

const nonTrovata = (gruppo, nome, versione, cosa = `${gruppo}:${nome}:${versione}`, file = `${nome}-${versione}.pom`) => {
  const via = `${gruppo.replaceAll('.', '/')}/${nome}/${versione}/${file}`;
  return `   > Could not find ${cosa}.
     Searched in the following locations:
       - https://dl.google.com/dl/android/maven2/${via}
       - https://repo.maven.apache.org/maven2/${via}
     Required by:
         buildscript of root project 'filo-android' > com.android.application:com.android.application.gradle.plugin:9.5.3
`;
};
const senzaJar = (gruppo, nome, versione) => `   > Could not find ${nome}-${versione}.jar (${gruppo}:${nome}:${versione}).
     Searched in the following locations:
         https://repo.maven.apache.org/maven2/${gruppo.replaceAll('.', '/')}/${nome}/${versione}/${nome}-${versione}.jar
`;
const uscita = (dentro) => `FAILURE: Build failed with an exception.

* What went wrong:
A problem occurred configuring root project 'filo-android'.
> Could not resolve all artifacts for configuration 'classpath'.
${dentro}
* Try:
> Run with --info or --debug option to get more log output.

BUILD FAILED in 1m 7s
`;

const con = (scena, fai) => { const f = androidFinto(scena); try { fai(f); } finally { togliCartella(f.casa); } };
const riesce = (scena) => con(scena, (f) => {
  const r = f.prepara();
  expect(r.uscita).toContain('✓ Android è pronto');
  expect(r.codice).toBe(0);
});

test.skip(process.platform === 'win32', 'il Java finto è uno script di sh');

test('r1 una libreria prevista che il deposito dice di non avere fa rilanciare', () => {
  // Due librerie che stanno fra le impronte del progetto: esistono, a quella versione.
  riesce({ gradle: [uscita(nonTrovata('org.ow2.asm', 'asm-analysis', '9.9') + nonTrovata('com.google.crypto.tink', 'tink', '1.7.0'))] });
});

test('r1 anche se manca solo il jar di una libreria prevista', () => {
  riesce({ gradle: [uscita(senzaJar('org.ow2.asm', 'asm-tree', '9.9'))] });
});

test('r1 anche se è il descrittore di un plugin, alla versione che il progetto usa e ha fra le impronte', () => {
  // Nel testo della scena tutti e due i depositi dicono «Resource missing» per kotlin.android 2.4.21, che esiste.
  riesce({ gradle: [PLUGIN, PLUGIN_INESISTENTE] });
});

const fuoriDalleImpronte = (jar, nome) => `FAILURE: Build failed with an exception.

* What went wrong:
A problem occurred configuring root project 'filo-android'.
> Dependency verification failed for configuration 'classpath'
  One artifact failed verification: ${jar} (${nome}) from repository MavenRepo
  If the artifacts are trustworthy, you will need to update the gradle/verification-metadata.xml file.

BUILD FAILED in 8s
`;

test('r1 il 404 sul .module fa prendere a Gradle un jar che il progetto non prevede: è ancora la rete', () => {
  // Fra le impronte di kotlin-gradle-plugin 2.4.21 ci sono il .module e il jar «-gradle96»; senza .module Gradle ripiega
  // sul .pom e chiede il jar semplice, che lì non c'è. In cache il .module manca: è così che si riconosce.
  riesce({ gradle: [fuoriDalleImpronte('kotlin-gradle-plugin-2.4.21.jar', 'org.jetbrains.kotlin:kotlin-gradle-plugin:2.4.21')] });
});

test('un jar previsto con un\'impronta diversa continua a fermare al primo lancio', () => {
  con({ sempre: fuoriDalleImpronte('asm-tree-9.9.jar', 'org.ow2.asm:asm-tree:9.9'), tetto: 3 }, (f) => {
    const r = f.prepara();
    expect(r.codice).toBe(1);
    expect(r.uscita).toContain('non è fra quelle previste');
    expect(r.uscita).not.toContain('riprovo fra');
  });
});

test('una versione che non esiste continua a fermarsi al primo lancio', () => {
  con({ sempre: uscita(nonTrovata('org.esempio', 'libreria', '9.9')), tetto: 3 }, (f) => {
    const r = f.prepara();
    expect(r.codice).toBe(1);
    expect(r.uscita).toContain('al lancio 1');
  });
});
