// Cosa fa android:prepara quando la rete rifiuta, quando riprovare non serve, al tetto dei tentativi e del tempo, alla
// seconda corsa e quando riscrive le impronte (#3121). Il comando è quello vero; il resto è in tests/helpers/androidFinto.mjs.

import '../helpers/senzaSessione.mjs';
import { test as diNode } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { togliCartella } from '../helpers/percorsi.mjs';
import { PLUGIN, androidFinto, sdkPacchetto, sdkSenzaElenco } from '../helpers/androidFinto.mjs';

// Si chiama test: chi conta le prove del lavoro le cerca con questo nome.
const test = (nome, fai) => diNode(nome, { skip: process.platform === 'win32' && 'i programmi finti sono script di sh' }, fai);
const con = (scena, fai) => { const f = androidFinto(scena); try { fai(f); } finally { togliCartella(f.casa); } };
const pronto = ({ codice, uscita }) => { assert.match(uscita, /✓ Android è pronto/); assert.equal(codice, 0, uscita); };
const VIETATO = 'Unable to tunnel through proxy. Proxy returns "HTTP/1.1 403 Forbidden"';

test('un file previsto che il deposito rifiuta, anche dicendo di non averlo, si richiede finché arriva', () => {
  const rete = {
    'asm-tree-9.9.pom': ['404 finto'],
    'asm-tree-9.9.jar': ['429', '404 finto'],
    'org.jetbrains.kotlin.android.gradle.plugin-2.4.21.pom': ['404 finto', 'cade'],
    // Senza questo Gradle ripiegherebbe sul .pom e su un altro jar.
    'ui-android-1.0.module': ['404 finto'],
    'guava-33-android.jar': ['404 finto'],
    // Un 404 vero su un file che sta fra le impronte: non è quel file a mancare, è il deposito a sbagliarsi.
    'guava-33-jre.pom': ['404'],
  };
  con({ rete }, (f) => {
    const r = f.prepara();
    pronto(r);
    assert.match(r.uscita, /Librerie, giro 1: \d+ rifiutate dalla rete su \d+ [^\n]*riprovo fra/);
    for (const l of f.lib.filter((x) => !/windows|osx|linux/.test(x.nome))) assert.equal(readFileSync(join(f.deposito, l.via), 'utf8'), l.contenuto, l.via);
    assert.deepEqual(readdirSync(f.deposito).filter((n) => n.startsWith('.')), [], 'niente resta a metà');
    assert.equal(f.chiesti().filter((n) => n === 'ui-android-1.0.aar').length, 1, 'ciò che è arrivato non si richiede');
    // Gradle parte una volta, a deposito pieno e senza rete: quello che direbbe della rete non decide più niente.
    assert.equal(f.diGradle().filter((l) => l.includes('scaldaCache')).length, 1);
  });
});

const SEMPRE = new Array(50).fill('429');

test('ciò che Maven Central rifiuta sempre arriva dalla sua copia, nello stesso giro', () => {
  const rete = { 'asm-tree-9.9.jar': SEMPRE, 'asm-tree-9.9.pom': new Array(50).fill('404 finto'), 'guava-33-jre.module': new Array(50).fill('cade'), 'guava-33-android.jar': SEMPRE };
  con({ rete, copia: Object.fromEntries(Object.keys(rete).map((n) => [n, 'ok'])), tetto: 2 }, (f) => {
    const r = f.prepara();
    pronto(r);
    assert.doesNotMatch(r.uscita, /riprovo fra/);
    for (const l of f.lib.filter((x) => rete[x.nome])) assert.equal(readFileSync(join(f.deposito, l.via), 'utf8'), l.contenuto, l.via);
    assert.deepEqual(f.chiestiAllaCopia().sort(), Object.keys(rete).sort(), 'la copia si chiede solo per i rifiutati');
  });
});

