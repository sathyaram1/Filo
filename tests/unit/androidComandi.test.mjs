// android:test, :immagini, :costruisci e :prova-telefono: girano senza rete, escono rossi quando Gradle è rosso, e
// dicono cosa manca (#3121). I comandi sono quelli veri; Java, adb e il resto stanno in tests/helpers/androidFinto.mjs.

import '../helpers/senzaSessione.mjs';
import { test as diNode } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { togliCartella } from '../helpers/percorsi.mjs';
import { androidFinto } from '../helpers/androidFinto.mjs';

// Si chiama test: chi conta le prove del lavoro le cerca con questo nome.
const test = (nome, fai) => diNode(nome, { skip: process.platform === 'win32' && 'i programmi finti sono script di sh' }, fai);
const con = (scena, fai) => { const f = androidFinto(scena); try { fai(f); } finally { togliCartella(f.casa); } };
const TELEFONO = 'emulator-5554\tdevice';
const COMANDI = { test: 'testDebugUnitTest', immagini: 'updateDebugScreenshotTest', costruisci: 'assembleDebug', 'prova-telefono': 'connectedDebugAndroidTest' };

test('i comandi lanciano Gradle senza rete, sul deposito, e il loro rosso è un\'uscita rossa', () => {
  con({ telefoni: TELEFONO }, (f) => {
    assert.equal(f.prepara().codice, 0);
    for (const [comando, compito] of Object.entries(COMANDI)) {
      f.cambia({ sempre: '' });
      const prima = f.diGradle().length;
      const verde = f.lancia(comando, '--info');
      assert.equal(verde.codice, 0, verde.uscita);
      const [lancio, ...altri] = f.diGradle().slice(prima);
      assert.deepEqual(altri, [], comando);
      assert.ok(lancio.includes(`-PfiloDeposito=${f.deposito}`), lancio);
      for (const a of ['--offline', compito, '--info']) assert.ok(lancio.split(' ').includes(a), `${comando}: ${a} in ${lancio}`);

      f.cambia({ sempre: 'AttivitaPrincipaleTest > mostraIlNome FAILED\n' });
      const rosso = f.lancia(comando);
      assert.equal(rosso.codice, 1, comando);
      assert.match(rosso.uscita, /mostraIlNome FAILED[\s\S]*Gradle si è fermato: il perché è qui sopra/, comando);
      assert.doesNotMatch(rosso.uscita, /✓/, comando);
    }
  });
});

test('android:test esegue le prove ogni volta e compila anche quella sul telefono, che in routine non ha altro controllo', () => {
  con({}, (f) => {
    assert.equal(f.prepara().codice, 0);
    // A cache pronta prepara esce prima di Gradle: la prova sul telefono la compila solo questo.
    assert.match(f.prepara().uscita, /è già pronto/);
    f.lancia('test');
    const lancio = f.diGradle().at(-1).split(' ');
    for (const a of ['assembleDebugAndroidTest', 'testDebugUnitTest', 'updateDebugScreenshotTest', '--continue']) assert.ok(lancio.includes(a), `${a} in ${lancio}`);
    for (const a of ['testDebugUnitTest', 'updateDebugScreenshotTest']) assert.equal(lancio[lancio.indexOf(a) + 1], '--rerun', `${a}: --rerun vale per il compito che lo precede`);
    f.lancia('test', '--tests', 'red.filo.app.comune.AreeTest');
    assert.match(f.diGradle().at(-1), /testDebugUnitTest --rerun --tests red\.filo\.app\.comune\.AreeTest$/, '--tests sceglie fra le prove, non fra le immagini');
  });
});

test('le immagini si rifanno da capo a ogni lancio, il comando dice dove stanno, e senza nessuna è rosso', () => {
  con({}, (f) => {
    assert.equal(f.prepara().codice, 0);
    const dir = join(dirname(dirname(f.impronte)), 'app', 'build', 'immagini');
    for (const comando of ['immagini', 'test']) {
      f.cambia({ immagini: ['una/Vecchia_chiaro.png', 'una/Righe_scuro.png'] });
      assert.match(f.lancia(comando).uscita, /✓ 2 immagini da guardare in .*immagini/);
      f.cambia({ immagini: ['una/Righe_scuro.png'] });
      assert.match(f.lancia(comando).uscita, /✓ 1 immagine da guardare/);
      assert.deepEqual(readdirSync(join(dir, 'una')), ['Righe_scuro.png'], 'quella di una vista tolta non resta');
      f.cambia({ immagini: [] });
      const senza = f.lancia(comando);
      assert.equal(senza.codice, 1);
      assert.match(senza.uscita, /Nessuna immagine in .*@PreviewTest/);
    }
  });
});

