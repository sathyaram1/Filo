// I punti del redattore entrano nel registro dell'albero che si pubblica (SPEC-MANUTENTORE § 8), quelli delle versioni
// vecchie ogni volta; senza punti la versione esce senza riquadro, e di notte parte l'allarme. In fondo, i tre lavori di release.yml che la chiedono (il numero
// entra come variabile, perché quel passo ha la parola della costruzione).

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { promisify } from 'node:util';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { CHIAVE_ALLARME, PUNTI_MAX, SEGNALAZIONI_MAX, segnalazioneValida, applicaNovita, chiediNovita, impronta, leggiNote, main } from '../../scripts/release-novita.mjs';

const note = (testo) => (leggiNote(testo) || {}).note;

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

// #3367: la pubblicazione porta una copia della forma (gira da sola sull'albero di un tag): risponde come la regola
// del registro e del server, SN_NOVITA_FUSIONE.segnalazioneValida, su ogni forma e al tetto.
test('la forma del numero della pubblicazione è quella della regola sola, caso per caso', () => {
  createRequire(import.meta.url)(join(ROOT, 'src', 'shared', 'novitaFusione.js'));
  const NF = globalThis.SN_NOVITA_FUSIONE;
  assert.equal(SEGNALAZIONI_MAX, NF.SEGNALAZIONI_MAX);
  const serie = (n, da = 1) => Array.from({ length: n }, (_, i) => i + da);
  const casi = [
    1, 1956, 0, -3, 1.5, NaN, Infinity, '12', '#12', null, undefined, true, {}, [],
    [1], [1956, 1960], [1956, 1956], [0], [-1], [1.5], ['12'], [1, '2'], [null], [[1]],
    serie(NF.SEGNALAZIONI_MAX), serie(NF.SEGNALAZIONI_MAX + 1), serie(NF.SEGNALAZIONI_MAX - 1, 100),
  ];
  createRequire(import.meta.url)(join(ROOT, 'src', 'shared', 'patchNotes.js'));
  const PN = globalThis.SN_PATCH_NOTES;
  for (const c of casi) {
    assert.equal(segnalazioneValida(c), NF.segnalazioneValida(c), `pubblicazione: ${JSON.stringify(c)}`);
    assert.equal(PN.segnalazioneValida(c), NF.segnalazioneValida(c), `registro: ${JSON.stringify(c)}`);
  }
  assert.equal(PN.SEGNALAZIONI_MAX, NF.SEGNALAZIONI_MAX);
});
const FILE = join(ROOT, 'src', 'shared', 'patchNotes.js');
// In cima un blocco della prova, con tre righe: quello di main appena aperto ne ha una o nessuna, e senza righe
// già lette non c'è riscrittura parziale da provare (verifica #1959 giro 6).
const VERO = readFileSync(FILE, 'utf8');
const IN_CIMA = `{\n      version: '99.0.1', date: '2026-11-02',\n      features: ['Prima riga della prova.', { testo: 'Seconda, con la sua segnalazione.', segnalazione: 1956 }],\n      fixes: ['Una correzione della prova.'],\n    },\n    `;
const PRIMO = VERO.indexOf('{', VERO.indexOf('const NOTES = ['));
const SORGENTE = VERO.slice(0, PRIMO) + IN_CIMA + VERO.slice(PRIMO);
const NOTE = note(SORGENTE);
const TOP = NOTE[0];
const VECCHIO = NOTE[5];
const righeDi = (b) => [...(b.features || []), ...(b.fixes || [])];

