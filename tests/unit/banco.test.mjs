// Il banco delle prestazioni (#3182): il file degli scenari, il rumore, il confronto con la regola del passo, il
// registro di GitHub. Le regressioni finte, una per famiglia, sono quelle che il confronto deve vedere.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  NUMERI, erroriScenari, scegliScenari, parteDegliScenari, unisciEsiti, dividiMessaggi, scenariSpaiati, mediana, erroreRelativo, bastano, riassumiNumero, riassumiScenario,
  verdettoNumero, confronta, regolaDelPasso, testoConfronto, testoEsito, righeRegistro, leggiRegistro, storico, testoStorico,
} from '../../scripts/lib/banco.mjs';

const SCENARI = JSON.parse(readFileSync(fileURLToPath(new URL('../banco/scenari.json', import.meta.url)), 'utf8'));
const PASSI_DELLA_CORSA = [...readFileSync(fileURLToPath(new URL('../banco/passi.mjs', import.meta.url)), 'utf8')
  .matchAll(/^ {2}async (\w+)\(/gm)].map((m) => m[1]);

// Una ripetizione tipica: conteggi fissi, tempi e memoria con un po' di rumore attorno al centro.
function ripetizione(over = {}, k = 0) {
  const r = (x, p) => x * (1 + ((k % 5) - 2) * p);
  return {
    richieste: 40, byteScript: 600_000, byteCss: 120_000, messaggi: 30, nodi: 1500, layout: r(20, 0.02), stili: r(40, 0.02),
    lunghe: 0, tempoMs: r(500, 0.01), scriptMs: r(200, 0.01), mainCpuMs: r(300, 0.01), heapPagineKB: r(30_000, 0.002),
    heapMainKB: r(40_000, 0.002), memoriaKB: r(900_000, 0.003), memoriaPrivataKB: r(400_000, 0.003), processi: 9, ...over,
  };
}
const passata = (n, over, offset = 0) => Array.from({ length: n }, (_, i) => ripetizione(typeof over === 'function' ? over(i) : over, i + offset));
const esitoDa = (over = {}, nome = 'download') => ({ scenari: { [nome]: riassumiScenario(passata(5, over), passata(5, over, 2)) } });

test('il file degli scenari è valido, usa solo passi che la corsa sa fare e copre gli scenari chiesti da #3182', () => {
  assert.ok(PASSI_DELLA_CORSA.includes('avvio') && PASSI_DELLA_CORSA.length >= 10, `passi letti: ${PASSI_DELLA_CORSA}`);
  assert.deepEqual(erroriScenari(SCENARI, PASSI_DELLA_CORSA), []);
  const nomi = SCENARI.scenari.map((s) => s.nome);
  for (const n of ['avvio', 'download-prima-volta', 'download-seconda-volta', 'impostazioni', 'cronologia', 'gestione',
    'gestione-ordinamento', 'gestione-ordinamento-aggiornamenti', 'tasto-destro-pagina', 'tasto-destro-scheda',
    'scheda-nuova', 'cambio-scheda', 'chiusura-scheda', 'ricerca-suggerimenti', 'barra-laterale', 'chat']) {
    assert.ok(nomi.includes(n), `manca lo scenario ${n}`);
  }
});

test('uno scenario nuovo è solo dati: passi noti passano, uno sconosciuto o senza avvio si rifiuta col perché', () => {
  const buono = { scenari: [{ nome: 'mio', prima: [{ passo: 'avvio' }], gesto: [{ passo: 'riposo', ms: 10 }] }] };
  assert.deepEqual(erroriScenari(buono, PASSI_DELLA_CORSA), []);
  const errori = erroriScenari({ scenari: [
    { nome: 'Brutto Nome', gesto: [{ passo: 'avvio' }] },
    { nome: 'x', prima: [{ passo: 'avvio' }], gesto: [{ passo: 'vola' }] },
    { nome: 'y', gesto: [{ passo: 'riposo' }] },
    { nome: 'y', gesto: [] },
  ] }, PASSI_DELLA_CORSA).join('\n');
  assert.match(errori, /minuscole/);
  assert.match(errori, /passo sconosciuto «vola»/);
  assert.match(errori, /primo passo deve essere «avvio»/);
  assert.match(errori, /nome ripetuto/);
  assert.match(errori, /almeno un passo/);
  assert.deepEqual(erroriScenari(null, []), ['manca l\'elenco «scenari»']);
});

test('i messaggi a tempo (orologio, fuoco, frame) si contano a parte: per canale intero o per canale e tipo', () => {
  const canali = { 'filo:message/get_history': 5, 'filo:message/sistema_stato': 3, 'shell:rettangoli-schede': 7, 'tabs:open': 1 };
  assert.deepEqual(dividiMessaggi(canali, SCENARI.messaggiDelTempo), { messaggi: 6, messaggiDelTempo: 10 });
  assert.deepEqual(dividiMessaggi(canali, ['filo:message']), { messaggi: 8, messaggiDelTempo: 8 });
  assert.deepEqual(dividiMessaggi(canali, []), { messaggi: 16, messaggiDelTempo: 0 });
  assert.match(erroriScenari({ messaggiDelTempo: 'x', scenari: [] }, []).join('\n'), /messaggiDelTempo/);
});

test('scegliere gli scenari per nome: tutti senza nomi, errore con l\'elenco per un nome che non c\'è', () => {
  assert.equal(scegliScenari(SCENARI, []).scenari.length, SCENARI.scenari.length);
  assert.deepEqual(scegliScenari(SCENARI, ['avvio', '']).scenari.map((s) => s.nome), ['avvio']);
  assert.match(scegliScenari(SCENARI, ['boh']).errore, /Scenario sconosciuto: boh\. Noti: avvio/);
});

test('mediana ed errore della mediana: un valore storto non sposta la fascia', () => {
  assert.equal(mediana([3, 1, 2]), 2);
  assert.equal(mediana([4, 1, 2, 3]), 2.5);
  assert.ok(Number.isNaN(mediana([])));
  assert.equal(erroreRelativo([100, 100, 100]), 0);
  const conStorto = erroreRelativo([100, 101, 99, 100, 400]);
  assert.ok(conStorto < 0.02, `fascia ${conStorto}`);
});

test('le ripetizioni bastano quando il rumore del tempo sta sotto il 5%, mai sotto il minimo né oltre il massimo', () => {
  const regole = { min: 3, max: 8, rumore: 0.05 };
  assert.equal(bastano([500, 501], regole), false);
  assert.equal(bastano([500, 501, 499], regole), true);
  assert.equal(bastano([300, 700, 500], regole), false);
  assert.equal(bastano([300, 700, 500, 900, 200, 650, 420, 380], regole), true);
});

test('un conteggio identico nelle due passate è esatto; uno che cambia segna lo scenario non deterministico', () => {
  assert.deepEqual(riassumiNumero('richieste', [40, 40], [40, 40]), { valore: 40, fascia: 0, esatto: true });
  assert.equal(riassumiNumero('nodi', [1500, 1500], [1500, 1520]).esatto, undefined, 'gli elementi del DOM hanno una fascia, non un valore esatto');
  const storto = riassumiNumero('messaggi', [30, 30], [30, 31]);
  assert.equal(storto.esatto, false);
  assert.deepEqual(storto.instabile, [30, 31]);
  const s = riassumiScenario(passata(3), passata(3, (i) => (i === 1 ? { messaggi: 33 } : {})));
  assert.deepEqual(s.instabili, ['messaggi']);
  assert.match(testoEsito({ commit: 'abc', scenari: { download: s } }), /NON DETERMINISTICO[\s\S]*Scenari non deterministici, da correggere: download \(messaggi\)/);
});

test('la fascia dei tempi è la più larga fra errore della mediana e distanza fra le passate', () => {
  const vicine = riassumiNumero('tempoMs', [500, 505, 495], [500, 504, 496]);
  assert.ok(vicine.fascia > 0 && vicine.fascia < 0.05, `fascia ${vicine.fascia}`);
  const lontane = riassumiNumero('tempoMs', [500, 501, 499], [560, 561, 559]);
  assert.ok(lontane.fascia >= 0.1, `le passate distano il 12%: fascia ${lontane.fascia}`);
});

test('due corse sullo stesso commit: tutto uguale, il passo non migliora niente', () => {
  const righe = confronta(esitoDa(), esitoDa());
  // I numeri dei passi «Misurato» ci sono solo negli scenari che scrivono o scorrono.
  assert.ok(righe.length >= NUMERI.length - 5);
  assert.deepEqual(righe.filter((r) => r.verdetto !== 'uguale'), []);
  assert.equal(regolaDelPasso(righe).esito, 'invariato');
});

test('regressione finta dei conteggi: uno script in più nella pagina Download si vede, anche di pochi byte', () => {
  const righe = confronta(esitoDa(), esitoDa({ richieste: 41, byteScript: 600_120 }));
  const peggio = righe.filter((r) => r.verdetto === 'peggio').map((r) => r.chiave);
  assert.deepEqual(peggio.sort(), ['byteScript', 'richieste']);
  const passo = regolaDelPasso(righe);
  assert.equal(passo.esito, 'peggiora');
  assert.notEqual(passo.uscita, 0);
});

test('regressione finta dei tempi: 100 ms in più nel gestore di un clic escono dal rumore', () => {
  const righe = confronta(esitoDa(), esitoDa((i) => ({ tempoMs: 600 * (1 + ((i % 5) - 2) * 0.01) })));
  assert.deepEqual(righe.filter((r) => r.verdetto !== 'uguale').map((r) => [r.chiave, r.verdetto]), [['tempoMs', 'peggio']]);
  assert.equal(regolaDelPasso(righe).esito, 'peggiora');
});

test('regressione finta della memoria: un array grande tenuto in memoria esce dal rumore', () => {
  const righe = confronta(esitoDa(), esitoDa((i) => ({ heapPagineKB: 38_000 * (1 + ((i % 5) - 2) * 0.002) })));
  assert.deepEqual(righe.filter((r) => r.verdetto !== 'uguale').map((r) => [r.chiave, r.verdetto]), [['heapPagineKB', 'peggio']]);
});

test('uno scenario corso da una parte sola non si confronta, e il testo lo dice', () => {
  const a = { scenari: { ...esitoDa().scenari, ...esitoDa({}, 'avvio').scenari } };
  const b = esitoDa({ richieste: 41 });
  const righe = confronta(a, b);
  assert.deepEqual([...new Set(righe.map((r) => r.scenario))], ['download']);
  assert.deepEqual(scenariSpaiati(a, b), ['avvio']);
  assert.match(testoConfronto(righe, { spaiati: scenariSpaiati(a, b) }), /Corsi da una parte sola, non confrontati: avvio\./);
});

test('una differenza dentro la fascia, o sotto il minimo assoluto, è uguale', () => {
  const a = { valore: 500, fascia: 0.04 };
  assert.equal(verdettoNumero('tempoMs', a, { valore: 515, fascia: 0.04 }), 'uguale');
  // Lo stesso albero contro sé stesso: ricalcoli -1,1% e heap del main -2,4% con fasce strette sono ancora rumore.
  assert.equal(verdettoNumero('stili', { valore: 1573, fascia: 0.002 }, { valore: 1556, fascia: 0.003 }), 'uguale');
  assert.equal(verdettoNumero('heapMainKB', { valore: 56_100, fascia: 0.01 }, { valore: 54_800, fascia: 0.012 }), 'uguale');
  // Le fasce dei due lati si sommano: 10% di differenza con due fasce dell'8% è rumore fra due corse.
  assert.equal(verdettoNumero('scriptMs', { valore: 288, fascia: 0.083 }, { valore: 259, fascia: 0.06 }), 'uguale');
  assert.equal(verdettoNumero('tempoMs', a, { valore: 560, fascia: 0.04 }), 'peggio');
  assert.equal(verdettoNumero('tempoMs', a, { valore: 440, fascia: 0.04 }), 'meglio');
  assert.equal(verdettoNumero('tempoMs', { valore: 2, fascia: 0 }, { valore: 6, fascia: 0 }), 'uguale');
  assert.equal(verdettoNumero('richieste', { valore: 40, fascia: 0, esatto: true }, { valore: 39, fascia: 0, esatto: true }), 'meglio');
  assert.equal(verdettoNumero('tempoMs', null, a), 'non confrontabile');
});

test('miglioramento finto con peggioramento altrove: il confronto dice che non è senza compromessi', () => {
  const righe = confronta(esitoDa(), esitoDa((i) => ({ tempoMs: 400 * (1 + ((i % 5) - 2) * 0.01), heapPagineKB: 38_000 })));
  const passo = regolaDelPasso(righe);
  assert.equal(passo.esito, 'compromesso');
  assert.equal(passo.uscita, 3);
  const testo = testoConfronto(righe, { etichettaA: 'main', etichettaB: 'ramo' });
  assert.match(testo, /Non è un passo senza compromessi/);
  assert.match(testo, /Decidi tu, con questi numeri, e scrivi la scelta nel report: non è una domanda per l'owner/);
  assert.match(testo, /meglio\s+dal gesto al frame: 500 ms → 400 ms \(-20%\)/);
  assert.match(testo, /peggio\s+heap JS delle pagine: 29\.3 MB → 37\.1 MB/);
});

test('un passo che migliora e non peggiora niente è senza compromessi, con uscita 0', () => {
  const righe = confronta(esitoDa(), esitoDa({ richieste: 38, byteScript: 550_000 }));
  const passo = regolaDelPasso(righe);
  assert.deepEqual([passo.esito, passo.uscita], ['senza-compromessi', 0]);
  assert.match(testoConfronto(righe), /Passo senza compromessi/);
});

test('il registro di GitHub porta una riga per scenario e se ne rilegge lo stesso confronto', () => {
  const esito = { commit: 'a'.repeat(40), piattaforma: 'win32-x64', durataMs: 1234, scenari: {
    ...esitoDa().scenari, ...esitoDa({}, 'avvio').scenari,
  } };
  const righe = righeRegistro(esito);
  assert.equal(righe.length, 2);
  const log = righe.map((r) => `2026-12-14T10:00:00.0000000Z ${r}`).join('\n') + '\naltro rumore\n[registro-banco] {rotto';
  const riletto = leggiRegistro(log);
  assert.equal(riletto.commit, esito.commit);
  assert.deepEqual(Object.keys(riletto.scenari).sort(), ['avvio', 'download']);
  assert.equal(riletto.scenari.download.numeri.richieste.esatto, true);
  assert.deepEqual(confronta(esito, riletto).filter((r) => r.verdetto !== 'uguale'), []);
  assert.equal(leggiRegistro('niente qui'), null);
});

test('il banco gira in GitHub a ogni fusione su main, su Windows, e lo storico legge proprio quel lavoro', () => {
  const yml = readFileSync(fileURLToPath(new URL('../../.github/workflows/banco.yml', import.meta.url)), 'utf8');
  assert.match(yml, /push:\s*\n\s*branches: \[main\]/);
  assert.match(yml, /\n {2}banco:\n {4}runs-on: windows-latest/);
  assert.match(yml, /node scripts\/banco\.mjs --registro/);
  assert.doesNotMatch(yml, /contents: write|secrets\./, 'il banco non scrive nel repo e non usa segreti');
  const storicoJs = readFileSync(fileURLToPath(new URL('../../scripts/banco-storico.mjs', import.meta.url)), 'utf8');
  assert.match(storicoJs, /workflows\/banco\.yml\/runs/);
  assert.ok(storicoJs.includes("/^banco( \\(|$)/"), "lo storico legge i registri di tutte le parti");
  assert.match(yml, /name: banco \(\$\{\{ matrix\.parte \}\}\)/);
  assert.match(yml, /--parte \$\{\{ matrix\.parte \}\}/, 'senza la parte ogni macchina correrebbe tutto');
});

test('le parti coprono ogni scenario una volta sola, e gli esiti di più macchine tornano uno', () => {
  const s = Array.from({ length: 19 }, (_, i) => ({ nome: `s${i}` }));
  const parti = [1, 2, 3, 4, 5].map((i) => parteDegliScenari(s, `${i}/5`).map((x) => x.nome));
  assert.deepEqual(parti.flat().sort(), s.map((x) => x.nome).sort());
  assert.equal(parteDegliScenari(s, ''), s, 'senza parte: tutti');
  const uno = { commit: 'c', durataMs: 5, scenari: { b: 1 }, guasti: { x: 'rotto' } };
  const due = { commit: 'c', durataMs: 9, scenari: { a: 2 } };
  assert.deepEqual(unisciEsiti([uno, due], ['a', 'b']), { commit: 'c', durataMs: 9, scenari: { a: 2, b: 1 }, guasti: { x: 'rotto' } });
  assert.deepEqual(Object.keys(unisciEsiti([uno, due], ['a', 'b']).scenari), ['a', 'b']);
  assert.equal(unisciEsiti([]), null);
});

test('lo storico dice l\'andamento per scenario e quale fusione ha peggiorato cosa', () => {
  const corse = [
    { commit: '1111111111aa', quando: '2026-12-01', esito: esitoDa() },
    { commit: '2222222222bb', quando: '2026-12-02', esito: esitoDa(), fusione: 'merge-gate: #900' },
    { commit: '3333333333cc', quando: '2026-12-03', esito: esitoDa({ byteScript: 700_000 }), fusione: 'merge-gate: #901' },
  ];
  const s = storico(corse);
  assert.equal(s.corse, 3);
  assert.equal(s.peggioramenti.length, 1);
  assert.equal(s.peggioramenti[0].a, '3333333333cc');
  const testo = testoStorico(s);
  assert.match(testo, /byte di script: 585\.9 KB → 585\.9 KB → 683\.6 KB/);
  assert.match(testo, /3333333333 merge-gate: #901 \(dopo 2222222222\)\n {4}download, byte di script/);
  assert.equal(testoStorico(storico([])), 'Nessuna corsa del banco nello storico.');
});

test('nello storico la deriva fra macchine di GitHub non diventa un peggioramento, un salto vero sì', () => {
  // Tempi che ballano del 10% da una corsa all'altra, poi un salto del 40%: solo il salto è una fusione che peggiora.
  const tempi = [500, 550, 500, 545, 505, 700];
  const corse = tempi.map((t, i) => ({ commit: `c${i}`, esito: esitoDa((k) => ({ tempoMs: t * (1 + ((k % 5) - 2) * 0.005) })) }));
  const s = storico(corse);
  assert.ok(s.derive.download.tempoMs > 0.1, `deriva ${s.derive.download.tempoMs}`);
  assert.deepEqual(s.peggioramenti.map((p) => [p.a, p.righe.map((r) => r.chiave)]), [['c5', ['tempoMs']]]);
  assert.deepEqual(storico(corse.slice(0, 3)).derive, {}, 'con meno di quattro corse niente deriva');
});
