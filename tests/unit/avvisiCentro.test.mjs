// Gli avvisi al centro (#4306): quando una lettura del computer diventa un avviso, e quando tace.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../src/shared/avvisiCentro.js');
const C = globalThis.SN_AVVISI_CENTRO;
const cfg = C.normalizza({});

const scarica = (letture, c = cfg) => {
  const st = C.nuovaBatteria();
  return letture.map((l) => C.passoBatteria(st, typeof l === 'number' ? { livello: l, collegata: false } : l, c)).filter(Boolean);
};

test('dal 41 al 5% escono dieci avvisi e due suoni, sempre più pieni', () => {
  const usciti = scarica(Array.from({ length: 37 }, (_, i) => 41 - i));
  assert.deepEqual(usciti.map((v) => v.livello), [40, 30, 20, 15, 10, 9, 8, 7, 6, 5]);
  assert.deepEqual(usciti.filter((v) => v.suona).map((v) => v.livello), [10, 6]);
  assert.deepEqual(usciti.map((v) => Math.round(v.op)), [40, 50, 60, 70, 85, 88, 91, 94, 97, 100]);
});

test('una soglia esce una volta per scarica, anche se la carica salta o balla', () => {
  const salto = scarica([13, 12, 8]);
  assert.deepEqual(salto.map((v) => [v.livello, v.suona]), [[13, false], [8, true]]);
  assert.deepEqual(scarica([22, 20, 21, 20, 21, 20]).map((v) => v.livello), [20]);
  // Dopo una ricarica che la supera, torna a valere.
  const ricaricata = scarica([22, 20, { livello: 20, collegata: true }, { livello: 60, collegata: true }, 60, 20]);
  assert.deepEqual(ricaricata.map((v) => v.tipo), ['soglia', 'attaccata', 'staccata', 'soglia']);
});

test('una rete che manca 3 secondi non mostra niente, una che manca 6 dice caduta e poi tornata', () => {
  const su = { online: true, tipo: 'wifi', nome: 'casa', mostrato: 'Casa' };
  const giu = { online: false };
  const giro = (letture) => {
    const st = C.nuovaRete();
    return letture.map(([t, l]) => C.passoRete(st, l, t * 1000, cfg)).filter(Boolean).map((v) => `${v.tipo}:${v.testo || ''}`);
  };
  assert.deepEqual(giro([[0, su], [1, giu], [3, giu], [4, su]]), []);
  assert.deepEqual(giro([[0, su], [1, giu], [3, giu], [7, giu], [9, giu], [20, su]]), ['caduta:', 'tornata:Casa']);
  assert.deepEqual(giro([[0, su], [1, giu], [4, { ...su, nome: 'tel', mostrato: 'Hotspot' }]]), ['cambiata:Casa']);
});

test('chi è già collegato all\'avvio non si annuncia, chi arriva scarico mostra subito la carica', () => {
  const st = C.nuoviDispositivi();
  const cuffie = { id: 'AA', nome: 'Cuffie', icona: 'cuffie' };
  const mouse = { id: 'BB', nome: 'Mouse', icona: 'mouse' };
  assert.deepEqual(C.passoDispositivi(st, [cuffie], cfg), []);
  const [arrivo] = C.passoDispositivi(st, [cuffie, mouse], cfg);
  assert.equal(arrivo.testo, 'Mouse');
  const conCarica = C.passoCarica(st, mouse, 20, cfg, { collegato: arrivo });
  assert.deepEqual([conCarica.nota, conCarica.tono], ['20%', 'ambra']);
  assert.equal(C.passoCarica(st, mouse, 20, cfg), null, 'quella soglia non si ripete');
  assert.equal(C.passoCarica(st, mouse, 10, cfg).testo, '10%');
  // Il Bluetooth spento con due collegati è una notizia sola.
  assert.deepEqual(C.passoDispositivi(st, [], cfg, { radioSpenta: true }).map((v) => v.tipo), ['radio']);
});

test('a schermo intero passano solo batteria e rete, e la batteria esce per prima', () => {
  let coda = [];
  for (const v of [C.esempio('dispositivi'), C.esempio('rete'), C.esempio('batteria')]) coda = C.accoda(coda, v);
  assert.equal(C.prossima(coda).chiave, 'batteria');
  assert.equal(C.prossima([C.esempio('dispositivi')], { intero: true }), null);
  assert.equal(C.prossima([C.esempio('dispositivi'), C.esempio('rete')], { intero: true }).chiave, 'rete');
});

test('l\'avviso di Windows può tacere solo finché Filo avvisa fra il 10 e il 6%', () => {
  assert.equal(C.copreWindows(cfg), true);
  assert.equal(C.copreWindows(C.normalizza({ soglie: [30], ogniUno: 0 })), false);
  assert.equal(C.copreWindows(C.normalizza({ batteria: false })), false);
});
