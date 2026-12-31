// #3248: tre sessioni morte durante finish:check senza lasciare la causa. Il battito porta la fase della corsa e la riga
// d'uscita: chi è uscito per primo (Claude Code, orchestratore, worker, finish:check, il battito col suo segnale).
import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { aggiornaUscite, statoIniziale, transcriptDelWorker } from '../../scripts/lib/uscita-sessione.mjs';
import { corsaPerBattito } from '../../scripts/lib/corsa-controlli.mjs';
import { FILE_IN_CORSO } from '../../scripts/lib/campione-memoria.mjs';
import SpecVerdi from '../../scripts/lib/reporter-spec-verdi.mjs';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { aspettaChe } from '../helpers/attese.mjs';
import { figlioDiProva } from '../helpers/figliDiProva.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const T0 = Date.parse('2026-12-15T05:00:00Z');
const APERTO = { claude: true, corsa: { pid: 41, viva: true }, orchestratoreChiusoMs: NaN, workerChiusoMs: NaN };

function giro(letture) {
  let stato = statoIniziale();
  const cambi = [];
  letture.forEach((l, i) => { const r = aggiornaUscite(stato, l, T0 + i * 1000); stato = r.stato; cambi.push(r.cambiato); });
  return { eventi: stato.eventi, cambi };
}

test('chi esce per primo resta primo, con la sua ora; ogni uscita nuova è un cambio da mandare', () => {
  const { eventi, cambi } = giro([
    APERTO,
    { ...APERTO, corsa: { pid: 41, viva: false } },
    { ...APERTO, claude: false, corsa: { pid: 41, viva: false }, workerChiusoMs: T0 + 1500 },
  ]);
  assert.deepEqual(eventi, [{ chi: 'finish-check', ms: T0 + 1000 }, { chi: 'worker', ms: T0 + 1500 }, { chi: 'claude', ms: T0 + 2000 }]);
  assert.deepEqual(cambi, [false, true, true]);
});

test('esce solo chi era stato visto vivo: una corsa morta di prima, un transcript già chiuso alla partenza', () => {
  const { eventi } = giro([
    { claude: null, corsa: { pid: 7, viva: false }, orchestratoreChiusoMs: T0 - 5000, workerChiusoMs: null },
    { claude: null, corsa: { pid: 7, viva: false }, orchestratoreChiusoMs: T0 - 5000, workerChiusoMs: null },
  ]);
  assert.deepEqual(eventi, []);
});

test('chi torna esce dall\'elenco: finish:check fermato e rilanciato non è la causa di una morte di dopo', () => {
  const { eventi, cambi } = giro([
    APERTO,
    { ...APERTO, corsa: { pid: 41, viva: false } },
    { ...APERTO, corsa: { pid: 42, viva: true } },
    { ...APERTO, corsa: { pid: 42, viva: true }, orchestratoreChiusoMs: T0 + 2500 },
  ]);
  assert.deepEqual(eventi, [{ chi: 'orchestratore', ms: T0 + 2500 }]);
  assert.deepEqual(cambi, [false, true, true, true]);
});

function casaConCorsa({ segno, inCorso }) {
  const casa = cartellaTemporanea('filo-uscita-');
  const file = join(casa, 'filo-controlli-in-corso.json');
  writeFileSync(file, JSON.stringify(segno));
  if (inCorso) writeFileSync(join(casa, FILE_IN_CORSO), JSON.stringify(inCorso));
  return { casa, file };
}

