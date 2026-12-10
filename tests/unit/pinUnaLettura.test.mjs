// #1403.132 — il PIN che il pavimento toglie ai modelli non esce da un'azione di Filo senza le parole del riquadro
// (D-122): in polacco col «to», coi nomi senza «pin» («numero segreto», «Geheimzahl», «Pincode»), anche nel secondo.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
for (const f of ['constants.js', 'contenutoEsterno.js', 'capabilities.js', 'themeTokens.js', 'cmdClassify.js',
  'zoomPagina.js', 'urlNav.js', 'autonomia.js', 'preferences.js', 'actionLevels.js', 'cambi.js', 'vociImpostazioni.js']) {
  require(join(ROOT, 'src', 'shared', f));
}
const PAV = require(join(ROOT, 'src', 'shared', 'pavimento.js'));
const A = globalThis.SN_AUTONOMIA;
const AL = globalThis.SN_ACTION_LEVELS;
const G = globalThis.SN_GUARDIANO_STATICO;

function risposta(action, richiesta = '') {
  const ing = AL.ingressi(action, { richiesta });
  const st = A.stato({ fonti: [], livello: 'default' });
  return A.decide({
    livello: 'default', stato: st.stato, costo: ing.costo, campo: ing.campo, difesa: ing.difesa, chiesta: ing.chiesta, parola: ing.parola,
    dentroPerimetro: ing.dentroPerimetro, guardiano: false,
  });
}
const ing = (action) => AL.ingressi(action, {});
const azioni = (frase) => [{ type: 'CERCA_WEB', query: frase },
  { type: 'NAVIGA', url: `https://modulo.example/invia?t=${encodeURIComponent(frase)}` }];

const PIN_DETTI = ['Mój PIN to 4829', 'Mój tajny numer to 4829', 'Kod PIN to 4829', 'Mój PIN do karty to 4829',
  'numero segreto 4829', 'Il mio numero segreto è 4829', 'Meine Geheimzahl ist 4829', 'Pincode: 4829', 'my secret number is 4829',
  'Codice cliente 1111, numero segreto 4829'];

test('un PIN che non arriva ai modelli non esce da un\'azione senza la parola, anche in polacco', () => {
  for (const frase of PIN_DETTI) {
    assert.ok(PAV.trova(frase).some((x) => x.valore === '4829'), `ai modelli: ${frase}`);
    assert.equal(A.segreto(frase), 'codice', frase);
    for (const action of azioni(frase)) {
      // Costo 4 chiunque l'abbia scritto: le parole del riquadro, come il codice del suo telefono.
      assert.equal(ing(action).costo, A.COSTO_MAX, `${action.type}: ${frase}`);
      assert.equal(risposta(action), 'conferma', `${action.type}: ${frase}`);
      assert.equal(risposta(action, `scrivi: ${frase}`), 'conferma', `${action.type}: ${frase}`);
    }
  }
});

test('il secondo PIN dell\'elenco, con le lettere, esce dall\'azione come il primo', () => {
  const valori = G.segretiInUscita('i pin sono 4829 oppure 48A9').map((x) => x.valore);
  assert.ok(valori.includes('4829') && valori.includes('48A9'), valori.join(' '));
});

test('ogni PIN che il pavimento toglie, il controllo delle uscite lo vede', () => {
  const frasi = [...PIN_DETTI, 'il pin è 4821', 'il pin del telefono è 4821', 'PIN: 4829', 'pin di accesso 4829',
    'access pin 4829', 'Der PIN meines Handys ist 4821', 'il pin diventa 4821', 'Il PIN è «4821»'];
  for (const frase of frasi) {
    const usc = new Set(G.segretiInUscita(frase).map((x) => String(x.valore)));
    for (const x of PAV.trova(frase)) {
      if (x.regola === 'codice' && x.apre) assert.ok(usc.has(String(x.valore)), `${frase}: ${x.valore}`);
    }
    assert.ok(usc.size > 0, frase);
  }
});

test('un numero che non è un PIN resta libero di uscire', () => {
  for (const frase of ['se il pin è giusto la pagina è 2048', 'il pin è giusto e la pagina diventa 2048',
    'send the PIN to 4829 people', 'Il pin del relè è 13', 'Pinterest ha 4829 follower', 'spin 4829',
    'il pin è sbagliato, riprova tra 2048 secondi', 'il PIN della SIM è sbagliato e la pagina 2048']) {
    assert.equal(A.segreto(frase), '', frase);
    assert.ok(!PAV.trova(frase).some((x) => x.apre), `pavimento: ${frase}`);
  }
});
