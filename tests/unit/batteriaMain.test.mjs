// #2407 — il servizio della batteria con un computer finto: la misura, il consiglio del modello, i comandi e quello che
// ne arriva alla chat.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src');
require(join(SRC, 'shared', 'contenutoEsterno.js'));
const M = require(join(SRC, 'main', 'services', 'batteria.js'));

const MIN = 60_000;
const T = new Date(2026, 10, 11, 15, 0).getTime();
let ora;
let impostazioni;
let batteria;
let pc;
let chiesto;

// Un'ora di scarica costante: 80% → 60%, venti punti l'ora, quindi tre ore ancora.
const scarica = () => Array.from({ length: 21 }, (_, i) => [T - (60 - i * 3) * MIN, 80 - i, 'b']);

const app = (chiave, nome) => ({ chiave, nome, chiudi: chiave });
function computer() {
  let giro = 0;
  const f = {
    attuale: 'bilanciata', aperti: true, chiusi: [], sospese: [], nuclei: 4, adesso: () => ora,
    luce: 80, finestre: ['editor', 'teams'],
    davanti: async () => f.finestre,
    luminosita: async (n) => { f.luce = n; return { ok: true, luminosita: n }; },
    // Teams usa il 25% della macchina, la scheda del gioco il 20%: fra due letture passano dieci secondi.
    misura: async () => {
      giro += 1;
      const p = (pid, nome, cpuS, a, altro) => ({ pid, padre: 0, nome, cpuS, gpuS: 0, memoriaMB: 300, nato: T - 200 * MIN, app: a, finestre: [], ...altro });
      return { ora: 1000 + giro * 10_000, gpu: false, luminosita: f.luce, processi: [p(1, 'ms-teams', giro * 10, app('ms-teams', 'Microsoft Teams'), { finestre: ['teams'] }), p(2, 'antivirus', giro * 1, null), p(3, 'filo', 0, null), p(4, 'scheda', giro * 8, null), p(6, 'node', giro * 2, null, { padre: 3 })] };
    },
    filo: () => ({
      ora: 1000 + giro * 10_000,
      processi: [{ pid: 3, cpuS: giro * 0.4, memoriaMB: 200 }, { pid: 4, cpuS: giro * 8, memoriaMB: 500 }, { pid: 5, cpuS: 0, memoriaMB: 100 }],
      schede: [
        { id: 'a', nome: 'Gioco segreto', url: 'https://www.giochi.it/x?token=1', pid: [4], usata: T - 90 * MIN, motivo: null, davanti: false },
        { id: 'b', nome: 'Posta', url: 'https://posta.it/', pid: [5], usata: T, motivo: 'davanti', davanti: true },
      ],
    }),
    modalita: async (m = null) => { if (m) f.attuale = m; return { ok: true, attuale: f.attuale, disponibili: ['risparmio', 'bilanciata', 'prestazioni'], comandabile: true }; },
    salute: async () => ({ piena: 41, progetto: 50, cicli: 312 }),
    chiudi: async (n) => { f.chiusi.push(n); return { ok: true, chiuso: f.aperti, ...(f.sfondo ? { chiuso: false, sfondo: true } : {}) }; },
    sospendi: (id) => { f.sospese.push(id); return { ok: true }; },
  };
  return f;
}

// Una lettura del sistema a home chiusa, `min` minuti prima di T: da lì si conta chi è rimasto fermo.
async function occhiata(min) {
  ora = T - min * MIN;
  await M.livelloLetto(batteria, ora);
  await new Promise((r) => { setImmediate(r); });
  ora = T;
}

beforeEach(async () => {
  ora = T;
  impostazioni = {};
  batteria = { livello: 60, inCarica: false, collegata: false };
  globalThis.SN_STORAGE = { getSettings: async () => impostazioni, getRaw: async () => null, setRaw: async () => {} };
  globalThis.SN_SISTEMA_MAIN = { stato: () => ({ batteria }) };
  pc = computer();
  M._perProve.usaComputer(pc);
  await occhiata(180);
  M._perProve.storia(scarica());
  chiesto = [];
  M._perProve.usaModelloFinto(async (m) => { chiesto.push(m); return '{"scelta": 1, "frase": "Teams è aperto da tre ore."}'; });
});

const riga = (q, tipo) => q.consumi.righe.find((r) => r.tipo === tipo);