test('la corsa per il battito: fase, partenza, spec in corso con l\'ora del primo, processo vivo o no', () => {
  const { casa, file } = casaConCorsa({
    segno: { pid: 4242, ramo: 'worker/x', inizio: '2026-12-15T05:00:00.000Z', fase: 'Spec delle aree toccate (14) — lotto 2/7, 4 spec', faseDa: '2026-12-15T05:25:00.000Z' },
    inCorso: {
      ora: '2026-12-15T05:27:30.000Z', spec: ['tests/a', 'tests/b', 'tests/c', 'tests/d'],
      da: { 'tests/a': '2026-12-15T05:27:10.000Z', 'tests/b': '2026-12-15T05:26:00.000Z', 'tests/c': '2026-12-15T05:27:00.000Z', 'tests/d': '2026-12-15T05:27:20.000Z' },
    },
  });
  try {
    const c = corsaPerBattito(casa, { file, viva: () => false, ramo: () => 'worker/x' });
    // Uno spec solo, quello in corso da più tempo: il server accetta solo un percorso (#3248, controllo di sicurezza).
    assert.deepEqual(c, {
      pid: 4242, fase: 'Spec delle aree toccate (14) — lotto 2/7, 4 spec', faseDaMs: Date.parse('2026-12-15T05:25:00Z'),
      inizioMs: T0, viva: false, spec: 'tests/b', specAltri: 3, specDaMs: Date.parse('2026-12-15T05:26:00Z'),
    });
    assert.equal(corsaPerBattito(casa, { file, viva: () => true, ramo: () => 'worker/altro' }), null, 'il segno di un altro ramo non è di questo worker');
  } finally {
    togliCartella(casa);
  }
});

// Il server porta al manutentore solo le fasi del suo elenco (FASI_CORSA in routine/sessioneMorta.js di filo-security):
// una fase nuova o rinominata qui arriverebbe come «fase non riconosciuta». Cambiando un nome, si cambia anche lì.
test('le fasi che finish:check segna stanno nell\'elenco chiuso del server, col lotto nella forma che il server legge', () => {
  const FASI_DEL_SERVER = ['avvio', 'controlli di logica', 'prove android', 'spec delle aree toccate', 'spec fra i rossi noti', 'prove importanti'];
  const finish = readFileSync(join(REPO, 'scripts', 'finish-local.mjs'), 'utf8');
  const corsa = readFileSync(join(REPO, 'scripts', 'lib', 'corsa-controlli.mjs'), 'utf8');
  const nomi = [
    ...[...corsa.matchAll(/fase: '([^']+)'/g)].map((m) => m[1]),
    ...[...finish.matchAll(/corsa\.fase\('([^']+)'\)/g)].map((m) => m[1]),
    ...[...finish.matchAll(/runSpecsALotti\(\w+, `([^`(]+)\(/g)].map((m) => m[1]),
  ].map((n) => n.trim().toLowerCase());
  assert.ok(nomi.length >= 5, `fasi trovate: ${nomi.join(', ')}`);
  for (const n of nomi) assert.ok(FASI_DEL_SERVER.includes(n), `fase fuori dall'elenco del server: ${n}`);
  assert.match(finish, / — lotto \$\{i \+ 1\}\/\$\{lotti\.length\}/);
});

test('gli spec scritti prima della fase di adesso sono di un lotto finito: non si portano', () => {
  const { casa, file } = casaConCorsa({
    segno: { pid: 9, inizio: '2026-12-15T05:00:00.000Z', fase: 'prove importanti', faseDa: '2026-12-15T05:40:00.000Z' },
    inCorso: { ora: '2026-12-15T05:39:00.000Z', spec: ['vecchio'], da: { vecchio: '2026-12-15T05:38:00.000Z' } },
  });
  try {
    const c = corsaPerBattito(casa, { file, viva: () => true, ramo: () => '' });
    assert.equal(c.fase, 'prove importanti');
    assert.equal(c.spec, undefined);
  } finally {
    togliCartella(casa);
  }
});

test('il reporter degli spec scrive da quando gira ogni spec, non da quando è partito il suo test di adesso', () => {
  const casa = cartellaTemporanea('filo-uscita-reporter-');
  const file = join(casa, FILE_IN_CORSO);
  const prima = process.env.FILO_SPEC_IN_CORSO_FILE;
  process.env.FILO_SPEC_IN_CORSO_FILE = file;
  try {
    const t = (n) => ({ id: n, location: { file: join(casa, 'tests', 'lungo.spec.mjs') } });
    const r = new SpecVerdi();
    r.onBegin({}, { allTests: () => [t('1'), t('2')] });
    r.radice = join(casa, 'tests');
    r.onTestBegin(t('1'));
    const primo = JSON.parse(readFileSync(file, 'utf8'));
    r.onTestEnd(t('1'), { status: 'passed' });
    r.onTestBegin(t('2'));
    const secondo = JSON.parse(readFileSync(file, 'utf8'));
    assert.deepEqual(secondo.spec, ['lungo']);
    assert.equal(secondo.da.lungo, primo.da.lungo);
    assert.ok(Number.isFinite(Date.parse(primo.da.lungo)));
  } finally {
    if (prima === undefined) delete process.env.FILO_SPEC_IN_CORSO_FILE; else process.env.FILO_SPEC_IN_CORSO_FILE = prima;
    togliCartella(casa);
  }
});

test('il transcript del worker è il sotto-agente senza lanciatore, il più recente', () => {
  const dir = cartellaTemporanea('filo-uscita-tracce-');
  try {
    writeFileSync(join(dir, 'agent-w.jsonl'), '{}\n');
    writeFileSync(join(dir, 'agent-w.meta.json'), JSON.stringify({ agentType: 'routine-nuovo-lavoro' }));
    writeFileSync(join(dir, 'agent-f.jsonl'), '{}\n');
    writeFileSync(join(dir, 'agent-f.meta.json'), JSON.stringify({ agentType: 'lettore', parentAgentId: 'w' }));
    assert.equal(transcriptDelWorker(dir), join(dir, 'agent-w.jsonl'));
    assert.equal(transcriptDelWorker(dir, Date.now() + 60000), '', 'una traccia più vecchia del biglietto non è del worker');
  } finally {
    togliCartella(dir);
  }
});

// ── Il battito vero, staccato come lo avvia dispatch ────────────────────────

async function serverCheRegistra() {
  const corpi = [];
  const srv = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      if (req.url.endsWith('/routineHeartbeat')) corpi.push(JSON.parse(body || '{}'));
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: true, expiresAt: new Date(Date.now() + 3600000).toISOString() }));
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { srv, corpi, port: srv.address().port };
}

