// Unit test per src/shared/feedbackAndamento.js (#3115): i conti del giorno per giorno delle Statistiche feedback.
// Giorni della finestra (anche al cambio d'ora), arrivi per origine, fusioni contate una per commit, fotografie del
// server ridotte ai campi noti, altezze in numeri e in percentuali.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const SHARED = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'shared');
for (const f of ['feedbackThread', 'feedbackTransitions', 'feedbackStatus', 'mittenti', 'manageReview', 'feedbackStats', 'feedbackAndamento']) {
  require(join(SHARED, `${f}.js`));
}
const A = globalThis.SN_FEEDBACK_ANDAMENTO;

const ora = (s) => new Date(s).getTime();

test('i giorni fra due date, anche attraverso il cambio dell\'ora', () => {
  assert.deepEqual(A.giorniFra('2026-10-24', '2026-10-27'), ['2026-10-24', '2026-10-25', '2026-10-26', '2026-10-27']);
  assert.deepEqual(A.giorniFra('2026-03-28', '2026-03-30'), ['2026-03-28', '2026-03-29', '2026-03-30']);
  assert.deepEqual(A.giorniFra('2026-03-30', '2026-03-28'), []);
  assert.deepEqual(A.giorniFra('ieri', '2026-03-28'), []);
});

test('la finestra: senza inizio parte dal primo dato, non va oltre oggi, oltre il tetto lo dice col numero', () => {
  const adesso = ora('2026-12-10T15:00:00');
  const f30 = A.finestra({ da: ora('2026-11-11T00:00:00'), a: adesso }, adesso, '');
  assert.equal(f30.giorni.length, 30);
  assert.equal(f30.giorni[29], '2026-12-10');
  const tutto = A.finestra({ da: null, a: null }, adesso, '2026-12-01');
  assert.deepEqual([tutto.dal, tutto.al, tutto.giorni.length], ['2026-12-01', '2026-12-10', 10]);
  const futuro = A.finestra({ da: ora('2026-12-09T00:00:00'), a: ora('2027-01-01T00:00:00') }, adesso, '');
  assert.equal(futuro.al, '2026-12-10');
  const lunga = A.finestra({ da: ora('2020-01-01T00:00:00'), a: adesso }, adesso, '');
  assert.ok(lunga.troppi > A.GIORNI_MAX && lunga.giorni.length === 0);
});

test('arrivi per giorno e origine: le sei classi chieste, il resto in «altro», il filtro per mittente vale', () => {
  const g = '2026-12-09T10:00:00';
  const fbs = [
    { createdAt: g, mittenteClasse: 'utente' },
    { createdAt: g, mittenteClasse: 'filo_per_utente' },
    { createdAt: g, mittenteClasse: 'owner' },
    { createdAt: g, mittenteClasse: 'sessione_locale' },
    { createdAt: g, mittenteClasse: 'routine', mittenteRuolo: 'new-work' },
    { createdAt: g, mittenteClasse: 'routine', mittenteRuolo: 'manutentore' },
    { createdAt: g, mittenteClasse: 'routine', mittenteRuolo: 'prober' },
    { createdAt: g, mittenteClasse: 'routine', mittenteRuolo: 'secaudit' },
    { createdAt: g, mittenteClasse: 'server' },
    { createdAt: '2026-12-01T10:00:00', mittenteClasse: 'utente' },
  ];
  const giorni = ['2026-12-08', '2026-12-09'];
  const a = A.arrivi(fbs, giorni, []);
  assert.deepEqual({ ...a['2026-12-08'] }, {}, 'un giorno senza arrivi è zero, non dato mancante');
  assert.deepEqual({ ...a['2026-12-09'] }, { utenti: 2, owner: 1, sessione_locale: 1, routine: 1, manutentore: 1, audit: 2, altro: 1 });
  const soloPersone = A.arrivi(fbs, giorni, ['owner']);
  assert.deepEqual({ ...soloPersone['2026-12-09'] }, { owner: 1 });
});

test('gli arrivi portano gli id di chi è arrivato, quelli che il clic sulla barra apre: stesso conto, stesso filtro', () => {
  const g = '2026-12-09T10:00:00';
  const fbs = [
    { _id: 'u1', createdAt: g, mittenteClasse: 'utente' },
    { _id: 'u2', createdAt: g, mittenteClasse: 'utente' },
    { _id: 'o1', createdAt: g, mittenteClasse: 'owner' },
    { _id: 'vecchio', createdAt: '2026-12-01T10:00:00', mittenteClasse: 'utente' },
  ];
  const ids = A.arriviIds(fbs, ['2026-12-09'], []);
  assert.deepEqual({ ...ids['2026-12-09'] }, { utenti: ['u1', 'u2'], owner: ['o1'] });
  assert.equal('2026-12-01' in ids, false, 'un giorno fuori finestra non c\'è');
  assert.deepEqual({ ...A.arriviIds(fbs, ['2026-12-09'], ['owner'])['2026-12-09'] }, { owner: ['o1'] });
  // Il conto delle barre è la lunghezza di questi elenchi, non un conto a parte.
  const conti = A.arrivi(fbs, ['2026-12-09'], []);
  assert.deepEqual({ ...conti['2026-12-09'] }, { utenti: 2, owner: 1 });
});

