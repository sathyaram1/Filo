// Le regole del progetto Android che si controllano senza Java: quando partono le sue prove, l'SDK, i lanci che si
// riprovano, e ciò che il progetto promette (backup spento, versioni in un posto solo, impronte per ogni sistema).

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { USCITA_429 } from '../helpers/androidFinto.mjs';
import { RIGENERABILI } from '../../scripts/pulisci-disco.mjs';
import '../../src/shared/autonomia.js';
import '../../src/shared/politicaModelli.js';
import {
  PAUSA_MASSIMA_S, cartellaSdk, completaImpronte, improntaDelProgetto, leggiGradle, leggiTelefoni, leggiVersioni, pacchettiSdk, pausaDopo, perche, proveAndroid, senzaTelefono,
} from '../../scripts/lib/android.mjs';

const require = createRequire(import.meta.url);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const leggi = (f) => readFileSync(join(ROOT, f), 'utf8');

test('le prove Android partono solo se il ramo tocca android/ o il suo strumento, e sul PC dell\'owner si saltano dicendolo', () => {
  assert.deepEqual(proveAndroid({ cambiati: ['src/shared/tasti.js', 'docs/android-x.md', 'androidx.txt'] }), { corre: false, nota: '' });
  for (const f of ['android/app/build.gradle.kts', 'scripts/android.mjs', 'scripts/lib/android.mjs', 'scripts/lib/android-deposito.mjs']) {
    assert.equal(proveAndroid({ cambiati: ['a.txt', f] }).corre, true, f);
  }
  const pc = proveAndroid({ cambiati: ['android/build.gradle.kts'], lontane: true });
  assert.equal(pc.corre, false);
  assert.match(pc.nota, /sul tuo PC le prove Android non le giro/);
  assert.equal(proveAndroid({ cambiati: ['a.txt'], lontane: true }).nota, '', 'un ramo che non tocca android/ non ne parla');
});

