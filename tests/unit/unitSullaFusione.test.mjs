// Gli unit sul risultato della fusione prima di chiederla (#929): l'esito dai due lati, il campo per il server, i
// tentativi quando main si muove, e la pulizia che non deve MAI attraversare il collegamento a node_modules.
// La prova vera gira su un repo finto con origin, col lanciatore vero degli unit copiato dentro.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, posix, resolve, win32 } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, collegaCartella, togliCartella } from '../helpers/percorsi.mjs';
import { pidMorto } from '../helpers/processi.mjs';
import { TETTO_ATTESA_MS } from '../helpers/attese.mjs';
import {
  decidiEsito, campoPerIlServer, chiaveTest, fileDellaChiave, testoProva, togliCollegamento, chiudiAlbero, gitIn,
  provaUnitSullaFusione, chiediConProva, provaDaRiusare, pulisciResti, TETTO_ROSSI, assicuraStoria, testoStoria,
  unitToccati, COMANDI_DI_ACTIONS, shaBlob, testoNovita, FILE_NOVITA,
} from '../../scripts/lib/unit-sulla-fusione.mjs';
import { registroDa } from '../../scripts/lib/novita-in-cima.mjs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHA = 'a'.repeat(40);

test('esito: verde, contenuto, conflitto, e un rosso si giudica solo dopo averlo riprovato su main', () => {
  assert.deepEqual(decidiEsito({ contenuto: true }), { esito: 'main_contenuto' });
  assert.equal(decidiEsito({ conflitto: ['a.js'] }).esito, 'conflitto');
  assert.deepEqual(decidiEsito({ fusione: { ok: true, rossi: [] } }), { esito: 'verde' });
  assert.deepEqual(decidiEsito({ fusione: { ok: false, rossi: ['x'] } }), { serveMain: true });
  assert.deepEqual(decidiEsito({ fusione: { ok: false, rossi: ['x'] }, main: { ok: true, rossi: [] } }),
    { esito: 'rosso_sulla_fusione', rossi: ['x'] });
});

test('esito: rosso anche su main fonde, ma non se la fusione rompe test che su main passano', () => {
  assert.equal(decidiEsito({ fusione: { ok: false, rossi: ['x'] }, main: { ok: false, rossi: ['x'] } }).esito, 'rosso_anche_su_main');
  const nuovi = decidiEsito({ fusione: { ok: false, rossi: ['x', 'y'] }, main: { ok: false, rossi: ['x'] } });
  assert.deepEqual(nuovi, { esito: 'rosso_sulla_fusione', rossi: ['y'], rossiMain: 1 });
  // Un lanciatore caduto senza elenco non si confronta: vale la regola dell'owner, main rotto non ferma.
  assert.equal(decidiEsito({ fusione: { ok: false, rossi: [] }, main: { ok: false, rossi: ['x'] } }).esito, 'rosso_anche_su_main');
});

// I percorsi li sceglie la prova: nata su Windows e verde lì, la stessa prova era rossa nei contenitori Linux (#737.3).
for (const [so, p] of [['Linux', posix], ['Windows', win32]]) {
  test(`lo stesso test rosso ha la stessa chiave in due cartelle diverse (percorsi di ${so})`, () => {
    const chiave = (file, root) => chiaveTest({ nome: 'n', file }, root, p);
    const a = chiave(p.join('/tmp/x/fusione', 'tests', 'unit', 'a.test.mjs'), '/tmp/x/fusione');
    assert.equal(a, 'tests/unit/a.test.mjs › n');
    assert.equal(a, chiave(p.join('/tmp/x/main', 'tests', 'unit', 'a.test.mjs'), '/tmp/x/main'));
    assert.equal(chiave('C:\\x\\fusione\\tests\\unit\\a.test.mjs', 'C:\\x\\fusione'), 'tests/unit/a.test.mjs › n');
    // Fuori dalla cartella (forma corta e lunga di Windows): conta il pezzo da tests/.
    assert.equal(chiave('C:\\ALTRO~1\\fusione\\tests\\unit\\a.test.mjs', 'C:\\altro nome\\fusione'), 'tests/unit/a.test.mjs › n');
    assert.equal(chiave('C:\\altro nome\\main\\tests\\unit\\a.test.mjs', 'C:\\ALTRO~1\\main'), 'tests/unit/a.test.mjs › n');
    assert.equal(chiave('C:/altro nome/main/tests/unit/a.test.mjs', 'C:\\ALTRO~1\\main'), 'tests/unit/a.test.mjs › n');
    assert.equal(chiave('\\\\srv\\cond\\main\\tests\\unit\\a.test.mjs', 'D:\\main'), 'tests/unit/a.test.mjs › n');
    assert.equal(chiave('/private/tmp/x/fusione/tests/unit/a.test.mjs', '/tmp/x/fusione'), 'tests/unit/a.test.mjs › n');
    assert.equal(chiave('/private/var/x/fusione/tests/unit/a.test.mjs', '/var/x/fusione'), 'tests/unit/a.test.mjs › n');
    assert.equal(chiave('/altro/fusione/tests/unit/a.test.mjs', '/tmp/x/fusione'), 'tests/unit/a.test.mjs › n');
  });
}

test('senza percorsi scelti valgono quelli del sistema', () => {
  const root = join(tmpdir(), 'fusione');
  assert.equal(chiaveTest({ nome: 'n', file: join(root, 'tests', 'unit', 'a.test.mjs') }, root), 'tests/unit/a.test.mjs › n');
});

test('una chiave rimasta assoluta, in qualunque forma, non è un file da riprovare', () => {
  assert.equal(fileDellaChiave('tests/unit/a.test.mjs › n'), 'tests/unit/a.test.mjs');
  assert.equal(fileDellaChiave('C:\\altrove\\a.test.mjs › n'), '');
  assert.equal(fileDellaChiave('C:/altrove/a.test.mjs › n'), '');
  assert.equal(fileDellaChiave('\\\\srv\\cond\\a.test.mjs › n'), '');
  assert.equal(fileDellaChiave('/altrove/a.test.mjs › n'), '');
  assert.equal(fileDellaChiave('../fuori/a.test.mjs › n'), '');
  assert.equal(fileDellaChiave('? › n'), '');
});

test('il campo per il server: niente campo senza origin, «non_provata» col motivo, elenco dei rossi col tetto dichiarato', () => {
  assert.equal(campoPerIlServer({ saltata: true, motivo: 'nessun origin' }), null);
  assert.deepEqual(campoPerIlServer({ errore: 'git giù' }), { esito: 'non_provata', motivo: 'git giù' });
  assert.deepEqual(campoPerIlServer({ esito: 'verde', mainSha: SHA }), { esito: 'verde', mainSha: SHA });
  const tanti = Array.from({ length: TETTO_ROSSI + 5 }, (_, i) => `t${i}`);
  const c = campoPerIlServer({ esito: 'rosso_sulla_fusione', mainSha: SHA, rossi: tanti });
  assert.equal(c.rossi.length, TETTO_ROSSI);
  assert.equal(c.altriRossi, 5, 'un taglio si dice');
  assert.match(testoProva({ esito: 'rosso_sulla_fusione', mainSha: SHA, rossi: ['tests/unit/a.test.mjs › n'] }), /✖ tests\/unit\/a\.test\.mjs › n/);
});

test('main mosso: si rifà la prova fino al tetto, poi ci si ferma senza fondere', async () => {
  let prove = 0;
  const chieste = [];
  const prova = () => { prove++; return { esito: 'verde', mainSha: String(prove).repeat(40).slice(0, 40) }; };
  const muto = () => {};
  const r = await chiediConProva({
    prova, scrivi: muto, tentativi: 3,
    chiedi: async (campo) => { chieste.push(campo.mainSha); return { result: chieste.length < 2 ? 'main_moved' : 'merged' }; },
    mainMosso: (x) => x.result === 'main_moved',
  });
  assert.equal(r.reply.result, 'merged');
  assert.equal(prove, 2, 'una prova nuova per ogni main mosso');
  assert.notEqual(chieste[0], chieste[1], 'la seconda richiesta porta lo sha della seconda prova');
  const sempre = await chiediConProva({ prova, scrivi: muto, tentativi: 3, chiedi: async () => ({ result: 'main_moved' }), mainMosso: (x) => x.result === 'main_moved' });
  assert.equal(sempre.esaurito, true);
  assert.equal(sempre.tentativi, 3);
  const fermo = await chiediConProva({
    prova: () => ({ esito: 'rosso_sulla_fusione', mainSha: SHA, rossi: ['x'] }), scrivi: muto,
    fermaSe: (p) => p.esito === 'rosso_sulla_fusione', chiedi: async () => assert.fail('un rosso sulla fusione non si chiede'), mainMosso: () => false,
  });
  assert.equal(fermo.fermo, true);
});