test('la copia non fa entrare un file diverso, e se è chiusa o non ce l\'ha si insiste come prima', () => {
  con({ rete: { 'asm-tree-9.9.jar': SEMPRE }, copia: { 'asm-tree-9.9.jar': 'altro file' } }, (f) => {
    const r = f.prepara();
    assert.equal(r.codice, 1);
    assert.match(r.uscita, /impronta diversa: org\.ow2\.asm:asm-tree:9\.9 \(asm-tree-9\.9\.jar\)/);
    assert.equal(existsSync(join(f.deposito, 'org/ow2/asm/asm-tree/9.9/asm-tree-9.9.jar')), false);
  });
  for (const no of ['vietato', '404', '429', 'cade']) {
    con({ rete: { 'asm-tree-9.9.jar': ['429', '429'] }, copia: { 'asm-tree-9.9.jar': no } }, (f) => {
      const r = f.prepara();
      pronto(r);
      assert.match(r.uscita, /Librerie, giro 2: 1 rifiutate dalla rete/, no);
      assert.equal(f.chiestiAllaCopia().length, 2, no);
    });
  }
});

test('la rete che rifiuta gli strumenti dell\'SDK o Gradle fa rilanciare, anche quando lo strumento non lo scrive', () => {
  // L'elenco dei pacchetti dell'SDK che non arriva, un archivio troncato, e un sdkmanager che non dice niente.
  for (const caduta of [sdkSenzaElenco(), sdkSenzaElenco('java.net.ConnectException: Connection refused'),
    sdkSenzaElenco('java.io.IOException: Unable to tunnel through proxy. Proxy returns "HTTP/1.1 429 Too Many Requests"'),
    sdkPacchetto('Archive is not a ZIP archive'), 'Loading package information...\n']) {
    con({ sdk: [caduta] }, (f) => { const r = f.prepara(); pronto(r); assert.match(r.uscita, /sdkmanager, lancio 2: riuscito/, caduta); });
  }
  con({ zipGradle: ['curl: (22) The requested URL returned error: 503\n', 'curl: (56) Recv failure: Connection reset by peer\n'] }, (f) => {
    const r = f.prepara();
    pronto(r);
    assert.match(r.uscita, /Gradle, lancio 3: riuscito/);
  });
});

test('Gradle si installa solo con la sua impronta, una volta sola, e se sparisce o resta a metà si rifà', () => {
  const lanciatore = (f) => join(f.gradle, 'lib', `gradle-gradle-cli-main-${f.gradle.split('gradle-').pop()}.jar`);
  const scaricato = (f) => f.lanci().filter((l) => l.startsWith('curl https://services.gradle.org/distributions/gradle-')).length;
  con({ gradleSbagliato: true }, (f) => {
    const r = f.prepara();
    assert.equal(r.codice, 1, r.uscita);
    assert.match(r.uscita, /gradle-[\d.]+-bin\.zip non è quello previsto \(sha256 [0-9a-f]{64}, atteso [0-9a-f]{64}\): non lo installo/);
    assert.equal(existsSync(f.gradle), false);
    assert.deepEqual(f.lanci().filter((l) => /^(?:jar|gradle)/.test(l)), [], 'né aperto né lanciato');
    assert.deepEqual(readdirSync(join(f.gradle, '..')).filter((n) => n.startsWith('.filo-')), []);
  });
  con({ zipGradle: ['curl: (56) CONNECT tunnel failed, response 403\n'] }, (f) => assert.match(f.prepara().uscita, /Gradle: un indirizzo è vietato da qui/));
  con({}, (f) => {
    pronto(f.prepara());
    assert.equal(scaricato(f), 1);
    rmSync(lanciatore(f));
    const senza = f.lancia('test');
    assert.equal(senza.codice, 1);
    assert.match(senza.uscita, /Qui manca Gradle [\d.]+\. Prima lancia: npm run android:prepara/);
    pronto(f.prepara());
    assert.ok(existsSync(lanciatore(f)));
    assert.equal(scaricato(f), 2);
  });
});