describe('applicaNovita sul registro vero', () => {
  test('l’impronta è quella che la pagina Novità salva', () => {
    createRequire(import.meta.url)(FILE);
    for (const r of [...righeDi(TOP), ...righeDi(VECCHIO), 'a', '', { testo: 'x', segnalazione: 3 }]) {
      assert.equal(impronta(r), globalThis.SN_PATCH_NOTES.impronta(r));
    }
  });

  test('la riscrittura prende il posto delle righe lette; una riga fusa dopo resta; gli altri blocchi non cambiano', () => {
    const lette = righeDi(TOP).slice(1);
    const tardiva = righeDi(TOP)[0];
    const r = applicaNovita(SORGENTE, [{
      versione: TOP.version,
      features: ['Riga con "virgolette", \\ barra,   e `apici`.', { testo: 'Con la sua segnalazione.', segnalazione: 1956 }],
      fixes: ['Una correzione.'],
      originali: lette.map(impronta),
    }]);
    assert.equal(r.ok, true, r.reason);
    assert.deepEqual(r.applicate, [TOP.version]);
    const dopo = note(r.testo);
    assert.equal(dopo.length, NOTE.length);
    const tardivaIn = TOP.features.includes(tardiva) ? 'features' : 'fixes';
    assert.deepEqual(dopo[0][tardivaIn].at(-1), tardiva, 'la riga che il redattore non ha visto resta in coda');
    assert.deepEqual(dopo[0].features.slice(0, 2), ['Riga con "virgolette", \\ barra,   e `apici`.', { testo: 'Con la sua segnalazione.', segnalazione: 1956 }]);
    assert.equal(dopo[0].fixes[0], 'Una correzione.');
    assert.equal(dopo[0].date, TOP.date);
    assert.deepEqual(dopo.slice(1), NOTE.slice(1));
  });

  // #2270: la riga di un pacchetto porta l'elenco dei numeri, uno per segnalazione assorbita.
  test('una riga con l’elenco delle segnalazioni si scrive e si rilegge uguale; un elenco storto no', () => {
    const r = applicaNovita(SORGENTE, [{ versione: TOP.version, features: [{ testo: 'Il menu si apre.', segnalazione: [1956, 1960] }], fixes: [], originali: righeDi(TOP).map(impronta) }]);
    assert.equal(r.ok, true, r.reason);
    assert.match(r.testo, /\{ testo: "Il menu si apre\.", segnalazione: \[1956, 1960\] \}/);
    assert.deepEqual(note(r.testo)[0].features[0], { testo: 'Il menu si apre.', segnalazione: [1956, 1960] });
    createRequire(import.meta.url)(FILE);
    const MAX = globalThis.SN_PATCH_NOTES.SEGNALAZIONI_MAX;
    assert.equal(SEGNALAZIONI_MAX, MAX, 'il tetto della pubblicazione è quello del registro');
    const piena = Array.from({ length: MAX }, (_, i) => i + 1);
    const p = applicaNovita(SORGENTE, [{ versione: TOP.version, features: [{ testo: 'X.', segnalazione: piena }], fixes: [], originali: righeDi(TOP).map(impronta) }]);
    assert.deepEqual(note(p.testo)[0].features[0], { testo: 'X.', segnalazione: piena }, 'al tetto la riga entra intera');
    for (const storta of [[1956, 1956], [], [0], Array.from({ length: MAX + 1 }, (_, i) => i + 1)]) {
      const s = applicaNovita(SORGENTE, [{ versione: TOP.version, features: [{ testo: 'X.', segnalazione: storta }], fixes: [], originali: [] }]);
      // Solo la riga della prova: il registro vero può già avere righe di pacchetto con l'elenco.
      assert.equal(s.ok === true && /testo: "X\.", segnalazione: \[/.test(s.testo || ''), false, JSON.stringify(storta));
    }
  });

  test('i punti scelti si aggiungono al blocco e le righe dei worker restano com’erano; più di cinque non entrano', () => {
    createRequire(import.meta.url)(FILE);
    assert.equal(PUNTI_MAX, globalThis.SN_PATCH_NOTES.PUNTI_MAX, 'il tetto della pubblicazione è quello del registro');
    const conApri = SORGENTE.replace("segnalazione: 1956 }],\n      fixes: ['Una correzione", "segnalazione: 1956, apri: 'filo://board/board.html' }],\n      fixes: ['Una correzione");
    assert.notEqual(conApri, SORGENTE);
    const punti = [{ testo: 'La più grossa.', segnalazione: 1956 }, 'Un’altra.'];
    const r = applicaNovita(conApri, [{ versione: TOP.version, features: [], fixes: [], punti, originali: righeDi(TOP).map(impronta) }]);
    assert.equal(r.ok, true, r.reason);
    const dopo = note(r.testo);
    assert.deepEqual(dopo[0], { ...note(conApri)[0], punti });
    assert.equal(dopo[0].features[1].apri, 'filo://board/board.html');
    assert.deepEqual(dopo.slice(1), NOTE.slice(1));
    assert.deepEqual(note(applicaNovita(SORGENTE, [{ versione: TOP.version, punti: [] }]).testo)[0].punti, [], 'giornata senza niente da usare');
    const sei = applicaNovita(SORGENTE, [{ versione: TOP.version, punti: ['1', '2', '3', '4', '5', '6'] }]);
    assert.deepEqual(sei.applicate, []);
    assert.equal(sei.testo, SORGENTE);
  });

  // #4295: fra una notte e l'altra le uscite immediate consumano i numeri, e una notte può uscire senza righe sue.
  test('i punti di una versione uscita senza blocco ne aprono uno al suo posto, con l’importanza e il mese che riassume', () => {
    createRequire(import.meta.url)(FILE);
    const altrove = righeDi(NOTE[3]).map(impronta);
    const consegna = { versione: '99.0.2', punti: ['Uno.', { testo: 'Due.', segnalazione: 1956 }], importanza: [5, 2], riassume: '99.0.0', originali: altrove, at: '2026-11-03T04:00:00.000Z' };
    const r = applicaNovita(SORGENTE, [consegna, { versione: '99.0.3', punti: ['Futura.'] }], { versione: '99.0.2' });
    assert.equal(r.ok, true, r.reason);
    assert.deepEqual(r.applicate, ['99.0.2']);
    assert.deepEqual(r.saltate.map((s) => s.versione), ['99.0.3'], 'una versione dopo quella che si costruisce no');
    const dopo = note(r.testo);
    assert.deepEqual(dopo[0], { version: '99.0.2', date: '2026-11-03', riassume: '99.0.0', punti: [{ testo: 'Uno.', importanza: 5 }, { testo: 'Due.', segnalazione: 1956, importanza: 2 }] });
    assert.deepEqual(dopo.slice(1), NOTE);
    // Due blocchi nuovi nello stesso posto, e uno che c'era già: l'ordine resta dal più recente.
    const tre = applicaNovita(SORGENTE, [{ versione: TOP.version, punti: ['c'] }, { versione: '99.0.2', punti: ['b'] }, { versione: '99.0.3', punti: ['a'] }], { versione: '99.0.3' });
    assert.deepEqual(note(tre.testo).slice(0, 4).map((b) => [b.version, b.punti]), [['99.0.3', ['a']], ['99.0.2', ['b']], [TOP.version, ['c']], [NOTE[1].version, undefined]]);
    // Una riga ritoccata dopo l'uscita non toglie i punti di quella versione a chi la salta.
    const vecchi = applicaNovita(SORGENTE, [{ versione: VECCHIO.version, punti: ['Vecchio.'], originali: [impronta('Com’era prima del ritocco.')] }], { versione: TOP.version });
    assert.deepEqual(vecchi.applicate, [VECCHIO.version]);
  });

  test('le versioni vecchie tornano riscritte a ogni costruzione; senza impronte la riscrittura copre il blocco', () => {
    const r = applicaNovita(SORGENTE, [{ versione: VECCHIO.version, features: ['Vecchia, riscritta.'], fixes: [] }]);
    assert.equal(r.ok, true, r.reason);
    const dopo = note(r.testo);
    assert.deepEqual({ features: dopo[5].features, fixes: dopo[5].fixes }, { features: ['Vecchia, riscritta.'], fixes: [] });
    assert.deepEqual(dopo.filter((_, i) => i !== 5), NOTE.filter((_, i) => i !== 5));
  });

  test('una riscrittura che ha letto righe che questo albero non ha (fuse dopo il commit provato) non si mette', () => {
    const r = applicaNovita(SORGENTE, [{ versione: TOP.version, fixes: ['Racconta anche la riga che qui non c’è.'], originali: [...righeDi(TOP), 'Riga fusa dopo il commit provato.'].map(impronta) }]);
    assert.equal(r.ok, true);
    assert.deepEqual(r.applicate, []);
    assert.equal(r.testo, SORGENTE);
    assert.equal(r.saltate[0].copreAltro, true);
    assert.match(r.saltate[0].perche, /copre 1 righe che questo albero non ha/);
  });

  test('una versione che l’albero non ha, o una riscrittura malformata, si salta e il testo resta quello', () => {
    const r = applicaNovita(SORGENTE, [
      { versione: '9.9.9', fixes: ['Futura.'] },
      { versione: TOP.version, features: [{ testo: 'Senza numero.' }] },
      { versione: TOP.version, features: [''] },
      { versione: '<script>', fixes: ['x'] },
      { versione: TOP.version, features: [], fixes: [] },
      null,
    ]);
    assert.equal(r.ok, true);
    assert.deepEqual(r.applicate, []);
    assert.equal(r.testo, SORGENTE);
    assert.equal(r.saltate.length, 6);
    assert.match(r.saltate[0].perche, /non c’è in questo albero/);
  });

  test('il registro si legge come dato, senza eseguirlo: uguale a quello che carica l’app, e niente oltre ai letterali', () => {
    createRequire(import.meta.url)(FILE);
    assert.deepEqual(note(VERO), JSON.parse(JSON.stringify(globalThis.SN_PATCH_NOTES.NOTES)));
    const letti = note("const NOTES = [\n  // c\n  { version: '1.0.0', 'date': \"x\", features: ['}', '\\u00e8\\x41\\u{1F600}\\n'], /* } */ fixes: [`t`, -1.5, true, null], },\n];");
    assert.deepEqual(letti, [{ version: '1.0.0', date: 'x', features: ['}', 'èA😀\n'], fixes: ['t', -1.5, true, null] }]);
    for (const cattivo of [
      "const NOTES = [{ version: '1.0.0', features: [process.env.FILO_BUILD_PASSPHRASE] }];",
      "const NOTES = [{ version: '1.0.0', features: [`${process.env.X}`] }];",
      "const NOTES = [{ version: '1.0.0', features: ['a' + 'b'] }];",
      "const NOTES = [{ version: '1.0.0', features: [(() => 'x')()] }];",
      "const NOTES = [{ __proto__: { version: '1.0.0' } }];",
      "const NOTES = [{ version: '1.0.0', features: ['aperta] }];",
      'const ALTRO = [];',
    ]) assert.equal(leggiNote(cattivo), null, cattivo);
    assert.equal(applicaNovita('const NOTES = [;', [{ versione: TOP.version, fixes: ['x'] }]).ok, false);
  });
});

describe('chiediNovita', () => {
  const risposta = (status, body) => async () => ({ status, json: async () => body });

  test('esiti con un nome, mai un’eccezione', async () => {
    const tutte = [{ versione: TOP.version, features: ['a'], fixes: [] }];
    assert.deepEqual(await chiediNovita({ passphrase: 'p', versione: TOP.version, fetchImpl: risposta(200, { ok: true, novita: tutte[0], tutte }) }), { outcome: 'done', novita: tutte[0], tutte, troncato: 0, redattoreAcceso: false, notte: false });
    assert.deepEqual((await chiediNovita({ passphrase: 'p', versione: TOP.version, fetchImpl: risposta(200, { ok: true, novita: tutte[0] }) })).tutte, tutte, 'un server di prima manda solo la sua');
    assert.equal((await chiediNovita({ passphrase: 'p', versione: TOP.version, fetchImpl: risposta(200, { ok: false, reason: 'bad_passphrase' }) })).outcome, 'denied');
    assert.equal((await chiediNovita({ passphrase: 'p', versione: TOP.version, fetchImpl: risposta(404, {}) })).outcome, 'not_deployed');
    assert.equal((await chiediNovita({ passphrase: 'p', versione: TOP.version, fetchImpl: async () => { throw new Error('fetch failed'); } })).outcome, 'unreachable');
    assert.equal((await chiediNovita({ versione: TOP.version })).outcome, 'no_passphrase');
    const appeso = await chiediNovita({ passphrase: 'p', versione: TOP.version, attesaMs: 50, fetchImpl: (_, o) => new Promise((_r, no) => o.signal.addEventListener('abort', () => no(new Error('aborted')))) });
    assert.deepEqual(appeso, { outcome: 'unreachable', reason: 'nessuna risposta in 0 s' });
  });
});

describe('come la lancia la pubblicazione', () => {
  async function server(rispondi) {
    const corpi = [];
    const s = createServer((req, res) => {
      let b = '';
      req.on('data', (c) => { b += c; });
      req.on('end', () => {
        corpi.push(JSON.parse(b || '{}'));
        const [status, body] = rispondi();
        res.writeHead(status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(body));
      });
    });
    await new Promise((r) => s.listen(0, '127.0.0.1', r));
    return { url: `http://127.0.0.1:${s.address().port}`, corpi, chiudi: () => new Promise((r) => s.close(r)) };
  }
  function progetto() {
    const dir = cartellaTemporanea('release-novita-');
    mkdirSync(join(dir, 'src', 'shared'), { recursive: true });
    writeFileSync(join(dir, 'src', 'shared', 'patchNotes.js'), SORGENTE);
    return dir;
  }

  test('dallo strumento copiato fuori dalla copia di lavoro: chiede la versione senza «v» e riscrive il registro di quella cartella', async () => {
    const riscrittura = { versione: TOP.version, features: ['Tutto nuovo.'], fixes: [], originali: righeDi(TOP).map(impronta) };
    const s = await server(() => [200, { ok: true, novita: riscrittura, tutte: [riscrittura] }]);
    const dir = progetto();
    const strumenti = cartellaTemporanea('strumenti-');
    try {
      for (const f of ['release-novita.mjs', 'build-alarm.mjs']) copyFileSync(join(ROOT, 'scripts', f), join(strumenti, f));
      const { stdout } = await promisify(execFile)(process.execPath, [join(strumenti, 'release-novita.mjs'), `v${TOP.version}`], {
        cwd: dir, env: { ...process.env, FILO_ROUTINE_API: s.url, FILO_BUILD_PASSPHRASE: 'parola' },
      });
      assert.deepEqual(s.corpi, [{ passphrase: 'parola', versione: TOP.version }]);
      const dopo = note(readFileSync(join(dir, 'src', 'shared', 'patchNotes.js'), 'utf8'));
      assert.deepEqual({ features: dopo[0].features, fixes: dopo[0].fixes }, { features: ['Tutto nuovo.'], fixes: [] });
      assert.match(stdout, /riscritte dal redattore/);
    } finally { await s.chiudi(); togliCartella(dir); togliCartella(strumenti); }
  });

  test('server giù, parola sbagliata o senza parola: esce 0, il registro resta quello e l’avviso lo dice', async () => {
    const s = await server(() => [200, { ok: false, reason: 'bad_passphrase' }]);
    const dir = progetto();
    const righe = [];
    const log = console.log;
    console.log = (t) => righe.push(String(t));
    const allarmi = [];
    const allarme = async (...a) => { allarmi.push(a); };
    try {
      assert.equal(await main([TOP.version], { cwd: dir, env: { FILO_BUILD_PASSPHRASE: ' p\n' }, url: s.url, allarme }), 0);
      assert.equal(await main([TOP.version], { cwd: dir, env: { FILO_BUILD_PASSPHRASE: 'p' }, url: 'http://127.0.0.1:9/releaseNovita', allarme }), 0);
      assert.equal(await main([TOP.version], { cwd: dir, env: {}, url: s.url, allarme }), 0);
      assert.equal(await main(['vecchia'], { cwd: dir, env: { FILO_BUILD_PASSPHRASE: 'p' }, url: s.url, allarme }), 0);
    } finally { console.log = log; await s.chiudi(); }
    try {
      assert.deepEqual(s.corpi, [{ passphrase: 'p', versione: TOP.version }], 'gli spazi ai bordi della parola non la rendono sbagliata (#3487)');
      assert.equal(allarmi.length, 4, 'ogni guasto apre un allarme');
      for (const [, testo, chiavi] of allarmi) { assert.deepEqual(chiavi, [CHIAVE_ALLARME]); assert.match(testo, /punti scelti dal redattore/); }
      assert.equal(readFileSync(join(dir, 'src', 'shared', 'patchNotes.js'), 'utf8'), SORGENTE);
      assert.equal(righe.length, 4);
      for (const r of righe) assert.match(r, /^::warning::novità: .*La versione esce senza riquadro\.$/);
      assert.match(righe[0], /parola d’ordine/);
      assert.match(righe[2], /manca FILO_BUILD_PASSPHRASE/);
    } finally { togliCartella(dir); }
  });

  test('di notte chiede i punti, e quelli che mancano aprono un allarme; un’uscita immediata non li chiede, e il registro dice quale dei due', async () => {
    let risposta = {};
    const s = await server(() => [200, { ok: true, novita: null, tutte: [], ...risposta }]);
    const dir = progetto();
    const log = console.log;
    let righe = [];
    console.log = (t) => righe.push(String(t));
    const prova = async (r, { evento = 'schedule', notte = true, stabile = '' } = {}) => {
      risposta = r;
      righe = [];
      const allarmi = [];
      assert.equal(await main([TOP.version, ...(notte ? ['--notte'] : [])], { cwd: dir, env: { FILO_BUILD_PASSPHRASE: 'p', GITHUB_EVENT_NAME: evento, STABILE: stabile }, url: s.url, allarme: async (...a) => { allarmi.push(a); } }), 0);
      assert.equal(s.corpi.at(-1).notte, notte ? true : undefined);
      return [allarmi.length, righe.at(-1)];
    };
    try {
      const [n, detto] = await prova({ redattoreAcceso: true });
      assert.equal(n, 1);
      assert.match(detto, /il redattore non ha consegnato: nessun riquadro/);
      const [subito, dettoSubito] = await prova({ redattoreAcceso: true }, { evento: 'workflow_dispatch', notte: false });
      assert.equal(subito, 0);
      assert.match(dettoSubito, /uscita immediata: nessun riquadro/);
      assert.equal((await prova({ redattoreAcceso: true }, { evento: 'workflow_dispatch' }))[0], 0, 'a mano può partire prima del redattore');
      assert.equal((await prova({ redattoreAcceso: true }, { stabile: 'true' }))[0], 0, 'la minor del lunedì esce fra due notti');
      assert.equal((await prova({ redattoreAcceso: false }))[0], 0);
      const punti = { versione: TOP.version, features: [], fixes: [], punti: [], originali: [] };
      const [zero, niente] = await prova({ redattoreAcceso: true, novita: punti, tutte: [punti] });
      assert.equal(zero, 0, 'zero punti è una scelta');
      assert.match(niente, /niente da raccontare/);
      const troppi = { ...punti, punti: ['1', '2', '3', '4', '5', '6'] };
      assert.equal((await prova({ redattoreAcceso: true, novita: troppi, tutte: [troppi] }))[0], 1, 'una consegna inusabile è un guasto');
    } finally { console.log = log; await s.chiudi(); togliCartella(dir); }
  });

  test('la riscrittura della versione che esce non si mette e il server lo sa, così non torna in una costruzione dopo', async () => {
    const coprealtro = { versione: TOP.version, fixes: ['Anche una riga che qui non c’è.'], originali: [impronta('Fusa dopo.')] };
    const vecchia = { versione: VECCHIO.version, features: ['Vecchia, riscritta.'], fixes: [] };
    const s = await server(() => [200, { ok: true, novita: coprealtro, tutte: [coprealtro, vecchia] }]);
    const dir = progetto();
    const log = console.log;
    console.log = () => {};
    try {
      assert.equal(await main([`v${TOP.version}`], { cwd: dir, env: { FILO_BUILD_PASSPHRASE: 'p' }, url: s.url }), 0);
    } finally { console.log = log; await s.chiudi(); }
    try {
      assert.deepEqual(s.corpi, [{ passphrase: 'p', versione: TOP.version }, { passphrase: 'p', versione: TOP.version, scarta: true }]);
      const dopo = note(readFileSync(join(dir, 'src', 'shared', 'patchNotes.js'), 'utf8'));
      assert.deepEqual(dopo[0], TOP, 'la versione che esce resta con le righe dei worker');
      assert.deepEqual(dopo[5].features, ['Vecchia, riscritta.'], 'le altre si mettono lo stesso');
    } finally { togliCartella(dir); }
  });
});

describe('release.yml', () => {
  const YML = readFileSync(join(ROOT, '.github', 'workflows', 'release.yml'), 'utf8');
  const lavoro = (nome) => {
    const i = YML.indexOf(`\n  ${nome}:\n`);
    const fine = YML.slice(i + 1).search(/\n {2}[a-z-]+:\n/);
    return YML.slice(i, fine < 0 ? undefined : i + 1 + fine);
  };

  for (const [nome, versione, costruzione, lancio, numero] of [
    ['release', 'name: Applica il numero al commit provato', 'name: Build e upload su GitHub Releases', 'node scripts/release-novita.mjs "$VERSIONE"', 'steps.bump.outputs.version'],
    ['release-mac', "name: Il codice qui e' davvero quello di questa versione", 'name: Build e upload sulla release esistente', 'node "${{ runner.temp }}/strumenti/release-novita.mjs" "$VERSIONE"', 'steps.bersaglio.outputs.versione'],
    ['release-linux', "name: Il codice qui e' davvero quello di questa versione", 'name: Build e upload sulla release esistente', 'node "${{ runner.temp }}/strumenti/release-novita.mjs" "$VERSIONE"', 'steps.bersaglio.outputs.versione'],
  ]) {
    test(`${nome}: le novità del redattore dopo il numero e prima della costruzione, con la parola della costruzione`, () => {
      const l = lavoro(nome);
      const passo = l.indexOf("name: Le novita' del redattore (in locale)");
      assert.ok(passo > l.indexOf(versione) && l.indexOf(versione) > 0, 'dopo il numero');
      assert.ok(passo < l.indexOf(costruzione), 'prima della costruzione');
      const corpo = l.slice(passo, l.indexOf('- name:', passo + 1));
      assert.ok(corpo.includes(lancio), corpo);
      assert.match(corpo, /FILO_BUILD_PASSPHRASE: \$\{\{ secrets\.FILO_BUILD_PASSPHRASE \}\}/);
      assert.ok(corpo.includes(`VERSIONE: \${{ ${numero} }}`), 'il numero entra come variabile');
      // I punti li prende la metà Windows, e solo se l'uscita non è immediata (#4295).
      assert.equal(/NOTTE: \$\{\{ \(!inputs\.solo_urgenti \|\| needs\.scegli\.outputs\.stabile == 'true'\) && '--notte' \|\| '' \}\}[\s\S]*"\$VERSIONE" \$NOTTE/.test(corpo), nome === 'release');
      assert.doesNotMatch(corpo.slice(corpo.indexOf('run:')).replaceAll('${{ runner.temp }}', ''), /\$\{\{/, 'nello script non si incolla niente: un numero scritto a mano diventerebbe un comando, accanto alla parola');
      if (nome !== 'release') assert.match(l, /cp [^\n]*scripts\/release-novita\.mjs[^\n]*scripts\/build-alarm\.mjs[^\n]*strumenti\/"/, 'senza build-alarm.mjs accanto lo strumento non parte');
      if (nome !== 'release') assert.match(l, /cp [^\n]*scripts\/release-novita\.mjs[^\n]*"\$\{\{ runner\.temp \}\}\/strumenti\/"/);
    });
  }
});