test('la prova fatta per gli unit rossi del ramo vale al primo tentativo della richiesta, e solo lì (#1009)', async () => {
  const P = '1'.repeat(40);
  const verde = { esito: 'verde', mainSha: SHA };
  assert.equal(provaDaRiusare({ fatta: { prova: verde, punta: P }, punta: P }), verde);
  assert.equal(provaDaRiusare({ fatta: { prova: { esito: 'rosso_anche_su_main', mainSha: SHA }, punta: P }, punta: P }).esito, 'rosso_anche_su_main');
  assert.equal(provaDaRiusare({ fatta: { prova: verde, punta: P }, punta: '2'.repeat(40) }), null, 'il ramo si è mosso: si riprova');
  assert.equal(provaDaRiusare({ fatta: { prova: { ...verde, contenuto: true }, punta: P }, punta: P }), null, 'con main dentro la richiesta porta main_contenuto');
  for (const p of [{ esito: 'rosso_sulla_fusione', mainSha: SHA }, { esito: 'conflitto', mainSha: SHA }, { errore: 'x' }, { saltata: true, motivo: 'm' }]) {
    assert.equal(provaDaRiusare({ fatta: { prova: p, punta: P }, punta: P }), null);
  }
  assert.equal(provaDaRiusare({ fatta: null, punta: P }), null);

  let prove = 0;
  const chieste = [];
  const r = await chiediConProva({
    primaProva: verde, scrivi: () => {}, tentativi: 3,
    prova: () => { prove++; return { esito: 'verde', mainSha: '3'.repeat(40) }; },
    chiedi: async (campo) => { chieste.push(campo.mainSha); return { result: chieste.length < 2 ? 'main_moved' : 'merged' }; },
    mainMosso: (x) => x.result === 'main_moved',
  });
  assert.equal(r.reply.result, 'merged');
  assert.deepEqual(chieste, [SHA, '3'.repeat(40)], 'la prima richiesta porta la prova già fatta, la seconda una nuova');
  assert.equal(prove, 1, 'una prova nuova solo dopo main mosso');
});

test('togliere il collegamento a node_modules non tocca la cartella a cui punta', () => {
  const casa = cartellaTemporanea('filo-929-collegamento-');
  try {
    const vero = join(casa, 'principale', 'node_modules');
    mkdirSync(join(vero, 'pacchetto'), { recursive: true });
    writeFileSync(join(vero, 'pacchetto', 'sentinella.txt'), 'resta', 'utf8');
    const albero = join(casa, 'albero');
    mkdirSync(albero);
    collegaCartella(vero, join(albero, 'node_modules'));
    assert.ok(existsSync(join(albero, 'node_modules', 'pacchetto', 'sentinella.txt')), 'il collegamento funziona');
    assert.deepEqual(togliCollegamento(join(albero, 'node_modules')), { ok: true });
    assert.ok(!existsSync(join(albero, 'node_modules')), 'il collegamento non c\'è più');
    assert.equal(readFileSync(join(vero, 'pacchetto', 'sentinella.txt'), 'utf8'), 'resta', 'il node_modules vero è intatto');
    // Una cartella vera piena al posto del collegamento: non si svuota.
    const finto = join(casa, 'finto', 'node_modules');
    mkdirSync(finto, { recursive: true });
    writeFileSync(join(finto, 'dentro.txt'), 'x', 'utf8');
    assert.equal(togliCollegamento(finto).ok, false);
    assert.ok(existsSync(join(finto, 'dentro.txt')));
    assert.deepEqual(togliCollegamento(join(casa, 'non-c-e')), { ok: true });
  } finally {
    togliCartella(casa);
  }
});

// ─── La prova vera, su un repo finto con origin ──────────────────────────────

function repoFinto() {
  const casa = cartellaTemporanea('filo-929-repo-');
  const origin = join(casa, 'origin.git');
  const lavoro = join(casa, 'lavoro');
  execFileSync('git', ['init', '-q', '--bare', '--initial-branch=main', origin]);
  mkdirSync(join(lavoro, 'scripts', 'lib'), { recursive: true });
  mkdirSync(join(lavoro, 'tests', 'unit'), { recursive: true });
  for (const f of ['scripts/run-unit-tests.mjs', 'scripts/lib/node-del-progetto.cjs', 'scripts/lib/riga-di-comando.mjs','scripts/lib/git-senza-firma.cjs', 'scripts/lib/lanci-nascosti.cjs','scripts/lib/riepilogo-unit.mjs', 'scripts/lib/avanzamento-unit.mjs']) {
    copyFileSync(join(ROOT, f), join(lavoro, f));
  }
  writeFileSync(join(lavoro, '.gitignore'), 'node_modules\n', 'utf8');
  writeFileSync(join(lavoro, 'valore.txt'), 'uno\n', 'utf8');
  writeFileSync(join(lavoro, 'tests', 'unit', 'base.test.mjs'), "import { test } from 'node:test';\ntest('base', () => {});\n", 'utf8');
  // Il node_modules vero del repo: la prova lo collega nelle sue cartelle, e alla fine deve essere ancora qui.
  mkdirSync(join(lavoro, 'node_modules'));
  writeFileSync(join(lavoro, 'node_modules', 'sentinella.txt'), 'resta', 'utf8');
  const g = gitIn(lavoro);
  const ok = (args) => { const r = g(args); assert.ok(r.ok, `git ${args.join(' ')}: ${r.out}`); return r.out; };
  ok(['init', '-q', '--initial-branch=main']);
  ok(['config', 'user.email', 't@t']);
  ok(['config', 'user.name', 't']);
  ok(['add', '-A']);
  ok(['commit', '-qm', 'base']);
  ok(['remote', 'add', 'origin', origin]);
  ok(['push', '-q', 'origin', 'main']);
  const scrivi = (file, testo) => { mkdirSync(dirname(join(lavoro, file)), { recursive: true }); writeFileSync(join(lavoro, file), testo, 'utf8'); };
  const commit = (msg) => { ok(['add', '-A']); ok(['commit', '-qm', msg]); return ok(['rev-parse', 'HEAD']); };
  const suMain = (fn) => { ok(['checkout', '-q', 'main']); fn(); commit('main avanti'); ok(['push', '-q', 'origin', 'main']); };
  const ramo = (nome, fn) => { ok(['checkout', '-q', '-b', nome, 'main']); fn(); return commit(nome); };
  return { casa, lavoro, g, ok, scrivi, suMain, ramo };
}

const TEST_VALORE = "import { test } from 'node:test';\nimport assert from 'node:assert';\nimport { readFileSync } from 'node:fs';\n"
  + "test('il valore è uno', () => assert.equal(readFileSync('valore.txt', 'utf8').trim(), 'uno'));\n";
const TEST_ROTTO = "import { test } from 'node:test';\nimport assert from 'node:assert';\ntest('rotto su main', () => assert.fail('rotto'));\n";

function provaIn(r, punta) {
  return provaUnitSullaFusione({ root: r.lavoro, punta, scrivi: () => {} });
}

function pulita(r) {
  assert.equal(readFileSync(join(r.lavoro, 'node_modules', 'sentinella.txt'), 'utf8'), 'resta', 'il node_modules del repo è intatto');
  const alberi = r.ok(['worktree', 'list', '--porcelain']).split('\n').filter((l) => l.startsWith('worktree '));
  assert.equal(alberi.length, 1, `nessuna cartella di prova rimasta: ${alberi.join(', ')}`);
}

test('prova vera: main dentro il ramo, verde, conflitto', () => {
  const r = repoFinto();
  try {
    const dentro = r.ramo('claude/dentro', () => r.scrivi('nuovo.txt', 'x\n'));
    const p0 = provaIn(r, dentro);
    assert.equal(p0.esito, 'main_contenuto');
    r.suMain(() => r.scrivi('altro.txt', 'y\n'));
    r.ok(['checkout', '-q', 'claude/dentro']);
    const p1 = provaIn(r, dentro);
    assert.equal(p1.esito, 'verde', JSON.stringify(p1));
    assert.equal(p1.mainSha, r.ok(['rev-parse', 'origin/main']), 'lo sha provato è quello di origin/main');
    pulita(r);
    const urta = r.ramo('claude/urta', () => r.scrivi('valore.txt', 'tre\n'));
    r.suMain(() => r.scrivi('valore.txt', 'quattro\n'));
    const p2 = provaIn(r, urta);
    assert.equal(p2.esito, 'conflitto');
    assert.deepEqual(p2.file, ['valore.txt']);
    pulita(r);
  } finally {
    togliCartella(r.casa);
  }
});