test('i comandi hanno i nomi che usa il cancello', () => {
  const { scripts } = JSON.parse(leggi('package.json'));
  for (const c of ['prepara', 'test', 'immagini', 'costruisci', 'prova-telefono']) assert.equal(scripts[`android:${c}`], `node scripts/android.mjs ${c}`);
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

test('SDK: dentro il repo anche per un collegamento, o in una cartella che comincia per due punti', () => {
  const casa = cartellaTemporanea('android-sdk-');
  try {
    const repo = join(casa, 'filo');
    mkdirSync(join(repo, 'docs'), { recursive: true });
    symlinkSync(join(repo, 'docs'), join(casa, 'collegamento'), 'junction');
    for (const d of [join(casa, 'collegamento', 'sdk'), join(repo, '..sdk')]) assert.match(cartellaSdk({ env: { ANDROID_HOME: d }, repo }).errore || '', /dentro il repo/, d);
    assert.equal(cartellaSdk({ env: { ANDROID_HOME: join(casa, 'sdk') }, repo }).dir, join(casa, 'sdk'));
  } finally { togliCartella(casa); }
});

test('uno scaricamento degli strumenti si riprova solo per la rete', () => {
  assert.equal(perche(USCITA_429), 'rete');
  assert.equal(perche('> Could not GET \'https://x/y\'.\n> Read timed out'), 'rete');
  assert.equal(perche('Server returned HTTP response code: 503 for URL: https://services.gradle.org/x.zip'), 'rete');
  assert.equal(perche('Could not GET \'https://x/y\'. Received status code 403 from server: Forbidden'), 'vietato');
  assert.equal(perche('java.io.IOException: Unable to tunnel through proxy. Proxy returns "HTTP/1.1 403 Forbidden"'), 'vietato');
  assert.equal(perche('No space left on device'), 'altro');
  // Il codice di una risposta vince sulla connessione caduta: chi vieta un indirizzo spesso chiude anche lei.
  assert.equal(perche('Connection reset curl: (56) CONNECT tunnel failed, response 403'), 'vietato');
  assert.equal(perche('curl: (22) The requested URL returned error: 503'), 'rete');
  assert.equal(perche('curl: (22) The requested URL returned error: 404'), 'altro');
  assert.equal(perche('java.io.IOException: Unable to tunnel through proxy. Proxy returns "HTTP/1.1 502 Bad Gateway"'), 'rete');
});

test('la pausa fra i lanci cresce e si ferma a mezzo minuto, quello che usa il comando', () => {
  assert.deepEqual([1, 2, 6, 40].map((n) => pausaDopo(n, PAUSA_MASSIMA_S)), [5000, 10000, 30000, 30000]);
  // Il comando non ne ha una sua: cambiarla qui la cambia lì.
  assert.match(leggi('scripts/android.mjs'), /const PAUSA_MASSIMA = Number\(process\.env\.FILO_ANDROID_PAUSA_MASSIMA\) \|\| PAUSA_MASSIMA_S;/);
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
  const nomi = { sfondo: 'bg', testo: 'fg', testo_tenue: 'fg-soft', pieno: 'tab-bg', bordo: 'border' };
  for (const [cartella, testo] of [['values', css], ['values-night', scuro]]) {
    for (const [qui, li] of Object.entries(nomi)) assert.equal(nellApp(cartella, qui), nelCss(testo, li), `${cartella}: ${qui}`);
  }
  assert.equal(nellApp('values', 'accento'), nelCss(css, 'accent'));
  assert.doesNotMatch(scuro.slice(0, scuro.indexOf('}')), /--accent:/, 'se il PC ne prende uno per lo scuro, serve anche nell\'app');
});

test('cosa parte da solo, chiede o si ferma è come sul PC al livello Normale', () => {
  const codice = leggi('android/app/src/main/kotlin/red/filo/app/comune/Regola.kt');
  const righe = [...codice.matchAll(/^ {4}((?:Costo\.\w+(?:, )?)+) -> (?:if \(([\w| ]+)\) Regola\.(\w+) else )?Regola\.(\w+)$/gm)];
  const costi = leggi('android/app/src/main/kotlin/red/filo/app/comune/contratti/Azione.kt').match(/enum class Costo \{([^]*?)\n\}/)[1].match(/^ {4}[A-Z_]+(?=,$)/gm).map((c) => c.trim());
  const sulTelefono = (costo, diAltriQui, diAltri) => {
    const [, , condizione, seVera, altrimenti] = righe.find((r) => r[1].split(', ').includes(`Costo.${costo}`));
    const vera = condizione?.split(' || ').some((c) => ({ diAltriQui, diAltri })[c]);
    return { FA: 'parte', CHIEDE: 'chiede', CHIEDE_PER_INTERO: 'chiede', MAI: 'no' }[vera ? seVera : altrimenti];
  };
  const A = globalThis.SN_AUTONOMIA;
  // Il telefono non ha il guardiano: dove sul PC decide lui, lì chiede. Con testo di altri davanti può solo stringere.
  const sulPc = (costo) => (A.decide({ livello: 'default', costo }).risposta === 'si' ? 'parte' : 'chiede');
  const STRETTO = { parte: 0, chiede: 1, no: 2 };
  assert.equal(costi.length, A.COSTO_MAX + 1, 'la stessa scala');
  for (const [n, costo] of costi.entries()) {
    assert.equal(sulTelefono(costo, false, false), sulPc(n), `${costo}: niente di altri`);
    for (const qui of [false, true]) assert.ok(STRETTO[sulTelefono(costo, qui, true)] >= STRETTO[sulPc(n)], `${costo}: testo di altri`);
    // Un testo condiviso non deve far partire niente: con quello davanti il telefono chiede anche ciò che si disfa.
    if (n) assert.notEqual(sulTelefono(costo, true, true), 'parte', `${costo}: letto in questa`);
  }
});

test('i dati restano sul telefono: né backup di Google né passaggio a un telefono nuovo', () => {
  const manifesto = leggi('android/app/src/main/AndroidManifest.xml');
  for (const a of ['android:allowBackup="false"', 'android:fullBackupContent="false"', 'android:dataExtractionRules="@xml/regole_dati"']) assert.ok(manifesto.includes(a), a);
  const regole = leggi('android/app/src/main/res/xml/regole_dati.xml');
  assert.doesNotMatch(regole, /<include/);
  const posti = ['root', 'file', 'database', 'sharedpref', 'external'].flatMap((d) => (d === 'external' ? [d] : [d, `device_${d}`]));
  for (const strada of ['cloud-backup', 'device-transfer']) {
    const dentro = regole.split(`<${strada}>`)[1].split(`</${strada}>`)[0];
    for (const d of posti) assert.ok(dentro.includes(`<exclude domain="${d}" path="." />`), `${strada}: ${d}`);
  }
});

test('nel file dei dati non resta nessuna chiave che il Filo per computer sa riconoscere', () => {
  const pc = leggi('src/shared/formeChiave.js');
  const valore =(nome) => new Function(`return ${pc.split(`const ${nome} = `)[1].match(/^\[[\s\S]*?\n {2}\]/)[0]}`)();
  const telefono = leggi('android/app/src/main/kotlin/red/filo/app/comune/contratti/Chiavi.kt');
  const elenco = (nome) => [...telefono.split(`val ${nome} = listOf(`)[1].split('\n)')[0].matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => JSON.parse(`"${m[1]}"`));
  // Al telefono i massimi non servono: lì una chiave si toglie, qui un testo che non finisce mai vale come allarme.
  const forme = valore('FORME_CHIAVE').map(([testa, corpo, min]) => `${testa.replace('\\b', '').replaceAll('{10,8192}', '{10,}')}${corpo}{${min},}`);
  assert.deepEqual(elenco('FORME_CHIAVE'), forme);
  assert.deepEqual(elenco('INIZI_CHIAVE'), valore('INIZI_CHIAVE'));
  const [intestazione] = pc.split('const FORME_CHIAVE = ')[1].match(/-----BEGIN .+?PRIVATE KEY-----/);
  assert.ok(telefono.includes(intestazione), intestazione);
});

test('un messaggio dell\'utente parte da un punto solo, e solo col suo tocco', () => {
  const base = 'android/app/src/main/kotlin/red/filo/app/';
  const tutti = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', 'android/app/src/main', 'android/app/src/mani'], { cwd: ROOT, encoding: 'utf8' })
    .split('\0').filter((f) => f.endsWith('.kt') && existsSync(join(ROOT, f))).map((f) => [f, leggi(f)]);
  const dove = (re) => tutti.filter(([, testo]) => re.test(testo)).map(([f]) => f);
  assert.deepEqual(dove(/addResultsToIntent/), [`${base}aree/ascolto/Risposte.kt`], 'chi riempie la risposta di una notifica');
  assert.deepEqual(dove(/\bSmsManager\b|ACTION_RESPOND_VIA_MESSAGE|permission\.SEND_SMS/), [], 'nessun\'altra strada verso un messaggio');
  assert.deepEqual(dove(/registroNotifiche\??\.rispondi\(/), [`${base}aree/perte/Invio.kt`], 'chi chiede di mandare');
  // Il tocco nasce solo nel tasto che ha il testo davanti: chiunque altro non lo può costruire.
  const manda = leggi(`${base}comune/componenti/Manda.kt`);
  assert.match(manda, /class TestoToccato private constructor\(/);
  assert.deepEqual([...manda.matchAll(/(?<!class |\[)TestoToccato\([^)]/g)].length, 1);
  assert.deepEqual(dove(/TestoToccato\.Campo\(/), [`${base}aree/perte/Elenco.kt`]);
  assert.deepEqual(dove(/invio\.manda\(/), [`${base}aree/perte/Elenco.kt`]);
});

test('la voce non va mai a un fornitore che il PC esclude', () => {
  const politica = leggi('android/app/src/main/kotlin/red/filo/app/aree/voce/Politica.kt');
  const esclusi = [...politica.split('val ESCLUSI = listOf(')[1].split('\n)')[0].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(esclusi, globalThis.SN_POLITICA_MODELLI.DEFAULT_EXCLUDED_PROVIDERS);
});

test('il telefono chiede il posto allo stesso server del computer, ed esclude gli stessi fornitori', () => {
  const ingresso = (nome) => leggi(`android/app/src/main/kotlin/red/filo/app/aree/ingresso/${nome}.kt`);
  const esclusi = [...ingresso('Regia').split('val ESCLUSI = listOf(')[1].split('\n)')[0].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(esclusi, globalThis.SN_POLITICA_MODELLI.DEFAULT_EXCLUDED_PROVIDERS);
  require('../../src/shared/profiloLeggero.js');
  assert.ok(ingresso('Regia').includes(`HAIKU = "${globalThis.SN_PROFILO_LEGGERO.HAIKU}"`), 'il modello di quando resta poco');
  const [chiave] = leggi('src/main/auth/config.js').match(/AIza[\w-]+/);
  assert.ok(leggi('android/app/src/main/kotlin/red/filo/app/comune/ServerDiFilo.kt').includes(`"${chiave}"`));
  assert.ok(ingresso('Inviti').includes(leggi('src/shared/wallet.js').match(/CODE_ALPHABET = '(\w+)'/)[1]));
});

test('una risposta segnalata dal telefono la può aprire chi apre i feedback del PC', () => {
  const [, chiave] = leggi('src/shared/feedbackPublicKey.js').match(/SN_FEEDBACK_PUBKEY = "([\w-]+)"/);
  assert.ok(leggi('android/app/src/main/kotlin/red/filo/app/aree/edizioni/Lucchetto.kt').includes(`CHIAVE_DI_FILO = "${chiave}"`));
});

test('file e foto si leggono su ogni Android: prima il permesso vecchio, dal 13 quello delle immagini', () => {
  const manifesto = leggi('android/app/src/soloFile/AndroidManifest.xml');
  assert.match(manifesto, /android\.permission\.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32"/);
  assert.match(manifesto, /android\.permission\.READ_MEDIA_IMAGES"/);
});

test('un indirizzo letto da un QR ha gli stessi avvisi che avrebbe sul PC', () => {
  const kotlin = leggi('android/app/src/main/kotlin/red/filo/app/aree/qr/Elenchi.kt');
  const elenco = (nome) => [...kotlin.split(`val ${nome}`)[1].split('\n)')[0].split('/**')[0].matchAll(/"([^"]+)"/g)].map((m) => m[1]).sort();
  const { ACCORCIATORI, RIMANDI, TRACCIATORI, tipo } = require('../../src/main/services/safebrowse/rimandi.js');
  const { BRANDS } = require('../../src/main/services/safebrowse/brands.js');
  const { MAP } = require('../../src/main/services/safebrowse/confusables.js');
  assert.deepEqual(elenco('ACCORCIATORI'), [...ACCORCIATORI].sort());
  assert.deepEqual(elenco('MARCHI'), [...new Set(BRANDS.map((b) => b.token))].sort());
  const locali = leggi('src/shared/linkSospetto.js').match(/TLD_LOCALI = new Set\(\[([^\]]+)\]/)[1];
  assert.deepEqual(elenco('PAESI_CON_ALTRE_LETTERE'), [...locali.matchAll(/'(\w+)'/g)].map((m) => m[1]).sort());
  // In un indirizzo già letto dal browser queste non ci possono essere.
  const nelNome = [...MAP].filter(([da]) => !/[|$@\uff00-\uffef]/.test(da)).map((c) => c.join('').normalize('NFC')).sort();
  assert.deepEqual(elenco('SEMBRANO').join('').split(' ').sort(), nelNome);
  const rimandi = (nome) => [...kotlin.split(`val ${nome}`)[1].split('\n)')[0].matchAll(/Rimando\("""(.+?)""", """(.+?)"""((?:, "\w+")*)\)/g)].map(([, host, path, p]) => [host, path, ...p.matchAll(/\w+/g)].flat());
  const nostri = (elenco) => elenco.map((r) => [r.host.source, r.path.source, ...r.param || []].map((s) => s.replaceAll('\\/', '/')));
  assert.deepEqual(rimandi('RIMANDI'), nostri(RIMANDI));
  assert.deepEqual(rimandi('TRACCIATORI'), nostri(TRACCIATORI));

  // Elenchi uguali non bastano: gli stessi indirizzi devono avere lo stesso giudizio. Quello del telefono lo controlla `MosseTest`.
  const { imitano, sinceri, rimandi: portano, nascosti, qualunque } = JSON.parse(leggi('android/app/src/test/resources/indirizzi.json'));
  const { imitazione } = require('../../src/main/services/safebrowse/engine.js');
  for (const h of imitano) assert.equal(imitazione(`https://${h}/`)?.somiglia, true, h);
  for (const h of sinceri) assert.equal(imitazione(`https://${h}/`), null, h);
  for (const [u, dove] of Object.entries(portano)) assert.equal(new URL(tipo(u)?.destinazione || 'https://nessuna').hostname, dove, u);
  for (const u of nascosti) assert.equal(tipo(u)?.tipo, 'accorciato', u);
  for (const u of qualunque) assert.equal(tipo(u), null, u);
  const provati = [...Object.keys(portano), ...nascosti].map((u) => new URL(u));
  for (const r of [...RIMANDI, ...TRACCIATORI]) assert.ok(provati.some((u) => r.host.test(u.hostname) && r.path.test(u.pathname)), `nessuna prova per ${r.host}`);
});

test('sui telefoni prima di Android 13 foto e file si leggono con il loro permesso, su Android 10 come su quelli prima', () => {
  const manifesto = leggi('android/app/src/soloFile/AndroidManifest.xml');
  assert.match(manifesto, /android\.permission\.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32"/);
  assert.ok(manifesto.includes('android:requestLegacyExternalStorage="true"'));
});

test('il nome fra le voci di un testo selezionato è quello del menu di Filo', () => {
  const [, nelManifesto] = leggi('android/app/src/main/res/values/strings.xml').match(/name="chiedi_a_filo"[^>]*>([^<]+)</);
  const [, nelMenu] = leggi('android/app/src/main/kotlin/red/filo/app/comune/contratti/Menu.kt').match(/CHIEDI_A_FILO = "([^"]+)"/);
  assert.equal(nelManifesto, nelMenu);
});

test('le aree: ogni cartella è nell\'elenco, e nessuna nomina un\'altra', () => {
  const dove = (parte) => `android/app/src/${parte}/kotlin/red/filo/app/aree`;
  const cartelle = (parte) => readdirSync(join(ROOT, dove(parte)), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => ({ area: d.name, base: dove(parte) }));
  const elenchi = { [`${dove('main')}/Elenco.kt`]: cartelle('main'), [`${dove('soloFile')}/Separabili.kt`]: [...cartelle('mani'), ...cartelle('soloFile')], [`${dove('soloPlay')}/Separabili.kt`]: cartelle('soloPlay') };
  for (const [elenco, sue] of Object.entries(elenchi)) {
    const nominate = new Set([...leggi(elenco).matchAll(/^import red\.filo\.app\.aree\.(\w+)\.\w+$/gm)].map((m) => m[1]));
    assert.deepEqual([...nominate].sort(), sue.map((a) => a.area).sort(), elenco);
  }
  const aree = Object.values(elenchi).flat();
  for (const { area, base } of aree) {
    for (const f of readdirSync(join(ROOT, base, area), { recursive: true }).filter((n) => n.endsWith('.kt'))) {
      const altre = [...leggi(join(base, area, f)).matchAll(/red\.filo\.app\.aree\.(\w+)/g)].map((m) => m[1]).filter((n) => n !== area && aree.some((a) => a.area === n));
      assert.deepEqual(altre, [], `${area}/${f}: ciò che serve a due aree sta in comune/`);
    }
  }
});

test('il progetto: identificatore e versione propria', () => {
  const app = leggi('android/app/build.gradle.kts');
  assert.match(app, /namespace = "red\.filo\.app"/);
  assert.match(app, /applicationId = "red\.filo\.app"/);
  assert.match(app, /versionCode = \d+\n\s+versionName = "\d+\.\d+\.\d+"/);
  // Senza, la prima prova di ogni lancio è rossa in una cartella con lo spazio nel nome, e in questo contenitore non si vede.
  assert.match(app, /systemProperty\("robolectric\.sqliteMode", "LEGACY"\)/);
});

test('le librerie: ognuna con la sua impronta, e i binari per ogni sistema', () => {
  const v = leggi('android/gradle/verification-metadata.xml');
  assert.match(v, /<verify-metadata>true<\/verify-metadata>/);
  assert.doesNotMatch(v, /<trust /, 'nessuna libreria ammessa senza impronta');
  const { agp, robolectricAndroid } = leggiVersioni(leggi('android/gradle/libs.versions.toml'));
  // Se manca, android:prepara dice pronto e la prova senza rete si ferma.
  assert.ok(v.includes(`name="android-all-instrumented" version="${robolectricAndroid}"`), 'l\'archivio di Robolectric è fra le impronte');
  const sistemi = { [`name="aapt2" version="${agp}-`]: ['linux', 'windows', 'osx'], 'name="layoutlib-runtime"': ['linux', 'win', 'mac', 'mac-arm'] };
  for (const [libreria, nomi] of Object.entries(sistemi)) {
    const blocco = v.split('<component ').find((c) => c.includes(libreria)) || '';
    for (const s of nomi) assert.match(blocco, new RegExp(`\\d-${s}\\.jar">\\s*<sha256 value="[0-9a-f]{64}"`), `${libreria} ${s}`);
  }
});

test('Gradle: versione, indirizzo e impronta vengono dal file che legge anche Android Studio', () => {
  const vero = leggiGradle(leggi('android/gradle/wrapper/gradle-wrapper.properties'));
  assert.equal(vero.url, `https://services.gradle.org/distributions/gradle-${vero.versione}-bin.zip`);
  const sha = 'a'.repeat(64);
  const file = (url, impronta = sha) => `distributionSha256Sum=${impronta}\r\ndistributionUrl=${url}\r\n`;
  assert.deepEqual(leggiGradle(file('https\\://services.gradle.org/distributions/gradle-10.0-rc-1-all.zip')), { url: 'https://services.gradle.org/distributions/gradle-10.0-rc-1-all.zip', sha, versione: '10.0-rc-1' });
  // Senza impronta, o da un altro indirizzo, non si scarica niente.
  for (const storto of [file('https\\://services.gradle.org/distributions/gradle-9.9.4-bin.zip', ''), file('https\\://altrove.org/distributions/gradle-9.9.4-bin.zip'), file('http\\://services.gradle.org/distributions/gradle-9.9.4-bin.zip'), '']) {
    assert.throws(() => leggiGradle(storto), /distributionSha256Sum/, storto);
  }
});

test('nel repo non c\'è nessun programma compilato, nemmeno il lanciatore di Gradle', () => {
  // Un compilato sostituito eseguirebbe qualunque cosa, e il diff non lo mostrerebbe: Gradle e le librerie si scaricano con la loro impronta.
  const tracciati = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\0');
  assert.deepEqual(tracciati.filter((f) => /\.(jar|aar|apk|aab|dex|class|so)$/i.test(f)), []);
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

test('sul telefono le pagine delicate, i livelli, il blocco della pubblicità e i nomi di casa sono gli stessi del PC', () => {
  require('../../src/shared/pagineDelicate.js');
  require('../../src/shared/livelliPrivacy.js');
  const browser = (f) => leggi(`android/app/src/main/kotlin/red/filo/app/aree/browser/${f}.kt`);
  const parole = (testo) => testo.trim().split(/\s+/).sort();
  const dopo = (testo, nome, re) => { const m = testo.slice(testo.indexOf(nome)).match(re); assert.ok(m, nome); return m[1]; };
  const delicate = browser('Delicate');
  for (const [classe, siti] of Object.entries(globalThis.SN_PAGINE_DELICATE.PREDEFINITI)) {
    assert.deepEqual(parole(dopo(delicate, `${classe.toUpperCase()}(`, /"""([^"]*)"""/)), [...siti].sort(), classe);
  }
  for (const [nome, regola] of Object.entries(globalThis.SN_PAGINE_DELICATE.SANITA_DAL_NOME)) {
    assert.equal(dopo(delicate, `val ${nome} `, /"""([^"]*)"""/).replace(/\s+/g, ''), regola.source, nome);
  }
  for (const { id, nome } of globalThis.SN_LIVELLI_PRIVACY.LIVELLI) assert.ok(delicate.includes(`${id.toUpperCase()}("${nome}")`), nome);
  const blocco = browser('Blocco');
  const pc = leggi('src/main/services/adblock.js');
  const citate = (testo) => [...testo.replace(/\/\/ .*/g, '').matchAll(/["']([^"'\s]+)["']/g)].map((m) => m[1]).sort();
  assert.deepEqual(citate(dopo(blocco, 'val LISTE', /listOf\(([^)]*)\)/)), citate(dopo(pc, 'const DEFAULT_SOURCES', /\[([^\]]*)\]/)));
  for (const [qui, la] of [['MAI_BLOCCATI', 'BASE_WHITELIST'], ['OPZIONI_DI_RETE', 'NET_OPTS']]) {
    assert.deepEqual(parole(dopo(blocco, `val ${qui}`, /"""([^"]*)"""/)), citate(dopo(pc, `const ${la}`, /\[([^\]]*)\]/)), qui);
  }
  const casa = leggi('android/app/src/main/kotlin/red/filo/app/comune/DiCasa.kt');
  assert.deepEqual(citate(dopo(casa, 'val FINALI_DI_CASA', /setOf\(([^)]*)\)/)), citate(dopo(leggi('src/shared/urlNav.js'), 'const LOCAL_NET_TLDS', /\[([^\]]*)\]/)));
});

test('ciò che Gradle e Android Studio rifanno da sé resta fuori da git e si pulisce col disco, i sorgenti no', () => {
  const ignorato = (f) => { try { execFileSync('git', ['check-ignore', '-q', '--no-index', f], { cwd: ROOT }); return true; } catch (_) { return false; } };
  // Due elenchi della stessa cosa: uno corretto da solo lascia sul disco le cartelle dei lavori già fusi.
  const siRifa = (f) => RIGENERABILI.some((re) => re.test(f));
  const rifatti = ['build/x', '.gradle/x', '.kotlin/x', '.idea/x', 'local.properties', 'filo.iml'].flatMap((f) => [`android/${f}`, `android/app/${f}`, `android/una/altra/${f}`]);
  const lanciatore = ['android/gradle/wrapper/gradle-wrapper.jar', 'android/gradlew', 'android/gradlew.bat'];
  for (const f of [...rifatti, ...lanciatore, 'android/app/build/outputs/a.apk']) assert.deepEqual([ignorato(f), siRifa(f)], [true, true], f);
  assert.ok(ignorato('android/app/src/screenshotTestDebug/reference/red/Vista.png'), 'le immagini delle viste');
  for (const f of ['android/app/build.gradle.kts', 'android/app/src/screenshotTest/kotlin/red/filo/app/Aspetti.kt', 'android/app/schemi/red.filo.app.comune.archivio.Archivio/1.json', 'android/gradle/wrapper/gradle-wrapper.properties', 'android/gradle/verification-metadata.xml']) {
    assert.deepEqual([ignorato(f), siRifa(f)], [false, false], f);
    assert.ok(existsSync(join(ROOT, f)), f);
  }
  assert.equal(ignorato('build/entitlements.mac.plist'), false, 'la build/ di Electron è un\'altra cosa');
});
