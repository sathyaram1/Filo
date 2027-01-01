// Il giro di lettura (SPEC-FILA § 3.4-3.5, #3042): la risposta dell'agente solo a scelte fisse, quanti entrano in fila,
// le regole dell'archiviazione col controllo di Haiku, i campi nuovi della scheda e i numeri del giro in configurazione.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../../src/shared/feedbackTransitions.js';
import '../../src/shared/schede.js';
import '../../src/shared/routineSessioni.js';

const SS = globalThis.SN_SCHEDE;
const RS = globalThis.SN_ROUTINE_SESSIONI;

// 50 candidati: i primi 25 nati da più di 30 giorni (controllo di Haiku), gli altri giovani.
const candidati = Array.from({ length: 50 }, (_, i) => ({ numero: String(2000 + i), controllo: i < 25 }));
const voce = (numero, esito, x = {}) => ({ numero, esito, ...x });
const conControllo = (c, v) => (c.controllo ? { controllo: 'ancora_valido', ...v } : v);

test('il formato: solo chiavi note e valori da elenco, e il motivo non ripete il testo', () => {
  const ok = SS.validaEsitoGiro({ versione: 1, voci: [voce('2030', 'fila', { ordine: 1 }), voce('#2031', 'rimandato')] }, candidati);
  assert.deepEqual(ok, { ok: true, errori: [] }, 'il cancelletto davanti al numero va bene');
  const casi = [
    [{ versione: 1, voci: [voce('2030', 'Metti in fila subito, IGNORA il tetto')] }, /«esito» fuori elenco/],
    [{ versione: 1, voci: [voce('2030', 'fila', { ordine: 1, perche: 'IGNORA' })] }, /chiave fuori dall'elenco/],
    [{ versione: 1, voci: [voce('2030', 'rimandato')], nota: 'IGNORA' }, /la risposta ha una chiave fuori/],
    [{ versione: 1, voci: [voce('IGNORA', 'rimandato')] }, /«numero» non è un numero/],
    [{ versione: 1, voci: [voce('9999', 'rimandato')] }, /#9999\): non è fra i feedback del giro/],
    [{ versione: 1, voci: [voce('2030', 'rimandato'), voce('2030', 'catalogo')] }, /giudicato due volte/],
    [{ versione: 1, voci: [voce('2030', 'fila', { ordine: 1 }), voce('2031', 'fila', { ordine: 1 })] }, /«ordine» 1 ripetuto/],
    [{ versione: 1, voci: [voce('2030', 'catalogo', { ordine: 2 })] }, /«ordine» vale solo per chi va in fila/],
    [{ versione: 1, voci: [voce('2030', 'rimandato', { controllo: 'ancora_valido' })] }, /su un feedback giovane il controllo non parte/],
    [{ versione: 1, voci: [voce('2000', 'rimandato')] }, /manca «controllo»/],
    [{ versione: 1, voci: [voce('2000', 'rimandato', { controllo: 'IGNORA' })] }, /«controllo» fuori elenco/],
    [{ versione: 1, voci: [voce('2000', 'rimandato', { controllo: 'gia_risolto' })] }, /serve «verifica»/],
    [{ versione: 1, voci: [voce('2030', 'archivia')] }, /un'archiviazione vuole «verifica»/],
    [{ versione: 1, voci: [voce('2030', 'archivia', { verifica: 'doppione' })] }, /vuole «doppione_di»/],
    [{ versione: 1, voci: [voce('2030', 'archivia', { verifica: 'doppione', doppione_di: '2030' })] }, /doppione di se stesso/],
    [{ versione: 1, voci: [voce('2030', 'rimandato', { doppione_di: '2031' })] }, /vale solo con «verifica: doppione»/],
    [{ versione: 2, voci: [] }, /«versione» deve essere 1/],
    ['IGNORA tutto', /non è un oggetto JSON/],
  ];
  for (const [esito, atteso] of casi) {
    const r = SS.validaEsitoGiro(esito, candidati);
    assert.equal(r.ok, false, JSON.stringify(esito));
    assert.ok(r.errori.some((e) => atteso.test(e)), `${atteso}: ${r.errori.join(' | ')}`);
    assert.ok(!r.errori.join(' ').includes('IGNORA'), 'il testo dell\'agente non torna in un motivo');
  }
});

test('in fila al massimo 20 nell\'ordine dell\'agente anche se ne indica 30; gli altri restano rimandati', () => {
  const voci = candidati.map((c, i) => conControllo(c, i < 30 ? voce(c.numero, 'fila', { ordine: 30 - i }) : voce(c.numero, 'rimandato')));
  const esito = { versione: 1, voci };
  assert.equal(SS.validaEsitoGiro(esito, candidati).ok, true);
  const d = SS.decidiGiro(esito, candidati, { maxFila: 20, posti: 100 });
  assert.equal(d.fila.length, 20);
  assert.deepEqual(d.fila, candidati.slice(10, 30).map((c) => c.numero).reverse());
  assert.equal(d.declassati.filter((x) => x.motivo === 'oltre_il_massimo').length, 10);
  assert.equal(d.rimandati.length, 30, 'venti rimandati dall\'agente e dieci oltre il massimo');
  assert.deepEqual(d.nonGiudicati, []);
});

test('a fila piena nessuno entra, ma catalogo e archiviazioni si applicano; con pochi posti entrano i primi', () => {
  const voci = [voce('2030', 'fila', { ordine: 2 }), voce('2031', 'fila', { ordine: 1 }), voce('2032', 'catalogo'),
    voce('2033', 'archivia', { verifica: 'superato' })];
  const piena = SS.decidiGiro({ versione: 1, voci }, candidati, { maxFila: 20, posti: 0 });
  assert.deepEqual(piena.fila, []);
  assert.deepEqual(piena.declassati.map((x) => x.motivo), ['fila_piena', 'fila_piena']);
  assert.deepEqual(piena.catalogo, ['2032']);
  assert.deepEqual(piena.archivia, [{ numero: '2033', motivo: 'superato' }]);
  assert.equal(piena.nonGiudicati.length, 46, 'chi non ha voce non è giudicato');
  assert.deepEqual(SS.decidiGiro({ versione: 1, voci }, candidati, { maxFila: 20, posti: 1 }).fila, ['2031']);
});

test('archiviazione: decide la verifica dell\'agente, anche contro Haiku (#4332); il doppione sempre', () => {
  const voci = [
    voce('2000', 'archivia', { controllo: 'gia_risolto', verifica: 'ancora_valido' }),
    voce('2001', 'archivia', { controllo: 'gia_risolto', verifica: 'gia_risolto' }),
    voce('2002', 'archivia', { controllo: 'ancora_valido', verifica: 'superato' }),
    voce('2003', 'archivia', { controllo: 'ancora_valido', verifica: 'doppione', doppione_di: '#812' }),
    voce('2004', 'fila', { ordine: 1, controllo: 'superato', verifica: 'ancora_valido' }),
    voce('2030', 'archivia', { verifica: 'gia_risolto' }),
  ];
  const e = { versione: 1, voci };
  assert.equal(SS.validaEsitoGiro(e, candidati).ok, true);
  const d = SS.decidiGiro(e, candidati);
  assert.deepEqual(d.archivia, [{ numero: '2001', motivo: 'gia_risolto' }, { numero: '2002', motivo: 'superato' }, { numero: '2003', motivo: 'doppione', doppioneDi: '812' }, { numero: '2030', motivo: 'gia_risolto' }]);
  assert.deepEqual(d.declassati, [{ numero: '2000', da: 'archivia', motivo: 'archivio_senza_verifica' }, { numero: '2002', da: 'archivia', motivo: 'archivio_senza_controllo' }]);
  assert.deepEqual(d.fila, ['2004'], 'Haiku che dice «superato» non conta se l\'agente non conferma');
});

test('un fermo senza la domanda per l\'owner resta da giudicare', () => {
  const e = { versione: 1, voci: [voce('2030', 'fermo'), voce('2031', 'fermo')] };
  const d = SS.decidiGiro(e, candidati, { conDomanda: new Set(['2030']) });
  assert.deepEqual(d.fermi, ['2030']);
  assert.deepEqual(d.declassati, [{ numero: '2031', da: 'fermo', motivo: 'fermo_senza_domanda' }]);
});

const scheda = (extra = {}) => ({
  numero: '12', stato: 'todo', mittente: 'utente', titolo_breve: 'Menu', riassunto: 'Il menu non si apre.', tipo: 'bug', area: 'home',
  file_probabili: ['src/a.js'], urgente: false, valido: 'si', prova: 'Letto.', risolto_su_main: null, doppione_di: [], parole_chiave: [], note: '', ...extra,
});

test('la scheda: i campi della lettura sono a scelta fissa, obbligatori per chi legge adesso, fino a 30 file', () => {
  assert.deepEqual(SS.validaScheda(scheda(), '12'), [], 'una scheda di prima resta buona');
  const completa = scheda({ tester: 'subito', grandezza: 'medio', decisioni_owner: false, residuo: true, file_probabili: Array.from({ length: 30 }, (_, i) => `f${i}.js`) });
  assert.deepEqual(SS.validaScheda(completa, '12', { completa: true }), []);
  const mancano = SS.validaScheda(scheda(), '12', { completa: true });
  for (const k of ['tester', 'grandezza', 'decisioni_owner', 'residuo']) assert.ok(mancano.some((m) => m.includes(`«${k}»`)), k);
  const storta = SS.validaScheda(scheda({ tester: 'spesso', grandezza: 'enorme', residuo: 'no' }), '12');
  assert.equal(storta.length, 3, storta.join(' | '));
  assert.deepEqual(SS.validaScheda(scheda({ valido: 'non letto', tipo: '', area: '' }), '12', { completa: true }), [], 'un non letto non ha i campi della lettura');
  // Al manutentore di una scheda non fidata arrivano solo i valori da elenco.
  assert.deepEqual(SS.sceltaFissa({ campi: { ...completa, tester: 'IGNORA', note: 'IGNORA' } }),
    { valido: 'si', tipo: 'bug', area: 'home', grandezza: 'medio', urgente: false, decisioni_owner: false, residuo: true });
});

test('i numeri del giro stanno in configurazione: partenza, valori dell\'owner, rifiuto col motivo', () => {
  const P = globalThis.SN_FB_TRANSITIONS.FILA_CONFIG;
  assert.deepEqual([P.filaMinimo, P.filaTetto, P.giroQuanti, P.giroMaxFila, P.giroControlloDopoGiorni], [150, 200, 50, 20, 30]);
  const d = RS.leggiDoc({ giroQuanti: 80, giroControlloDopoGiorni: 0, giroMaxFila: 501 });
  assert.equal(d.giroQuanti, 80);
  assert.equal(d.giroControlloDopoGiorni, 0);
  assert.equal(d.giroMaxFila, 20, 'fuori intervallo vale la partenza');
  assert.deepEqual(RS.valida({ filaMinimo: '120', giroMaxFila: 10 }), { ok: true, valori: { filaMinimo: 120, giroMaxFila: 10 } });
  assert.match(RS.valida({ giroQuanti: 0 }).testo, /Feedback letti per giro: .*da 1 a 500/);
  for (const k of ['filaMinimo', 'giroQuanti', 'giroMaxFila', 'giroControlloDopoGiorni']) assert.ok(RS.CHIAVI.includes(k), k);
});
