// Giro 2, rilievo 1: Maven Central rifiuta anche con un 404 (corpo vuoto e `retry-after` di quasi un giorno) su file che
// ha, e lo stesso indirizzo un attimo dopo dà 200. Gradle scrive «Could not find» e android:prepara si ferma al lancio 1.
// L'uscita è quella vera del 23/12, da cartelle vuote. Il Java finto sta in tests/helpers/androidFinto.mjs.

import { test, expect } from '@playwright/test';
import { togliCartella } from '../../helpers/percorsi.mjs';
import { PLUGIN, PLUGIN_INESISTENTE, androidFinto } from '../../helpers/androidFinto.mjs';

const nonTrovata = (gruppo, nome, versione) => {
  const via = `${gruppo.replaceAll('.', '/')}/${nome}/${versione}/${nome}-${versione}.pom`;
  return `   > Could not find ${gruppo}:${nome}:${versione}.
     Searched in the following locations:
       - https://dl.google.com/dl/android/maven2/${via}
       - https://repo.maven.apache.org/maven2/${via}
     Required by:
         buildscript of root project 'filo-android' > com.android.application:com.android.application.gradle.plugin:9.5.3
`;
};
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

test.skip(process.platform === 'win32', 'il Java finto è uno script di sh');

test('r1 una libreria prevista che il deposito dice di non avere fa rilanciare', () => {
  // Due librerie che stanno fra le impronte del progetto: esistono, a quella versione.
  const caduta = uscita(nonTrovata('org.ow2.asm', 'asm-analysis', '9.9') + nonTrovata('com.google.crypto.tink', 'tink', '1.7.0'));
  con({ gradle: [caduta] }, (f) => {
    const r = f.prepara();
    expect(r.uscita).toContain('✓ Android è pronto');
    expect(r.codice).toBe(0);
  });
});

test('r1 anche se è il descrittore di un plugin, alla versione che il progetto usa e ha fra le impronte', () => {
  // Nel testo della scena tutti e due i depositi dicono «Resource missing» per kotlin.android 2.4.21, che esiste.
  con({ gradle: [PLUGIN, PLUGIN_INESISTENTE] }, (f) => {
    const r = f.prepara();
    expect(r.uscita).toContain('✓ Android è pronto');
    expect(r.codice).toBe(0);
  });
});

test('una versione che non esiste continua a fermarsi al primo lancio', () => {
  con({ sempre: uscita(nonTrovata('org.esempio', 'libreria', '9.9')), tetto: 3 }, (f) => {
    const r = f.prepara();
    expect(r.codice).toBe(1);
    expect(r.uscita).toContain('al lancio 1');
  });
});