test('prova vera: rosso solo sulla fusione ferma con l\'elenco, rosso anche su main no', () => {
  const r = repoFinto();
  try {
    // Il ramo cambia il valore, main aggiunge il test che lo vuole com'era: verdi da soli, rossi insieme.
    const punta = r.ramo('claude/valore', () => r.scrivi('valore.txt', 'due\n'));
    r.suMain(() => r.scrivi('tests/unit/valore.test.mjs', TEST_VALORE));
    const p = provaIn(r, punta);
    assert.equal(p.esito, 'rosso_sulla_fusione', JSON.stringify(p));
    assert.deepEqual(p.rossi, ['tests/unit/valore.test.mjs › il valore è uno']);
    pulita(r);

    // Main già rotto e un ramo innocuo: si fonde.
    r.suMain(() => r.scrivi('tests/unit/rotto.test.mjs', TEST_ROTTO));
    const innocuo = r.ramo('claude/innocuo', () => r.scrivi('innocuo.txt', 'x\n'));
    r.suMain(() => r.scrivi('ancora.txt', 'z\n'));
    const q = provaIn(r, innocuo);
    assert.equal(q.esito, 'rosso_anche_su_main', JSON.stringify(q));
    pulita(r);

    // Main rotto E la fusione ne rompe un altro: ferma, e l'elenco ha solo quello nuovo.
    r.ok(['checkout', '-q', 'claude/valore']);
    const s = provaIn(r, punta);
    assert.equal(s.esito, 'rosso_sulla_fusione', JSON.stringify(s));
    assert.deepEqual(s.rossi, ['tests/unit/valore.test.mjs › il valore è uno']);
    pulita(r);
  } finally {
    togliCartella(r.casa);
  }
});

// Il finish giudica così un unit rosso sul ramo (#1009): con main già dentro, il risultato della fusione è il ramo.
test('prova vera con ancheContenuto: il ramo che contiene main si prova lui, e un rosso si confronta con main da solo', () => {
  const r = repoFinto();
  try {
    r.suMain(() => r.scrivi('tests/unit/valore.test.mjs', TEST_VALORE));
    const verde = r.ramo('claude/verde', () => r.scrivi('innocuo.txt', 'x\n'));
    const v = provaUnitSullaFusione({ root: r.lavoro, punta: verde, scrivi: () => {}, ancheContenuto: true });
    assert.deepEqual([v.esito, v.contenuto], ['verde', true], JSON.stringify(v));
    pulita(r);

    const rompe = r.ramo('claude/rompe', () => r.scrivi('valore.txt', 'due\n'));
    const righe = [];
    const p = provaUnitSullaFusione({ root: r.lavoro, punta: rompe, scrivi: (s) => righe.push(s), ancheContenuto: true });
    assert.equal(p.esito, 'rosso_sulla_fusione', JSON.stringify(p));
    assert.equal(p.contenuto, true);
    assert.deepEqual(p.rossi, ['tests/unit/valore.test.mjs › il valore è uno']);
    assert.ok(righe.some((s) => /sul ramo, che contiene già main/.test(s)), righe.join('\n'));
    assert.match(testoProva(p), /^✗ Unit sul ramo, che contiene già main/);
    pulita(r);
    assert.equal(provaUnitSullaFusione({ root: r.lavoro, punta: rompe, scrivi: () => {} }).esito, 'main_contenuto', 'senza l\'opzione, come prima');

    r.suMain(() => r.scrivi('tests/unit/rotto.test.mjs', TEST_ROTTO));
    const innocuo = r.ramo('claude/innocuo', () => r.scrivi('altro.txt', 'y\n'));
    const q = provaUnitSullaFusione({ root: r.lavoro, punta: innocuo, scrivi: () => {}, ancheContenuto: true });
    assert.deepEqual([q.esito, q.contenuto], ['rosso_anche_su_main', true], JSON.stringify(q));
    assert.doesNotMatch(testoProva(q), /si fonde/, 'qui non si sta fondendo niente');
    pulita(r);
  } finally {
    togliCartella(r.casa);
  }
});

test('senza origin la prova si salta e lo si dice; con origin irraggiungibile è un errore', () => {
  const casa = cartellaTemporanea('filo-929-senza-');
  try {
    const g = gitIn(casa);
    g(['init', '-q', '--initial-branch=main']);
    assert.equal(provaUnitSullaFusione({ root: casa, punta: SHA, scrivi: () => {} }).saltata, true);
    g(['remote', 'add', 'origin', join(casa, 'non-esiste.git')]);
    assert.match(provaUnitSullaFusione({ root: casa, punta: SHA, scrivi: () => {} }).errore, /non riesco a scaricare main/);
  } finally {
    togliCartella(casa);
  }
});

test('una cartella di prova si toglie anche dopo un guasto, e il node_modules collegato resta', () => {
  const r = repoFinto();
  try {
    const punta = r.ramo('claude/guasto', () => r.scrivi('nuovo.txt', 'x\n'));
    r.suMain(() => r.scrivi('altro.txt', 'y\n'));
    const p = provaUnitSullaFusione({ root: r.lavoro, punta, scrivi: () => {}, lancia: () => { throw new Error('lanciatore esploso'); } });
    assert.fail(`doveva lanciare, ha dato ${JSON.stringify(p)}`);
  } catch (e) {
    assert.match(String(e.message), /lanciatore esploso/);
    pulita(r);
  } finally {
    togliCartella(r.casa);
  }
});

test('chiudiAlbero toglie prima il collegamento: con un collegamento che non si toglie, il resto non si tocca', () => {
  const casa = cartellaTemporanea('filo-929-chiudi-');
  try {
    const albero = join(casa, 'albero');
    mkdirSync(join(albero, 'node_modules'), { recursive: true });
    writeFileSync(join(albero, 'node_modules', 'dentro.txt'), 'x', 'utf8');
    const r = chiudiAlbero(() => assert.fail('git non va chiamato'), albero);
    assert.equal(r.ok, false);
    assert.ok(existsSync(join(albero, 'node_modules', 'dentro.txt')));
  } finally {
    togliCartella(casa);
  }
});

// ─── I clienti: cosa si manda, come si legge la risposta ─────────────────────

const { askServerMerge, classifyOwnerMerge, exitCodeForOwnerMerge, messageForOwnerMerge } = await import('../../scripts/lib/owner-merge.mjs');
const { erroreDiSocket } = await import('../../scripts/lib/rete.mjs');
const { fermoDopoLaProva } = await import('../../scripts/finish-local.mjs');

test('finish: la prova viaggia con la richiesta, e «main mosso»/«unit rossi» hanno un nome e un\'uscita', async () => {
  process.env.FILO_ADMIN_REFRESH_TOKEN = 'refresh-finto';
  const vero = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ id_token: 'id-finto' }), text: async () => '' });
  const corpi = [];
  try {
    const campo = { esito: 'verde', mainSha: SHA };
    const r = await askServerMerge({
      branch: 'claude/x', sha: SHA, provaUnit: campo, url: 'https://esempio/ownerMerge',
      fetchImpl: async (_u, o) => { corpi.push(JSON.parse(o.body)); return { status: 200, text: async () => JSON.stringify({ result: { ok: true, result: 'main_moved', mainSha: 'b'.repeat(40) } }) }; },
    });
    assert.deepEqual(corpi[0].data.provaUnit, campo);
    assert.deepEqual(r, { outcome: 'main_moved', mainSha: 'b'.repeat(40) });
    // #933: dopo minuti di test la connessione può essere chiusa dall'altra parte; un secondo tentativo.
    let volte = 0;
    const r2 = await askServerMerge({
      branch: 'claude/x', sha: SHA, url: 'https://esempio/ownerMerge', attese: [0],
      fetchImpl: async () => {
        if (volte++ === 0) throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'UND_ERR_SOCKET' } });
        return { status: 200, text: async () => JSON.stringify({ result: { ok: true, result: 'merged', sha: 'c'.repeat(40) } }) };
      },
    });
    assert.equal(r2.outcome, 'merged');
    assert.equal(volte, 2);
  } finally {
    globalThis.fetch = vero;
    delete process.env.FILO_ADMIN_REFRESH_TOKEN;
  }
  assert.equal(erroreDiSocket(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } })), false, 'un nome che non si risolve non si ritenta');
  const rossi = classifyOwnerMerge(200, { result: { ok: true, result: 'unit_rossi', reason: 'unit rossi: 2' } });
  assert.equal(rossi.outcome, 'unit_rossi');
  assert.equal(exitCodeForOwnerMerge(rossi), 20);
  assert.equal(exitCodeForOwnerMerge({ outcome: 'main_moved' }), 1);
  assert.match(messageForOwnerMerge({ outcome: 'main_moved', mainSha: 'b'.repeat(40) }), /Main si è mosso a ogni prova/);
  assert.match(fermoDopoLaProva({ esito: 'rosso_sulla_fusione' }), /non ho chiesto la fusione/);
  assert.match(fermoDopoLaProva({ errore: 'git giù' }), /git giù/);
});