test('un anno sotto il cento resta quello scritto: giorni, etichette e arrivi', () => {
  assert.deepEqual(A.giorniFra('0042-03-01', '0042-03-03'), ['0042-03-01', '0042-03-02', '0042-03-03']);
  assert.equal(A.etichettaGiorno('0042-03-02'), '2/3/0042');
  assert.equal(A.etichettaGiorno('2026-12-09'), '9/12/2026');
  const t = new Date(0);
  t.setFullYear(42, 2, 2);
  t.setHours(10, 0, 0, 0);
  const a = A.arrivi([{ _id: 'x', createdAt: t.getTime(), mittenteClasse: 'utente' }], A.giorniFra('0042-03-01', '0042-03-03'), []);
  assert.equal(a['0042-03-02'].utenti, 1);
});

test('le fusioni si contano una per commit, nel giorno della prima chiusura; prima della prima niente dato', () => {
  const fbs = [
    { _id: 'p', fusoIl: ora('2026-12-09T09:00:00'), fusioneSha: 'aaa' },
    { _id: 'u1', fusoIl: ora('2026-12-09T09:00:01'), fusioneSha: 'aaa' },
    { _id: 'gr', fusoIl: ora('2026-12-10T08:00:00'), fusioneSha: 'aaa' },
    { _id: 'q', fusoIl: ora('2026-12-10T11:00:00'), fusioneSha: 'bbb' },
    { _id: 'senza', fusoIl: ora('2026-12-10T12:00:00') },
    { _id: 'aperto' },
  ];
  const r = A.fusioni(fbs, ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10']);
  assert.equal(r.primo, '2026-12-09');
  assert.deepEqual({ ...r.perGiorno }, { '2026-12-09': 1, '2026-12-10': 2 });
  assert.equal('2026-12-08' in r.perGiorno, false);
});

test('una fotografia del server si riduce ai campi noti; un documento storto non passa', () => {
  const f = A.fotografiaDa({
    giorno: '2026-12-10', presoIl: 5, intruso: '<b>x</b>',
    aperti: { totale: 9, perPriorita: { p0: 1, p1: 2, p2: 3, p3: 3, p9: 4 }, illeggibili: 0 },
    fila: { accesa: true, inFila: 4 },
    fermi: { domande: { n: 2, medianaOre: 3.5, massimaOre: 7 }, sicurezza: { n: 0, medianaOre: null, massimaOre: null }, fusioni: { n: 1, medianaOre: 2, massimaOre: 2 }, tutti: { n: 3, medianaOre: 3, massimaOre: 7 } },
  });
  assert.deepEqual(f, {
    giorno: '2026-12-10', presoIl: 5,
    aperti: { perPriorita: { p3: 3, p2: 3, p1: 2, p0: 1 }, illeggibili: 0 },
    fila: { accesa: true, inFila: 4 },
    fermi: { domande: { n: 2, medianaOre: 3.5, massimaOre: 7 }, sicurezza: { n: 0, medianaOre: null, massimaOre: null }, fusioni: { n: 1, medianaOre: 2, massimaOre: 2 }, tutti: { n: 3, medianaOre: 3, massimaOre: 7 } },
  });
  assert.equal(A.fotografiaDa({ giorno: 'ieri' }), null);
  assert.equal(A.fotografiaDa(null), null);
  assert.equal(A.fotografiaDa({ giorno: '2026-12-10', aperti: null }).aperti, null, 'aperti non contati restano non contati');
});

test('altezze: in numeri sulla colonna più alta, in percentuali ogni barra a 100; il giorno senza dato non ha barra', () => {
  const cols = A.colonne(['a', 'b', 'c'], A.PRIORITA, (g) => ({ a: { p3: 1, p0: 1 }, b: { p3: 4 } })[g] || null);
  const num = A.altezze(cols, false);
  assert.equal(num.max, 4);
  assert.deepEqual(num.colonne.map((c) => c.altezza), [50, 100, 0]);
  assert.deepEqual(num.colonne[0].segmenti.map((s) => [s.key, s.altezza, s.quota]), [['p3', 25, 50], ['p0', 25, 50]]);
  assert.equal(num.colonne[2].vuota, true);
  const pct = A.altezze(cols, true);
  assert.deepEqual(pct.colonne.map((c) => c.altezza), [100, 100, 0]);
  assert.deepEqual(pct.colonne[0].segmenti.map((s) => s.altezza), [50, 50]);
  const zero = A.altezze(A.colonne(['a'], A.PRIORITA, () => ({})), true);
  assert.deepEqual([zero.colonne[0].vuota, zero.colonne[0].totale, zero.colonne[0].segmenti.length], [false, 0, 0], 'zero vero: c\'è il dato, nessuna voce');
});
