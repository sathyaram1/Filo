// Le regole del progetto Android che si controllano senza Java: quando partono le sue prove, l'SDK, i lanci che si
// riprovano, e ciò che il progetto promette (backup spento, versioni in un posto solo, impronte per ogni sistema).

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { PLUGIN_403, PLUGIN_429, PLUGIN_INESISTENTE, PLUGIN_RETE_GIU, USCITA_429 } from '../helpers/androidFinto.mjs';
import { RIGENERABILI } from '../../scripts/pulisci-disco.mjs';
import {
  cartellaSdk, completaImpronte, cosaManca, improntaDelProgetto, leggiTelefoni, leggiVersioni, pacchettiSdk, pausaDopo, perche, proveAndroid, senzaTelefono,
} from '../../scripts/lib/android.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const leggi = (f) => readFileSync(join(ROOT, f), 'utf8');

test('le prove Android partono solo se il ramo tocca android/ o il suo strumento, e sul PC dell\'owner si saltano dicendolo', () => {
  assert.deepEqual(proveAndroid({ cambiati: ['src/shared/tasti.js', 'docs/android-x.md', 'androidx.txt'] }), { corre: false, nota: '' });
  for (const f of ['android/app/build.gradle.kts', 'android/gradlew', 'scripts/android.mjs', 'scripts/lib/android.mjs']) {
    assert.equal(proveAndroid({ cambiati: ['a.txt', f] }).corre, true, f);
  }
  const pc = proveAndroid({ cambiati: ['android/gradlew'], lontane: true });
  assert.equal(pc.corre, false);
  assert.match(pc.nota, /sul tuo PC le prove Android non le giro/);
  assert.equal(proveAndroid({ cambiati: ['a.txt'], lontane: true }).nota, '', 'un ramo che non tocca android/ non ne parla');
});

test('i quattro comandi hanno i nomi che usa il cancello', () => {
  const { scripts } = JSON.parse(leggi('package.json'));
  for (const c of ['prepara', 'test', 'costruisci', 'prova-telefono']) assert.equal(scripts[`android:${c}`], `node scripts/android.mjs ${c}`);
});

test('SDK: i pacchetti vengono dal catalogo delle versioni', () => {
  const v = leggiVersioni(leggi('android/gradle/libs.versions.toml'));
  assert.ok(Number(v.sdk) >= 35, 'compileSdk e targetSdk almeno 35');
  assert.equal(v.sdkMinimo, '26');
  assert.deepEqual(pacchettiSdk({ sdk: '37', sdkMinore: '2', strumentiSdk: '37.0.0' }), ['platform-tools', 'platforms;android-37.2', 'build-tools;37.0.0']);
  assert.deepEqual(leggiVersioni('[versions]\na = "1"\n# b = "2"\n[libraries]\nc = "3"\n'), { a: '1' });
});

test('SDK: ANDROID_HOME se c\'è, se no la cartella di ogni sistema, e mai dentro il repo', () => {
  const repo = resolve('/lavoro/filo');
  assert.equal(cartellaSdk({ env: { ANDROID_HOME: '/opt/sdk' }, repo }).dir, resolve('/opt/sdk'));
  assert.equal(cartellaSdk({ env: { ANDROID_HOME: ' ' }, sistema: 'linux', casa: '/casa', repo }).dir, join('/casa', 'Android', 'Sdk'));
  assert.equal(cartellaSdk({ env: {}, sistema: 'darwin', casa: '/casa', repo }).dir, join('/casa', 'Library', 'Android', 'sdk'));
  assert.equal(cartellaSdk({ env: { LOCALAPPDATA: '/dati' }, sistema: 'win32', casa: '/casa', repo }).dir, join('/dati', 'Android', 'Sdk'));
  for (const dentro of [repo, join(repo, 'android', 'sdk')]) assert.match(cartellaSdk({ env: { ANDROID_HOME: dentro }, repo }).errore, /dentro il repo/);
  assert.ok(cartellaSdk({ env: { ANDROID_HOME: `${repo}-sdk` }, repo }).dir, 'un nome che comincia uguale non è dentro');
});

test('uno scaricamento degli strumenti si riprova solo per la rete', () => {
  assert.equal(perche(USCITA_429), 'rete');
  assert.equal(perche('> Could not GET \'https://x/y\'.\n> Read timed out'), 'rete');
  assert.equal(perche('Server returned HTTP response code: 503 for URL: https://services.gradle.org/x.zip'), 'rete');
  assert.equal(perche('Could not GET \'https://x/y\'. Received status code 403 from server: Forbidden'), 'vietato');
  assert.equal(perche('java.io.IOException: Unable to tunnel through proxy. Proxy returns "HTTP/1.1 403 Forbidden"'), 'vietato');
  assert.equal(perche('> Dependency verification failed for configuration \':app:debugCompileClasspath\'\n Received status code 429'), 'verifica');
  assert.equal(perche('e: file:///a/AttivitaPrincipale.kt:12:9 Unresolved reference \'pippo\'.'), 'altro');
  assert.equal(perche('> Could not find org.esempio:libreria:9.9.'), 'altro');
  // Il codice di una risposta vince sulla connessione caduta: chi vieta un indirizzo spesso chiude anche lei.
  assert.equal(perche('Connection reset curl: (56) CONNECT tunnel failed, response 403'), 'vietato');
  assert.equal(perche('curl: (22) The requested URL returned error: 503'), 'rete');
  assert.equal(perche('curl: (22) The requested URL returned error: 404'), 'altro');
  assert.equal(perche('java.io.IOException: Unable to tunnel through proxy. Proxy returns "HTTP/1.1 502 Bad Gateway"'), 'rete');
  // Un plugin non trovato: con --info si distingue chi non ce l'ha da chi non ha risposto.
  for (const [uscita, causa] of [[PLUGIN_429, 'rete'], [PLUGIN_RETE_GIU, 'rete'], [PLUGIN_403, 'vietato'], [PLUGIN_INESISTENTE, 'altro']]) assert.equal(perche(uscita), causa, uscita);
});