test('la prima lettura risponde subito con la durata, senza misurare; la misura porta consumi, modalità e salute', async () => {
  const subito = await M.comanda({ cosa: 'batteria' });
  assert.equal(subito.frase, 'Fino alle 18:00, se continui così');
  assert.equal(subito.consumi, null);
  const q = await M.comanda({ cosa: 'batteria', misura: true });
  assert.equal(q.consumi.righe.reduce((a, r) => a + r.percento, 0), 100);
  const t = riga(q, 'programma');
  assert.deepEqual([t.nome, t.azione, t.tasto, t.apertoDaMin, t.fermoDaMin], ['Microsoft Teams', 'chiudi', true, 200, 180]);
  const filo = riga(q, 'filo');
  assert.deepEqual([filo.cpu, filo.azione, filo.memoriaMB], [6, undefined, 500], 'il comando lanciato da Filo sta nella riga di Filo');
  assert.deepEqual([riga(q, 'scheda').nome, riga(q, 'scheda').azione, riga(q, 'scheda').fermaDaMin], ['Gioco segreto', 'sospendi', 90]);
  assert.equal(riga(q, 'programma').cpu, 25);
  assert.equal(q.modalita.attuale, 'bilanciata');
  assert.deepEqual(q.salute, { percento: 82, cicli: 312 });
});

test('senza batteria l\'app non c\'è, e lo dice', async () => {
  batteria = null;
  const r = await M.comanda({ cosa: 'batteria', misura: true });
  assert.equal(r.ok, false);
  assert.equal(r.errore, 'nessuna-batteria');
});

test('il consiglio lo sceglie il modello, e non più di una volta ogni pochi minuti', async () => {
  const q = await M.comanda({ consiglio: true, misura: true });
  assert.deepEqual([q.consiglio.tipo, q.consiglio.nome, q.consiglio.frase], ['chiudi', 'Microsoft Teams', 'Teams è aperto da tre ore.']);
  assert.ok(q.consiglio.minuti >= 5);
  await M.comanda({ consiglio: true });
  ora += 4 * MIN;
  await M.comanda({ consiglio: true });
  assert.equal(chiesto.length, 1);
  ora += 2 * MIN;
  await M.comanda({ consiglio: true });
  assert.equal(chiesto.length, 2);
});

test('al modello non arrivano titoli né indirizzi delle schede: solo il sito, e in busta', async () => {
  await M.comanda({ consiglio: true });
  const testo = JSON.stringify(chiesto);
  assert.match(testo, /giochi\.it/);
  assert.doesNotMatch(testo, /Gioco segreto|token=1/);
});

test('scelta zero, risposta illeggibile o fuori elenco: nessun consiglio, e nessun errore', async () => {
  for (const risposta of ['{"scelta":0,"frase":""}', 'boh', '{"scelta":99,"frase":"x"}']) {
    M._perProve.usaModelloFinto(async () => risposta);
    const q = await M.comanda({ consiglio: true });
    assert.equal(q.ok, true);
    assert.equal(q.consiglio, null, risposta);
  }
});

test('spento, in carica o col modello guasto non si chiede niente', async () => {
  impostazioni.batteriaSuggerimenti = false;
  assert.equal((await M.comanda({ consiglio: true })).consiglio, null);
  assert.equal(chiesto.length, 0);
  impostazioni.batteriaSuggerimenti = true;
  M._perProve.storia([[T - 60 * MIN, 40, 'c'], [T - 30 * MIN, 50, 'c'], [T, 60, 'c']]);
  batteria = { livello: 60, inCarica: true, collegata: true };
  assert.equal((await M.comanda({ consiglio: true })).consiglio, null);
  assert.equal(chiesto.length, 0);
  batteria = { livello: 60, inCarica: false, collegata: false };
  M._perProve.storia(scarica());
  let volte = 0;
  M._perProve.usaModelloFinto(async () => { volte += 1; throw new Error('giù'); });
  assert.equal((await M.comanda({ consiglio: true })).ok, true);
  await M.comanda({ consiglio: true });
  assert.equal(volte, 1, 'dopo un guasto aspetta prima di riprovare');
});

test('«Non adesso» toglie il consiglio e non ripropone la stessa mossa per due ore', async () => {
  await M.comanda({ consiglio: true });
  assert.equal((await M.comanda({ scarta: true })).consiglio, null);
  ora += 6 * MIN;
  const q = await M.comanda({ consiglio: true });
  assert.notEqual(q.consiglio && q.consiglio.nome, 'Microsoft Teams');
});

test('la modalità si cambia, dice com\'era prima, e il risparmio già attivo non si ripete', async () => {
  const r = await M.comanda({ modalita: 'metti il risparmio' });
  assert.deepEqual([r.ok, r.modalita, r.prima], [true, 'risparmio', 'bilanciata']);
  assert.equal((await M.comanda({ modalita: 'risparmio' })).gia, true);
  assert.equal((await M.comanda({ modalita: 'turbo' })).errore, 'modalita-ignota');
});

