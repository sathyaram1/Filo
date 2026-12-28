// Le regole del deposito locale delle librerie Android: cosa è previsto, che nome ha davvero, cosa vuol dire una risposta
// di Maven Central e cosa ha cercato Gradle (#3121). Il comando intero sta in androidPrepara.test.mjs.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { PLUGIN } from '../helpers/androidFinto.mjs';
import { aperti, cercati, colNomeVero, haIlModulo, leggiRisposta, mancanti, nelDeposito, nomeDi, previsti, senzaDebug } from '../../scripts/lib/android-deposito.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

test('i file previsti vengono dalle impronte, coi soli binari di questo sistema', () => {
  const xml = readFileSync(join(ROOT, 'android/gradle/verification-metadata.xml'), 'utf8');
  const tutti = previsti(xml, 'linux');
  assert.equal(tutti.length, [...xml.matchAll(/<artifact /g)].length - 2 - 3, 'gli altri due aapt2 e gli altri tre layoutlib');
  for (const f of tutti) assert.match(f.sha[0] || '', /^[0-9a-f]{64}$/, nomeDi(f));
  for (const [sistema, processore, ...nomi] of [['linux', 'x64', 'linux', 'linux'], ['win32', 'x64', 'windows', 'win'], ['darwin', 'x64', 'osx', 'mac'], ['darwin', 'arm64', 'osx', 'mac-arm']]) {
    const suoi = previsti(xml, sistema, processore).map((f) => f.file.match(/^(?:aapt2|layoutlib-runtime)-.*?\d-([a-z-]+)\.jar$/)?.[1]).filter(Boolean);
    assert.deepEqual(suoi, nomi, `${sistema} ${processore}`);
  }
  assert.deepEqual(previsti(''), []);
});

test('un rifiuto non è un «non ce l\'ho»: lo dice il retry-after', () => {
  for (const [risposta, cosa] of [
    [{ codice: 200 }, 'arrivato'],
    [{ codice: 404, ripassa: '70235' }, 'rifiutato'],
    [{ codice: 404, ripassa: '' }, 'assente'],
    [{ codice: 429, ripassa: '35149' }, 'rifiutato'],
    [{ codice: 503 }, 'rifiutato'],
    [{ codice: 0, errore: 'Could not resolve host: repo.maven.apache.org' }, 'rifiutato'],
    [{ codice: 200, errore: 'transfer closed with 12 bytes remaining to read' }, 'rifiutato'],
    [{ codice: 403 }, 'vietato'],
    [{ codice: 0, errore: 'CONNECT tunnel failed, response 403' }, 'vietato'],
    [{ codice: 0, errore: 'CONNECT tunnel failed, response 502' }, 'rifiutato'],
  ]) assert.equal(leggiRisposta(risposta), cosa, JSON.stringify(risposta));
});

test('il nome vero di un file lo dice il suo .module, e mai fuori dalla cartella della libreria', () => {
  const dir = cartellaTemporanea('android-deposito-');
  try {
    const f = { gruppo: 'a.b', nome: 'c', versione: '1', file: 'c-release.aar' };
    const modulo = { ...f, file: 'c-1.module' };
    const scrivi = (x, testo) => { mkdirSync(dirname(nelDeposito(dir, x)), { recursive: true }); writeFileSync(nelDeposito(dir, x), testo); };
    assert.equal(nelDeposito(dir, f), join(dir, 'a', 'b', 'c', '1', 'c-release.aar'));
    assert.deepEqual(colNomeVero(dir, f), f, 'senza .module resta il suo');
    assert.deepEqual(mancanti(dir, [f, modulo]), [modulo], 'prima il suo .module');
    const altro = { ...f, nome: 'd', file: 'd-1.jar' };
    assert.deepEqual(mancanti(dir, [f, modulo, altro]), [modulo, altro], 'le altre librerie non aspettano il .module di questa');
    const conUrl = (url) => { scrivi(modulo, JSON.stringify({ variants: [{}, { files: [{ name: f.file, url }] }] })); return colNomeVero(dir, f); };
    assert.equal(nelDeposito(dir, conUrl('c-1.aar')), join(dir, 'a', 'b', 'c', '1', 'c-1.aar'));
    assert.equal(nelDeposito(dir, conUrl('../1-android/c-1-android.jar')), join(dir, 'a', 'b', 'c', '1-android', 'c-1-android.jar'));
    for (const url of ['../../d/1/d-1.jar', '../../../../../fuori.jar', '/etc/fuori', 'https://altrove.example/x.jar', '..\\..\\x']) assert.equal(conUrl(url), f, url);
    conUrl('c-1.aar');
    assert.deepEqual(mancanti(dir, [f, modulo]).map((x) => x.file), ['c-1.aar']);
    scrivi({ ...f, file: 'c-1.aar' }, 'x');
    assert.deepEqual(mancanti(dir, [f, modulo]), []);
  } finally {
    togliCartella(dir);
  }
});

