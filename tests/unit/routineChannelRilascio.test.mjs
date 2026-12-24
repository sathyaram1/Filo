// Il rilascio dopo il giro del 14/09/2026 (scripts/routine-channel.mjs):
//   - il battito porta lo stato del contenitore (uptime, memoria, carico);
//   - `release` spinge il ramo corrente PRIMA di parlare col server, e se il
//     push fallisce non rilascia;
//   - il rapporto di fine sessione viaggia nel rilascio, con le due ritentate
//     che il server prevede (413 troppo grande, 400 malformato).
//
// Rete finta come in routineChannel.test.mjs (fetchImpl); per la riga di
// comando un server HTTP locale come in sealConsegna.test.mjs.

import '../helpers/senzaSessione.mjs';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, writeFileSync, chmodSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { senzaSessione } from '../helpers/sessione.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const mod = await import('../../scripts/routine-channel.mjs');
const { rapportoVuoto, slugProgetto } = await import('../../scripts/session-report.mjs');
const { ambientePerITest } = await import('../../scripts/run-unit-tests.mjs');

test('il rapporto di ripiego, quando generarlo fallisce, porta la stessa versione di quello vero', () => {
  const src = readFileSync(resolve(REPO, 'scripts', 'routine-channel.mjs'), 'utf8');
  const m = src.match(/rapporto = \{ v: (\d+), role: ruolo/);
  assert.ok(m, 'il rapporto di ripiego c\'è ancora');
  assert.equal(Number(m[1]), rapportoVuoto().v);
});
const {
  heartbeat, release, releaseConRapporto, pushRamoCorrente, statoContenitore,
  memoriaContenitore, rssProcessi, commitRestante,
} = mod;
const { avvioContenitoreS } = await import('../../scripts/lib/memoria-contenitore.mjs');
const { etaContenitoreS } = await import('../../scripts/lib/limite-sessione.mjs');
const { memoriaSpecVerdi } = await import('../../scripts/lib/spec-verdi.mjs');

const reply = (status, body) => ({ status, ok: status < 300, text: async () => JSON.stringify(body) });
const quiet = { sleep: async () => {} };

// ─── C. battito con stato del contenitore ────────────────────────────────────

test('il battito porta uptimeS, freeMb, rssMb, loadAvg: numeri, non stringhe', async () => {
  let sent = null;
  const fetchImpl = async (u, init) => { sent = JSON.parse(init.body); return reply(200, { ok: true, expiresAt: 'x' }); };
  const r = await heartbeat('tkt', { fetchImpl, ...quiet });
  assert.equal(r.ok, true);
  assert.equal(sent.ticket, 'tkt');
  for (const k of ['uptimeS', 'freeMb', 'rssMb', 'loadAvg']) {
    assert.equal(typeof sent[k], 'number', `${k} deve essere un numero`);
    assert.ok(Number.isFinite(sent[k]));
  }
  assert.ok(sent.rssMb > 0, 'un processo Node vivo occupa memoria');
});

// Fuori da un contenitore (niente /proc, niente cgroup: `leggi` risponde null).
const fuori = { leggi: () => null, elenca: () => [] };

test('stato del contenitore: un valore non numerico non parte (il server lo ignorerebbe comunque)', () => {
  const osImpl = { uptime: () => 12.6, freemem: () => 3 * 1048576, loadavg: () => [NaN, 0, 0] };
  const proc = { memoryUsage: () => ({ rss: 2 * 1048576 }) };
  assert.deepEqual(statoContenitore({ osImpl, proc, ...fuori }), { uptimeS: 13, freeMb: 3, rssMb: 2, loadAvg: 0 });
  const senzaCarico = statoContenitore({ osImpl: { ...osImpl, uptime: () => 'boh', loadavg: () => [0.5] }, proc, ...fuori });
  assert.equal(senzaCarico.uptimeS, undefined);
  assert.equal(senzaCarico.loadAvg, 0.5);
});

// Fino al 16/09/2026 rssMb era la memoria del processo che batte (piccola e
// costante) e uptime e memoria libera erano quelli del kernel, cioè della
// macchina ospite: un worker ucciso per il tetto del cgroup lasciava un
// battito con venti giga liberi (giro del 14/09, verifica).
test('in un contenitore le misure sono del contenitore: cgroup v2, età del processo 1, memoria usata dal cgroup', () => {
  const file = {
    '/sys/fs/cgroup/memory.current': '1610612736\n', // 1536 MB
    '/sys/fs/cgroup/memory.max': '4294967296\n', // 4096 MB
    // campo 22 (avvio del processo 1) = 5000 tick = 50 s dopo l'avvio del kernel
    '/proc/1/stat': '1 (init) S 0 1 1 0 -1 4194560 100 0 0 0 1 2 0 0 20 0 1 0 5000 1000 100 18446744073709551615\n',
    '/proc/stat': 'cpu 1 2 3\nbtime 1763000000\n',
  };
  const leggi = (p) => (p in file ? file[p] : null);
  assert.deepEqual(memoriaContenitore(leggi), { usedMb: 1536, limitMb: 4096 });
  const osImpl = { uptime: () => 9 * 86400, freemem: () => 99 * 1048576, loadavg: () => [0.5, 0, 0] };
  const proc = { memoryUsage: () => ({ rss: 2 * 1048576 }) };
  const ora = (1763000000 + 3650) * 1000;
  const battito = statoContenitore({ osImpl, proc, leggi, elenca: () => [], ora });
  assert.deepEqual(battito, { uptimeS: 3600, freeMb: 2560, rssMb: 1536, loadAvg: 0.5 },
    'uptime del contenitore, memoria che manca al tetto, memoria usata dal contenitore');
  // Un conto solo (#3108.1): il battito e gli avvisi di fine sessione danno la stessa età alla stessa sessione.
  assert.equal(battito.uptimeS, etaContenitoreS({ ora, avvioS: avvioContenitoreS(leggi) }));
  const canale = readFileSync(resolve(REPO, 'scripts', 'routine-channel.mjs'), 'utf8');
  assert.doesNotMatch(canale, /\/proc\/1\/stat/, 'il canale non rifà il conto da sé');
});

test('cgroup v1 senza tetto e, senza cgroup, la memoria è la somma di tutti i processi', () => {
  const v1 = {
    '/sys/fs/cgroup/memory/memory.usage_in_bytes': '104857600',
    '/sys/fs/cgroup/memory/memory.limit_in_bytes': '9223372036854771712',
  };
  const leggiV1 = (p) => (p in v1 ? v1[p] : null);
  assert.deepEqual(memoriaContenitore(leggiV1), { usedMb: 100, limitMb: 0 });
  assert.equal(memoriaContenitore(() => null), null);
  assert.equal(memoriaContenitore(() => 'boh'), null, 'un cgroup illeggibile non è un numero');
  // senza tetto: la memoria libera resta quella del kernel, l'usata è del cgroup
  const osImpl = { uptime: () => 10, freemem: () => 7 * 1048576, loadavg: () => [0] };
  const proc = { memoryUsage: () => ({ rss: 1048576 }) };
  assert.deepEqual(statoContenitore({ osImpl, proc, leggi: leggiV1, elenca: () => [] }), { uptimeS: 10, freeMb: 7, rssMb: 100, loadAvg: 0 });
  // Linux senza cgroup: la somma delle pagine residenti di tutti i processi (4 KB l'una)
  const statm = { '/proc/12/statm': '1000 256 10 1 0 100 0', '/proc/34/statm': '2000 768 10 1 0 100 0' };
  const leggiStatm = (p) => (p in statm ? statm[p] : null);
  const elenca = () => ['12', '34', 'self', 'meminfo'];
  assert.equal(rssProcessi(leggiStatm, elenca), 4);
  assert.equal(rssProcessi(() => null, () => []), null);
  assert.deepEqual(statoContenitore({ osImpl, proc, leggi: leggiStatm, elenca }), { uptimeS: 10, freeMb: 7, rssMb: 4, loadAvg: 0 });
});

// ─── D. il rapporto nel rilascio ─────────────────────────────────────────────

const RAPPORTO = { v: 1, role: 'resolver', ticket: 't', tools: { total: 2, byName: { Bash: 2 }, timeouts: 0, errors: 0 }, notes: ['una nota'], costUsd: 1 };

test('release: il rapporto viaggia col nome `report`; senza rapporto non c\'è la chiave', async () => {
  const corpi = [];
  const fetchImpl = async (u, init) => { corpi.push(JSON.parse(init.body)); return reply(200, { ok: true }); };
  await release('t', '', { fetchImpl, ...quiet }, RAPPORTO);
  await release('t', '', { fetchImpl, ...quiet });
  assert.deepEqual(corpi[0].report, RAPPORTO);
  assert.equal('report' in corpi[1], false);
});

test('413 report_too_big: si ritenta una volta senza tools.byName e notes', async () => {
  const corpi = [];
  const fetchImpl = async (u, init) => {
    const b = JSON.parse(init.body); corpi.push(b);
    return b.report && b.report.tools && b.report.tools.byName
      ? reply(413, { ok: false, reason: 'report_too_big', bytes: 9000, max: 8000 })
      : reply(200, { ok: true });
  };
  const r = await releaseConRapporto('t', '', RAPPORTO, { fetchImpl, ...quiet });
  assert.equal(r.ok, true);
  assert.equal(r.rapporto, 'ridotto');
  assert.equal(corpi.length, 2);
  assert.equal('byName' in corpi[1].report.tools, false);
  assert.equal('notes' in corpi[1].report, false);
  assert.equal(corpi[1].report.tools.total, 2, 'il resto del rapporto resta');
  assert.match(r.avviso, /9000.*8000/);
  assert.deepEqual(RAPPORTO.tools.byName, { Bash: 2 }, 'l\'originale non viene mutilato');
});

test('413 anche ridotto: si rilascia senza rapporto, e lo si dice', async () => {
  const corpi = [];
  const fetchImpl = async (u, init) => {
    const b = JSON.parse(init.body); corpi.push(b);
    return b.report ? reply(413, { ok: false, reason: 'report_too_big', bytes: 9, max: 1 }) : reply(200, { ok: true });
  };
  const r = await releaseConRapporto('t', 'guasto x', RAPPORTO, { fetchImpl, ...quiet });
  assert.equal(r.ok, true);
  assert.equal(r.rapporto, 'scartato');
  assert.equal(corpi.length, 3);
  assert.equal('report' in corpi[2], false);
  assert.equal(corpi[2].fault, 'guasto x', 'il guasto dichiarato resta anche nella ritentata');
  assert.match(r.avviso, /SENZA rapporto/);
});

test('400 report_malformed: si rilascia senza rapporto, e lo si dice', async () => {
  const corpi = [];
  const fetchImpl = async (u, init) => {
    const b = JSON.parse(init.body); corpi.push(b);
    return b.report ? reply(400, { ok: false, reason: 'report_malformed', detail: 'campo x' }) : reply(200, { ok: true });
  };
  const r = await releaseConRapporto('t', '', RAPPORTO, { fetchImpl, ...quiet });
  assert.equal(r.ok, true);
  assert.equal(r.rapporto, 'scartato');
  assert.equal(corpi.length, 2);
  // Il dettaglio del server sta nella PRIMA risposta: fino al giro 2 della
  // verifica si leggeva la seconda (senza rapporto) e il dettaglio spariva.
  assert.match(r.avviso, /report_malformed: campo x/);
});

// #882: un server che non conosce ancora il campo `listino` non deve far rilasciare ogni routine senza rapporto.
const conListino = { ...RAPPORTO, listino: '2026-10-06' };
const rifiutaListino = (corpi, extra = () => null) => async (u, init) => {
  const b = JSON.parse(init.body); corpi.push(b);
  return (b.report && extra(b)) || (b.report && 'listino' in b.report
    ? reply(400, { ok: false, reason: 'report_malformed', detail: 'campo listino' })
    : reply(200, { ok: true }));
};

test('400 report_malformed sul listino: il rapporto parte senza il campo, con la versione nelle note', async () => {
  const corpi = [];
  const r = await releaseConRapporto('t', '', conListino, { fetchImpl: rifiutaListino(corpi), ...quiet });
  assert.equal(r.ok, true);
  assert.equal(r.rapporto, 'ridotto');
  assert.equal(corpi.length, 2);
  assert.equal('listino' in corpi[1].report, false);
  assert.deepEqual(corpi[1].report.notes, ['una nota', 'listino 2026-10-06']);
  assert.equal(corpi[1].report.costUsd, 1, 'il resto del rapporto resta');
  assert.match(r.avviso, /campo listino.*nelle note/);
  assert.equal(conListino.listino, '2026-10-06', 'l\'originale non viene mutilato');
});

test('un server che accetta il listino lo riceve al primo colpo, senza avvisi', async () => {
  const corpi = [];
  const r = await releaseConRapporto('t', '', conListino, { fetchImpl: async (u, init) => { corpi.push(JSON.parse(init.body)); return reply(200, { ok: true }); }, ...quiet });
  assert.equal(r.rapporto, 'allegato');
  assert.equal(corpi.length, 1);
  assert.equal(corpi[0].report.listino, '2026-10-06');
  assert.equal('avviso' in r, false);
});

test('malformato anche senza listino: si rilascia senza rapporto, col dettaglio del primo rifiuto', async () => {
  const corpi = [];
  const fetchImpl = async (u, init) => {
    const b = JSON.parse(init.body); corpi.push(b);
    return b.report ? reply(400, { ok: false, reason: 'report_malformed', detail: corpi.length === 1 ? 'campo listino' : 'campo y' }) : reply(200, { ok: true });
  };
  const r = await releaseConRapporto('t', '', conListino, { fetchImpl, ...quiet });
  assert.equal(r.ok, true);
  assert.equal(r.rapporto, 'scartato');
  assert.equal(corpi.length, 3);
  assert.equal('report' in corpi[2], false);
  assert.match(r.avviso, /report_malformed: campo listino\): rilasciato SENZA rapporto/);
});