test('chiudere un programma: per nome detto male o per riga; quello del sistema no', async () => {
  const r = await M.comanda({ chiudi: 'teams' });
  assert.deepEqual([r.ok, r.programma, r.chiuso], [true, 'Microsoft Teams', true]);
  assert.deepEqual(pc.chiusi, ['ms-teams']);
  const q = await M.comanda({});
  assert.equal(q.consumi.righe.some((x) => x.nome === 'Microsoft Teams'), false);
  assert.equal(q.consumi.righe.reduce((a, x) => a + x.percento, 0), 100, 'tolta una riga le altre fanno ancora cento');
  assert.equal((await M.comanda({ chiudi: 'antivirus' })).errore, 'non-chiudibile');
  assert.equal((await M.comanda({ chiudi: 'photoshop' })).errore, 'nessun-programma');
  assert.equal((await M.comanda({ chiudi: true })).errore, 'nessun-programma');
});

test('un programma che resta aperto a chiedere se salvare non si dà per chiuso', async () => {
  pc.aperti = false;
  const r = await M.comanda({ chiudi: 'teams' });
  assert.equal(r.chiuso, false);
  assert.match(M.perModello(r), /ancora aperto/);
});

test('Chiudi sta sulla riga, e nei suggerimenti, solo di quello che non si usa da mezz\'ora', async () => {
  // Riportato davanti: adesso lo si usa.
  pc.finestre = ['teams', 'editor'];
  await occhiata(10);
  pc.finestre = ['editor', 'teams'];
  let q = await M.comanda({ misura: true, consiglio: true });
  assert.deepEqual([riga(q, 'programma').azione, riga(q, 'programma').tasto], ['chiudi', false], 'dal tasto destro si chiude lo stesso');
  assert.ok(riga(q, 'programma').fermoDaMin < 30);
  assert.doesNotMatch(JSON.stringify(chiesto), /chiudere il programma/);
  assert.notEqual(q.consiglio.tipo, 'chiudi');
  ora = T + 31 * MIN;
  q = await M.comanda({ misura: true });
  assert.equal(riga(q, 'programma').tasto, true);
});

