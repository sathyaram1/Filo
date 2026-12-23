// Cosa fa android:prepara quando la rete rifiuta, quando riprovare non serve, al tetto dei tentativi, alla seconda corsa e
// quando riscrive le impronte (#3121). Il comando è quello vero; il Java finto sta in tests/helpers/androidFinto.mjs.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileSotto } from '../../scripts/lib/android.mjs';
import { togliCartella } from '../helpers/percorsi.mjs';
import { PLUGIN, PLUGIN_429, PLUGIN_INESISTENTE, USCITA_429, androidFinto, sdkPacchetto, sdkSenzaElenco } from '../helpers/androidFinto.mjs';

const prova = (nome, fai) => test(nome, { skip: process.platform === 'win32' && 'il Java finto è uno script di sh' }, fai);
const con = (scena, fai) => { const f = androidFinto(scena); try { fai(f); } finally { togliCartella(f.casa); } };
const diGradle = (lanci) => lanci.filter((l) => !l.includes('SdkManagerCli'));
const pronto = ({ codice, uscita }) => { assert.match(uscita, /✓ Android è pronto/); assert.equal(codice, 0, uscita); };

prova('la rete che rifiuta fa rilanciare, anche quando lo strumento non lo scrive', () => {
  // Il descrittore di un plugin: la causa si legge solo rilanciando con --info, e se quello riesce è già fatta.
  con({ gradle: [PLUGIN, PLUGIN_429] }, (f) => {
    const r = f.prepara();
    pronto(r);
    assert.match(r.uscita, /Gradle, lancio 1: la rete ha rifiutato/);
    assert.deepEqual(diGradle(f.lanci()).slice(0, 3).map((l) => l.includes('--info')), [false, true, false]);
  });
  con({ gradle: [PLUGIN] }, (f) => pronto(f.prepara()));
  con({ gradle: [USCITA_429] }, (f) => pronto(f.prepara()));
  // L'elenco dei pacchetti dell'SDK che non arriva, un archivio troncato, e un sdkmanager che non dice niente.
  for (const caduta of [sdkSenzaElenco(), sdkSenzaElenco('java.net.ConnectException: Connection refused'),
    sdkSenzaElenco('java.io.IOException: Unable to tunnel through proxy. Proxy returns "HTTP/1.1 429 Too Many Requests"'),
    sdkPacchetto('Archive is not a ZIP archive'), 'Loading package information...\n']) {
    con({ sdk: [caduta] }, (f) => { const r = f.prepara(); pronto(r); assert.match(r.uscita, /sdkmanager, lancio 2: riuscito/, caduta); });
  }
});

prova('dove riprovare non serve si ferma al primo lancio, e dice perché', () => {
  const vietato = 'Unable to tunnel through proxy. Proxy returns "HTTP/1.1 403 Forbidden"';
  for (const [scena, perche] of [
    [{ sempre: PLUGIN_INESISTENTE }, /Gradle: si è fermato al lancio 1, e non per la rete/],
    [{ sdk: [sdkSenzaElenco(`java.io.IOException: ${vietato}`)] }, /Un indirizzo è vietato da qui/],
    [{ sdk: [sdkPacchetto(vietato)] }, /Un indirizzo è vietato da qui/],
    [{ sdk: [sdkPacchetto('No space left on device')] }, /sdkmanager: si è fermato al lancio 1, e non per la rete/],
  ]) {
    con(scena, (f) => {
      const r = f.prepara();
      assert.match(r.uscita, perche);
      assert.doesNotMatch(r.uscita, /riprovo fra/);
      assert.equal(r.codice, 1);
    });
  }
});

prova('al tetto dei tentativi fallisce dicendo quanti ne ha fatti e cosa manca', () => {
  con({ sempre: USCITA_429, tetto: 3 }, (f) => {
    const r = f.prepara();
    assert.equal(r.codice, 1);
    assert.match(r.uscita, /Gradle: 3 tentativi, e la rete rifiuta ancora\. Mancano: org\.jetbrains:annotations:23\.0\.0\./);
    assert.equal(diGradle(f.lanci()).length, 3);
  });
});

prova('la seconda corsa esce subito, ma solo se i file scaricati ci sono ancora tutti', () => {
  con({}, (f) => {
    pronto(f.prepara());
    const prima = f.lanci().length;
    assert.match(f.prepara().uscita, /✓ Android è già pronto/);
    assert.equal(f.lanci().length, prima, 'niente parte');
    rmSync(join(f.moduli, fileSotto(f.moduli)[0]));
    pronto(f.prepara());
    assert.ok(f.lanci().length > prima, 'un file sparito fa riscaldare la cache');
  });
});

prova('la riscrittura delle impronte rimette le vecchie se si ferma', () => {
  // Ferma prima di scriverle, e ferma dopo averle scritte a metà.
  con({ sempre: 'e: errore del progetto' }, (f) => {
    const vecchie = readFileSync(f.impronte, 'utf8');
    assert.equal(f.prepara('--aggiorna-verifica').codice, 1);
    assert.equal(readFileSync(f.impronte, 'utf8'), vecchie);
  });
  con({}, (f) => {
    const vecchie = readFileSync(f.impronte, 'utf8');
    f.scriviImpronte('a metà', false);
    const r = f.prepara('--aggiorna-verifica');
    assert.match(r.uscita, /Le impronte non si sono scritte/);
    assert.equal(r.codice, 1);
    assert.equal(readFileSync(f.impronte, 'utf8'), vecchie);
  });
  con({}, (f) => {
    f.scriviImpronte('<components>\n</components>\n', true);
    pronto(f.prepara('--aggiorna-verifica'));
    assert.equal(readFileSync(f.impronte, 'utf8'), '<components>\n   </components>\n', 'e se riesce tiene le nuove');
  });
});