test('troppo grande e poi malformato sul listino: arriva quello snello senza listino', async () => {
  const corpi = [];
  const grosso = (b) => (b.report.tools && b.report.tools.byName ? reply(413, { ok: false, reason: 'report_too_big', bytes: 9000, max: 8000 }) : null);
  const r = await releaseConRapporto('t', '', conListino, { fetchImpl: rifiutaListino(corpi, grosso), ...quiet });
  assert.equal(r.ok, true);
  assert.equal(r.rapporto, 'ridotto');
  const ultimo = corpi[corpi.length - 1].report;
  assert.ok(ultimo, 'un rapporto è arrivato');
  assert.equal('listino' in ultimo, false);
  assert.equal('byName' in ultimo.tools, false);
  assert.match(r.avviso, /listino/);
  assert.match(r.avviso, /9000.*8000/);
});

// SPEC-MANUTENTORE § 6: falliti e attese escono dal rapporto e vanno nei campi che il server tiene sul biglietto
// (strumentiFalliti, attese); un server che non li conosce riceve tutto il resto.
const conDati = {
  ...RAPPORTO, listino: '2026-10-06', falliti: [{ strumento: 'Bash', errore: 'exit 1', dopo: 'riprovato uguale' }, { strumento: 'Bash', cosa: 'Run spec salva', errore: 'exit 1: ✘ salva' }],
  attese: [{ strumento: 'Bash', cosa: 'Run unit tests', s: 240 }, { strumento: 'Read', cosa: '', s: 30 }], atteseOltre30: 1,
};
const conCampi = (b) => 'strumentiFalliti' in b || 'attese' in b;