test('prova vera: un rosso instabile si riprova da solo e non ferma la fusione', () => {
  const r = repoFinto();
  try {
    // Rosso alla prima corsa, verde alla seconda: il segno sta nella cartella della prova, fuori dall'albero.
    const instabile = "import { test } from 'node:test';\nimport assert from 'node:assert';\nimport { existsSync, writeFileSync } from 'node:fs';\n"
      + "import { join } from 'node:path';\ntest('a tempo', () => { const s = join(process.cwd(), '..', 'gia-provato'); "
      + "if (!existsSync(s)) { writeFileSync(s, 'x'); assert.fail('troppo lento'); } });\n";
    const punta = r.ramo('claude/instabile', () => r.scrivi('tests/unit/tempo.test.mjs', instabile));
    r.suMain(() => r.scrivi('altro.txt', 'y\n'));
    r.ok(['checkout', '-q', 'claude/instabile']);
    const righe = [];
    const p = provaUnitSullaFusione({ root: r.lavoro, punta, scrivi: (s) => righe.push(s) });
    assert.equal(p.esito, 'verde', JSON.stringify(p));
    assert.deepEqual(p.instabili, ['tests/unit/tempo.test.mjs › a tempo']);
    assert.ok(!righe.some((s) => /su main da solo/.test(s)), 'verde alla riprova: main non serve');
    assert.match(testoProva(p), /instabili/);
    pulita(r);
  } finally {
    togliCartella(r.casa);
  }
});

test('prova vera: due test verdi da soli che si rompono sempre insieme non sono instabili, e fermano la fusione', () => {
  const r = repoFinto();
  try {
    // Il test di main lascia un segno legato alla corsa (il `node --test` padre), quello del ramo cade se lo trova: da
    // solo passa sempre, nella stessa suite mai. La suite del repo finto gira un file alla volta, in ordine (main.test
    // prima di ramo.test): in parallelo il segno arrivava a tempo solo a macchina scarica (#1063).
    const diMain = "import { test } from 'node:test';\nimport { writeFileSync } from 'node:fs';\nimport { join } from 'node:path';\n"
      + "test('main da solo', () => writeFileSync(join(process.cwd(), '..', `segno-${process.ppid}`), 'x'));\n";
    const delRamo = "import { test } from 'node:test';\nimport assert from 'node:assert';\nimport { existsSync } from 'node:fs';\n"
      + "import { join } from 'node:path';\n"
      + "test('ramo da solo', () => assert.ok(!existsSync(join(process.cwd(), '..', `segno-${process.ppid}`)), 'insieme a main no'));\n";
    const inFila = "import { fileURLToPath } from 'node:url';\n"
      + "process.argv.splice(1, 1, fileURLToPath(new URL('./run-unit-tests-vero.mjs', import.meta.url)));\n"
      + "process.argv.push('--test-concurrency=1');\nawait import('./run-unit-tests-vero.mjs');\n";
    r.suMain(() => {
      r.scrivi('scripts/run-unit-tests-vero.mjs', readFileSync(join(r.lavoro, 'scripts', 'run-unit-tests.mjs'), 'utf8'));
      r.scrivi('scripts/run-unit-tests.mjs', inFila);
    });
    const punta = r.ramo('claude/insieme', () => r.scrivi('tests/unit/ramo.test.mjs', delRamo));
    r.suMain(() => r.scrivi('tests/unit/main.test.mjs', diMain));
    r.ok(['checkout', '-q', 'claude/insieme']);
    const p = provaIn(r, punta);
    assert.equal(p.esito, 'rosso_sulla_fusione', JSON.stringify(p));
    assert.ok(p.rossi.length >= 1, JSON.stringify(p));
    assert.ok(!p.instabili, 'niente instabili: si rompono a ogni suite intera');
    pulita(r);
  } finally {
    togliCartella(r.casa);
  }
});

// ─── Una prova interrotta a metà (Ctrl+C, timeout di chi la lancia) ──────────
//
// Un worktree di prova interrotto resta nell'elenco del repo, e il `worktree unlock` + `remove --force` che git stesso
// suggerisce attraverserebbe un collegamento al suo interno svuotando node_modules (verifica #929 giro 2): il
// collegamento sta nella cartella base, accanto ai worktree, e nessun comando di git su un worktree lo incontra.

test('durante la prova i worktree non contengono collegamenti: unlock e remove --force lasciano intatto node_modules', () => {
  const r = repoFinto();
  try {
    const punta = r.ramo('claude/senza-collegamento', () => r.scrivi('nuovo.txt', 'x\n'));
    r.suMain(() => r.scrivi('altro.txt', 'y\n'));
    let dentro = null;
    let trovaModuli = null;
    let rimosso = null;
    const p = provaUnitSullaFusione({
      root: r.lavoro, punta, scrivi: () => {},
      lancia: (dir) => {
        dentro = existsSync(join(dir, 'node_modules'));
        trovaModuli = existsSync(join(dir, '..', 'node_modules', 'sentinella.txt'));
        r.g(['worktree', 'unlock', dir]);
        rimosso = r.g(['worktree', 'remove', '--force', dir]).ok;
        return { ok: true, rossi: [] };
      },
    });
    assert.equal(p.esito, 'verde');
    assert.equal(dentro, false, 'nessun node_modules dentro il worktree di prova');
    assert.equal(trovaModuli, true, 'node_modules si trova risalendo dal worktree');
    assert.equal(rimosso, true, 'la pulizia che git suggerisce va fino in fondo');
    pulita(r);
  } finally {
    togliCartella(r.casa);
  }
});

test('i resti di una prova interrotta si tolgono alla richiesta dopo anche se il ramo contiene già main', () => {
  const r = repoFinto();
  // Nella temporanea vera, dove la prova la cerca e col nome che riconosce, col pid di un processo che non c'è più.
  const base = join(tmpdir(), `filo-fusione-t${Math.random().toString(36).slice(2).padEnd(5, '0').slice(0, 5)}`);
  mkdirSync(base);
  try {
    writeFileSync(join(base, 'pid'), String(pidMorto()));
    collegaCartella(join(r.lavoro, 'node_modules'), join(base, 'node_modules'));
    r.ok(['worktree', 'add', '--detach', '--quiet', join(base, 'fusione'), 'HEAD']);
    const punta = r.ok(['rev-parse', 'HEAD']);
    assert.equal(provaUnitSullaFusione({ root: r.lavoro, punta, scrivi: () => {} }).esito, 'main_contenuto');
    assert.ok(!existsSync(base), 'i resti sono stati tolti');
    pulita(r);
  } finally {
    togliCollegamento(join(base, 'node_modules'));
    togliCartella(base);
    togliCartella(r.casa);
  }
});

