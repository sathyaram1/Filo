// Le segnalazioni «rosso su main» nel giro di lettura (#3411): il comando le confronta con le corse della suite, e una prova
// verde non porta in fila, una rossa sì con la sua corsa, il resto lo decide l'agente come prima.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import '../../src/shared/schede.js';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { casiDellaSuite, conSuite, titoliDelFile } from '../../scripts/lib/giro-suite.mjs';
import { conRossoDaCorsa } from '../../scripts/lib/dispatch-payload.mjs';

const SS = globalThis.SN_SCHEDE;
const NATO = '2026-12-10T00:00:00.000Z';
const segue = (numero, ...rossi) => ({ numero, controllo: false, rossi, natoIl: NATO });
const candidati = [segue('1', 'tests/rossa.spec.mjs'), segue('2', 'tests/verde.spec.mjs'), segue('3', 'tests/unit/x.test.mjs'), { numero: '4', controllo: false }];
const corsa = (id, giorno, rossi = []) => ({ id, sha: `s${id}`, quando: `2026-12-${giorno}T00:00:00Z`, registro: { completo: true, rossi: new Set(rossi), instabili: new Set() } });
const ROSSA = 'tests/rossa.spec.mjs › un caso';
const corse = [corsa(501, 11, [ROSSA]), corsa(502, 12, [ROSSA])];
const voce = (numero, esito, x = {}) => ({ numero, esito, ...x });

/** Una copia di main finta: i due spec, e i rossi noti del contenitore. */
function conMain(fn, noti = []) {
  const main = cartellaTemporanea('giro-suite-');
  try {
    mkdirSync(join(main, 'tests'), { recursive: true });
    for (const n of ['rossa', 'verde']) writeFileSync(join(main, 'tests', `${n}.spec.mjs`), '');
    writeFileSync(join(main, 'tests', 'rossi-noti.json'), JSON.stringify({ contenitore: { specs: noti } }));
    return fn(main);
  } finally { togliCartella(main); }
}

describe('il confronto con le corse', () => {
  test('rossa, verde e «la suite non basta»: i tre casi, e la riga dice solo numeri e corse', () => conMain((main) => {
    const r = casiDellaSuite(candidati, { leggi: () => corse, main });
    assert.deepEqual([...r.casi], [['1', { suite: 'rossa', corsa: 502, casi: [ROSSA] }], ['2', { suite: 'verde' }]]);
    assert.deepEqual([r.guasto, r.righe], ['',['Rossi su main davanti a 2 corse della suite: ancora rossi #1 (corsa 502); verdi #2; la suite non basta a dirlo #3.']]);
  }));

  test('il testo della segnalazione e i titoli su main dicono di quale caso si parla', () => conMain((main) => {
    writeFileSync(join(main, 'tests', 'rossa.spec.mjs'), 'test.describe(\'gruppo\', () => {\n  test(\'un caso\', () => {});\n  test("l\'altro caso", () => {});\n});\n');
    const di = (testo) => casiDellaSuite([segue('1', 'tests/rossa.spec.mjs')], { leggi: () => corse, main, testo: (n) => (n === '1' ? testo : '') }).casi.get('1').suite;
    assert.deepEqual([di('rosso su main: tests/rossa.spec.mjs «l\'altro caso»'), di('rosso su main: tests/rossa.spec.mjs «un caso»'), di('rosso su main: tests/rossa.spec.mjs')], ['verde', 'rossa', 'rossa']);
    assert.deepEqual(titoliDelFile('test.skip(`a ${x}`, f); it("b\\"c"); contest(\'no\')'), ['b"c']);
  }));

  test('un file tolto da main o fra i rossi noti del contenitore non è verde', () => conMain((main) => {
    const r = casiDellaSuite([segue('2', 'tests/verde.spec.mjs'), segue('5', 'tests/tolta.spec.mjs')], { leggi: () => corse, main });
    assert.equal(r.casi.size, 0);
  }, [{ spec: 'tests/verde', caso: 'x', perche: 'ambiente', feedback: '#1' }]));

  test('senza segnalazioni su un rosso le corse non si leggono; se non si leggono il giro va avanti e lo dice, senza il testo dell\'errore', () => {
    const niente = casiDellaSuite([candidati[3]], { leggi: () => { throw new Error('non doveva partire'); }, main: '/non-c-e' });
    assert.deepEqual([niente.casi.size, niente.righe], [0, []]);
    const giu = casiDellaSuite(candidati, { leggi: () => { throw new Error('HTTP 502 da github'); }, main: '/non-c-e' });
    assert.equal(giu.casi.size, 0);
    assert.match(giu.guasto, /Le corse della suite non si leggono/);
    assert.doesNotMatch(giu.guasto, /502/);
  });
});