const uscito = (p) => new Promise((r) => { if (p.exitCode !== null || p.signalCode !== null) r({ codice: p.exitCode, segnale: p.signalCode }); else p.on('exit', (codice, segnale) => r({ codice, segnale })); });

// Windows non consegna SIGTERM a un processo: lo ferma e basta, e lì non c'è un commiato da provare.
const CON_SEGNALI = { skip: process.platform === 'win32' && 'su Windows SIGTERM ferma il processo senza consegnarglielo' };

test('Claude Code muore, poi il battito riceve SIGTERM: al server arrivano tutte e due le uscite, in ordine', CON_SEGNALI, async () => {
  const { srv, corpi, port } = await serverCheRegistra();
  const casa = cartellaTemporanea('filo-uscita-battito-');
  mkdirSync(join(casa, '.claude'), { recursive: true });
  // Al posto di Claude Code un processo qualunque della prova, figlio suo: si ferma quello, non altri.
  const claude = figlioDiProva(['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  const battito = spawn(process.execPath, [resolve(REPO, 'scripts', 'routine-channel.mjs'), 'heartbeat', '--loop'], {
    cwd: casa, stdio: 'ignore',
    env: {
      ...process.env, FILO_ROUTINE_API: `http://127.0.0.1:${port}`, FILO_REPO_ROOT: casa, FILO_ROUTINE_TICKET: 'b-3248',
      CLAUDE_PID: String(claude.pid), FILO_USCITA_OGNI_MS: '100',
    },
  });
  try {
    await aspettaChe(() => corpi.length >= 1, { cosa: 'il primo battito', oltreMs: 30000 });
    assert.deepEqual(corpi[0].uscita, { eventi: [] }, 'ogni battito dice che osserva, anche senza uscite');
    claude.kill('SIGKILL');
    await aspettaChe(() => corpi.some((c) => c.uscita && c.uscita.eventi.length), { cosa: 'il battito con l\'uscita di Claude Code', oltreMs: 30000 });
    const conClaude = corpi.find((c) => c.uscita.eventi.length);
    assert.deepEqual(conClaude.uscita.eventi.map((e) => e.chi), ['claude']);
    assert.notEqual(conClaude.soloUscita, true, 'è un battito vero: porta anche le misure');

    battito.kill('SIGTERM');
    const fine = await uscito(battito);
    assert.equal(fine.codice, 143, 'esce col codice del segnale, dopo il commiato');
    const commiato = corpi[corpi.length - 1];
    assert.equal(commiato.soloUscita, true);
    assert.deepEqual(commiato.uscita.eventi.map((e) => [e.chi, e.segnale]), [['claude', undefined], ['battito', 'SIGTERM']]);
    assert.equal(commiato.ticket, 'b-3248');
    assert.equal(commiato.uptimeS, undefined, 'il commiato non perde tempo a misurare');
  } finally {
    try { battito.kill('SIGKILL'); } catch (_) { /* già uscito */ }
    try { claude.kill('SIGKILL'); } catch (_) { /* già fermo */ }
    srv.close();
    togliCartella(casa);
  }
});