test('ciò che manca si dice per nome, una volta sola', () => {
  assert.deepEqual(cosaManca(USCITA_429), ['org.jetbrains:annotations:23.0.0']);
  assert.deepEqual(cosaManca("> Could not GET 'https://services.gradle.org/distributions/gradle-9-bin.zip'."), ['gradle-9-bin.zip']);
  assert.deepEqual(cosaManca('> Could not resolve junit:junit:4.13.2.\n> Could not resolve junit:junit:4.13.2.\n> Could not resolve all files for configuration'), ['junit:junit:4.13.2']);
  assert.deepEqual(cosaManca(''), []);
});

test('la pausa fra i lanci cresce e si ferma a mezzo minuto', () => {
  assert.deepEqual([1, 2, 6, 40].map((n) => pausaDopo(n)), [5000, 10000, 30000, 30000]);
});

test('senza un telefono pronto la prova dice cosa fare', () => {
  const vuoto = 'List of devices attached\n\n';
  assert.match(senzaTelefono(leggiTelefoni(vuoto)), /Nessun telefono collegato/);
  assert.match(senzaTelefono(leggiTelefoni('List of devices attached\nR5CT\tunauthorized\n')), /R5CT \(unauthorized\).*debug USB/);
  assert.equal(senzaTelefono(leggiTelefoni('* daemon started successfully\nList of devices attached\nemulator-5554\tdevice\nR5CT\toffline\n')), '');
});

test('la cache scaldata vale finché non cambia ciò che Gradle scarica', () => {
  const decidono = ['settings.gradle.kts', 'build.gradle.kts', 'app/build.gradle.kts', 'gradle.properties',
    'gradle/libs.versions.toml', 'gradle/verification-metadata.xml', 'gradle/wrapper/gradle-wrapper.properties'];
  const copia = cartellaTemporanea('android-impronta-');
  try {
    const riporta = (f) => { mkdirSync(dirname(join(copia, f)), { recursive: true }); copyFileSync(join(ROOT, 'android', f), join(copia, f)); };
    decidono.forEach(riporta);
    const prima = improntaDelProgetto(copia);
    assert.equal(prima, improntaDelProgetto(join(ROOT, 'android')), 'la stessa per gli stessi file, dovunque stiano');
    for (const f of decidono) {
      appendFileSync(join(copia, f), '\n');
      assert.notEqual(improntaDelProgetto(copia), prima, `${f} cambiato`);
      rmSync(join(copia, f));
      assert.notEqual(improntaDelProgetto(copia), prima, `${f} tolto`);
      riporta(f);
    }
    assert.equal(improntaDelProgetto(copia), prima);
  } finally {
    togliCartella(copia);
  }
});

test('i colori dell\'app sono quelli della finestra di Filo, col tema chiaro e con lo scuro', () => {
  const css = leggi('src/renderer/shell.css');
  const scuro = css.slice(css.indexOf('@media (prefers-color-scheme: dark)'));
  const nelCss = (testo, nome) => testo.match(new RegExp(`--${nome}: (#[0-9a-f]{6});`, 'i'))[1].toUpperCase();
  const nellApp = (cartella, nome) => leggi(`android/app/src/main/res/${cartella}/colors.xml`).match(new RegExp(`name="${nome}">(#[0-9A-F]{6})<`, 'i'))[1].toUpperCase();
  for (const [cartella, testo] of [['values', css], ['values-night', scuro]]) {
    assert.equal(nellApp(cartella, 'sfondo'), nelCss(testo, 'bg'), `${cartella}: sfondo`);
    assert.equal(nellApp(cartella, 'testo'), nelCss(testo, 'fg'), `${cartella}: testo`);
  }
});

test('il progetto: identificatore, versione propria e niente backup di Google', () => {
  const app = leggi('android/app/build.gradle.kts');
  assert.match(app, /namespace = "red\.filo\.app"/);
  assert.match(app, /applicationId = "red\.filo\.app"/);
  assert.match(app, /versionCode = \d+\n\s+versionName = "\d+\.\d+\.\d+"/);
  assert.match(leggi('android/app/src/main/AndroidManifest.xml'), /android:allowBackup="false"/);
});

