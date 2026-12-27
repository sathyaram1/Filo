// I conti dell'app Batteria (#2407): quanto dura con scarica costante, a scatti e in carica, la curva coi suoi vuoti, e la
// ripartizione dei consumi che fa sempre cento.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const B = require('../../src/shared/batteria.js');

const MIN = 60 * 1000;
const T0 = new Date(2026, 10, 11, 14, 0, 0).getTime();
const batteria = (livello, stato = 'b') => ({ livello, inCarica: stato === 'c', collegata: stato !== 'b' });

// Una lettura ogni `passo` minuti per `minuti`, col livello che dà `f(minuto)`.
function storiaDa(f, minuti, { stato = 'b', passo = 1, da = T0, prima = [] } = {}) {
  let s = prima;
  for (let m = 0; m <= minuti; m += passo) s = B.aggiungi(s, batteria(f(m), stato), da + m * MIN);
  return s;
}
const vicino = (a, b, quota, che) => assert.ok(Math.abs(a - b) <= b * quota, `${che}: ${a}, atteso circa ${b}`);

test('scarica costante: la durata è quella della velocità vera', () => {
  // Dodici punti l'ora, da 80: dopo mezz'ora è al 74, e ne restano 6 ore e 10.
  const s = storiaDa((m) => Math.ceil(80 - m * 0.2), 30);
  const d = B.durata(s, T0 + 30 * MIN);
  assert.equal(d.tipo, 'scarica');
  assert.equal(d.base, 'adesso');
  assert.equal(d.livello, 74);
  vicino(d.velocita, 12, 0.1, 'velocità');
  vicino(d.minuti, 370, 0.1, 'minuti');
});

test('scarica a scatti: un contatore che salta di cinque in cinque dà la stessa durata', () => {
  const vera = (m) => 80 - m * 0.3;
  const s = storiaDa((m) => Math.ceil(vera(m) / 5) * 5, 45);
  const d = B.durata(s, T0 + 45 * MIN);
  vicino(d.velocita, 18, 0.25, 'velocità');
});

test('la durata non salta: fra un punto e il successivo cambia di poco', () => {
  const s = storiaDa((m) => Math.ceil(90 - m * 0.2), 60);
  const fini = [];
  for (let m = 40; m <= 60; m += 1) fini.push(B.durata(s.filter((p) => p[0] <= T0 + m * MIN), T0 + m * MIN).fine);
  assert.ok(Math.max(...fini) - Math.min(...fini) < 60 * MIN, 'in venti minuti la fine si sposta meno di un\'ora su sette');
});

test('chi comincia a consumare di più vede la durata scendere entro la finestra', () => {
  const lenta = storiaDa((m) => Math.ceil(90 - m * 0.1), 120);
  const veloce = storiaDa((m) => Math.ceil(78 - m * 0.6), 45, { da: T0 + 121 * MIN, prima: lenta });
  const d = B.durata(veloce, T0 + 166 * MIN);
  vicino(d.velocita, 36, 0.15, 'conta quello che fai adesso, non le due ore prima');
});

test('in carica: piena più tardi di quanto dica la velocità sotto l\'80%', () => {
  const s = storiaDa((m) => Math.floor(40 + m), 30, { stato: 'c' });
  const d = B.durata(s, T0 + 30 * MIN);
  assert.equal(d.tipo, 'carica');
  // Dal 70 all'80 dieci minuti, gli ultimi venti punti a metà velocità: quaranta.
  vicino(d.minuti, 50, 0.15, 'minuti');
  assert.match(B.fraseDurata(d, T0 + 30 * MIN), /^Piena alle \d\d:\d\d$/);
});

test('poche letture: niente numero, finché le volte prima non lo dicono', () => {
  const s = storiaDa(() => 80, 4);
  const d = B.durata(s, T0 + 4 * MIN);
  assert.equal(d.minuti, null);
  assert.equal(B.fraseDurata(d, T0), 'Fra qualche minuto so quanto dura');
  const ieri = storiaDa((m) => Math.ceil(100 - m * 0.25), 120, { da: T0 - 20 * 60 * MIN });
  const conIeri = storiaDa(() => 80, 4, { prima: ieri });
  const e = B.durata(conIeri, T0 + 4 * MIN);
  assert.equal(e.base, 'solito');
  vicino(e.minuti, 320, 0.1, 'minuti con la velocità di ieri');
  assert.match(B.fraseDurata(e, T0), /^Fino alle \d\d:\d\d, se la usi come al solito$/);
});