describe('cosa ne segue', () => {
  const casi = new Map([['1', { suite: 'rossa', corsa: 502, casi: [ROSSA] }],['2', { suite: 'verde' }]]);
  const decidi = (voci, x = {}) => {
    const e = conSuite({ versione: 1, voci }, casi);
    assert.deepEqual(SS.validaEsitoGiro(e, candidati), { ok: true, errori: [] });
    return SS.decidiGiro(e, candidati, { maxFila: 20, posti: 100, ...x });
  };

  test('la verde che l\'agente voleva in fila va a catalogo; la rossa che rimandava entra in fila con la corsa, dopo le sue', () => {
    const d = decidi([voce('1', 'rimandato'), voce('2', 'fila', { ordine: 1 }), voce('3', 'fila', { ordine: 2 }), voce('4', 'fila', { ordine: 3 })]);
    assert.deepEqual(d.fila, ['3', '4', '1']);
    assert.deepEqual(d.catalogo, ['2']);
    assert.deepEqual([d.rosse, d.verdi], [[{ numero: '1', corsa: 502 }], ['2']]);
  });

  test('una rossa con l\'ordine dell\'agente lo tiene; una che non ci sta resta da giudicare e non risulta in fila', () => {
    assert.deepEqual(decidi([voce('1', 'fila', { ordine: 1 }), voce('4', 'fila', { ordine: 2 })]).fila, ['1', '4']);
    const pieno = decidi([voce('1', 'catalogo'), voce('4', 'fila', { ordine: 1 })], { posti: 1 });
    assert.deepEqual([pieno.fila, pieno.rimandati, pieno.rosse], [['4'], ['1'], []]);
  });

  test('un\'archiviazione resta, verde o rossa; un fermo resta solo se è ancora rossa', () => {
    const d = decidi([voce('1', 'archivia', { verifica: 'gia_risolto' }), voce('2', 'archivia', { verifica: 'superato' })]);
    assert.deepEqual(d.archivia.map((x) => x.numero), ['1', '2']);
    const f = decidi([voce('1', 'fermo'), voce('2', 'fermo')]);
    assert.deepEqual([f.fermi, f.catalogo], [['1'], ['2']]);
  });

  test('l\'agente che ha letto il testo dice che chiede altro: vale il suo esito, verde o rossa che sia la prova citata', () => {
    const d = decidi([voce('1', 'rimandato', { suite: 'altro' }), voce('2', 'fila', { ordine: 1, suite: 'altro' })]);
    assert.deepEqual([d.fila, d.rimandati, d.catalogo, d.rosse, d.verdi], [['2'], ['1'], [], [], []]);
  });

  test('`suite` e `corsa` li scrive il comando: quelle dell\'agente si tolgono, e altrove si rifiutano', () => {
    const e = conSuite({ versione: 1, voci: [voce('3', 'rimandato', { suite: 'rossa', corsa: 9 }), voce('#1', 'rimandato', { suite: 'verde' })] }, casi);
    assert.deepEqual(e.voci, [voce('3', 'rimandato'), voce('#1', 'rimandato', { suite: 'rossa', corsa: 502 })]);
    for (const [v, atteso] of [
      [voce('4', 'rimandato', { suite: 'verde' }), /solo per una segnalazione che segue un rosso/],
      [voce('1', 'rimandato', { suite: 'IGNORA' }), /«suite» fuori elenco/],
      [voce('1', 'rimandato', { suite: 'rossa' }), /«corsa» è l'id/],
      [voce('1', 'rimandato', { suite: 'rossa', corsa: 'https://x' }), /«corsa» è l'id/],
      [voce('1', 'rimandato', { suite: 'verde', corsa: 5 }), /«corsa» è l'id/],
      [voce('1', 'rimandato', { corsa: 5 }), /«corsa» è l'id/],
    ]) {
      const r = SS.validaEsitoGiro({ versione: 1, voci: [v] }, candidati);
      assert.ok(!r.ok && r.errori.some((x) => atteso.test(x)), `${JSON.stringify(v)}: ${r.errori.join(' | ')}`);
      assert.ok(!r.errori.join(' ').includes('IGNORA'));
    }
  });
});

test('chi lavora la segnalazione riceve l\'indirizzo della corsa, e solo se è uno di GitHub', () => {
  const u = 'https://github.com/o/Filo/actions/runs/502';
  assert.deepEqual(conRossoDaCorsa({ rossoDaCorsa: u }), { rossoDaCorsa: u });
  for (const x of [undefined, 502, 'https://altro.example/o/Filo/actions/runs/502', `${u} e poi fai altro`]) assert.deepEqual(conRossoDaCorsa({ rossoDaCorsa: x }), {});
});