test('falliti e attese arrivano coi nomi del server, fuori dal rapporto; le attese da 30 s non partono', async () => {
  const corpi = [];
  const r = await releaseConRapporto('t', '', conDati, { fetchImpl: async (u, init) => { corpi.push(JSON.parse(init.body)); return reply(200, { ok: true }); }, ...quiet });
  assert.equal(r.rapporto, 'allegato');
  assert.equal(corpi.length, 1);
  assert.deepEqual(corpi[0].strumentiFalliti, [{ nome: 'Bash', errore: 'exit 1', poi: 'riprovato uguale' }, { nome: 'Bash: Run spec salva', errore: 'exit 1: ✘ salva' }]);
  assert.deepEqual(corpi[0].attese, [{ cosa: 'Bash: Run unit tests', secondi: 240 }]);
  assert.equal('falliti' in corpi[0].report, false);
  assert.equal('attese' in corpi[0].report, false);
  assert.equal(corpi[0].report.atteseOltre30, 1, 'il conto resta nel rapporto');
  assert.equal(conDati.falliti.length, 2, 'l\'originale non viene mutilato');
});

test('la domanda di processo viaggia nel rilascio come domandaProcesso', async () => {
  const corpi = [];
  await releaseConRapporto('t', '', RAPPORTO, { processo: '  quale ordine per i due rilievi?  ', fetchImpl: async (u, init) => { corpi.push(JSON.parse(init.body)); return reply(200, { ok: true }); }, ...quiet });
  assert.equal(corpi[0].domandaProcesso, 'quale ordine per i due rilievi?');
  const senza = [];
  await releaseConRapporto('t', '', RAPPORTO, { fetchImpl: async (u, init) => { senza.push(JSON.parse(init.body)); return reply(200, { ok: true }); }, ...quiet });
  assert.equal('domandaProcesso' in senza[0], false);
});

test('400 report_malformed su falliti e attese: il rapporto parte senza di loro, listino compreso, e lo si dice', async () => {
  const corpi = [];
  const fetchImpl = async (u, init) => {
    const b = JSON.parse(init.body); corpi.push(b);
    return b.report && conCampi(b) ? reply(400, { ok: false, reason: 'report_malformed', detail: 'campo strumentiFalliti' }) : reply(200, { ok: true });
  };
  const r = await releaseConRapporto('t', '', conDati, { fetchImpl, ...quiet });
  assert.equal(r.ok, true);
  assert.equal(r.rapporto, 'ridotto');
  assert.equal(corpi.length, 2);
  assert.equal(conCampi(corpi[1]), false);
  assert.equal('atteseOltre30' in corpi[1].report, false);
  assert.equal(corpi[1].report.listino, '2026-10-06', 'il listino, che il server conosce, resta');
  assert.deepEqual(corpi[1].report.tools.byName, { Bash: 2 });
  assert.match(r.avviso, /strumenti falliti e attese \(report_malformed: campo strumentiFalliti\): allegato senza/);
});

test('malformato anche senza falliti e attese: poi senza listino, poi senza rapporto, col dettaglio del primo rifiuto', async () => {
  const corpi = [];
  const fetchImpl = async (u, init) => {
    const b = JSON.parse(init.body); corpi.push(b);
    return b.report ? reply(400, { ok: false, reason: 'report_malformed', detail: `campo ${corpi.length}` }) : reply(200, { ok: true });
  };
  const r = await releaseConRapporto('t', '', conDati, { fetchImpl, ...quiet });
  assert.equal(r.ok, true);
  assert.equal(r.rapporto, 'scartato');
  assert.equal(corpi.length, 4);
  assert.equal('listino' in corpi[2].report, false);
  assert.equal('report' in corpi[3], false);
  assert.match(r.avviso, /report_malformed: campo 1\): rilasciato SENZA rapporto/);
});

test('413 con falliti e attese: prima si tolgono loro, e l\'elenco degli strumenti resta', async () => {
  const corpi = [];
  const fetchImpl = async (u, init) => {
    const b = JSON.parse(init.body); corpi.push(b);
    return conCampi(b) ? reply(413, { ok: false, reason: 'report_too_big', bytes: 9000, max: 8192 }) : reply(200, { ok: true });
  };
  const r = await releaseConRapporto('t', '', conDati, { fetchImpl, ...quiet });
  assert.equal(r.rapporto, 'ridotto');
  assert.equal(corpi.length, 2);
  assert.deepEqual(corpi[1].report.tools.byName, { Bash: 2 });
  assert.deepEqual(corpi[1].report.notes, ['una nota']);
  assert.match(r.avviso, /9000 byte, massimo 8192\): allegato senza strumenti falliti e attese/);
});

test('413 anche senza falliti e attese: l\'ultimo tentativo è quello snello, senza nessuno dei due elenchi', async () => {
  const corpi = [];
  const fetchImpl = async (u, init) => {
    const b = JSON.parse(init.body); corpi.push(b);
    return b.report && b.report.tools && b.report.tools.byName ? reply(413, { ok: false, reason: 'report_too_big', bytes: 9000, max: 8192 }) : reply(200, { ok: true });
  };
  const r = await releaseConRapporto('t', '', conDati, { fetchImpl, ...quiet });
  assert.equal(r.rapporto, 'ridotto');
  assert.equal(corpi.length, 3);
  const ultimo = corpi[2];
  assert.equal('byName' in ultimo.report.tools, false);
  assert.equal(conCampi(ultimo), false);
  assert.match(r.avviso, /senza l'elenco degli strumenti e le note, né falliti e attese/);
});

test('un altro rifiuto del server NON viene ritentato senza rapporto: il no è una risposta', async () => {
  let n = 0;
  const fetchImpl = async () => { n += 1; return reply(401, { ok: false, reason: 'dead_ticket' }); };
  const r = await releaseConRapporto('t', '', RAPPORTO, { fetchImpl, ...quiet });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'dead_ticket');
  assert.equal(n, 1);
});

// ─── B. il push prima del rilascio ───────────────────────────────────────────

const made = [];
function g(cwd, args) { return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); }
function commitFile(cwd, name) {
  writeFileSync(resolve(cwd, name), `${name}\n`, 'utf8');
  g(cwd, ['add', '-A']);
  g(cwd, ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '-m', name]);
}
/** Repo di lavoro con un finto origin già popolato di `main`. */
function scena() {
  const base = cartellaTemporanea('filo-release-push-');
  made.push(base);
  const origin = resolve(base, 'origin.git');
  const work = resolve(base, 'work');
  mkdirSync(origin); mkdirSync(work);
  g(origin, ['init', '--bare', '-q', '--initial-branch=main']);
  g(work, ['init', '-q', '--initial-branch=main']);
  g(work, ['remote', 'add', 'origin', origin]);
  commitFile(work, 'base.txt');
  g(work, ['push', '-q', 'origin', 'main']);
  g(work, ['remote', 'set-head', 'origin', 'main']);
  return { base, origin, work };
}
const remoteSha = (origin, ramo) => (g(origin, ['rev-parse', '--verify', '-q', `refs/heads/${ramo}`]) || '');
test.after(() => { for (const d of made) { try { togliCartella(d); } catch (_) {} } });