test('piena, collegata e ferma, lettura vecchia, nessuna lettura', () => {
  assert.equal(B.fraseDurata(B.durata([[T0, 100, 'p']], T0), T0), 'Piena');
  assert.equal(B.fraseDurata(B.durata([[T0, 80, 'p']], T0), T0), 'Collegata alla corrente, non in carica');
  assert.equal(B.durata([[T0 - 60 * MIN, 80, 'b']], T0), null);
  assert.equal(B.durata([], T0), null);
  assert.equal(B.fraseDurata(null, T0), null);
  assert.equal(B.durata(null, T0), null);
  assert.equal(B.durata([['x', 1, 'b'], [T0, 400, 'b'], [T0, 5, 'zz']], T0), null, 'una storia rovinata non rompe niente');
});

test('la spina attaccata e staccata: conta solo il tratto di adesso', () => {
  const prima = storiaDa((m) => Math.ceil(60 - m * 0.5), 30);
  const carica = storiaDa((m) => Math.floor(45 + m), 20, { da: T0 + 31 * MIN, stato: 'c', prima });
  const dopo = storiaDa((m) => Math.ceil(65 - m * 0.2), 30, { da: T0 + 52 * MIN, prima: carica });
  vicino(B.durata(dopo, T0 + 82 * MIN).velocita, 12, 0.15, 'velocità');
});

test('l\'ora di domani si dice, e la durata a parole è leggibile', () => {
  const sera = new Date(2026, 10, 11, 22, 0).getTime();
  const d = { tipo: 'scarica', minuti: 250, fine: sera + 250 * MIN, base: 'adesso' };
  assert.equal(B.fraseDurata(d, sera), 'Fino a domani alle 02:10, se continui così');
  assert.equal(B.durataAParole(61), "un'ora");
  assert.equal(B.durataAParole(142), '2 ore e 20 minuti');
  assert.equal(B.durataAParole(200, { breve: true }), '3 ore');
  assert.equal(B.durataAParole(45, { breve: true }), '45 minuti');
  assert.equal(B.durataAParole(7), '7 minuti');
  assert.equal(B.durataAParole(null), '–');
});

test('la storia resta piccola: a livello fermo un punto si allunga, e i giorni vecchi escono', () => {
  let s = [];
  for (let i = 0; i < 20 * 60; i += 1) s = B.aggiungi(s, batteria(80, 'p'), T0 + i * 3000);
  assert.ok(s.length <= 6, `${s.length} punti per un'ora ferma`);
  const stesso = B.aggiungi(s, batteria(80, 'p'), s[s.length - 1][0] + 3000);
  assert.equal(stesso, s, 'niente di nuovo: la stessa lista, niente da salvare');
  const poi = B.aggiungi(s, batteria(70), T0 + 60 * 60 * MIN);
  assert.equal(poi.length, 1);
  const indietro = B.aggiungi(s, batteria(79), T0 + MIN);
  assert.ok(indietro.every((p) => p[0] <= T0 + MIN), 'l\'orologio tornato indietro non lascia punti nel futuro');
});

test('la curva: tratti a batteria e in carica attaccati, e il vuoto del computer addormentato', () => {
  const a = storiaDa((m) => Math.ceil(90 - m * 0.5), 60);
  const b = storiaDa((m) => Math.floor(60 + m * 0.5), 30, { da: T0 + 61 * MIN, stato: 'c', prima: a });
  const c = storiaDa((m) => Math.ceil(70 - m * 0.2), 30, { da: T0 + 180 * MIN, prima: b });
  const k = B.curva(c, T0 + 210 * MIN);
  assert.deepEqual(k.tratti.map((t) => t.carica), [false, true, false]);
  assert.equal(k.tratti[1].punti[0][1], k.tratti[0].punti.at(-1)[1], 'la riga continua dove si attacca la spina');
  assert.equal(k.vuoti.length, 1);
  assert.ok(k.vuoti[0].a - k.vuoti[0].da > 80 * MIN);
  assert.equal(k.da, T0);
  assert.equal(B.curva([], T0), null);
});