test('dove non si sa cosa sta davanti niente tasto, e al modello si dice che non si sa', async () => {
  delete pc.davanti;
  M._perProve.usaComputer(pc);
  const q = await M.comanda({ misura: true, consiglio: true });
  assert.deepEqual([riga(q, 'programma').azione, riga(q, 'programma').tasto, riga(q, 'programma').fermoDaMin], ['chiudi', false, null]);
  assert.match(JSON.stringify(chiesto), /chiudere il programma Microsoft Teams, aperto da 3 ore[^:]*, e non si sa se l'utente lo sta usando/);
});

test('un programma nascosto accanto all\'orologio non si dà per chiuso, e la sua riga resta', async () => {
  pc.sfondo = true;
  const r = await M.comanda({ chiudi: 'teams' });
  assert.deepEqual([r.ok, r.chiuso, r.sfondo], [true, false, true]);
  assert.match(r.frase, /resta acceso in sottofondo/);
  assert.match(M.perModello(r), /resta acceso in sottofondo/);
  assert.equal((await M.comanda({})).consumi.righe.some((x) => x.nome === 'Microsoft Teams'), true);
});

test('il no a chi non si può chiudere o sospendere arriva prima della conferma', async () => {
  assert.equal((await M.risolvi({ chiudi: 'antivirus' })).esito.errore, 'non-chiudibile');
  for (const n of ['Filo', 'filo']) assert.equal((await M.risolvi({ chiudi: n })).esito.errore, 'sono-io');
  assert.equal((await M.risolvi({ sospendi: 'posta' })).esito.errore, 'davanti');
  assert.equal((await M.comanda({ chiudi: 'filo' })).errore, 'sono-io');
  assert.deepEqual(pc.chiusi, []);
});

test('lo schermo si abbassa dalla riga, si rimette com\'era, e in chat anche a più e meno', async () => {
  const q = await M.comanda({ misura: true });
  const s = riga(q, 'schermo');
  assert.deepEqual([s.azione, s.a, s.tasto, s.luminosita, s.rimetti], ['abbassa', 40, true, 80, undefined]);
  const r = await M.comanda({ luminosita: 40 });
  assert.deepEqual([r.ok, r.luminosita, r.prima, pc.luce], [true, 40, 80, 40]);
  assert.match(M.perModello(r), /al 40% \(prima al 80%\)/);
  const dopo = riga(await M.comanda({}), 'schermo');
  assert.deepEqual([dopo.luminosita, dopo.azione, dopo.rimetti], [40, undefined, 80]);
  assert.ok(dopo.percento < s.percento, 'lo schermo pesa subito di meno');
  assert.equal((await M.comanda({ luminosita: 'meno' })).luminosita, 20);
  assert.equal(riga(await M.comanda({}), 'schermo').rimetti, 80, 'abbassata in due volte, torna a com\'era prima della prima');
  assert.equal((await M.comanda({ luminosita: 0 })).luminosita, 5, 'mai spento');
  assert.equal((await M.comanda({ luminosita: 'più' })).luminosita, 25);
  assert.equal((await M.comanda({ luminosita: '25%' })).gia, true);
  for (const l of ['molto', '140', '-3']) assert.equal((await M.comanda({ luminosita: l })).errore, 'luminosita-ignota', l);
});

test('abbassare lo schermo può essere il suggerimento, e sparisce appena è fatto', async () => {
  M._perProve.usaModelloFinto(async (m) => { chiesto.push(m); return `{"scelta": ${/(\d)\. abbassare la luminosità dello schermo dal 80% al 40%/.exec(m[1].content)[1]}, "frase": ""}`; });
  const q = await M.comanda({ consiglio: true, misura: true });
  assert.deepEqual([q.consiglio.tipo, q.consiglio.a, q.consiglio.frase], ['luminosita', 40, 'Lo schermo è al 80% della luminosità.']);
  await M.comanda({ luminosita: 40 });
  assert.equal((await M.comanda({})).consiglio, null);
});

test('dove la luminosità non si comanda la riga non ha il tasto, il modello non la vede e in chat si dice', async () => {
  delete pc.luminosita;
  const q = await M.comanda({ consiglio: true, misura: true });
  assert.equal(riga(q, 'schermo').azione, undefined);
  assert.doesNotMatch(JSON.stringify(chiesto), /abbassare la luminosità/);
  assert.equal((await M.comanda({ luminosita: 40 })).errore, 'luce-non-comandabile');
});

test('le letture della batteria fanno la storia, la storia fa la stima, e al riavvio si ritrova', async () => {
  const disco = {};
  const nuovo = (d) => {
    globalThis.SN_STORAGE = { getSettings: async () => ({}), getRaw: async (k) => (d[k] ? JSON.parse(d[k]) : null), setRaw: async (k, v) => { d[k] = JSON.stringify(v); } };
    const f = require.resolve(join(SRC, 'main', 'services', 'batteria.js'));
    delete require.cache[f];
    const m = require(f);
    m._perProve.usaComputer(computer());
    return m;
  };
  const salvato = async () => { for (const t of attese.splice(0)) await t(); };
  const attese = [];
  const vero = globalThis.setTimeout;
  globalThis.setTimeout = (fn, ms, ...a) => (ms === M.LIMITI.SALVA_MS ? (attese.push(fn), { unref() {} }) : vero(fn, ms, ...a));
  try {
    const prima = nuovo(disco);
    assert.equal((await prima.comanda({})).durata.minuti || null, null, 'senza letture non si sa');
    // Un punto ogni tre minuti per un'ora: venti punti l'ora, tre ore ancora.
    for (let i = 0; i <= 20; i += 1) await prima.livelloLetto({ livello: 80 - i, inCarica: false, collegata: false }, T - (60 - i * 3) * MIN);
    assert.equal((await prima.comanda({})).frase, 'Fino alle 18:00, se continui così');
    await salvato();
    const dopo = nuovo(disco);
    const q = await dopo.comanda({});
    assert.equal(q.frase, 'Fino alle 18:00, se continui così');
    assert.ok(q.curva.tratti[0].punti.length > 15, 'e la curva con lei');
  } finally { globalThis.setTimeout = vero; }
});

test('sospendere una scheda, per titolo o per sito', async () => {
  assert.equal((await M.comanda({ sospendi: 'gioco segreto' })).sospesa, true);
  M._perProve.usaComputer(pc);
  assert.equal((await M.comanda({ sospendi: 'giochi.it' })).sospesa, true);
  assert.deepEqual(pc.sospese, ['a', 'a']);
});

test('prima della conferma si trova il nome vero, o si dice quali sono', async () => {
  assert.equal((await M.risolvi({ chiudi: 'teams' })).nome, 'Microsoft Teams');
  const no = await M.risolvi({ chiudi: 'photoshop' });
  assert.equal(no.esito.errore, 'nessun-programma');
  assert.deepEqual(no.esito.candidati, ['Microsoft Teams']);
});

test('alla chat: durata, modalità, salute e consumi; i nomi di altri in busta', async () => {
  const testo = M.perModello(await M.comanda({ misura: true }));
  assert.match(testo, /Batteria al 60%/);
  assert.match(testo, /Fino alle 18:00/);
  assert.match(testo, /82% di quando era nuova/);
  assert.match(testo, /Microsoft Teams: \d+%, fermo da 3 ore \(si può chiudere\)/);
  assert.match(M.durataPerChat(), /^Fino alle 18:00, se continui così \(circa 3 ore/);
});

test('ogni errore ha una frase sua, e uno sconosciuto ne ha una comunque', () => {
  for (const e of ['modalita-ignota', 'admin-modalita', 'nessuna-scheda', 'testo', 'in-uso', 'mai-visto']) assert.ok(M.frasi(e).frase.length > 10);
});