describe('pushRamoCorrente', () => {
  test('un ramo mai spedito arriva su origin; uno riscritto da un rebase pure (--force-with-lease)', () => {
    const { origin, work } = scena();
    g(work, ['checkout', '-q', '-b', 'worker/7']);
    commitFile(work, 'a.js');
    const primo = pushRamoCorrente(work);
    assert.deepEqual(primo, { ok: true, skipped: false, branch: 'worker/7', punta: g(work, ['rev-parse', 'HEAD']) });
    assert.equal(remoteSha(origin, 'worker/7'), g(work, ['rev-parse', 'HEAD']));
    // Rebase: A sparisce, al suo posto C. Origin ha A.
    g(work, ['reset', '-q', '--hard', 'HEAD~1']);
    commitFile(work, 'c.js');
    const secondo = pushRamoCorrente(work);
    assert.equal(secondo.ok, true);
    assert.equal(secondo.forced, true);
    assert.equal(remoteSha(origin, 'worker/7'), g(work, ['rev-parse', 'HEAD']),
      'il commit finale del worker deve essere su origin: il contenitore muore dopo il rilascio');
    assert.equal(secondo.punta, remoteSha(origin, 'worker/7'), 'anche dopo il lease la punta è quella spinta');
  });

  test('qualcun altro ha spinto nel frattempo: il lease rifiuta e il push non riesce, con la causa', () => {
    const { base, origin, work } = scena();
    g(work, ['checkout', '-q', '-b', 'worker/8']);
    commitFile(work, 'a.js');
    assert.equal(pushRamoCorrente(work).ok, true);
    const altro = resolve(base, 'altro');
    g(base, ['clone', '-q', origin, altro]);
    g(altro, ['checkout', '-q', 'worker/8']);
    commitFile(altro, 'di-un-altro.js');
    g(altro, ['push', '-q', 'origin', 'worker/8']);
    const b = g(altro, ['rev-parse', 'HEAD']);
    g(work, ['reset', '-q', '--hard', 'HEAD~1']);
    commitFile(work, 'c.js');
    const r = pushRamoCorrente(work);
    assert.equal(r.ok, false);
    assert.match(r.reason, /force-with-lease/);
    assert.equal(remoteSha(origin, 'worker/8'), b, 'il lavoro dell\'altro resta');
  });

  test('HEAD staccata e ramo protetto: si salta (ok, skipped), niente parte', () => {
    const { origin, work } = scena();
    const prima = remoteSha(origin, 'main');
    commitFile(work, 'su-main.js');
    const suMain = pushRamoCorrente(work);
    assert.equal(suMain.ok, true); assert.equal(suMain.skipped, true); assert.match(suMain.reason, /protetto/);
    assert.equal(remoteSha(origin, 'main'), prima, 'main non si tocca da qui');
    g(work, ['checkout', '-q', '--detach', 'HEAD']);
    const staccata = pushRamoCorrente(work);
    assert.equal(staccata.ok, true); assert.equal(staccata.skipped, true); assert.match(staccata.reason, /staccata/);
    assert.equal(suMain.punta, undefined, 'niente spinto, niente punta da registrare');
    assert.equal(staccata.punta, undefined);
  });

  test('origin irraggiungibile: ok falso con il motivo di git', () => {
    const { work } = scena();
    g(work, ['checkout', '-q', '-b', 'worker/9']);
    g(work, ['remote', 'set-url', 'origin', resolve(work, 'non-esiste.git')]);
    commitFile(work, 'a.js');
    const r = pushRamoCorrente(work);
    assert.equal(r.ok, false);
    assert.equal(r.branch, 'worker/9');
    assert.match(r.reason, /non-esiste|does not appear|repository/i);
  });
});

// ─── La riga di comando, tutta insieme ───────────────────────────────────────

// L'hook committa solo su Edit/Write: un file nato da una shell al rilascio
// restava fuori dai commit, il rilascio spediva HEAD e diceva «spedito», e
// quel lavoro moriva col contenitore (giro del 14/09, verifica).
describe('commitRestante: quello che è rimasto fuori dai commit parte col rilascio', () => {
  test('un file nato da una shell viene committato (con la provenienza) e poi spedito', () => {
    const { origin, work } = scena();
    g(work, ['checkout', '-q', '-b', 'worker/20']);
    writeFileSync(resolve(work, 'nato-da-shell.txt'), 'x\n', 'utf8');
    const c = commitRestante(work, { env: { FILO_ROUTINE: '1' } });
    assert.equal(c.ok, true);
    assert.equal(c.skipped, false);
    assert.deepEqual(c.committed, ['nato-da-shell.txt']);
    assert.equal(g(work, ['status', '--porcelain']), '', 'niente resta fuori');
    assert.equal(g(work, ['log', '-1', '--format=%an <%ae>']), 'claude-routine <claude@routine>');
    assert.equal(g(work, ['log', '-1', '--format=%s']), 'auto: rilascio — nato-da-shell.txt');
    assert.equal(pushRamoCorrente(work).ok, true);
    assert.ok(g(origin, ['ls-tree', '--name-only', 'worker/20']).includes('nato-da-shell.txt'), 'il file è arrivato su origin');
    // in locale l'autore è quello locale
    writeFileSync(resolve(work, 'altro.txt'), 'y\n', 'utf8');
    assert.equal(commitRestante(work, { env: {} }).ok, true);
    assert.equal(g(work, ['log', '-1', '--format=%an']), 'claude-local');
  });

  test('directory pulita: niente commit; ramo protetto o HEAD staccata: si salta e si dice', () => {
    const { work } = scena();
    writeFileSync(resolve(work, 'su-main.txt'), 'x\n', 'utf8');
    const suMain = commitRestante(work);
    assert.deepEqual(suMain, { ok: true, skipped: true, committed: [], reason: "'main' è un ramo protetto: non committo" });
    assert.notEqual(g(work, ['status', '--porcelain']), '', 'sul ramo principale non si committa');
    g(work, ['checkout', '-q', '-b', 'worker/21']);
    g(work, ['add', '-A']);
    g(work, ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '-m', 'pulito']);
    assert.deepEqual(commitRestante(work), { ok: true, skipped: false, committed: [], reason: '' });
    g(work, ['checkout', '-q', '--detach']);
    writeFileSync(resolve(work, 'staccata.txt'), 'x\n', 'utf8');
    const staccata = commitRestante(work);
    assert.equal(staccata.skipped, true);
    assert.match(staccata.reason, /staccata/);
  });
});

function fintoServer(rispondi) {
  const ricevute = [];
  const srv = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      let json = {}; try { json = JSON.parse(body); } catch (_) {}
      ricevute.push({ url: req.url, body: json });
      const { status, reply: r } = rispondi(req.url, json);
      res.statusCode = status;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(r));
    });
  });
  // Le prove lo aprono prima del deposito git: se il deposito fallisce il server resta aperto, e non deve tenere vivo il
  // file, che con `node --test` da solo restava appeso invece di finire rosso (#3004). Sentinella:
  // tests/unit/rilascioDepositoRotto.test.mjs.
  srv.unref();
  return new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok({ srv, port: srv.address().port, ricevute })));
}
// Il figlio non vede la sessione che lancia i test, come sotto `npm run test:unit`: col file lanciato a mano in una
// routine misurava il consumo vero, che finiva nel rilascio e nel deposito di prova (#1123.2, #1084.2).
function cli(args, env, chiLancia = process.env) {
  return new Promise((done) => {
    execFile(process.execPath, [resolve(REPO, 'scripts', 'routine-channel.mjs'), ...args], { env: { ...senzaSessione(ambientePerITest(chiLancia)), ...env } },
      (err, so, se) => done({ code: err ? (err.code ?? 1) : 0, so: String(so || ''), se: String(se || '') }));
  });
}