test('Gradle parte con una lingua che sa scrivere gli accenti dei nomi delle prove, anche dove non ce n\'è una', () => {
  con({}, (f) => {
    assert.equal(f.prepara().codice, 0);
    // Solo Linux prende i nomi dei file dalla lingua: altrove resta quella che c'è.
    assert.match(f.lancia('costruisci').uscita, process.platform === 'linux' ? /LC_ALL=C\.UTF-8/ : /LC_ALL=/);
  });
});

test('senza SDK o senza librerie dicono di lanciare prima android:prepara, ed escono rossi', () => {
  con({ telefoni: TELEFONO }, (f) => {
    for (const comando of Object.keys(COMANDI)) {
      const r = f.lancia(comando);
      assert.equal(r.codice, 1, comando);
      assert.match(r.uscita, /mancano platform-tools, [\s\S]*Prima lancia: npm run android:prepara/, comando);
    }
    assert.deepEqual(f.diGradle(), []);
    assert.equal(f.prepara().codice, 0);
    const inRete = () => f.lanci().filter((l) => l.startsWith('curl https')).length;
    const prima = inRete();
    assert.ok(togliCartella(join(f.deposito, 'org')));
    for (const comando of Object.keys(COMANDI)) {
      const r = f.lancia(comando);
      assert.equal(r.codice, 1, comando);
      assert.match(r.uscita, /librerie per questo progetto non sono pronte\. Prima lancia: npm run android:prepara/, comando);
    }
    assert.equal(inRete(), prima, 'nessuno va in rete da sé');
  });
});

test('la prova sul telefono, senza un telefono pronto, si ferma prima di Gradle con una frase chiara', () => {
  con({}, (f) => {
    assert.equal(f.prepara().codice, 0);
    const prima = f.diGradle().length;
    for (const [telefoni, frase] of [['', /✗ Nessun telefono collegato: collega un telefono col debug USB acceso, o accendi un emulatore/], ['R5CT\tunauthorized', /✗ Il telefono è collegato ma non risponde: R5CT \(unauthorized\)/]]) {
      f.cambia({ telefoni });
      const r = f.lancia('prova-telefono');
      assert.equal(r.codice, 1);
      assert.match(r.uscita, frase);
    }
    assert.equal(f.diGradle().length, prima);
    rmSync(join(f.sdk, 'platform-tools', 'adb'));
    const senzaAdb = f.lancia('prova-telefono');
    assert.equal(senzaAdb.codice, 1);
    assert.match(senzaAdb.uscita, /Manca adb[\s\S]*npm run android:prepara/);
  });
});

// #4444: con la rete accesa l'app vera, che resta la casa dopo le prove, prende un posto vero.
test('sul telefono finto l\'app vera si apre a rete spenta, che torna solo dopo averla tolta; un telefono vero la tiene', () => {
  con({ telefoni: TELEFONO }, (f) => {
    assert.equal(f.prepara().codice, 0);
    const dopo = (telefoni) => {
      f.cambia({ telefoni });
      const prima = f.lanci().length;
      f.lancia('prova-telefono');
      return f.lanci().slice(prima);
    };
    const righe = dopo(TELEFONO);
    const dove = (cosa) => righe.findIndex((r) => r.includes(cosa));
    const ordine = ['connectedDebugAndroidTest', 'airplane-mode enable', 'add-role-holder', 'airplane-mode disable'].map(dove);
    assert.ok(ordine.every((n, i) => n > (ordine[i - 1] ?? -1)), `${ordine}\n${righe.join('\n')}`);
    assert.match(righe[dove('airplane-mode disable') - 1], /uninstall red\.filo\.app$/);
    assert.deepEqual(dopo('ZY22G\tdevice').filter((r) => /svc|airplane|uninstall/.test(r)), []);
  });
});

test('un comando o un\'opzione che non c\'è non fa niente, e dice quali ci sono', () => {
  con({}, (f) => {
    for (const args of [['prova'], ['prepara', '--aggiorna']]) {
      const r = f.lancia(...args);
      assert.equal(r.codice, 1);
      assert.match(r.uscita, /Uso: npm run android:prepara/);
    }
    assert.deepEqual(f.lanci(), []);
  });
});