test('ciò che Gradle ha cercato nel deposito si legge dalla sua uscita, plugin compresi', () => {
  const dir = resolve('/casa mia/deposito');
  const url = `file:${dir.split(sep).join('/').replace(/^\/?/, '/')}`;
  const uscita = `> Could not find org.ow2.asm:asm:9.9.
     Searched in the following locations:
       - ${url.replace(' ', '%20')}/org/ow2/asm/asm/9.9/asm-9.9.pom
> Could not find guava-33-android.jar (com.google.guava:guava:33-jre).
         ${url}/com/google/guava/guava/33-jre/../33-android/guava-33-android.jar
       - ${url}/org/ow2/asm/asm/9.9/asm-9.9.pom
       - file:/altrove/org/x/y/1/y-1.pom
> Could not find androidx.navigationevent:navigationevent-android:1.0.0.
     Required by:
         project ':app' > androidx.activity:activity:1.13.1
${PLUGIN}`;
  assert.deepEqual(cercati(uscita, dir).map(nomeDi), [
    'org.ow2.asm:asm:9.9 (asm-9.9.pom)',
    'com.google.guava:guava:33-android (guava-33-android.jar)',
    // Di alcune Gradle non dice dove ha cercato.
    'androidx.navigationevent:navigationevent-android:1.0.0 (navigationevent-android-1.0.0.pom)',
    'org.jetbrains.kotlin.android:org.jetbrains.kotlin.android.gradle.plugin:2.4.21 (org.jetbrains.kotlin.android.gradle.plugin-2.4.21.pom)',
  ]);
  assert.deepEqual(cercati('e: errore del progetto', dir), []);
  // Con --debug: ciò che apre o vorrebbe aprire, anche quando la mancanza non la dice a nessuno; e il resto torna leggibile.
  const riga = (livello, testo) => `2026-12-23T17:02:14.804+0000 [${livello}] [org.gradle.Finto] ${testo}`;
  const debug = [riga('DEBUG', `Loading ${url}/org/ow2/asm/asm/9.8/asm-9.8.pom`), riga('DEBUG', `Loading ${url}/org/ow2/asm/asm/9.8/asm-9.8.pom`),
    riga('DEBUG', 'Loading file:/altrove/org/x/y/1/y-1.pom'), riga('INFO', 'una nota'), ...uscita.split('\n').map((t) => riga('ERROR', t))].join('\n');
  assert.deepEqual(aperti(debug, dir).map(nomeDi), ['org.ow2.asm:asm:9.8 (asm-9.8.pom)']);
  assert.equal(senzaDebug(debug), uscita);
  assert.equal(senzaDebug(uscita), uscita);
  assert.equal(haIlModulo('<!-- do_not_remove: published-with-gradle-metadata -->'), true);
  assert.equal(haIlModulo('<project/>'), false);
});