test('gli strumenti dell\'SDK: una caduta di rete si ripete, e si installano solo con la loro impronta', () => {
  const installati = (f) => existsSync(join(f.sdk, 'cmdline-tools', '20.0'));
  const resti = (f) => readdirSync(f.sdk, { recursive: true }).filter((n) => n.includes('.filo-'));
  con({ strumenti: ['curl: (56) Recv failure: Connection reset by peer\n', 'curl: (22) The requested URL returned error: 503\n'] }, (f) => {
    const r = f.prepara();
    pronto(r);
    assert.match(r.uscita, /Strumenti dell'SDK, lancio 3: riuscito/);
    assert.ok(existsSync(join(f.sdk, 'cmdline-tools', '20.0', 'lib', 'sdkmanager-classpath.jar')));
    assert.deepEqual(resti(f), []);
  });
  con({ strumenti: [], zipSbagliato: true }, (f) => {
    const r = f.prepara();
    assert.equal(r.codice, 1, r.uscita);
    assert.match(r.uscita, /non è quello previsto \(sha256 [0-9a-f]{64}, atteso [0-9a-f]{64}\): non lo installo/);
    assert.equal(installati(f), false);
    assert.deepEqual(resti(f), []);
    assert.deepEqual(f.lanci().filter((l) => /^(?:jar|sdkmanager)/.test(l)), [], 'né aperto né lanciato');
  });
  for (const [caduta, perche] of [['curl: (22) The requested URL returned error: 404\n', /si è fermato al lancio 1, e non per la rete/], ['curl: (56) CONNECT tunnel failed, response 403\n', /un indirizzo è vietato da qui/]]) {
    con({ strumenti: [caduta] }, (f) => {
      const r = f.prepara();
      assert.equal(r.codice, 1, r.uscita);
      assert.match(r.uscita, perche);
      assert.equal(installati(f), false);
    });
  }
});

test('dove riprovare non serve si ferma al primo lancio, e dice perché', () => {
  for (const [scena, perche] of [
    [{ rete: { 'asm-tree-9.9.jar': ['vietato'] } }, /repo\.maven\.apache\.org: un indirizzo è vietato da qui/],
    [{ rete: { 'ui-android-1.0.pom': ['vietato'] } }, /dl\.google\.com: un indirizzo è vietato da qui/],
    [{ rete: { 'asm-tree-9.9.jar': ['altro file'] } }, /impronta diversa: org\.ow2\.asm:asm-tree:9\.9 \(asm-tree-9\.9\.jar\)[\s\S]*non è fra quelle previste, o non è più lei/],
    [{ sdk: [sdkSenzaElenco(`java.io.IOException: ${VIETATO}`)] }, /un indirizzo è vietato da qui/],
    [{ sdk: [sdkPacchetto(VIETATO)] }, /un indirizzo è vietato da qui/],
    [{ sdk: [sdkPacchetto('No space left on device')] }, /sdkmanager: si è fermato al lancio 1, e non per la rete/],
    [{ curl: '7.81.0' }, /Serve curl 7\.84 o più nuovo, e qui c'è il 7\.81/],
  ]) {
    con(scena, (f) => {
      const r = f.prepara();
      assert.match(r.uscita, perche);
      assert.doesNotMatch(r.uscita, /riprovo fra/);
      assert.equal(r.codice, 1);
      const jar = join(f.deposito, 'org/ow2/asm/asm-tree/9.9/asm-tree-9.9.jar');
      if (scena.rete?.['asm-tree-9.9.jar']) assert.equal(existsSync(jar), false, 'nel deposito non entra');
    });
  }
});

test('pronto lo dice solo dopo la prova senza rete, e se quella cade la seconda corsa la rifà', () => {
  // Una libreria aggiunta senza riscrivere le impronte, un plugin nella stessa situazione, un errore del progetto.
  const nuova = 'org/esempio/libreria/9.9/libreria-9.9.pom';
  for (const [scena, perche] of [
    [{ chiede: [[nuova]] }, /Gradle chiede org\.esempio:libreria:9\.9 \(libreria-9\.9\.pom\)\.[\s\S]*non è fra quelle previste/],
    [{ sempre: PLUGIN }, /Gradle chiede org\.jetbrains\.kotlin\.android:[\s\S]*non è fra quelle previste/],
    [{ sempre: 'e: errore del progetto' }, /errore del progetto\s+Gradle: si è fermato al lancio 1, e non per la rete/],
  ]) {
    con(scena, (f) => {
      for (const n of [1, 2]) {
        const r = f.prepara();
        assert.match(r.uscita, perche);
        assert.equal(r.codice, 1);
        assert.equal(f.diGradle().filter((l) => l.includes('--offline') && l.includes('scaldaCache')).length, n);
      }
    });
  }
});

test('al tetto dei tentativi fallisce dicendo quanti ne ha fatti e cosa manca, e ciò che è arrivato resta', () => {
  con({ rete: { 'asm-tree-9.9.jar': ['404 finto', '404 finto', '429', 'ok'] }, tetto: 3 }, (f) => {
    const r = f.prepara();
    assert.equal(r.codice, 1);
    assert.match(r.uscita, /Librerie: 3 tentativi, e la rete rifiuta ancora\. Mancano 1: org\.ow2\.asm:asm-tree:9\.9 \(asm-tree-9\.9\.jar\)\./);
    const prima = f.chiesti().length;
    pronto(f.prepara());
    assert.deepEqual(f.chiesti().slice(prima), ['asm-tree-9.9.jar'], 'il rilancio chiede solo quello');
  });
});

test('col limite di tempo dei controlli di chiusura si ferma lì, e lo dice', () => {
  con({ rete: { 'asm-tree-9.9.jar': new Array(5000).fill('404 finto') }, tetto: 5000, minuti: 0.05 }, (f) => {
    const r = f.prepara();
    assert.equal(r.codice, 1);
    assert.match(r.uscita, /la rete rifiuta ancora \(fermo dopo 0\.05 minuti\)\. Mancano/);
    assert.match(r.uscita, /rilancia npm run android:prepara/);
  });
});

test('la seconda corsa esce subito, ma solo se i file scaricati ci sono ancora tutti', () => {
  con({}, (f) => {
    pronto(f.prepara());
    const prima = f.lanci().length;
    assert.match(f.prepara().uscita, /✓ Android è già pronto/);
    assert.equal(f.lanci().length, prima, 'niente parte');
    // Il file che il .module chiama in un altro modo: cercato col nome delle impronte mancherebbe sempre, o mai.
    rmSync(join(f.deposito, 'androidx/compose/ui/ui-android/1.0/ui-android-1.0.aar'));
    pronto(f.prepara());
    assert.deepEqual(f.lanci().slice(prima).filter((l) => l.startsWith('curl')).length, 1);
    assert.equal(f.chiesti().at(-1), 'ui-android-1.0.aar');
  });
});

test('la riscrittura delle impronte rimette le vecchie se si ferma', () => {
  const ferma = (scena, perche) => con(scena, (f) => {
    const vecchie = readFileSync(f.impronte, 'utf8');
    const r = f.prepara('--aggiorna-verifica');
    assert.match(r.uscita, perche);
    assert.equal(r.codice, 1);
    assert.equal(readFileSync(f.impronte, 'utf8'), vecchie);
    assert.equal(existsSync(join(f.deposito, '..', 'impronte')), false);
  });
  ferma({ sempre: 'e: errore del progetto' }, /si è fermato al lancio 1, e non per la rete/);
  ferma({ impronte: undefined, impronteRosse: true }, /Le impronte non si sono scritte/);
  // Una versione che non esiste: tutti e due i depositi dicono di non averla, e non è un rifiuto.
  ferma({ chiede: [['org/esempio/libreria/9.9/libreria-9.9.pom']] }, /Nessuno dei due depositi ha org\.esempio:libreria:9\.9 [^\n]*al lancio 1/);
  ferma({ chiede: [['org/esempio/libreria/9.9/libreria-9.9.aar|org/esempio/libreria/9.9/libreria-9.9.jar']] }, /Nessuno dei due depositi ha org\.esempio:libreria:9\.9 [^\n]*al lancio 1/);
});

test('la riscrittura prende dalla rete solo ciò che Gradle chiede, insiste sui rifiuti e non si perde i .module', () => {
  con({ rete: { 'asm-tree-9.9.jar': ['404 finto'], 'ui-android-1.0.module': ['404 finto', '429'] } }, (f) => {
    const vecchie = readFileSync(f.impronte, 'utf8');
    // Una preparazione prima, con la rete buona: nel deposito di tutti restano due file da richiedere, e Gradle ricorda.
    const rete = f.scena().rete;
    f.cambia({ rete: {} });
    pronto(f.prepara());
    for (const n of ['org/ow2/asm/asm-tree/9.9/asm-tree-9.9.jar', 'androidx/compose/ui/ui-android/1.0/ui-android-1.0.module']) rmSync(join(f.deposito, n));
    f.cambia({ rete });
    const chiestiPrima = f.chiesti().length;
    const via = (re) => f.lib.filter((l) => re.test(l.via)).map((l) => l.via);
    // guava non serve più. Il .module Gradle non lo chiede: trova il .pom e ripiega in silenzio.
    // Il .pom di asm è di una versione che perde: Gradle riesce anche senza, ma dove c'è lo vuole fra le impronte.
    f.cambia({
      tollera: [...via(/asm-tree.*pom$/), ...via(/plugin-2\.4\.21\.pom$/).map((v) => v.replace(/pom$/, 'jar'))],
      // Finché gli manca altro prova anche una versione che poi non usa: scaricata sì, ammessa no.
      provvisori: via(/guava.*pom$/),
      // Di un .aar cerca anche il .jar, che non esiste: non è una versione sbagliata.
      chiede: [via(/\.pom$/).filter((v) => !/guava|asm/.test(v)), [...via(/asm-tree.*jar$/), ...via(/\.aar$/).map((v) => `${v}|${v.replace(/aar$/, 'jar')}`)]],
      impronte: vecchie.replace(/ *<component group="com\.google\.guava"[\s\S]*?<\/component>\n/, '').replace(/ *<artifact name="(?:asm-tree-9\.9\.pom|ui-android-1\.0\.(?:pom|module))">[\s\S]*?<\/artifact>\n/g, ''),
    });
    const r = f.prepara('--aggiorna-verifica');
    pronto(r);
    const nuove = readFileSync(f.impronte, 'utf8');
    assert.match(r.uscita, /Librerie, giro 1: 1 rifiutate dalla rete/);
    assert.deepEqual(f.chiestiAllaCopia(), [], 'senza un\'impronta da confrontare la copia non si chiede');
    assert.deepEqual([...new Set(f.chiesti().slice(chiestiPrima))].sort(), ['asm-tree-9.9.jar', 'org.jetbrains.kotlin.android.gradle.plugin-2.4.21.jar', 'ui-android-1.0.jar', 'ui-android-1.0.module'], 'il resto viene dal deposito');
    assert.match(nuove, /asm-tree-9\.9\.pom">\s*<sha256 value="[0-9a-f]{64}" origin="Letto dal deposito"/);
    assert.doesNotMatch(nuove, /guava/, 'una libreria tolta non resta ammessa');
    assert.match(nuove, /ui-android-1\.0\.pom">\s*<sha256 value="[0-9a-f]{64}" origin="Letto dal deposito"/);
    assert.match(nuove, /ui-android-1\.0\.module">\s*<sha256 value="[0-9a-f]{64}" origin="Letto dal deposito"/);
    assert.ok(existsSync(join(f.deposito, 'androidx/compose/ui/ui-android/1.0/ui-android-1.0.module')), 'e passa nel deposito di tutti');
  });
});