test('il comando di rilascio segna il biglietto finito prima di spegnere il battito: nessun commiato', CON_SEGNALI, async () => {
  const { srv, corpi, port } = await serverCheRegistra();
  const casa = cartellaTemporanea('filo-uscita-release-');
  mkdirSync(join(casa, '.claude'), { recursive: true });
  const env = { ...process.env, FILO_ROUTINE_API: `http://127.0.0.1:${port}`, FILO_REPO_ROOT: casa, FILO_USCITA_OGNI_MS: '100' };
  writeFileSync(join(casa, '.claude', 'routine-ticket.json'), JSON.stringify({ ticket: 'b-rel', since: new Date().toISOString() }));
  const battito = spawn(process.execPath, [resolve(REPO, 'scripts', 'routine-channel.mjs'), 'heartbeat', '--loop'], {
    cwd: casa, stdio: 'ignore', env: { ...env, FILO_ROUTINE_TICKET: 'b-rel' },
  });
  try {
    writeFileSync(join(casa, '.claude', 'routine-beat.json'), JSON.stringify({ pid: battito.pid, ticket: 'b-rel', since: new Date().toISOString(), root: casa }));
    await aspettaChe(() => corpi.length >= 1, { cosa: 'il primo battito', oltreMs: 30000 });
    const prima = corpi.length;
    await new Promise((fine) => {
      spawn(process.execPath, [resolve(REPO, 'scripts', 'routine-channel.mjs'), 'release', 'b-rel', '--senza-push', '--senza-rapporto'],
        { cwd: casa, env, stdio: 'ignore' }).on('close', fine);
    });
    const fine = await uscito(battito);
    assert.ok(fine.codice === 143 || fine.segnale === 'SIGTERM', 'il rilascio ha spento il battito');
    assert.equal(corpi.slice(prima).filter((c) => c.soloUscita).length, 0, 'un rilascio non è una sessione morta');
  } finally {
    try { battito.kill('SIGKILL'); } catch (_) { /* già uscito */ }
    srv.close();
    togliCartella(casa);
  }
});

test('un battito spento dal rilascio non scrive la riga d\'uscita: il biglietto era già finito', async () => {
  const { srv, corpi, port } = await serverCheRegistra();
  const casa = cartellaTemporanea('filo-uscita-rilascio-');
  mkdirSync(join(casa, '.claude'), { recursive: true });
  const battito = spawn(process.execPath, [resolve(REPO, 'scripts', 'routine-channel.mjs'), 'heartbeat', '--loop'], {
    cwd: casa, stdio: 'ignore',
    env: { ...process.env, FILO_ROUTINE_API: `http://127.0.0.1:${port}`, FILO_REPO_ROOT: casa, FILO_ROUTINE_TICKET: 'b-finito', FILO_USCITA_OGNI_MS: '100' },
  });
  try {
    await aspettaChe(() => corpi.length >= 1, { cosa: 'il primo battito', oltreMs: 30000 });
    // Il rilascio segna il biglietto finito e poi spegne il battito.
    writeFileSync(join(casa, '.claude', 'routine-ticket.json'), JSON.stringify({ ticket: 'b-finito', since: new Date().toISOString(), morto: { ora: new Date().toISOString(), perche: 'rilasciato' } }));
    const prima = corpi.length;
    battito.kill('SIGTERM');
    await uscito(battito);
    assert.equal(corpi.length, prima, 'nessun commiato per un biglietto finito');
  } finally {
    try { battito.kill('SIGKILL'); } catch (_) { /* già uscito */ }
    srv.close();
    togliCartella(casa);
  }
});