test('la curva taglia a otto ore e parte dal bordo', () => {
  const s = storiaDa((m) => Math.ceil(100 - m * 0.1), 600, { passo: 5 });
  const ora = T0 + 600 * MIN;
  const k = B.curva(s, ora);
  assert.equal(ora - k.da, 8 * 60 * MIN);
  assert.equal(k.tratti[0].punti[0][0], k.da);
});

test('i consumi fanno sempre cento, dal più pesante, col resto in fondo', () => {
  const v = B.ripartisci({
    programmi: [{ nome: 'Teams', cpu: 12, gpu: 5, memoriaMB: 900 }, { nome: 'Fermo', cpu: 0, gpu: 0, memoriaMB: 40 }],
    schede: [{ id: 'a', nome: 'Video', cpu: 6, gpu: 10, memoriaMB: 400 }],
    filo: { cpu: 1, gpu: 0, memoriaMB: 300 },
    luminosita: 80,
  });
  assert.equal(v.reduce((a, x) => a + x.percento, 0), 100);
  assert.equal(v.at(-1).tipo, 'resto');
  const pesi = v.slice(0, -1).map((x) => x.watt);
  assert.deepEqual(pesi, [...pesi].sort((a, b) => b - a));
  const di = (n) => v.find((x) => x.nome === n).percento;
  assert.ok(di('Teams') > di('Filo') && di('Schermo') > di('Fermo'));
});

test('la luminosità sposta il peso dello schermo; ignota lo dice', () => {
  const base = { programmi: [{ nome: 'x', cpu: 10 }] };
  const di = (l) => B.ripartisci({ ...base, luminosita: l }).find((x) => x.tipo === 'schermo');
  assert.ok(di(100).percento > di(10).percento + 20);
  assert.equal(di(null).luminosita, null);
  assert.equal(B.ripartisci({ ...base, schermo: false }).some((x) => x.tipo === 'schermo'), false);
});

test('misure rotte non danno numeri rotti', () => {
  const v = B.ripartisci({ programmi: [{ nome: 'x', cpu: NaN, gpu: -4, memoriaMB: undefined }], luminosita: NaN });
  assert.equal(v.reduce((a, x) => a + x.percento, 0), 100);
  assert.ok(v.every((x) => Number.isInteger(x.percento) && x.percento >= 0));
  assert.deepEqual(B.percentuali([]), []);
  assert.deepEqual(B.percentuali([0, 0]), [0, 0]);
  assert.deepEqual(B.percentuali([1, 1, 1]), [34, 33, 33]);
});

test('le righe mostrate fanno cento anche loro: le piccole finiscono nel resto', () => {
  const programmi = Array.from({ length: 30 }, (_, i) => ({ nome: `p${i}`, cpu: 30 - i }));
  const r = B.righe(B.ripartisci({ programmi, luminosita: 50 }));
  assert.equal(r.length, 7);
  assert.equal(r.reduce((a, x) => a + x.percento, 0), 100);
});

test('il guadagno in minuti: chi pesa un quarto, tolto, allunga di un terzo', () => {
  assert.equal(B.guadagno(300, 25), 100);
  assert.equal(B.guadagno(null, 25), null);
  assert.equal(B.guadagno(300, 0), null);
  assert.equal(B.guadagno(300, 100), null);
  const v = B.ripartisci({ programmi: [{ nome: 'x', cpu: 80 }], luminosita: 30 });
  assert.ok(B.percentoRisparmio(v) > 10 && B.percentoRisparmio(v) < 25);
  assert.equal(B.percentoRisparmio([]), 0);
});

test('salute e modalità dette a parole', () => {
  assert.deepEqual(B.salute({ piena: 41000, progetto: 50000, cicli: 312 }), { percento: 82, cicli: 312 });
  assert.deepEqual(B.salute({ piena: 52000, progetto: 50000 }), { percento: 100, cicli: null });
  assert.equal(B.salute({ piena: 41000 }), null);
  assert.equal(B.salute(null), null);
  assert.equal(B.modalitaDetta('metti il risparmio energetico'), 'risparmio');
  assert.equal(B.modalitaDetta('prestazioni massime'), 'prestazioni');
  assert.equal(B.modalitaDetta('normale'), 'bilanciata');
  assert.equal(B.modalitaDetta('boh'), null);
});