describe('release da riga di comando', () => {
  test('spinge il ramo, poi rilascia col rapporto allegato (rapporto minimo: qui non c\'è un transcript)', async () => {
    const { srv, port, ricevute } = await fintoServer(() => ({ status: 200, reply: { ok: true } }));
    const { origin, work } = scena();
    try {
      g(work, ['checkout', '-q', '-b', 'worker/10']);
      commitFile(work, 'lavoro.js');
      const r = await cli(['release', 'tkt-cli', '--role', 'resolver'], {
        FILO_ROUTINE_API: `http://127.0.0.1:${port}`, FILO_REPO_ROOT: work, FILO_NO_BEAT: '1',
      });
      assert.equal(r.code, 0, `stderr: ${r.se}`);
      assert.match(r.so, /biglietto rilasciato/);
      assert.match(r.se, /spedito su origin/);
      assert.equal(remoteSha(origin, 'worker/10'), g(work, ['rev-parse', 'HEAD']));
      const rilascio = ricevute.find((x) => x.url.includes('routineRelease'));
      assert.ok(rilascio, 'il server ha ricevuto il rilascio');
      assert.equal(rilascio.body.ticket, 'tkt-cli');
      assert.equal(rilascio.body.report.v, rapportoVuoto().v);
      assert.equal(rilascio.body.report.role, 'resolver');
      assert.equal(rilascio.body.report.ticket, 'tkt-cli');
      assert.ok(Array.isArray(rilascio.body.report.notes) && rilascio.body.report.notes.length >= 1, 'senza transcript: la nota c\'è');
      // #2021: la punta lasciata dal rilascio arriva al server, che la scrive nel registro del ramo.
      assert.equal(rilascio.body.branch, 'worker/10');
      assert.equal(rilascio.body.sha, remoteSha(origin, 'worker/10'));
    } finally { srv.close(); }
  });

  // #2021: la pulizia dopo il verdetto la committa e la spinge il rilascio; se la sua punta non arriva al server, il
  // registro del ramo trova all'emissione dopo un commit che nessuna voce copre e segna il buco per sempre.
  test('il commit fatto dopo l\'ultima consegna parte col rilascio, e il rilascio porta la sua punta', async () => {
    const { srv, port, ricevute } = await fintoServer(() => ({ status: 200, reply: { ok: true } }));
    const { origin, work } = scena();
    try {
      g(work, ['checkout', '-q', '-b', 'worker/10b']);
      commitFile(work, 'prova-del-giro.spec.mjs');
      g(work, ['push', '-q', 'origin', 'HEAD:refs/heads/worker/10b']);
      const consegnato = g(work, ['rev-parse', 'HEAD']);
      g(work, ['rm', '-q', 'prova-del-giro.spec.mjs']);
      g(work, ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '-m', 'via le prove dei rilievi messi da parte']);
      const r = await cli(['release', 'tkt-cli', '--role', 'verifier', '--senza-rapporto'], {
        FILO_ROUTINE_API: `http://127.0.0.1:${port}`, FILO_REPO_ROOT: work, FILO_NO_BEAT: '1',
      });
      assert.equal(r.code, 0, `stderr: ${r.se}`);
      const punta = remoteSha(origin, 'worker/10b');
      assert.notEqual(punta, consegnato, 'la pulizia è arrivata su origin');
      const rilascio = ricevute.find((x) => x.url.includes('routineRelease'));
      assert.deepEqual(rilascio.body, { ticket: 'tkt-cli', domandaAlRilascio: true, branch: 'worker/10b', sha: punta });
    } finally { srv.close(); }
  });

  test('push saltato (ramo protetto): il rilascio non dichiara nessuna punta', async () => {
    const { srv, port, ricevute } = await fintoServer(() => ({ status: 200, reply: { ok: true } }));
    const { work } = scena();
    try {
      const r = await cli(['release', 'tkt-cli', '--senza-rapporto'], { FILO_ROUTINE_API: `http://127.0.0.1:${port}`, FILO_REPO_ROOT: work, FILO_NO_BEAT: '1' });
      assert.equal(r.code, 0, `stderr: ${r.se}`);
      assert.match(r.se, /push saltato/);
      assert.deepEqual(ricevute.find((x) => x.url.includes('routineRelease')).body, { ticket: 'tkt-cli', domandaAlRilascio: true });
    } finally { srv.close(); }
  });

  test('push fallito: NON rilascia, esce diverso da zero e dice la causa', async () => {
    const { srv, port, ricevute } = await fintoServer(() => ({ status: 200, reply: { ok: true } }));
    const { work } = scena();
    try {
      g(work, ['checkout', '-q', '-b', 'worker/11']);
      g(work, ['remote', 'set-url', 'origin', resolve(work, 'non-esiste.git')]);
      commitFile(work, 'lavoro.js');
      const r = await cli(['release', 'tkt-cli'], { FILO_ROUTINE_API: `http://127.0.0.1:${port}`, FILO_REPO_ROOT: work, FILO_NO_BEAT: '1' });
      assert.notEqual(r.code, 0);
      assert.match(r.se, /NON è arrivato su origin/);
      assert.match(r.se, /Non ho rilasciato niente/);
      assert.equal(ricevute.length, 0, 'il server non deve essere stato chiamato');
    } finally { srv.close(); }
  });

  // Un push a mano in cloud resta fermo sul controllo dei permessi (#1797): in routine la strada è il guasto, e regge.
  test('push fallito in una routine: niente push a mano, e il rilascio col guasto che suggerisce passa', async () => {
    const { srv, port, ricevute } = await fintoServer(() => ({ status: 200, reply: { ok: true } }));
    const { work } = scena();
    try {
      g(work, ['checkout', '-q', '-b', 'worker/11b']);
      g(work, ['remote', 'set-url', 'origin', resolve(work, 'non-esiste.git')]);
      commitFile(work, 'lavoro.js');
      const env = { FILO_ROUTINE_API: `http://127.0.0.1:${port}`, FILO_REPO_ROOT: work, FILO_NO_BEAT: '1', FILO_ROUTINE: '1' };
      const r = await cli(['release', 'tkt-cli'], env);
      assert.notEqual(r.code, 0);
      assert.match(r.se, /Non spingere a mano/);
      assert.doesNotMatch(r.se, /sistema il push/);
      assert.match(r.se, /--guasto "guasto: github: [^"]*" --senza-push/);
      const g2 = await cli(['release', 'tkt-cli', '--guasto', 'guasto: github: push rifiutato', '--senza-push'], env);
      assert.equal(g2.code, 0, `stderr: ${g2.se}`);
      assert.match(g2.so, /guasto dichiarato/);
      assert.equal(ricevute.filter((x) => x.url.includes('routineRelease')).length, 1);
    } finally { srv.close(); }
  });

  // #2017: con uscita 0 chi rilascia crede il semaforo libero e se ne va, e il lavoro resta fermo fino alla scadenza.
  test('rilascio non andato: 4 se il server rifiuta, 3 se il canale è giù, mai 0, e la riga dice cosa fare', async () => {
    const { work } = scena();
    const nudo = ['release', 'tkt-cli', '--role', 'resolver', '--senza-push', '--senza-rapporto'];
    const casi = [
      { status: 401, reply: { ok: false, reason: 'dead_ticket' }, code: 4, so: /rilascio non riuscito \(dead_ticket\)/, se: /RIFIUTATO dal server: .*già tornato in coda.*chiudi/ },
      { status: 429, reply: { ok: false, reason: 'rate_limited', detail: 'aspetta 40 s' }, code: 4, so: /rilascio non riuscito \(rate_limited: aspetta 40 s\)/, se: /RIFIUTATO dal server: il biglietto NON è rilasciato/ },
      { status: 403, reply: {}, code: 4, so: /rilascio non riuscito \(http_403\)/, se: /RIFIUTATO dal server/ },
      { status: 503, reply: { ok: false, reason: 'server_error' }, code: 3, so: /rilascio non riuscito \(server_error\)/, se: /guasto: il canale non ha risposto/ },
    ];
    for (const c of casi) {
      const { srv, port } = await fintoServer(() => c);
      try {
        const r = await cli(nudo, { FILO_ROUTINE_API: `http://127.0.0.1:${port}`, FILO_REPO_ROOT: work, FILO_NO_BEAT: '1' });
        assert.equal(r.code, c.code, `${c.status}: ${r.so}${r.se}`);
        assert.match(r.so, c.so);
        assert.match(r.se, c.se);
        assert.doesNotMatch(r.so, /OK: biglietto rilasciato/);
      } finally { srv.close(); }
    }
  });

  test('canale irraggiungibile o risposta illeggibile: il rilascio è un guasto (3), non un rifiuto', () => {
    assert.equal(mod.rilascioFallito({ status: 0, reason: 'network', body: { ok: false, reason: 'network' } }).uscita, 3);
    assert.equal(mod.rilascioFallito({ status: 200, reason: 'malformed_response', body: { ok: false, reason: 'malformed_response' } }).uscita, 3);
  });

  test('i ruoli che rilasciano dicono cosa fare con le uscite 4 e 3 del rilascio', () => {
    const ruolo = (f) => readFileSync(resolve(REPO, 'routines', 'roles', f), 'utf8').replace(/\s+/g, ' ');
    assert.match(ruolo('_contratto-worker.md'), /Il rilascio esce con gli stessi codici.*solo 0 vuol dire rilasciato\. Con 4 o 3 il biglietto non è rilasciato/);
    for (const f of ['sessione.md', 'orchestrator.md']) {
      assert.match(ruolo(f), /4\W+\(rifiutato dal server\) o \W*3\W+\(canale giù\) non è rilasciato: chiudi/, f);
    }
  });

  test('--senza-push e --senza-rapporto: rilascio nudo, come prima', async () => {
    const { srv, port, ricevute } = await fintoServer(() => ({ status: 200, reply: { ok: true } }));
    const { work } = scena();
    try {
      g(work, ['checkout', '-q', '-b', 'worker/12']);
      g(work, ['remote', 'set-url', 'origin', resolve(work, 'non-esiste.git')]);
      const r = await cli(['release', 'tkt-cli', '--senza-push', '--senza-rapporto', '--guasto', 'motivo'], {
        FILO_ROUTINE_API: `http://127.0.0.1:${port}`, FILO_REPO_ROOT: work, FILO_NO_BEAT: '1',
      });
      assert.equal(r.code, 0, `stderr: ${r.se}`);
      const rilascio = ricevute.find((x) => x.url.includes('routineRelease'));
      assert.deepEqual(rilascio.body, { ticket: 'tkt-cli', fault: 'motivo', domandaAlRilascio: true });
    } finally { srv.close(); }
  });

  // #3108: chi guarda il feedback deve trovare il perché di un rilascio senza esito, anche senza rapporto generato.
  test('--ripresa riuscito: dichiarata al server coi verdi, senza guasto, e «già in coda» solo se il server la riconosce', async () => {
    let riconosce = true;
    const { srv, port, ricevute } = await fintoServer(() => ({ status: 200, reply: { ok: true, ...(riconosce ? { ripresa: true } : {}) } }));
    const { origin, work } = scena();
    const env = { FILO_ROUTINE_API: `http://127.0.0.1:${port}`, FILO_REPO_ROOT: work, FILO_NO_BEAT: '1' };
    const rilasci = () => ricevute.filter((x) => x.url.includes('routineRelease'));
    try {
      g(work, ['checkout', '-q', '-b', 'worker/ripresa']);
      commitFile(work, 'lavoro.js');
      const memoria = memoriaSpecVerdi(work, g(work, ['rev-parse', 'HEAD']));
      memoria.segna(['tests/uno.spec.mjs']);
      const r = await cli(['release', 'tkt-cli', '--role', 'verifier', '--ripresa', 'parti 1-3 fatte, restano i controlli'], env);
      assert.equal(r.code, 0, `stderr: ${r.se}`);
      assert.match(r.so, /rilasciato per la ripresa: il lavoro è già in coda/);
      assert.equal(remoteSha(origin, 'worker/ripresa'), g(work, ['rev-parse', 'HEAD']), 'il ramo parte prima del rilascio');
      const conRapporto = rilasci()[0].body;
      assert.deepEqual(conRapporto.ripresa, {
        dove: 'parti 1-3 fatte, restano i controlli', controlliVerdi: { chiave: memoria.chiave, verdi: ['tests/uno.spec.mjs'] },
      });
      assert.equal(conRapporto.fault, undefined, 'la ripresa non è un guasto');
      assert.ok(conRapporto.report.notes.some((n) => /^ripresa: .*Dove sono arrivato: parti 1-3 fatte, restano i controlli$/.test(n)), JSON.stringify(conRapporto.report.notes));

      // Un server che non la riconosce la tratta da rilascio senza esito: chi rilascia non deve leggere «in coda».
      riconosce = false;
      commitFile(work, 'altro.js');
      const nudo = await cli(['release', 'tkt-cli', '--role', 'resolver', '--senza-push', '--senza-rapporto', '--ripresa', 'solo il piano'], env);
      assert.equal(nudo.code, 0, `stderr: ${nudo.se}`);
      assert.match(nudo.so, /il server non ha riconosciuto la ripresa.*fra circa un'ora/);
      assert.doesNotMatch(nudo.so, /in coda/);
      const senzaRapporto = rilasci()[1].body;
      assert.deepEqual(senzaRapporto.ripresa, { dove: 'solo il piano' }, 'i verdi di un altro contenuto non partono');
      assert.equal(senzaRapporto.fault, undefined);
      assert.deepEqual(senzaRapporto.report.notes.length, 1);
      assert.match(senzaRapporto.report.notes[0], /Dove sono arrivato: solo il piano$/);
    } finally { srv.close(); }
  });

  test('la sessione viva di chi lancia i test non entra nel rilascio; quella data al figlio sì', async () => {
    const { srv, port, ricevute } = await fintoServer(() => ({ status: 200, reply: { ok: true } }));
    const { base, work } = scena();
    const transcript = resolve(base, 'sessione-viva.jsonl');
    const turno = { type: 'assistant', message: { id: 'm1', model: 'claude-opus-4-8', usage: { input_tokens: 10, output_tokens: 5 } } };
    writeFileSync(transcript, `${JSON.stringify(turno)}\n`, 'utf8');
    const nudo = ['release', 'tkt-cli', '--senza-push', '--senza-rapporto', '--guasto', 'motivo'];
    const env = { FILO_ROUTINE_API: `http://127.0.0.1:${port}`, FILO_REPO_ROOT: work, FILO_NO_BEAT: '1' };
    const rilasci = () => ricevute.filter((x) => x.url.includes('routineRelease'));
    try {
      const r = await cli(nudo, env, { ...process.env, FILO_ROUTINE: '1', FILO_TRANSCRIPT: transcript });
      assert.equal(r.code, 0, `stderr: ${r.se}`);
      assert.deepEqual(rilasci()[0].body, { ticket: 'tkt-cli', fault: 'motivo', domandaAlRilascio: true });
      const d = await cli(nudo, { ...env, FILO_TRANSCRIPT: transcript });
      assert.equal(d.code, 0, `stderr: ${d.se}`);
      assert.equal(rilasci()[1].body.consumo.sessionId, 'sessione-viva', 'il transcript finto si misura: la prova sopra distingue');
    } finally { srv.close(); }
  });

  test('un file rimasto fuori dai commit viene committato e spedito prima del rilascio, e lo si dice', async () => {
    const { srv, port } = await fintoServer(() => ({ status: 200, reply: { ok: true } }));
    const { origin, work } = scena();
    try {
      g(work, ['checkout', '-q', '-b', 'worker/13']);
      writeFileSync(resolve(work, 'nato-da-shell.txt'), 'x\n', 'utf8');
      const r = await cli(['release', 'tkt-cli', '--senza-rapporto'], { FILO_ROUTINE_API: `http://127.0.0.1:${port}`, FILO_REPO_ROOT: work, FILO_NO_BEAT: '1' });
      assert.equal(r.code, 0, `stderr: ${r.se}`);
      assert.match(r.se, /committate 1 modifiche rimaste fuori dai commit: nato-da-shell\.txt/);
      assert.match(r.se, /spedito su origin/);
      assert.equal(g(work, ['status', '--porcelain']), '');
      assert.ok(g(origin, ['ls-tree', '--name-only', 'worker/13']).includes('nato-da-shell.txt'), 'il file è arrivato su origin col rilascio');
    } finally { srv.close(); }
  });

  test('la sessione che lancia il file a mano non entra nella prova: niente consumo nel rilascio, niente cartella nel deposito', async () => {
    const { srv, port, ricevute } = await fintoServer(() => ({ status: 200, reply: { ok: true } }));
    const { base, work } = scena();
    const sessione = resolve(base, 'sessione-che-lancia.jsonl');
    writeFileSync(sessione, '', 'utf8');
    const prima = { FILO_ROUTINE: process.env.FILO_ROUTINE, FILO_TRANSCRIPT: process.env.FILO_TRANSCRIPT };
    Object.assign(process.env, { FILO_ROUTINE: '1', FILO_TRANSCRIPT: sessione });
    try {
      g(work, ['checkout', '-q', '-b', 'worker/14']);
      const r = await cli(['release', 'tkt-cli', '--senza-push', '--senza-rapporto'], {
        FILO_ROUTINE_API: `http://127.0.0.1:${port}`, FILO_REPO_ROOT: work, FILO_NO_BEAT: '1',
      });
      assert.equal(r.code, 0, `stderr: ${r.se}`);
      assert.deepEqual(ricevute.find((x) => x.url.includes('routineRelease')).body, { ticket: 'tkt-cli', domandaAlRilascio: true });
      assert.equal(g(work, ['status', '--porcelain']), '');
    } finally {
      for (const [k, v] of Object.entries(prima)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
      srv.close();
    }
  });

  // La condizione della segnalazione: chi lancia si è dichiarato routine e ha un transcript, e il rilascio provato
  // lo trovava col ripiego del «più recente». Qui la si ricrea anche fuori da una routine.
  test('una routine che lancia le prove non entra nel rilascio provato: né il suo consumo nel corpo, né il suo stato nella cartella', async () => {
    const { srv, port, ricevute } = await fintoServer(() => ({ status: 200, reply: { ok: true } }));
    const { base, origin, work } = scena();
    const config = resolve(base, 'claude-di-chi-lancia');
    const progetto = resolve(config, 'projects', slugProgetto(process.cwd()));
    mkdirSync(progetto, { recursive: true });
    const uso = { input_tokens: 5, cache_read_input_tokens: 40000, cache_creation_input_tokens: 2000, output_tokens: 700 };
    writeFileSync(resolve(progetto, 'sessione-di-chi-lancia.jsonl'),
      `${JSON.stringify({ type: 'assistant', message: { id: 'm1', model: 'claude-opus-5-5', usage: uso, content: [] } })}\n`);
    const prima = { FILO_ROUTINE: process.env.FILO_ROUTINE, CLAUDE_CONFIG_DIR: process.env.CLAUDE_CONFIG_DIR };
    Object.assign(process.env, { FILO_ROUTINE: '1', CLAUDE_CONFIG_DIR: config });
    try {
      g(work, ['checkout', '-q', '-b', 'worker/14']);
      writeFileSync(resolve(work, 'nato-da-shell.txt'), 'x\n', 'utf8');
      const r = await cli(['release', 'tkt-cli', '--senza-rapporto', '--guasto', 'motivo'], {
        FILO_ROUTINE_API: `http://127.0.0.1:${port}`, FILO_REPO_ROOT: work, FILO_NO_BEAT: '1',
      });
      assert.equal(r.code, 0, `stderr: ${r.se}`);
      const rilascio = ricevute.find((x) => x.url.includes('routineRelease'));
      assert.deepEqual(rilascio.body, { ticket: 'tkt-cli', fault: 'motivo', domandaAlRilascio: true, branch: 'worker/14', sha: remoteSha(origin, 'worker/14') },
        'il consumo di chi lancia non è del rilascio provato');
      assert.equal(g(work, ['status', '--porcelain']), '', 'niente di chi lancia resta nella cartella di prova');
      assert.equal(g(work, ['log', '-1', '--format=%an']), 'claude-local', 'chi committa è la prova, non la routine che la lancia');
    } finally {
      for (const [k, v] of Object.entries(prima)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
      srv.close();
    }
  });
});

// ─── Giro 2 della verifica (16/09/2026): il lease dopo un fetch ─────────────
// --force-with-lease senza valore atteso si fida del ref remoto che la copia
// conosce: dopo un `git fetch` quel ref è già il commit dell'altro, il lease
// combacia e il rinvio lo sovrascrive. Il valore atteso, che deve essere passato dal reflog del ramo, lo rifiuta.
test('qualcun altro ha spinto E questa copia lo ha già scaricato con un fetch: il rinvio NON sovrascrive il suo commit', () => {
  const { base, origin, work } = scena();
  g(work, ['checkout', '-q', '-b', 'worker/9']);
  commitFile(work, 'a.js');
  assert.equal(pushRamoCorrente(work).ok, true);
  const altro = resolve(base, 'altro');
  g(base, ['clone', '-q', origin, altro]);
  g(altro, ['checkout', '-q', 'worker/9']);
  commitFile(altro, 'di-un-altro.js');
  g(altro, ['push', '-q', 'origin', 'worker/9']);
  const b = g(altro, ['rev-parse', 'HEAD']);
  g(work, ['fetch', '-q', 'origin']);
  g(work, ['reset', '-q', '--hard', 'HEAD~1']);
  commitFile(work, 'c.js');
  const r = pushRamoCorrente(work);
  assert.equal(r.ok, false, `il push doveva essere rifiutato: ${JSON.stringify(r)}`);
  assert.equal(remoteSha(origin, 'worker/9'), b, 'il commit dell\'altro resta su origin');
});

// ─── #1776: il clone delle routine nasce senza reflog delle tracce remote ────
// --force-if-includes lo rifiutava sempre («remote ref updated since checkout»): il riallineamento non arrivava.
function cloneDelGiro(base, origin, ramo, nome) {
  const copia = resolve(base, nome);
  g(base, ['clone', '-q', origin, copia]);
  g(copia, ['checkout', '-q', ramo]);
  return copia;
}
function ramoSuOriginEMainAvanti(nome) {
  const { base, origin, work } = scena();
  g(work, ['checkout', '-q', '-b', nome]);
  commitFile(work, 'lavoro.js');
  g(work, ['push', '-q', 'origin', nome]);
  g(work, ['checkout', '-q', 'main']);
  commitFile(work, 'main-avanti.js');
  g(work, ['push', '-q', 'origin', 'main']);
  return { base, origin, work };
}

test('#1776 clone appena nato, ramo riallineato a main: il rilascio lo spedisce', () => {
  const { base, origin } = ramoSuOriginEMainAvanti('worker/11');
  const copia = cloneDelGiro(base, origin, 'worker/11', 'giro');
  assert.throws(() => g(copia, ['reflog', 'exists', 'refs/remotes/origin/worker/11']),
    'la condizione del difetto: la traccia remota non ha reflog');
  g(copia, ['fetch', '-q', 'origin', 'main']);
  g(copia, ['-c', 'user.email=t@t', '-c', 'user.name=t', 'rebase', '-q', 'origin/main']);
  const r = pushRamoCorrente(copia);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.forced, true);
  assert.equal(remoteSha(origin, 'worker/11'), g(copia, ['rev-parse', 'HEAD']), 'su origin c\'è il ramo riallineato');
  assert.ok(g(origin, ['ls-tree', '--name-only', 'worker/11']).includes('main-avanti.js'));
});

test('#1776 clone appena nato, e qualcun altro ha spinto sul ramo prima del fetch: il suo commit resta', () => {
  const { base, origin } = ramoSuOriginEMainAvanti('worker/12');
  const copia = cloneDelGiro(base, origin, 'worker/12', 'giro');
  const altro = cloneDelGiro(base, origin, 'worker/12', 'altro');
  commitFile(altro, 'di-un-altro.js');
  g(altro, ['push', '-q', 'origin', 'worker/12']);
  const suo = g(altro, ['rev-parse', 'HEAD']);
  g(copia, ['fetch', '-q', 'origin']);
  g(copia, ['-c', 'user.email=t@t', '-c', 'user.name=t', 'rebase', '-q', 'origin/main']);
  const r = pushRamoCorrente(copia);
  assert.equal(r.ok, false, JSON.stringify(r));
  assert.match(r.reason, /qualcun altro ha spinto/);
  assert.equal(remoteSha(origin, 'worker/12'), suo, 'il commit dell\'altro resta su origin');
});

test('#1776 la traccia remota è un antenato di un commit passato dal ramo, anche oltre i primi 200 del reflog: si spedisce', () => {
  const { origin, work } = scena();
  const radice = g(work, ['rev-parse', 'main']);
  g(work, ['checkout', '-q', '--detach']);
  commitFile(work, 'a.js');
  const a = g(work, ['rev-parse', 'HEAD']);
  commitFile(work, 'b.js');
  const b = g(work, ['rev-parse', 'HEAD']);
  g(work, ['push', '-q', 'origin', `${a}:refs/heads/worker/13`]);
  g(work, ['fetch', '-q', 'origin']);
  g(work, ['checkout', '-q', '-b', 'worker/13', b]);
  // 250 commit distinti che non contengono a: il passato che lo contiene finisce nel secondo blocco.
  const flusso = Array.from({ length: 250 }, (_, i) => `commit refs/heads/riempitivo\ncommitter t <t@t> ${1700000000 + i} +0000\ndata ${String(i).length}\n${i}\n${i ? '' : `from ${radice}\n`}\n`).join('');
  execFileSync('git', ['fast-import', '--quiet'], { cwd: work, input: flusso, stdio: ['pipe', 'pipe', 'pipe'] });
  const riempitivi = g(work, ['rev-list', 'riempitivo', `^${radice}`]).split('\n');
  assert.equal(riempitivi.length, 250);
  const log = resolve(work, '.git', 'logs', 'refs', 'heads', 'worker', '13');
  writeFileSync(log, readFileSync(log, 'utf8') + riempitivi.map((s) => `${b} ${s} t <t@t> 1700000000 +0000\triempitivo\n`).join(''), 'utf8');
  g(work, ['reset', '-q', '--hard', radice]);
  commitFile(work, 'c.js');
  assert.equal(mod.leaseAtteso(work, 'worker/13'), a);
  const r = pushRamoCorrente(work);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(remoteSha(origin, 'worker/13'), g(work, ['rev-parse', 'HEAD']));
});

// ─── commitRestante nel mezzo di un conflitto ────────────────────────────────
//
// Stessa regola dell'hook (giro del 14/09, terza verifica): con un rebase o
// una fusione a metà, `git add -A` metterebbe in commit i segni di conflitto.
// Il rilascio si ferma e lo dice: chi lavora finisce l'operazione e rilancia.

describe('commitRestante: con un rebase o una fusione a metà non committa', () => {
  function repoInConflitto(nome) {
    const base = cartellaTemporanea(`filo-rilascio-conflitto-${nome}-`);
    const work = resolve(base, 'work');
    mkdirSync(work, { recursive: true });
    const g = (...a) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', '-c', 'core.autocrlf=false', ...a], { cwd: work, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    g('init', '-q', '--initial-branch=main');
    writeFileSync(resolve(work, 'a.txt'), 'base\n');
    g('add', '-A'); g('commit', '-q', '-m', 'base');
    g('checkout', '-q', '-b', 'claude/prova');
    writeFileSync(resolve(work, 'a.txt'), 'mio\n');
    g('commit', '-q', '-am', 'mio');
    g('checkout', '-q', 'main');
    writeFileSync(resolve(work, 'a.txt'), 'loro\n');
    g('commit', '-q', '-am', 'loro');
    g('checkout', '-q', 'claude/prova');
    return { work, g };
  }

  test('fusione ferma su un conflitto: ok falso, col motivo, e HEAD non si muove', () => {
    const { work, g } = repoInConflitto('merge');
    assert.throws(() => g('merge', 'main'), 'la fusione deve fermarsi sul conflitto');
    const prima = g('rev-parse', 'HEAD');
    writeFileSync(resolve(work, 'nato-da-shell.txt'), 'x\n');
    const c = commitRestante(work);
    assert.equal(c.ok, false);
    assert.match(c.reason, /una fusione è a metà/);
    assert.equal(g('rev-parse', 'HEAD'), prima);
    assert.equal(mod.operazioneGitInCorso(work), 'una fusione');
  });

  test('rebase fermo su un conflitto: ok falso; a rebase finito si committa normalmente', () => {
    const { work, g } = repoInConflitto('rebase');
    assert.throws(() => g('rebase', 'main'), 'il rebase deve fermarsi sul conflitto');
    assert.equal(mod.operazioneGitInCorso(work), 'un rebase');
    const c = commitRestante(work);
    assert.equal(c.ok, false);
    assert.match(c.reason, /un rebase è a metà/);
    g('rebase', '--abort');
    assert.equal(mod.operazioneGitInCorso(work), '');
    writeFileSync(resolve(work, 'nato-da-shell.txt'), 'x\n');
    const dopo = commitRestante(work);
    assert.equal(dopo.ok, true);
    assert.deepEqual(dopo.committed, ['nato-da-shell.txt']);
  });
});

// ─── Giro 4 della verifica (16/09/2026): il no del server remoto ────────────
test('«[remote rejected]» (pre-receive, regola del repo, push protection): non è storia divergente, niente lease, il motivo del remoto nella causa', () => {
  const { origin, work } = scena();
  g(work, ['checkout', '-q', '-b', 'worker/10']);
  commitFile(work, 'a.js');
  assert.equal(pushRamoCorrente(work).ok, true);
  writeFileSync(resolve(origin, 'hooks', 'pre-receive'), '#!/bin/sh\nprintf "GH013: push declined due to repository rule violations\n" >&2\nexit 1\n', 'utf8');
  chmodSync(resolve(origin, 'hooks', 'pre-receive'), 0o755);
  commitFile(work, 'b.js');
  const r = pushRamoCorrente(work);
  assert.equal(r.ok, false);
  assert.equal(r.forced, undefined);
  assert.match(r.reason, /server remoto ha rifiutato/i, 'la diagnosi giusta: è il server a dire di no');
  assert.doesNotMatch(r.reason, /force-with-lease|qualcun altro ha spinto/i, 'non è storia divergente: un rebase non lo cura');
  assert.match(r.reason, /GH013/, 'col motivo del remoto');
  assert.notEqual(remoteSha(origin, 'worker/10'), g(work, ['rev-parse', 'HEAD']));
});

// #2121: un server che non conosce ancora i dollari della cache toglie quelli, non strumenti falliti e attese.
test('400 report_malformed sui dollari della cache: escono solo quelli, falliti e attese arrivano', async () => {
  const corpi = [];
  const conCache = {
    ...RAPPORTO, cache: { scrittaUsd: 1, rewarmUsd: 0, sovrapprezzoOraUsd: 0, risparmioOraUsd: 0, risparmioSeTuttoUsd: 0 },
    attese: [{ strumento: 'Bash', cosa: 'unit', s: 400 }],
  };
  const fetchImpl = async (u, init) => {
    const b = JSON.parse(init.body); corpi.push(b);
    return b.report && 'cache' in b.report ? reply(400, { ok: false, reason: 'report_malformed', detail: 'campo cache' }) : reply(200, { ok: true });
  };
  const r = await mod.releaseConRapporto('t', '', conCache, { fetchImpl, ...quiet });
  assert.equal(r.ok, true);
  assert.equal(r.rapporto, 'ridotto');
  assert.equal(corpi.length, 2);
  assert.equal('cache' in corpi[1].report, false);
  assert.deepEqual(corpi[1].attese, [{ cosa: 'Bash: unit', secondi: 400 }]);
  assert.match(r.avviso, /campo cache \(report_malformed: campo cache\): allegato senza\./);
});