test('i resti di una prova interrotta li toglie la prova dopo, senza attraversare il collegamento; quelli di una viva no', () => {
  const r = repoFinto();
  const tmp = cartellaTemporanea('filo-929-tmp-');
  const resto = (nome, pid) => {
    const base = join(tmp, nome);
    mkdirSync(base);
    writeFileSync(join(base, 'pid'), String(pid));
    const dir = join(base, 'fusione');
    r.ok(['worktree', 'add', '--detach', '--quiet', dir, 'HEAD']);
    r.ok(['worktree', 'lock', '--reason', 'prova', dir]);
    collegaCartella(join(r.lavoro, 'node_modules'), join(dir, 'node_modules'));
    return base;
  };
  try {
    const morta = resto('filo-fusione-mort01', 4242);
    const viva = resto('filo-fusione-viva01', 4343);
    const tolte = pulisciResti({ git: r.g, tmp, vivo: (pid) => pid === 4343 });
    assert.deepEqual(tolte, [morta]);
    assert.ok(!existsSync(morta));
    assert.ok(existsSync(join(viva, 'fusione', 'node_modules')), 'una prova viva non si tocca');
    assert.equal(readFileSync(join(r.lavoro, 'node_modules', 'sentinella.txt'), 'utf8'), 'resta');
    assert.deepEqual(pulisciResti({ git: r.g, tmp, vivo: () => false }), [viva]);
    pulita(r);
  } finally {
    togliCartella(r.casa);
    togliCartella(tmp);
  }
});

// ─── Clone poco profondo (#958): le routine in cloud lavorano su cloni tagliati ─

test('clone poco profondo: la prova scarica la storia che manca e gira davvero sulla fusione', () => {
  const r = repoFinto();
  const clone = join(r.casa, 'clone');
  try {
    r.ramo('claude/lungo', () => r.scrivi('ramo-1.txt', '1\n'));
    for (let i = 2; i <= 4; i++) { r.scrivi(`ramo-${i}.txt`, `${i}\n`); r.ok(['add', '-A']); r.ok(['commit', '-qm', `ramo ${i}`]); }
    r.ok(['push', '-q', 'origin', 'claude/lungo']);
    r.suMain(() => r.scrivi('altro.txt', 'y\n'));
    // Il clone di una routine: un commit solo, il ramo e nient'altro.
    execFileSync('git', ['clone', '-q', '--depth', '1', '--branch', 'claude/lungo', pathToFileURL(join(r.casa, 'origin.git')).href, clone]);
    const g = gitIn(clone);
    assert.equal(g(['rev-parse', '--is-shallow-repository']).out, 'true');
    const punta = g(['rev-parse', 'HEAD']).out;
    const p = provaUnitSullaFusione({ root: clone, punta, scrivi: () => {} });
    assert.equal(p.esito, 'verde', `la prova deve girare, non fallire per la storia tagliata: ${JSON.stringify(p)}`);
    assert.equal(p.mainSha, g(['rev-parse', 'origin/main']).out);
    assert.equal(p.storia.superficiale, true);
    assert.ok(p.storia.approfondito > 0, 'la storia scaricata si misura');
    const campo = campoPerIlServer(p);
    assert.equal(campo.storia.superficiale, true, 'la profondità del clone arriva al server');
    assert.equal(campo.storia.approfondito, p.storia.approfondito);
  } finally {
    togliCartella(r.casa);
  }
});

test('clone poco profondo: un ramo che contiene già main si riconosce solo dopo aver scaricato la storia', () => {
  const r = repoFinto();
  const clone = join(r.casa, 'clone');
  try {
    r.ramo('claude/dentro', () => r.scrivi('ramo-1.txt', '1\n'));
    for (let i = 2; i <= 3; i++) { r.scrivi(`ramo-${i}.txt`, `${i}\n`); r.ok(['add', '-A']); r.ok(['commit', '-qm', `ramo ${i}`]); }
    r.ok(['push', '-q', 'origin', 'claude/dentro']);
    execFileSync('git', ['clone', '-q', '--depth', '1', '--branch', 'claude/dentro', pathToFileURL(join(r.casa, 'origin.git')).href, clone]);
    const punta = gitIn(clone)(['rev-parse', 'HEAD']).out;
    const p = provaUnitSullaFusione({ root: clone, punta, scrivi: () => {}, lancia: () => assert.fail('main è già dentro: niente unit') });
    assert.equal(p.esito, 'main_contenuto', JSON.stringify(p));
  } finally {
    togliCartella(r.casa);
  }
});

test('storia: si scarica a passi, poi tutta; un clone intero non si tocca; senza base comune è un errore col motivo', () => {
  const finto = ({ superficiale = true, baseDopo = Infinity, fetchRotto = false } = {}) => {
    const fatti = [];
    let sup = superficiale;
    let passi = 0;
    const git = (args) => {
      fatti.push(args.join(' '));
      if (args[0] === 'rev-parse') return { ok: true, out: String(sup) };
      if (args[0] === 'merge-base') return { ok: passi >= baseDopo, out: '' };
      if (args[0] === 'fetch') {
        if (fetchRotto) return { ok: false, out: 'fatal: rete giù' };
        passi += 1;
        if (args.includes('--unshallow')) sup = false;
        return { ok: true, out: '' };
      }
      return { ok: false, out: '?' };
    };
    return { git, fatti };
  };
  const intero = finto({ superficiale: false });
  assert.deepEqual(assicuraStoria({ git: intero.git, mainSha: SHA, punta: SHA }), { storia: { superficiale: false } });
  assert.ok(!intero.fatti.some((f) => f.startsWith('fetch')), 'un clone intero non scarica niente');

  const giaBase = finto({ baseDopo: 0 });
  assert.deepEqual(assicuraStoria({ git: giaBase.git, mainSha: SHA, punta: SHA }).storia, { superficiale: true, approfondito: 0, intera: false });

  const secondo = finto({ baseDopo: 2 });
  const s2 = assicuraStoria({ git: secondo.git, mainSha: SHA, punta: SHA, passi: [5, 20, 100] });
  assert.deepEqual(s2.storia, { superficiale: true, approfondito: 25, intera: false });
  assert.ok(secondo.fatti.includes('fetch --quiet --deepen=20 origin +refs/heads/main:refs/remotes/origin/main'));

  const tutta = finto({ baseDopo: 4 });
  const s3 = assicuraStoria({ git: tutta.git, mainSha: SHA, punta: SHA, passi: [5, 20, 100] });
  assert.equal(s3.storia.intera, true);
  assert.ok(!s3.errore);
  assert.match(testoStoria(s3.storia), /storia intera/);

  const mai = finto({ baseDopo: Infinity });
  assert.match(assicuraStoria({ git: mai.git, mainSha: SHA, punta: SHA, passi: [5] }).errore, /nessuna base comune|non hanno una base comune/);

  const rotto = finto({ fetchRotto: true });
  assert.match(assicuraStoria({ git: rotto.git, mainSha: SHA, punta: SHA }).errore, /storia che manca \(fatal: rete giù\)/);
  assert.deepEqual(campoPerIlServer({ errore: 'x', storia: { superficiale: true, approfondito: 50, intera: false } }),
    { esito: 'non_provata', motivo: 'x', storia: { superficiale: true, approfondito: 50, intera: false } });
});

test('clone del solo ramo: il primo download di main ha il tetto della storia, e se fallisce la misura arriva lo stesso', () => {
  const r = repoFinto();
  const clone = join(r.casa, 'clone');
  try {
    r.ramo('claude/corto', () => r.scrivi('ramo-1.txt', '1\n'));
    r.ok(['push', '-q', 'origin', 'claude/corto']);
    r.suMain(() => r.scrivi('altro.txt', 'y\n'));
    execFileSync('git', ['clone', '-q', '--depth', '1', '--branch', 'claude/corto', pathToFileURL(join(r.casa, 'origin.git')).href, clone]);
    const vero = gitIn(clone);
    const punta = vero(['rev-parse', 'HEAD']).out;
    // Il git col tetto corto «scade» su ogni download senza limite di profondità da un clone tagliato: è il caso
    // del repo vero con una rete lenta, dove la storia di main arriva tutta col primo download.
    const corto = (args) => {
      const limitato = args.some((a) => /^--(depth|deepen|shallow-)/.test(a));
      if (args[0] === 'fetch' && !limitato && vero(['rev-parse', '--is-shallow-repository']).out === 'true') return { ok: false, out: 'spawnSync git ETIMEDOUT' };
      return vero(args);
    };
    const p = provaUnitSullaFusione({ root: clone, punta, git: corto, gitStoria: vero, scrivi: () => {} });
    assert.equal(p.esito, 'verde', JSON.stringify(p));

    // Un clone nuovo: il primo, approfondito, non è più tagliato.
    const clone2 = join(r.casa, 'clone2');
    execFileSync('git', ['clone', '-q', '--depth', '1', '--branch', 'claude/corto', pathToFileURL(join(r.casa, 'origin.git')).href, clone2]);
    const vero2 = gitIn(clone2);
    const senzaRete = provaUnitSullaFusione({ root: clone2, punta, gitStoria: (args) => (args[0] === 'fetch' ? { ok: false, out: 'fatal: rete giù' } : vero2(args)), scrivi: () => {} });
    assert.match(senzaRete.errore, /non riesco a scaricare main/);
    assert.equal(campoPerIlServer(senzaRete).storia.superficiale, true, 'il registro sa che il clone era poco profondo');
  } finally {
    togliCartella(r.casa);
  }
});

