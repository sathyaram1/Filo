// Unit test per src/shared/scaricamentiAvanzamento.js — velocità e tempo che resta di uno scaricamento (#1287).
// Logica pura: il main la usa per misurare, pannello, pagina Download e carte della home per scrivere.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'scaricamentiAvanzamento.js'));
const A = globalThis.SN_SCARICAMENTI_AVANZAMENTO;
const MB = 1024 * 1024;

function campioni(punti) {
  let c = [];
  for (const [t, b] of punti) c = A.campiona(c, t, b);
  return c;
}

test('la velocità è quella degli ultimi secondi, e il tempo che resta ne segue', () => {
  const c = campioni([[0, 0], [1000, 1 * MB], [2000, 2 * MB]]);
  const v = A.velocita(c, 2000);
  assert.equal(Math.round(v), MB);
  assert.equal(A.restano(2 * MB, 10 * MB, v), 8);
  assert.equal(A.velocitaEResto({ state: 'progressing', velocita: v, restano: 8 }), '1,0 MB/s · ancora 8 s');
  // Le cifre all'italiana come il resto di Filo (#1261): la virgola nei decimali, il punto nelle migliaia.
  assert.equal(A.peso(12.3 * MB), '12,3 MB');
  assert.equal(A.peso(1.25 * 1024 * MB), '1,25 GB');
  assert.equal(A.peso(1500 * 1024), '1,5 MB');
  assert.equal(A.peso(1023 * MB), '1.023,0 MB');
});

test('una rete che rallenta si legge subito: i campioni vecchi escono dalla finestra', () => {
  const c = campioni([[0, 0], [1000, 10 * MB], [2000, 20 * MB], [8000, 21 * MB], [9000, 22 * MB], [10000, 23 * MB]]);
  const v = A.velocita(c, 10000);
  assert.ok(v < 2 * MB, `ancora alla velocità di prima: ${v}`);
});

test('fermo da un po’ senza pacchetti, la velocità scende invece di restare quella dell’ultimo', () => {
  const c = campioni([[0, 0], [1000, 4 * MB]]);
  assert.ok(A.velocita(c, 20000) < A.velocita(c, 1000) / 5);
});

test('senza abbastanza misure, senza totale o con byte che tornano indietro non si inventa niente', () => {
  assert.equal(A.velocita(campioni([[0, 0]]), 5000), 0);
  assert.equal(A.velocita(campioni([[0, 0], [200, 5 * MB]]), 200), 0);
  assert.equal(A.restano(MB, 0, MB), null);
  assert.equal(A.restano(MB, 10 * MB, 0), null);
  // Un tentativo ripartito da capo non dà una velocità negativa.
  const c = campioni([[0, 0], [1000, 5 * MB], [2000, 100], [3000, MB + 100]]);
  assert.ok(A.velocita(c, 3000) >= 0);
  assert.equal(A.velocitaEResto({ state: 'progressing', velocita: 0, restano: null }), '');
  assert.equal(A.velocitaEResto({ state: 'paused', velocita: MB, restano: 3 }), '');
  assert.equal(A.velocitaEResto({ state: 'progressing', velocita: 300 * 1024, restano: null }), '300 KB/s');
});

test('il tempo che resta si legge senza conti: secondi, minuti, ore', () => {
  assert.equal(A.testoResto(0), 'ancora 1 s');
  assert.equal(A.testoResto(42), 'ancora 42 s');
  assert.equal(A.testoResto(61), 'ancora 2 min');
  assert.equal(A.testoResto(3600), 'ancora 1 h');
  assert.equal(A.testoResto(3600 + 25 * 60), 'ancora 1 h 25 min');
  assert.equal(A.testoResto(5 * 86400), 'ancora 5 giorni');
  assert.equal(A.testoResto(null), '');
});

test('#1684.1 — a meno di 30 s da un numero tondo di ore si legge l’ora tonda, mai «60 min»', () => {
  for (let s = 7170; s <= 7199; s++) assert.equal(A.testoResto(s), 'ancora 2 h', `${s} s`);
  assert.equal(A.testoResto(7140), 'ancora 1 h 59 min');
  assert.equal(A.testoResto(3599), 'ancora 1 h');
  assert.equal(A.testoResto(3600), 'ancora 1 h');
  assert.equal(A.testoResto(3540), 'ancora 59 min');
  for (let s = 60; s < 48 * 3600; s += 7) assert.doesNotMatch(A.testoResto(s), /\b60 min/, `${s} s`);
});

test('#4307 — chi aspetta dice cosa aspetta, chi è fermo dice cosa serve; una misura che non si sa è un trattino', () => {
  const ora = Date.now();
  const GB = 1024 * MB;
  const attesa = (motivo, piu = {}) => A.frase({ state: 'waiting', attesa: { motivo, da: new Date(ora).toISOString(), alle: ora + 5 * 60_000 - 1000 }, receivedBytes: 11 * GB, totalBytes: 18 * GB, ...piu }, ora);
  assert.equal(attesa('rete'), 'Aspetta la rete · 11 di 18 GB');
  assert.equal(attesa('rete', { totalBytes: 0 }), 'Aspetta la rete · 11 GB di –');
  assert.equal(attesa('sito'), 'Il sito non risponde, riprovo fra 5 minuti');
  assert.match(attesa('paese', { paese: { country: 'FR' } }), /Francia/);
  const fermo = (causa, piu = {}) => A.frase({ state: 'interrupted', causa, ...piu });
  assert.equal(fermo('spazio', { manca: 3.2 * GB }), 'Non c’è spazio: mancano 3,2 GB. Liberane un po’ e riprendo da solo.');
  assert.match(fermo('accesso'), /rientri nel tuo account/);
  // Con la ripresa da sola spenta non si promette ciò che non succede.
  assert.doesNotMatch(fermo('spazio', { aMano: true }), /riprendo da solo/);
  assert.equal(A.frase({ state: 'progressing' }), '');
});

test('#1103 — percentuale e stato: senza totale non si inventa, oltre il totale si ferma a 100', () => {
  assert.equal(A.percentuale({ receivedBytes: MB, totalBytes: 3 * MB }), 33);
  assert.equal(A.percentuale({ receivedBytes: 5 * MB, totalBytes: 3 * MB }), 100);
  assert.equal(A.percentuale({ receivedBytes: 0, totalBytes: MB }), 0);
  assert.equal(A.percentuale({ receivedBytes: MB, totalBytes: 0 }), null);
  assert.equal(A.percentuale({ receivedBytes: MB, totalBytes: -1 }), null);
  const stati = ['completed', 'cancelled', 'interrupted', 'paused', 'pending', 'progressing', 'toString'];
  assert.deepEqual(stati.map((state) => A.statoAParole({ state })),
    ['Completato', 'Annullato', 'Interrotto', 'In pausa', 'In attesa di conferma', 'In corso', 'In corso']);
});