test('le librerie: ognuna con la sua impronta, e aapt2 per ogni sistema', () => {
  const v = leggi('android/gradle/verification-metadata.xml');
  assert.match(v, /<verify-metadata>true<\/verify-metadata>/);
  assert.doesNotMatch(v, /<trust /, 'nessuna libreria ammessa senza impronta');
  const { agp, robolectricAndroid } = leggiVersioni(leggi('android/gradle/libs.versions.toml'));
  // Se manca, android:prepara dice pronto e la prova senza rete si ferma.
  assert.ok(v.includes(`name="android-all-instrumented" version="${robolectricAndroid}"`), 'l\'archivio di Robolectric è fra le impronte');
  const blocco = v.split('<component ').find((c) => c.includes(`name="aapt2" version="${agp}-`)) || '';
  for (const s of ['linux', 'windows', 'osx']) assert.match(blocco, new RegExp(`-${s}\\.jar">\\s*<sha256 value="[0-9a-f]{64}"`), s);
  assert.match(leggi('android/gradle/wrapper/gradle-wrapper.properties'), /^distributionSha256Sum=[0-9a-f]{64}$/m);
});

test('il jar del wrapper è quello di Gradle, ed è l\'unico programma compilato nel repo', () => {
  // Le impronte di Gradle coprono ciò che il jar scarica, non lui: sostituito, eseguirebbe qualunque cosa e il diff non lo mostrerebbe.
  const sha = createHash('sha256').update(readFileSync(join(ROOT, 'android/gradle/wrapper/gradle-wrapper.jar'))).digest('hex');
  assert.equal(sha, '621008afc4f5d59357fcf06ffa644dd5aade5e091bdc363742710445f73cdaf8',
    'il jar non è quello di Gradle 9.9.4: con una versione nuova di Gradle l\'impronta si prende da gradle.org/release-checksums, non dal file');
  const jar = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\0').filter((f) => /\.(jar|aar)$/i.test(f));
  assert.deepEqual(jar, ['android/gradle/wrapper/gradle-wrapper.jar'], 'le librerie arrivano da Gradle con la loro impronta, non dal repo');
});

test('le impronte prendono anche i descrittori che Gradle ha scaricato e non ha segnato', () => {
  const blocco = (nome, sha) => `         <artifact name="${nome}">\n            <sha256 value="${sha}" origin="Generated by Gradle"/>\n         </artifact>\n`;
  const xml = `<verification-metadata>\n   <components>\n      <component group="b.x" name="lib" version="1">\n${blocco('lib-1.jar', 'aa')}${blocco('lib-1.pom', 'bb')}      </component>\n   </components>\n</verification-metadata>\n`;
  assert.equal(completaImpronte(xml, []), xml, 'senza niente da aggiungere resta com\'è');
  const dopo = completaImpronte(xml, [
    { gruppo: 'b.x', nome: 'lib', versione: '1', file: 'lib-1.pom', sha256: 'zz' },
    { gruppo: 'b.x', nome: 'lib', versione: '1', file: 'lib-1.module', sha256: 'cc' },
    { gruppo: 'a.y', nome: 'bom', versione: '2', file: 'bom-2.pom', sha256: 'dd' },
  ]);
  assert.doesNotMatch(dopo, /zz/, 'l\'impronta di Gradle non si tocca');
  assert.deepEqual([...dopo.matchAll(/artifact name="([^"]+)"/g)].map((m) => m[1]), ['bom-2.pom', 'lib-1.jar', 'lib-1.module', 'lib-1.pom']);
  assert.match(dopo, /<component group="a\.y" name="bom" version="2">\s*<artifact name="bom-2\.pom">\s*<sha256 value="dd"/);
});

test('ciò che Gradle e Android Studio rifanno da sé resta fuori da git e si pulisce col disco, i sorgenti no', () => {
  const ignorato = (f) => { try { execFileSync('git', ['check-ignore', '-q', '--no-index', f], { cwd: ROOT }); return true; } catch (_) { return false; } };
  // Due elenchi della stessa cosa: uno corretto da solo lascia sul disco le cartelle dei lavori già fusi.
  const siRifa = (f) => RIGENERABILI.some((re) => re.test(f));
  const rifatti = ['build/x', '.gradle/x', '.kotlin/x', '.idea/x', 'local.properties', 'filo.iml'].flatMap((f) => [`android/${f}`, `android/app/${f}`, `android/una/altra/${f}`]);
  for (const f of [...rifatti, 'android/app/build/outputs/a.apk']) assert.deepEqual([ignorato(f), siRifa(f)], [true, true], f);
  for (const f of ['android/gradlew', 'android/app/build.gradle.kts', 'android/gradle/wrapper/gradle-wrapper.jar', 'android/gradle/verification-metadata.xml']) {
    assert.deepEqual([ignorato(f), siRifa(f)], [false, false], f);
    assert.ok(existsSync(join(ROOT, f)), f);
  }
  assert.equal(ignorato('build/entitlements.mac.plist'), false, 'la build/ di Electron è un\'altra cosa');
});