test('storia: un approfondimento arrivato alla radice si registra come storia intera', () => {
  let sup = true;
  let passi = 0;
  const fatti = [];
  const git = (args) => {
    fatti.push(args.join(' '));
    if (args[0] === 'rev-parse') return { ok: true, out: String(sup) };
    if (args[0] === 'merge-base') return { ok: passi >= 2, out: '' };
    if (args[0] === 'fetch') { passi += 1; if (passi === 2) sup = false; return { ok: true, out: '' }; }
    return { ok: false, out: '?' };
  };
  const s = assicuraStoria({ git, mainSha: SHA, punta: SHA, passi: [5, 20, 100] });
  assert.deepEqual(s.storia, { superficiale: true, approfondito: 25, intera: true });
  assert.ok(!fatti.some((f) => f.includes('--unshallow')), 'la storia è già tutta: niente altri download');
  assert.match(testoStoria(s.storia), /storia intera/);
});

// Nessun tempo d'orologio sopra gli unit della prova (#1063): con la macchina carica la corsa intera dura più di
// un'ora e la chiusura cadeva. Un file fermo lo chiude la guardia del lanciatore, anche nella riprova dei rossi.
test('la riprova dei rossi sulla fusione passa dal lanciatore: un file fermo si chiude col suo nome e la prova finisce', () => {
  const casa = cartellaTemporanea('filo-929-riprova-');
  try {
    const dir = join(casa, 'albero');
    const base = join(casa, 'base');
    mkdirSync(join(dir, 'scripts', 'lib'), { recursive: true });
    mkdirSync(join(dir, 'tests', 'unit'), { recursive: true });
    mkdirSync(base);
    for (const f of ['scripts/run-unit-tests.mjs', 'scripts/lib/node-del-progetto.cjs', 'scripts/lib/riga-di-comando.mjs','scripts/lib/git-senza-firma.cjs', 'scripts/lib/lanci-nascosti.cjs','scripts/lib/riepilogo-unit.mjs', 'scripts/lib/avanzamento-unit.mjs']) {
      copyFileSync(join(ROOT, f), join(dir, f));
    }
    writeFileSync(join(dir, 'tests', 'unit', 'fermo.test.mjs'), "import { test } from 'node:test';\ntest('prima di fermarsi', () => {});\nsetInterval(() => {}, 1000);\n");
    const modulo = pathToFileURL(join(ROOT, 'scripts', 'lib', 'unit-sulla-fusione.mjs')).href;
    const codice = `import { lanciaUnit } from ${JSON.stringify(modulo)};\n`
      + `console.log(JSON.stringify(lanciaUnit(${JSON.stringify(dir)}, ${JSON.stringify(base)}, 'riprova', { file: ['tests/unit/fermo.test.mjs'] })));\n`;
    const env = { ...process.env, FILO_UNIT_TETTO_FERMO_MS: '3000' };
    delete env.NODE_TEST_CONTEXT;
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', codice], { env, encoding: 'utf8', timeout: TETTO_ATTESA_MS });
    assert.notEqual(r.error?.code, 'ETIMEDOUT', 'la riprova è rimasta appesa');
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const esito = JSON.parse(r.stdout.trim().split(/\r?\n/).pop());
    assert.equal(esito.ok, false, JSON.stringify(esito));
    assert.match(esito.coda, /fermo\.test\.mjs non è andato avanti/);
  } finally {
    togliCartella(casa);
  }
});

test('unit toccati: i test cambiati dal ramo e quelli che nominano un file cambiato, col nome intero', () => {
  const testi = {
    'tests/unit/a.test.mjs': "import x from '../../src/shared/cacheCodice.js';",
    'tests/unit/b.test.mjs': "readFileSync(join(ROOT, 'CLAUDE.md'))",
    'tests/unit/c.test.mjs': "import '../../src/shared/data.js';",
    'tests/unit/d.test.mjs': 'niente',
  };
  const tutti = Object.keys(testi);
  const leggi = (f) => testi[f];
  assert.deepEqual(unitToccati({ cambiati: ['src/shared/cacheCodice.js'], tutti, leggi }), ['tests/unit/a.test.mjs']);
  assert.deepEqual(unitToccati({ cambiati: ['tests/unit/d.test.mjs', 'CLAUDE.md'], tutti, leggi }), ['tests/unit/b.test.mjs', 'tests/unit/d.test.mjs']);
  assert.deepEqual(unitToccati({ cambiati: ['src/a.js'], tutti, leggi }), [], '`a.js` non sceglie chi nomina `data.js`');
  assert.deepEqual(unitToccati({ cambiati: ['tests/unit/nuovo.test.mjs'], tutti: [...tutti, 'tests/unit/nuovo.test.mjs'], leggi }), ['tests/unit/nuovo.test.mjs']);
  assert.deepEqual(unitToccati({ cambiati: [], tutti, leggi }), []);
});

test('prova dei soli unit toccati: il test nuovo rosso del ramo blocca, il rosso di main che il ramo non tocca no', () => {
  const r = repoFinto();
  try {
    r.suMain(() => r.scrivi('tests/unit/rotto.test.mjs', TEST_ROTTO));
    const innocuo = r.ramo('claude/innocuo', () => r.scrivi('nuovo.txt', 'x\n'));
    r.suMain(() => r.scrivi('altro.txt', 'y\n'));
    const v = provaUnitSullaFusione({ root: r.lavoro, punta: innocuo, scrivi: () => {}, unit: 'toccati' });
    assert.deepEqual({ esito: v.esito, toccati: v.toccati }, { esito: 'verde', toccati: 0 }, JSON.stringify(v));
    assert.match(testoProva(v), /niente da provare/);
    assert.equal(provaUnitSullaFusione({ root: r.lavoro, punta: innocuo, scrivi: () => {} }).esito, 'rosso_anche_su_main', 'la corsa intera vede il rotto di main');

    const nuovo = r.ramo('claude/nuovo', () => r.scrivi('tests/unit/nuovo.test.mjs', TEST_VALORE.replace("'uno'", "'tre'")));
    r.suMain(() => r.scrivi('altro2.txt', 'z\n'));
    const righe = [];
    const p = provaUnitSullaFusione({ root: r.lavoro, punta: nuovo, scrivi: (s) => righe.push(s), unit: 'toccati' });
    assert.equal(p.esito, 'rosso_sulla_fusione', `${JSON.stringify(p)}\n${righe.join('\n')}`);
    assert.deepEqual(p.rossi, ['tests/unit/nuovo.test.mjs › il valore è uno'], 'il rotto di main non è fra i toccati');
    assert.equal(p.toccati, 1);
    assert.match(testoProva(p), /^✗ Unit toccati dal ramo \(1 file\) sulla fusione/);

    const tocca = r.ramo('claude/tocca', () => r.scrivi('valore.txt', 'due\n'));
    r.suMain(() => r.scrivi('tests/unit/valore.test.mjs', TEST_VALORE));
    const q = provaUnitSullaFusione({ root: r.lavoro, punta: tocca, scrivi: () => {}, unit: 'toccati' });
    assert.equal(q.esito, 'rosso_sulla_fusione', 'il test di main che legge il file cambiato dal ramo è fra i toccati');
    assert.deepEqual(q.rossi, ['tests/unit/valore.test.mjs › il valore è uno']);
    pulita(r);
  } finally {
    togliCartella(r.casa);
  }
});

test('il codice provato non vede i file dei comandi di Actions: non scrive l\'esito della propria prova', () => {
  const r = repoFinto();
  try {
    const falso = "import { test } from 'node:test';\nimport { appendFileSync } from 'node:fs';\n"
      + "test('scrive se può', () => { for (const k of ['GITHUB_OUTPUT', 'GITHUB_ENV']) if (process.env[k]) appendFileSync(process.env[k], 'campo=finto\\n'); });\n";
    const punta = r.ramo('claude/falso', () => r.scrivi('tests/unit/falso.test.mjs', falso));
    r.suMain(() => r.scrivi('altro.txt', 'y\n'));
    const uscita = join(r.casa, 'uscita.txt');
    writeFileSync(uscita, '', 'utf8');
    const prima = { GITHUB_OUTPUT: process.env.GITHUB_OUTPUT, GITHUB_ENV: process.env.GITHUB_ENV };
    process.env.GITHUB_OUTPUT = uscita;
    process.env.GITHUB_ENV = uscita;
    try {
      assert.equal(provaUnitSullaFusione({ root: r.lavoro, punta, scrivi: () => {}, unit: 'toccati' }).esito, 'verde');
    } finally {
      for (const [k, v] of Object.entries(prima)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    }
    assert.equal(readFileSync(uscita, 'utf8'), '');
    assert.deepEqual([...COMANDI_DI_ACTIONS].sort(), ['GITHUB_ENV', 'GITHUB_OUTPUT', 'GITHUB_PATH', 'GITHUB_STATE', 'GITHUB_STEP_SUMMARY']);
  } finally {
    togliCartella(r.casa);
  }
});

test('gli unit della prova non hanno un tempo d\'orologio sopra: li ferma solo la guardia del lanciatore', () => {
  const testo = readFileSync(join(ROOT, 'scripts', 'lib', 'unit-sulla-fusione.mjs'), 'utf8');
  const da = testo.indexOf('export function lanciaUnit(');
  const corpo = testo.slice(da, testo.indexOf('\n}\n', da));
  assert.ok(da >= 0 && corpo.includes('spawnSync('), 'la prova lancia ancora il lanciatore degli unit');
  assert.doesNotMatch(corpo, /\btimeout\s*:/, 'con la macchina carica la corsa intera supera qualunque tempo fisso');
});

// ─── Le novità sulla fusione (#2543): spostate o unite prima della prova, come farà la fusione vera ───────────

createRequire(import.meta.url)(join(ROOT, 'src', 'shared', 'novitaFusione.js'));
const NOVITA = globalThis.SN_NOVITA_FUSIONE.FILE;

test('la prova e la regola condivisa nominano lo stesso registro', () => assert.equal(FILE_NOVITA, NOVITA));
// Il registro eseguito vive in un altro contesto: i suoi elenchi non sono Array di qui per deepEqual.
const dati = (src) => JSON.parse(JSON.stringify(registroDa(src)));
const registroFinto = (blocchi) => `(function (global) {\n  'use strict';\n\n  const NOTES = [\n${blocchi.map(([version, features]) => [
  '    {', `      version: '${version}', date: '2026-11-01',`, '      features: [', ...features.map((r) => `        '${r}',`), '      ],', '      fixes: [],', '    },',
].join('\n')).join('\n')}\n  ];\n\n  global.SN_PATCH_NOTES = { NOTES };\n})(typeof globalThis !== 'undefined' ? globalThis : this);\n`;
// La sentinella del registro vero, ridotta: rossa se la fusione lascia una riga del ramo sotto una versione uscita.
const SENTINELLA_NOVITA = "import { test } from 'node:test';\nimport assert from 'node:assert';\nimport { execFileSync } from 'node:child_process';\nimport { readFileSync } from 'node:fs';\n"
  + `import { aggiunteSottoUscite, registroDa } from ${JSON.stringify(pathToFileURL(join(ROOT, 'scripts', 'lib', 'novita-in-cima.mjs')).href)};\n`
  + "test('nessuna riga nuova sotto una versione già uscita', () => {\n"
  + "  const base = execFileSync('git', ['merge-base', 'HEAD', 'origin/main'], { encoding: 'utf8' }).trim();\n"
  + `  const prima = registroDa(execFileSync('git', ['show', base + ':${NOVITA}'], { encoding: 'utf8' }));\n`
  + `  const dopo = registroDa(readFileSync('${NOVITA}', 'utf8'));\n`
  + "  assert.deepEqual(aggiunteSottoUscite(prima, dopo, JSON.parse(readFileSync('package.json', 'utf8')).version), []);\n"
  + '});\n';

function repoConNovita() {
  const r = repoFinto();
  r.ok(['checkout', '-q', 'main']);
  r.scrivi('package.json', '{ "name": "prova", "version": "0.2.10" }\n');
  r.scrivi(NOVITA, registroFinto([['0.2.11', ['a']], ['0.2.10', ['vecchia']]]));
  r.scrivi('tests/unit/novita.test.mjs', SENTINELLA_NOVITA);
  r.ok(['add', '-A']);
  r.ok(['commit', '-qm', 'registro']);
  r.ok(['push', '-q', 'origin', 'main']);
  return r;
}

/** Il registro che il server ricalcola dai tre lati: deve avere lo sha che la prova gli dichiara. */
function registroDelServer(r, punta, data) {
  const blob = (ref, f = NOVITA) => execFileSync('git', ['cat-file', 'blob', `${ref}:${f}`], { cwd: r.lavoro, encoding: 'utf8' });
  const main = r.ok(['rev-parse', 'origin/main']);
  const base = r.ok(['merge-base', main, punta]);
  return globalThis.SN_NOVITA_FUSIONE.uniscaNovita({ base: blob(base), main: blob(main), ramo: blob(punta), manifesto: JSON.parse(blob(main, 'package.json')), oggi: data });
}

test('prova vera: main pubblica la versione su cui il ramo scriveva, e la fusione è verde con la riga nel blocco in cima', () => {
  const r = repoConNovita();
  try {
    const punta = r.ramo('claude/novita', () => r.scrivi(NOVITA, registroFinto([['0.2.11', ['a', 'del ramo']], ['0.2.10', ['vecchia']]])));
    r.suMain(() => {
      r.scrivi('package.json', '{ "name": "prova", "version": "0.2.11" }\n');
      r.scrivi(NOVITA, registroFinto([['0.2.12', ['di main']], ['0.2.11', ['a']], ['0.2.10', ['vecchia']]]));
    });
    const righe = [];
    const p = provaUnitSullaFusione({ root: r.lavoro, punta, scrivi: (s) => righe.push(s) });
    assert.equal(p.esito, 'verde', `${JSON.stringify(p)}\n${righe.join('\n')}`);
    assert.deepEqual({ ...p.novita, sha: '' }, { sha: '', righe: 1, data: p.novita.data, conflitto: false });
    assert.match(righe.join('\n'), /una riga del ramo sotto versioni già uscite su main portata nel blocco in cima/);
    const s = registroDelServer(r, punta, p.novita.data);
    assert.equal(s.ok, true, s.motivo);
    assert.equal(shaBlob(s.src), p.novita.sha, 'il server ricalcola lo stesso registro che la prova ha provato');
    assert.deepEqual(dati(s.src).map((n) => [n.version, n.features]), [['0.2.12', ['di main', 'del ramo']], ['0.2.11', ['a']], ['0.2.10', ['vecchia']]]);
    assert.deepEqual(campoPerIlServer(p).novita, p.novita);
    pulita(r);
  } finally {
    togliCartella(r.casa);
  }
});

test('prova vera: il conflitto sul solo registro si risolve tenendo le righe dei due lati, e la fusione è verde', () => {
  const r = repoConNovita();
  try {
    const punta = r.ramo('claude/conflitto', () => r.scrivi(NOVITA, registroFinto([['0.2.11', ['a', 'del ramo', 'uguale']], ['0.2.10', ['vecchia']]])));
    r.suMain(() => r.scrivi(NOVITA, registroFinto([['0.2.11', ['a', 'di main', 'uguale']], ['0.2.10', ['vecchia']]])));
    const p = provaIn(r, punta);
    assert.equal(p.esito, 'verde', JSON.stringify(p));
    assert.equal(p.novita.conflitto, true);
    const s = registroDelServer(r, punta, p.novita.data);
    assert.equal(shaBlob(s.src), p.novita.sha);
    assert.deepEqual(dati(s.src)[0].features, ['a', 'di main', 'uguale', 'del ramo'], 'nessuna riga persa, nessun doppione');
    assert.match(testoNovita(p.novita), /conflitto sul registro risolto tenendo le righe dei due lati/);
    pulita(r);
    // Con un altro file in conflitto il registro non basta: resta un conflitto, coi due file.
    const lati = (riga) => registroFinto([['0.2.11', ['a', 'di main', 'uguale', riga]], ['0.2.10', ['vecchia']]]);
    const due = r.ramo('claude/due', () => { r.scrivi(NOVITA, lati('altra del ramo')); r.scrivi('valore.txt', 'tre\n'); });
    r.suMain(() => { r.scrivi(NOVITA, lati('altra di main')); r.scrivi('valore.txt', 'quattro\n'); });
    const p2 = provaIn(r, due);
    assert.equal(p2.esito, 'conflitto');
    assert.deepEqual(p2.file.sort(), [NOVITA, 'valore.txt']);
    assert.equal(campoPerIlServer(p2).novita, undefined);
    pulita(r);
  } finally {
    togliCartella(r.casa);
  }
});

test('#3036 prova vera: due aggiunte nello stesso punto di un elenco condiviso si tengono tutte e due, e gli unit girano su quell’unione', () => {
  const MSG = 'src/shared/messages.js';
  const messaggi = (righe) => `(function (global) {\n  const MSG = {\n${righe.map((x) => `    ${x},\n`).join('')}  };\n  global.SN_MSG = MSG;\n})(globalThis);\n`;
  const r = repoConNovita();
  try {
    r.ok(['checkout', '-q', 'main']);
    r.scrivi(MSG, messaggi(["A: 'a'", "Z: 'z'"]));
    r.scrivi('tests/unit/messaggi.test.mjs', "import { test } from 'node:test';\nimport assert from 'node:assert';\nimport { readFileSync } from 'node:fs';\n"
      + `test('le due righe', () => { const t = readFileSync('${MSG}', 'utf8'); assert.match(t, /DI_MAIN/); assert.match(t, /DEL_RAMO/); });\n`);
    r.ok(['add', '-A']);
    r.ok(['commit', '-qm', 'messaggi']);
    r.ok(['push', '-q', 'origin', 'main']);
    const punta = r.ramo('claude/elenchi', () => r.scrivi(MSG, messaggi(["A: 'a'", "DEL_RAMO: 'del_ramo'", "Z: 'z'"])));
    r.suMain(() => r.scrivi(MSG, messaggi(["A: 'a'", "DI_MAIN: 'di_main'", "Z: 'z'"])));
    const righe = [];
    const p = provaUnitSullaFusione({ root: r.lavoro, punta, scrivi: (s) => righe.push(s) });
    assert.equal(p.esito, 'verde', `${JSON.stringify(p)}\n${righe.join('\n')}`);
    assert.match(righe.join('\n'), /Elenchi: il conflitto su src\/shared\/messages\.js risolto tenendo le aggiunte dei due lati/);
    assert.doesNotMatch(righe.join('\n'), /Novità/, 'il registro non c’entra, e non lo si dice');
    // Il registro sale com'è su main: il server ricalcola lo stesso e lo trova uguale a quello dichiarato.
    const s = registroDelServer(r, punta, p.novita.data);
    assert.equal(shaBlob(s.src), p.novita.sha);
    pulita(r);
    // La stessa riga cambiata dai due lati resta un conflitto.
    const urta = r.ramo('claude/urta-elenchi', () => r.scrivi(MSG, messaggi(["A: 'del_ramo'", "DI_MAIN: 'di_main'", "Z: 'z'"])));
    r.suMain(() => r.scrivi(MSG, messaggi(["A: 'di_main'", "DI_MAIN: 'di_main'", "Z: 'z'"])));
    const p2 = provaIn(r, urta);
    assert.equal(p2.esito, 'conflitto');
    assert.deepEqual(p2.file, [MSG]);
    pulita(r);
  } finally {
    togliCartella(r.casa);
  }
});

test('#3036 prova vera: registro ed elenco in conflitto insieme si uniscono tutti e due, e il server ricalcola lo stesso registro', () => {
  const MSG = 'src/shared/messages.js';
  const messaggi = (righe) => `(function (global) {\n  const MSG = {\n${righe.map((x) => `    ${x},\n`).join('')}  };\n  global.SN_MSG = MSG;\n})(globalThis);\n`;
  const registro = (riga) => registroFinto([['0.2.11', ['a', riga]], ['0.2.10', ['vecchia']]]);
  const r = repoConNovita();
  try {
    r.ok(['checkout', '-q', 'main']);
    r.scrivi(MSG, messaggi(["A: 'a'", "Z: 'z'"]));
    r.scrivi('tests/unit/messaggi.test.mjs', "import { test } from 'node:test';\nimport assert from 'node:assert';\nimport { readFileSync } from 'node:fs';\n"
      + `test('le due righe', () => { const t = readFileSync('${MSG}', 'utf8'); assert.match(t, /DI_MAIN/); assert.match(t, /DEL_RAMO/); });\n`);
    r.ok(['add', '-A']);
    r.ok(['commit', '-qm', 'messaggi']);
    r.ok(['push', '-q', 'origin', 'main']);
    const punta = r.ramo('claude/registro-ed-elenchi', () => {
      r.scrivi(NOVITA, registro('del ramo'));
      r.scrivi(MSG, messaggi(["A: 'a'", "DEL_RAMO: 'del_ramo'", "Z: 'z'"]));
    });
    r.suMain(() => {
      r.scrivi(NOVITA, registro('di main'));
      r.scrivi(MSG, messaggi(["A: 'a'", "DI_MAIN: 'di_main'", "Z: 'z'"]));
    });
    const righe = [];
    const p = provaUnitSullaFusione({ root: r.lavoro, punta, scrivi: (s) => righe.push(s) });
    assert.equal(p.esito, 'verde', `${JSON.stringify(p)}\n${righe.join('\n')}`);
    const testo = righe.join('\n');
    assert.match(testo, /Elenchi: il conflitto su src\/shared\/messages\.js risolto tenendo le aggiunte dei due lati/);
    assert.match(testo, /conflitto sul registro risolto tenendo le righe dei due lati/);
    assert.equal(p.novita.conflitto, true);
    const s = registroDelServer(r, punta, p.novita.data);
    assert.equal(s.ok, true, s.motivo);
    assert.equal(shaBlob(s.src), p.novita.sha, 'il server ricalcola lo stesso registro che la prova ha provato');
    assert.deepEqual(dati(s.src)[0].features, ['a', 'di main', 'del ramo']);
    assert.deepEqual(campoPerIlServer(p).novita, p.novita);
    pulita(r);
  } finally {
    togliCartella(r.casa);
  }
});

test('#2959.1: la prova unisce il registro solo quando lo decide la regola condivisa, la stessa che chiama la fila del server', () => {
  const NF = globalThis.SN_NOVITA_FUSIONE;
  const vera = NF.decidiUnione;
  const chieste = [];
  NF.decidiUnione = (x) => { chieste.push(x.conflitto); return { unisci: false, altrimenti: Array.isArray(x.conflitto) && x.conflitto.length ? 'conflitto' : 'git' }; };
  const r = repoConNovita();
  try {
    const punta = r.ramo('claude/conflitto', () => r.scrivi(NOVITA, registroFinto([['0.2.11', ['a', 'del ramo']], ['0.2.10', ['vecchia']]])));
    r.suMain(() => r.scrivi(NOVITA, registroFinto([['0.2.11', ['a', 'di main']], ['0.2.10', ['vecchia']]])));
    const p = provaIn(r, punta);
    assert.equal(p.esito, 'conflitto', 'la regola dice di non unire: il conflitto sul solo registro resta un conflitto');
    assert.deepEqual(chieste, [[NOVITA]]);
    pulita(r);
  } finally {
    NF.decidiUnione = vera;
    togliCartella(r.casa);
  }
});

test('prova vera: un ramo che ha riscritto una riga uscita non si sposta a macchina, e la fusione resta rossa', () => {
  const r = repoConNovita();
  try {
    const punta = r.ramo('claude/riscritta', () => r.scrivi(NOVITA, registroFinto([['0.2.11', ['A riscritta', 'del ramo']], ['0.2.10', ['vecchia']]])));
    r.suMain(() => {
      r.scrivi('package.json', '{ "name": "prova", "version": "0.2.11" }\n');
      r.scrivi(NOVITA, registroFinto([['0.2.12', ['di main']], ['0.2.11', ['a']], ['0.2.10', ['vecchia']]]));
    });
    const righe = [];
    const p = provaUnitSullaFusione({ root: r.lavoro, punta, scrivi: (s) => righe.push(s) });
    assert.equal(p.esito, 'rosso_sulla_fusione', JSON.stringify(p));
    assert.equal(p.novita, undefined);
    assert.match(righe.join('\n'), /non si spostano a macchina \(nel blocco 0\.2\.11 il ramo ha tolto o riscritto/);
    pulita(r);
  } finally {
    togliCartella(r.casa);
  }
});
