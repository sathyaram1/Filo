// La veglia di chi guida il giro: un worker fermo su un permesso che in cloud nessuno approva viene dichiarato guasto
// dopo venti minuti senza segni di vita, invece di tenere il giro appeso per ore (#1797). A chi guida arrivano solo
// righe fisse: quello che la veglia legge del worker va nel guasto e basta.

import '../helpers/senzaSessione.mjs';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdirSync, writeFileSync, utimesSync, readFileSync, appendFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { senzaSessione } from '../helpers/sessione.mjs';
import { sorgenteCanale } from '../helpers/sorgenteCanale.mjs';

const REPO = resolve(import.meta.dirname, '..', '..');
const {
  giudica, strumentoInAttesa, programmaDi, testoGuasto, tracceSottoAgenti, segniDiVita, veglia, cartellaSottoAgenti, oltreIlTetto,
  attivitaPerBattito, ultimoPasso, quadroDelFermo, notaDelFermo, SOGLIA_FERMO_MS, USCITA_FINITO, USCITA_FERMO, USCITA_LAVORA, TESTO_FINITO,
  chiusuraDi, SOGLIA_CHIUSO_MS, lancioInAttesa, TESTO_GIA_CHIUSO, TESTO_GIA_OLTRE,
  testoSpesa, spesaDelCompito, misuraDelTetto, SOGLIA_PARZIALE,
} = await import('../../scripts/lib/veglia-worker.mjs');
const { impronta, FILE_REGISTRO } = await import('../../scripts/lib/orchestratore-cieco.mjs');
const { processiDiSistema } = await import('../../scripts/lib/branch-integrity.mjs');
// La riga di comando legge i processi del sistema vero: fuori da Linux (/proc assente) il quadro dice «non letti».
const PROCESSI_DEL_SISTEMA = processiDiSistema() === null ? 'non letti' : 'nessuno';

const B = 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcde';
const SID = 'sessione-del-giro-1797';
const MIN = 60 * 1000;
const ADESSO = Date.parse('2026-10-30T10:00:00Z');
// Il caso di #1776: un push lanciato a mano per riprodurre un bug, fermo sul controllo dei permessi.
const PUSH = `cd "/tmp/filo-lavori/1" && git push --dry-run --force-with-lease=refs/heads/x:${B} origin HEAD:refs/heads/x`;

const uso = (id, nome, input, ora) => ({ type: 'assistant', timestamp: new Date(ora).toISOString(), message: { content: [{ type: 'tool_use', id, name: nome, input }] } });
const risposta = (id, ora) => ({ type: 'user', timestamp: new Date(ora).toISOString(), message: { content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] } });
const righe = (...o) => `${o.map((x) => JSON.stringify(x)).join('\n')}\n`;

const fatti = [];
test.after(() => { for (const d of fatti) { try { togliCartella(d); } catch (_) {} } });
const cartella = (nome) => { const d = cartellaTemporanea(nome); fatti.push(d); return d; };

describe('il giudizio', () => {
  test('finito vince; un processo o nessun segno noto non è un fermo; venti minuti di silenzio sì', () => {
    assert.equal(giudica({ finito: true, tempi: [ADESSO - 90 * MIN], adesso: ADESSO }).stato, 'finito');
    assert.equal(giudica({ processi: 1, tempi: [ADESSO - 90 * MIN], adesso: ADESSO }).stato, 'lavora');
    assert.equal(giudica({ tempi: [NaN], adesso: ADESSO }).stato, 'lavora', 'senza un momento noto non si dichiara niente');
    assert.deepEqual(giudica({ tempi: [ADESSO - 40 * MIN, ADESSO - 5 * MIN, NaN], adesso: ADESSO }), { stato: 'lavora', fermoMs: 5 * MIN });
    assert.deepEqual(giudica({ tempi: [ADESSO - 40 * MIN, ADESSO - SOGLIA_FERMO_MS], adesso: ADESSO }), { stato: 'fermo', fermoMs: SOGLIA_FERMO_MS });
    assert.equal(SOGLIA_FERMO_MS, 20 * MIN);
  });

  test('lo strumento in attesa è l\'ultimo senza risposta, e un lancio di sotto-agente aperto non conta', () => {
    const t = ADESSO - 30 * MIN;
    const l = [
      uso('a', 'Bash', { command: 'npm run test:unit' }, t), risposta('a', t + 1000),
      uso('b', 'Agent', { prompt: 'esplora' }, t + 2000),
      uso('c', 'Bash', { command: PUSH }, t + 3000),
      'riga {tagliata',
    ].map((x) => (typeof x === 'string' ? x : JSON.stringify(x)));
    assert.deepEqual(strumentoInAttesa(l), { nome: 'Bash', comando: PUSH, ms: t + 3000 });
    assert.equal(strumentoInAttesa([JSON.stringify(uso('b', 'Agent', {}, t))]), null);
    assert.equal(strumentoInAttesa([]), null);
    assert.equal(strumentoInAttesa([JSON.stringify(uso('w', 'WebFetch', { url: 'https://x.test/a' }, t))]).comando, 'https://x.test/a');
  });

  test('il programma del gruppo salta cd, export, assegnazioni e timeout', () => {
    assert.equal(programmaDi(PUSH), 'git');
    assert.equal(programmaDi('export FILO_ROUTINE=1 && FOO=1 npm run finish:check'), 'npm');
    assert.equal(programmaDi('timeout 240 tail --pid=5 -f /dev/null'), 'tail');
    assert.equal(programmaDi('/usr/bin/Git status'), 'git');
    assert.equal(programmaDi('cd /x'), '');
  });

  test('il guasto ha il gruppo davanti, dice il silenzio e lo strumento, e nessun carattere che rompa la riga di comando', () => {
    const g = testoGuasto({ fermoMs: 23 * MIN, attesa: { nome: 'Bash', comando: `${PUSH} "$HOME" \`x\`` }, tracceViste: true });
    // Il server riconosce questo inizio, e un «permesso» manderebbe il lavoro all'owner (#4274).
    assert.match(g, /^guasto: strumento worker: strumento senza risposta: il worker non dà segni di vita da 23 minuti/);
    assert.doesNotMatch(g, /permess/i);
    assert.match(g, /git push --dry-run/);
    assert.doesNotMatch(g, /["`$\\]/);
    assert.ok(!g.includes(B), 'un codice lungo si accorcia');
    assert.match(testoGuasto({ fermoMs: 21 * MIN, attesa: { nome: 'WebFetch', comando: 'https://x.test' } }), /^guasto: strumento worker: strumento senza risposta: .*WebFetch «https:\/\/x\.test»/);
    assert.match(testoGuasto({ fermoMs: 21 * MIN, attesa: null, tracceViste: false }), /^guasto: strumento worker: worker fermo da 21 minuti .*transcript non visibile/);
  });
});

describe('la veglia', () => {
  const s = (extra = {}) => ({ mio: true, finito: false, tempi: [], processi: 0, tracce: { viste: true, attesa: null }, ...extra });
  const orologio = () => { let t = ADESSO; return { adesso: () => t, dorme: async (ms) => { t += ms; } }; };

  test('un worker che lavora: torna a fine fetta con 5, senza rilasciare niente', async () => {
    const o = orologio();
    let rilasci = 0;
    let letture = 0;
    const e = await veglia({ ...o, fetta: 90_000, passo: 10_000, leggi: () => { letture += 1; return s({ tempi: [o.adesso() - 2 * MIN] }); }, rilascia: () => { rilasci += 1; } });
    assert.equal(e.uscita, USCITA_LAVORA);
    assert.match(e.testo, /Rilancia lo stesso comando/);
    assert.equal(rilasci, 0);
    assert.ok(letture >= 8, 'guarda più volte dentro la fetta');
  });

  test('un worker che rilascia mentre vegli: 0 al primo sguardo dopo', async () => {
    const o = orologio();
    let n = 0;
    const e = await veglia({ ...o, leggi: () => s({ finito: (n += 1) > 2, tempi: [o.adesso()] }), rilascia: () => assert.fail('non si rilascia') });
    assert.deepEqual(e, { uscita: USCITA_FINITO, testo: TESTO_FINITO });
    // Il punto del ruolo a cui il testo rimanda esiste (#4060).
    const punto = /«([^»]+)»/.exec(TESTO_FINITO)[1];
    assert.match(readFileSync(join(import.meta.dirname, '..', '..', 'routines', 'roles', 'orchestrator.md'), 'utf8'), new RegExp(`^${punto}`, 'm'));
  });

  test('un worker fermo: rilascio col guasto, 3, e a chi guida solo la riga fissa', async () => {
    const o = orologio();
    const visti = [];
    const attesa = { nome: 'Bash', comando: PUSH, ms: ADESSO - 25 * MIN };
    const e = await veglia({ ...o, leggi: () => s({ tempi: [ADESSO - 25 * MIN], tracce: { viste: true, attesa } }), rilascia: (g, mio) => { visti.push({ g, mio }); return { ok: true }; } });
    assert.equal(e.uscita, USCITA_FERMO);
    assert.equal(visti.length, 1);
    assert.equal(visti[0].mio, true);
    assert.match(visti[0].g, /^guasto: strumento worker: strumento senza risposta/);
    assert.match(e.testo, /^Worker fermo da 25 minuti senza segni di vita: biglietto rilasciato con un guasto dichiarato\. Chiudi il giro/);
    assert.doesNotMatch(e.testo, /git|push|dry-run/, 'il comando del worker non arriva a chi guida');
    const ko = await veglia({ ...o, leggi: () => s({ tempi: [ADESSO - 25 * MIN] }), rilascia: () => ({ ok: false, motivo: 'dead_ticket' }) });
    assert.match(ko.testo, /rilascio non riuscito \(dead_ticket\): battito spento, il biglietto scade da solo/);
    assert.equal(ko.uscita, USCITA_FERMO);
  });
});

/** Un clone di worker sul suo ramo, col biglietto preso `prima` minuti fa e l'ultimo commit di allora. */
function clone({ prima = 40, morto = false } = {}) {
  const base = cartella('filo-veglia-');
  const origin = resolve(base, 'origin.git');
  const work = resolve(base, 'work');
  mkdirSync(origin); mkdirSync(resolve(work, '.claude'), { recursive: true });
  const g = (cwd, args, env = {}) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...env } }).trim();
  g(origin, ['init', '--bare', '-q', '--initial-branch=main']);
  g(work, ['init', '-q', '--initial-branch=main']);
  g(work, ['remote', 'add', 'origin', origin]);
  writeFileSync(resolve(work, '.gitignore'), '.claude/\n');
  writeFileSync(resolve(work, 'a.txt'), 'a\n');
  g(work, ['add', '-A']);
  const allora = new Date(Date.now() - prima * MIN).toISOString();
  g(work, ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '-m', 'a'], { GIT_COMMITTER_DATE: allora, GIT_AUTHOR_DATE: allora });
  g(work, ['push', '-q', 'origin', 'main']);
  g(work, ['checkout', '-q', '-b', 'worker/x-1797']);
  const marcatore = { ticket: B, since: allora, ...(morto ? { morto: { ora: new Date().toISOString(), perche: 'rilasciato' } } : {}) };
  writeFileSync(resolve(work, '.claude', 'routine-ticket.json'), JSON.stringify(marcatore));
  return { base, work };
}

/** La cartella di Claude con i transcript dei sotto-agenti della sessione, scritti `fa` minuti fa. */
function claude({ fa = 30, comando = PUSH, registroFa = null } = {}) {
  const dir = cartella('filo-veglia-claude-');
  const sub = join(dir, 'projects', '-home-user-Filo', SID, 'subagents');
  mkdirSync(sub, { recursive: true });
  const ora = Date.now() - fa * MIN;
  const f = join(sub, 'agent-w1.jsonl');
  writeFileSync(f, righe(uso('t1', 'Bash', { command: 'npm run test:unit' }, ora - MIN), risposta('t1', ora - MIN + 500), uso('t2', 'Bash', { command: comando }, ora)));
  utimesSync(f, new Date(ora), new Date(ora));
  if (registroFa !== null) {
    writeFileSync(join(dir, FILE_REGISTRO), JSON.stringify({ voci: [{ impronta: impronta(B), ruolo: 'new-work', ora: new Date(Date.now() - registroFa * MIN).toISOString() }] }));
  }
  return dir;
}

describe('i segni di vita, letti dove stanno', () => {
  test('transcript fermo da trenta minuti e commit di quaranta: fermo, con lo strumento in attesa', () => {
    const { work } = clone();
    const configDir = claude({ fa: 30 });
    assert.equal(cartellaSottoAgenti({ sessione: SID, configDir }), join(configDir, 'projects', '-home-user-Filo', SID, 'subagents'));
    const v = segniDiVita({ root: work, ticket: B, sessione: SID, configDir });
    assert.equal(v.mio, true);
    assert.equal(v.finito, false);
    assert.equal(v.tracce.viste, true);
    assert.equal(v.tracce.attesa.comando, PUSH);
    const g = giudica({ ...v, adesso: Date.now() });
    assert.equal(g.stato, 'fermo');
    assert.ok(g.fermoMs >= 29 * MIN && g.fermoMs < 31 * MIN, `fermo da ${g.fermoMs}`);
  });

  test('un transcript che si muove tiene vivo il worker anche senza commit da un\'ora', () => {
    const { work } = clone({ prima: 60 });
    const v = segniDiVita({ root: work, ticket: B, sessione: SID, configDir: claude({ fa: 1 }) });
    assert.equal(giudica({ ...v, adesso: Date.now() }).stato, 'lavora');
  });

  test('il biglietto segnato finito nella cartella: finito', () => {
    const { work } = clone({ morto: true });
    assert.equal(segniDiVita({ root: work, ticket: B, sessione: SID, configDir: claude() }).finito, true);
  });

  test('transcript di un giro prima del biglietto non contano; un processo nella cartella tiene vivo il worker', () => {
    const { work } = clone({ prima: 30 });
    const finti = (cwd) => () => [{ pid: 999001, ppid: 1, sid: 999001, stato: 'S', cwd, cmd: 'npm run finish:check' }];
    const vecchio = claude({ fa: 120 });
    const senza = segniDiVita({ root: work, ticket: B, sessione: SID, configDir: vecchio, leggiProcessi: finti('/altrove') });
    assert.equal(senza.tracce.viste, false, 'il transcript di due ore fa è di un altro worker');
    assert.equal(giudica({ ...senza, adesso: Date.now() }).stato, 'fermo');
    // Chi aspetta una verifica lunga in sottofondo non scrive il transcript finché quella non esce: non è fermo.
    const fermo = claude({ fa: 25 });
    const con = segniDiVita({ root: work, ticket: B, sessione: SID, configDir: fermo, leggiProcessi: finti(work) });
    assert.equal(con.tracce.viste, true);
    assert.equal(con.processi, 1);
    assert.equal(giudica({ ...con, adesso: Date.now() }).stato, 'lavora');
    const battito = () => [{ pid: 999002, ppid: 1, sid: 999002, stato: 'S', cwd: work, cmd: 'node /tmp/s/scripts/routine-channel.mjs heartbeat --loop' }];
    assert.equal(segniDiVita({ root: work, ticket: B, sessione: SID, configDir: fermo, leggiProcessi: battito }).processi, 0, 'il battito non è lavoro');
  });

  test('un worker che non ha ancora preso la cartella si giudica dal registro del biglietto e dai transcript', () => {
    const vuota = cartella('filo-veglia-sessione-');
    const configDir = claude({ fa: 25, registroFa: 27 });
    const v = segniDiVita({ root: vuota, ticket: B, sessione: SID, configDir });
    assert.equal(v.mio, false);
    assert.equal(v.tracce.viste, true);
    assert.equal(giudica({ ...v, adesso: Date.now() }).stato, 'fermo');
    assert.equal(tracceSottoAgenti({ dir: '' }).viste, false);
  });
});

// #2303: l'audit fermo per venti minuti, padre e sotto-agenti insieme, era probabilmente su un limite del fornitore. Un
// worker che aspetta un ritentativo dichiarato non è fermo fino alla fine dell'attesa; dopo, il silenzio torna a contare.
describe('l\'attesa dichiarata dal fornitore', () => {
  /** Una traccia ferma da `fa` minuti, la cui ultima riga dichiara un ritentativo fra `attesaMin` minuti (null: nessuna). */
  const inAttesa = ({ fa, attesaMin }) => {
    const dir = cartella('filo-veglia-fornitore-');
    const sub = join(dir, 'projects', '-home-user-Filo', SID, 'subagents');
    mkdirSync(sub, { recursive: true });
    const ora = Date.now() - fa * MIN;
    const f = join(sub, 'agent-w1.jsonl');
    const errore = attesaMin === null ? [] : [{ type: 'system', subtype: 'api_error', level: 'error', timestamp: new Date(ora).toISOString(), retryInMs: attesaMin * MIN, retryAttempt: 4, maxRetries: 10 }];
    writeFileSync(f, righe(uso('t1', 'Bash', { command: 'ls' }, ora - MIN), risposta('t1', ora - MIN + 500), ...errore));
    utimesSync(f, new Date(ora), new Date(ora));
    return dir;
  };
  const segni = (configDir) => segniDiVita({ root: clone({ prima: 60 }).work, ticket: B, sessione: SID, configDir });

  test('fermo da venticinque minuti dentro un\'attesa di un\'ora: lavora, e il battito dice «adesso»', () => {
    const adesso = Date.now();
    const v = segni(inAttesa({ fa: 25, attesaMin: 60 }));
    assert.equal(giudica({ ...v, adesso }).stato, 'lavora');
    assert.equal(attivitaPerBattito(v, adesso).attivitaMs, adesso);
    assert.equal(giudica({ ...segni(inAttesa({ fa: 25, attesaMin: null })), adesso }).stato, 'fermo', 'lo stesso silenzio senza attesa dichiarata');
  });

  test('a attesa finita da venti minuti è fermo, e il quadro la dice', () => {
    const v = segni(inAttesa({ fa: 45, attesaMin: 24 }));
    const g = giudica({ ...v, adesso: Date.now() });
    assert.equal(g.stato, 'fermo');
    assert.ok(g.fermoMs >= 20 * MIN && g.fermoMs < 22 * MIN, `fermo da ${g.fermoMs}`);
    assert.match(quadroDelFermo(v), /Ultima attesa dichiarata dal fornitore: dalle \d\d:\d\d:\d\d UTC alle \d\d:\d\d:\d\d UTC, tentativo 4 di 10\./);
    assert.doesNotMatch(quadroDelFermo(segni(inAttesa({ fa: 45, attesaMin: null }))), /attesa dichiarata/);
  });
});

function fintoServer() {
  const ricevute = [];
  const srv = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      let json = {}; try { json = JSON.parse(body); } catch (_) {}
      ricevute.push({ url: req.url, body: json });
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: true }));
    });
  });
  return new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok({ srv, port: srv.address().port, ricevute })));
}

function cli(args, env) {
  return new Promise((done) => {
    execFile(process.execPath, [resolve(REPO, 'scripts', 'routine-channel.mjs'), ...args], { env: { ...senzaSessione(process.env), ...env } },
      (err, so, se) => done({ code: err ? (err.code ?? 1) : 0, so: String(so || ''), se: String(se || '') }));
  });
}

describe('veglia da riga di comando', () => {
  test('il caso di #1776: worker fermo su un push a mano → biglietto rilasciato col guasto «strumento senza risposta», exit 3', async () => {
    const { srv, port, ricevute } = await fintoServer();
    const { work } = clone();
    try {
      const r = await cli(['veglia', B], {
        FILO_ROUTINE_API: `http://127.0.0.1:${port}`, FILO_REPO_ROOT: work, FILO_NO_BEAT: '1',
        CLAUDE_CONFIG_DIR: claude({ fa: 30 }), CLAUDE_CODE_SESSION_ID: SID,
      });
      assert.equal(r.code, USCITA_FERMO, `stdout: ${r.so}\nstderr: ${r.se}`);
      assert.match(r.so, /^Worker fermo da 30 minuti senza segni di vita: biglietto rilasciato con un guasto dichiarato\./);
      assert.doesNotMatch(`${r.so}${r.se}`, /git push|dry-run/, 'la stampa per chi guida non porta il comando del worker');
      const rilascio = ricevute.find((x) => x.url.includes('routineRelease'));
      assert.ok(rilascio, 'il server ha ricevuto il rilascio');
      assert.equal(rilascio.body.ticket, B);
      assert.match(rilascio.body.fault, /^guasto: strumento worker: strumento senza risposta: il worker non dà segni di vita da 30 minuti/);
      assert.match(rilascio.body.fault, /git push --dry-run --force-with-lease/);
      // #2182: il quadro sta nel guasto e, uguale, nelle note del rapporto di fine sessione.
      assert.match(rilascio.body.fault, new RegExp(`Ultimo strumento: Bash alle \\d\\d:\\d\\d:\\d\\d UTC, senza risposta\\. .*Processi nella cartella: ${PROCESSI_DEL_SISTEMA}\\. .*Rilasciato dalla veglia`));
      const nota = (rilascio.body.report.notes || []).find((n) => n.startsWith('fermo dalla veglia: '));
      assert.ok(nota, `note del rapporto: ${JSON.stringify(rilascio.body.report.notes)}`);
      assert.ok(rilascio.body.fault.includes(nota.slice('fermo dalla veglia: '.length)), 'lo stesso quadro del guasto');
      const marcatore = JSON.parse(readFileSync(resolve(work, '.claude', 'routine-ticket.json'), 'utf8'));
      assert.ok(marcatore.morto, 'il biglietto è segnato finito nella cartella');
    } finally { srv.close(); }
  });

  // #2705: il rilascio oltre il tetto dipendeva dalla spedizione del ramo; fallita quella, il compito ripartiva da capo.
  test('un compito oltre il tetto col ramo che non parte: il server riceve il segno e poi il rilascio lo stesso', async () => {
    const { srv, port, ricevute } = await fintoServer();
    const { base, work } = clone();
    togliCartella(resolve(base, 'origin.git'));
    const m = resolve(work, '.claude', 'routine-ticket.json');
    writeFileSync(m, JSON.stringify({ ...JSON.parse(readFileSync(m, 'utf8')), tettoUsd: 1 }));
    writeFileSync(resolve(work, '.claude', 'routine-role.json'), JSON.stringify({ role: 'compito', since: new Date().toISOString() }));
    const configDir = claude({ fa: 1 });
    const spesa = { type: 'assistant', timestamp: new Date(Date.now() - MIN).toISOString(), requestId: 'r1', message: { id: 'm1', model: 'claude-opus-5-5', usage: { input_tokens: 1000, output_tokens: 1_000_000 }, content: [{ type: 'text', text: 'x' }] } };
    appendFileSync(join(configDir, 'projects', '-home-user-Filo', SID, 'subagents', 'agent-w1.jsonl'), righe(spesa));
    try {
      const r = await cli(['veglia', B], {
        FILO_ROUTINE_API: `http://127.0.0.1:${port}`, FILO_REPO_ROOT: work, FILO_NO_BEAT: '1',
        CLAUDE_CONFIG_DIR: configDir, CLAUDE_CODE_SESSION_ID: SID,
      });
      const arrivate = ricevute.filter((x) => /routine(Heartbeat|Release)$/.test(x.url));
      assert.deepEqual(arrivate.map((x) => x.url.split('/').pop()), ['routineHeartbeat', 'routineRelease'], `stdout: ${r.so}\nstderr: ${r.se}`);
      assert.equal(arrivate[0].body.spesa.tettoUsd, 1);
      assert.ok(arrivate[0].body.spesa.usd > 1, JSON.stringify(arrivate[0].body.spesa));
      assert.deepEqual(arrivate[1].body.oltreTetto, arrivate[0].body.spesa);
    } finally { srv.close(); }
  });

  test('un worker che lavora: exit 5 a fine fetta, e il server non sente niente', async () => {
    const { srv, port, ricevute } = await fintoServer();
    const { work } = clone();
    try {
      const r = await cli(['veglia', B], {
        FILO_ROUTINE_API: `http://127.0.0.1:${port}`, FILO_REPO_ROOT: work, FILO_NO_BEAT: '1', FILO_VEGLIA_FETTA_MS: '0',
        CLAUDE_CONFIG_DIR: claude({ fa: 1 }), CLAUDE_CODE_SESSION_ID: SID,
      });
      assert.equal(r.code, USCITA_LAVORA, r.se);
      assert.match(r.so, /^Worker al lavoro \(ultimo segno di vita 1 minuti fa, fermo dopo 20\)\. Rilancia lo stesso comando\./);
      assert.equal(ricevute.length, 0);
    } finally { srv.close(); }
  });

  test('un worker che ha rilasciato: exit 0', async () => {
    const { work } = clone({ morto: true });
    const r = await cli(['veglia', B], { FILO_ROUTINE_API: 'http://127.0.0.1:9', FILO_REPO_ROOT: work, FILO_NO_BEAT: '1', CLAUDE_CONFIG_DIR: claude() });
    assert.equal(r.code, USCITA_FINITO, r.se);
    assert.equal(r.so.trim(), TESTO_FINITO);
  });

  test('scritta male: exit 1 e niente fatto', async () => {
    for (const args of [['veglia'], ['veglia', 'corto'], ['veglia', B, 'altro'], ['veglia', B, '--forza']]) {
      const r = await cli(args, { FILO_ROUTINE_API: 'http://127.0.0.1:9', FILO_NO_BEAT: '1' });
      assert.equal(r.code, 1, `${args.join(' ')}: ${r.so}${r.se}`);
    }
  });
});

// Il server fa da rete dopo la veglia (#1797): il battito gli porta l'ultimo segno di lavoro e lo strumento in attesa,
// così distingue un battito vivo da un lavoro vivo. Senza misura vera non manda niente, e il server protegge come prima.
describe('la misura per il battito', () => {
  test('il worker fermo sul push: ultimo segno di lavoro di trenta minuti fa e il comando in attesa', () => {
    const { work } = clone();
    const m = attivitaPerBattito(segniDiVita({ root: work, ticket: B, sessione: SID, configDir: claude({ fa: 30 }) }));
    assert.ok(Date.now() - m.attivitaMs >= 29 * MIN && Date.now() - m.attivitaMs < 31 * MIN, `ultimo segno ${m.attivitaMs}`);
    assert.match(m.inAttesa, /^Bash «.*git push --dry-run --force-with-lease/);
    assert.ok(m.inAttesa.length <= 300);
    assert.doesNotMatch(m.inAttesa, /["`$]/, 'testo di worker ripulito come nel guasto');
  });

  // #1797.1: il server tiene la misura dell'ultimo battito per intero; con `attivitaMs` e senza `inAttesa` registra
  // «nessuno strumento aperto», o il recupero darebbe la colpa a un comando finito da ore.
  test('il comando finito esce dal battito dopo: la misura resta, senza strumento', () => {
    const { work } = clone({ prima: 90 });
    const configDir = claude({ fa: 60, comando: 'npm run finish:check' });
    const f = join(configDir, 'projects', '-home-user-Filo', SID, 'subagents', 'agent-w1.jsonl');
    const segni = () => attivitaPerBattito(segniDiVita({ root: work, ticket: B, sessione: SID, configDir }));
    assert.equal(segni().inAttesa, 'Bash «npm run finish:check»');
    const fine = Date.now() - 45 * MIN;
    const testo = { type: 'assistant', timestamp: new Date(fine + 1000).toISOString(), message: { content: [{ type: 'text', text: 'verde' }] } };
    appendFileSync(f, righe(risposta('t2', fine), testo));
    utimesSync(f, new Date(fine + 1000), new Date(fine + 1000));
    const dopo = segni();
    assert.deepEqual(Object.keys(dopo), ['attivitaMs']);
    assert.ok(Math.abs(dopo.attivitaMs - (fine + 1000)) < 2000, `ultimo segno ${dopo.attivitaMs}`);
  });

  // #3110: il recupero di una sessione morta scrive nel guasto cosa era in corso e da quando: il battito porta l'ora
  // d'inizio del comando in attesa e il sotto-agente lanciato e non ancora tornato, con la sua.
  test('il battito porta l\'ora d\'inizio del comando in attesa e il sotto-agente in corso', () => {
    const { work } = clone({ prima: 90 });
    const configDir = claude({ fa: 60, comando: 'npm run finish:check' });
    const sub = join(configDir, 'projects', '-home-user-Filo', SID, 'subagents');
    const lancio = Date.now() - 50 * MIN;
    const f = join(sub, 'agent-lanciatore.jsonl');
    writeFileSync(f, righe(
      uso('a1', 'Agent', { description: 'spec lunghi', prompt: 'x', subagent_type: 'lettore' }, lancio),
      uso('a0', 'Agent', { description: 'già tornato', prompt: 'x' }, lancio - 5 * MIN), risposta('a0', lancio - MIN),
    ));
    utimesSync(f, new Date(lancio), new Date(lancio));
    const m = attivitaPerBattito(segniDiVita({ root: work, ticket: B, sessione: SID, configDir }));
    assert.equal(m.inAttesa, 'Bash «npm run finish:check»');
    assert.ok(Math.abs(Date.now() - 60 * MIN - m.inAttesaMs) < 2 * MIN, `inizio del comando ${m.inAttesaMs}`);
    assert.equal(m.sottoAgente, 'Agent «spec lunghi»');
    assert.equal(m.sottoAgenteMs, lancio);
  });

  test('un sotto-agente tornato non è in corso, e senza ora non se ne inventa una', () => {
    const base = { mio: true, tempi: [ADESSO - 30 * MIN] };
    const tracce = (lancio) => ({ viste: true, ultimoMs: ADESSO - 30 * MIN, attesa: null, lancio });
    assert.deepEqual(attivitaPerBattito({ ...base, tracce: tracce(null) }, ADESSO), { attivitaMs: ADESSO - 30 * MIN });
    assert.deepEqual(attivitaPerBattito({ ...base, tracce: tracce({ nome: 'Task', descrizione: '', ms: NaN }) }, ADESSO), { attivitaMs: ADESSO - 30 * MIN, sottoAgente: 'Task' });
    const r = [uso('a1', 'Agent', { description: 'x' }, ADESSO - 10 * MIN), risposta('a1', ADESSO - 5 * MIN)];
    assert.equal(lancioInAttesa(r), null);
  });

  // #3110 giro 1: le prove lunghe girano in sottofondo, e lo strumento in primo piano è solo l'attesa.
  test('il battito porta i comandi che girano in sottofondo nella cartella, i primi tre e quanti altri', () => {
    const attesa = { nome: 'Bash', comando: 'node routine-channel.mjs aspetta abc', ms: ADESSO - 2 * MIN };
    const segni = (comandi) => ({ mio: true, processi: comandi.length, comandi, tempi: [ADESSO - MIN], tracce: { viste: true, attesa, lancio: null } });
    const m = attivitaPerBattito(segni(['npm run finish:check', 'node finish-local.mjs --check', 'npm run finish:check']), ADESSO);
    assert.equal(m.inAttesa, 'Bash «node routine-channel.mjs aspetta abc»');
    assert.equal(m.inSottofondo, 'npm run finish:check · node finish-local.mjs --check');
    const tanti = attivitaPerBattito(segni(['a', 'b', 'c', 'd', 'e']), ADESSO);
    assert.equal(tanti.inSottofondo, 'a · b · c (e altri 2)');
    const lungo = attivitaPerBattito(segni(['1 x '.repeat(100), '2 x '.repeat(100), '3 x '.repeat(100)]), ADESSO);
    assert.equal(lungo.inSottofondo.length, 300);
    assert.ok(lungo.inSottofondo.endsWith('…'), 'il taglio si vede');
    assert.equal(attivitaPerBattito(segni([]), ADESSO).inSottofondo, undefined);
  });

  // #3110, controllo di sicurezza: le righe di comando portano biglietti e chiavi, e il battito le deposita sul server.
  test('biglietti e chiavi nelle righe in sottofondo e nella descrizione del sotto-agente escono accorciati', () => {
    const biglietto = `Zq9fintoBiglietto${'Xy7'.repeat(9)}`;
    const chiave = `sk-or-v1-${'a1b2c3d4'.repeat(8)}`;
    const m = attivitaPerBattito({
      mio: true, processi: 2, tempi: [ADESSO - MIN],
      comandi: [`node dispatch.mjs --ticket ${biglietto}`, `OPENROUTER_API_KEY=${chiave} npm run test:prova`],
      tracce: { viste: true, attesa: null, lancio: { nome: 'Agent', descrizione: `rilascia ${biglietto}`, ms: ADESSO - MIN } },
    }, ADESSO);
    assert.equal(m.inSottofondo, 'node dispatch.mjs --ticket Zq9fin… · OPENROUTER_API_KEY=sk-or-… npm run test:prova');
    assert.equal(m.sottoAgente, 'Agent «rilascia Zq9fin…»');
    for (const segreto of [biglietto, chiave]) assert.ok(!JSON.stringify(m).includes(segreto), 'nessun segreto intero nella misura');
  });

  test('un processo nella cartella vale adesso; un biglietto altrui, finito o senza transcript non manda niente', () => {
    const viste = { viste: true, ultimoMs: ADESSO - 30 * MIN, attesa: null };
    assert.deepEqual(attivitaPerBattito({ mio: true, processi: 1, tempi: [ADESSO - 90 * MIN], tracce: viste }, ADESSO), { attivitaMs: ADESSO });
    assert.deepEqual(attivitaPerBattito({ mio: true, tempi: [ADESSO - 90 * MIN, ADESSO - 30 * MIN], tracce: viste }, ADESSO), { attivitaMs: ADESSO - 30 * MIN });
    assert.deepEqual(attivitaPerBattito({ mio: false, tempi: [ADESSO], tracce: viste }, ADESSO), {});
    assert.deepEqual(attivitaPerBattito({ mio: true, finito: true, tempi: [ADESSO], tracce: viste }, ADESSO), {});
    assert.deepEqual(attivitaPerBattito({ mio: true, tempi: [ADESSO - 90 * MIN], tracce: { viste: false } }, ADESSO), {},
      'senza transcript, un worker che aspetta in silenzio sembrerebbe fermo');
    assert.deepEqual(attivitaPerBattito(null, ADESSO), {});
  });

  test('il battito porta la misura al server, e una misura che non si legge non lo ferma', async () => {
    const canale = await import('../../scripts/routine-channel.mjs');
    const corpi = [];
    const fetchImpl = async (url, init) => {
      corpi.push(JSON.parse(init.body));
      return { status: 200, ok: true, text: async () => JSON.stringify({ ok: true, expiresAt: new Date(ADESSO + 60 * MIN).toISOString() }) };
    };
    const base = { fetchImpl, sleep: async () => {}, misureCrediti: () => ({}) };
    const r = await canale.heartbeat(B, { ...base, attivitaDi: () => ({ attivitaMs: ADESSO - 41 * MIN, inAttesa: 'Bash «git push»' }) });
    assert.equal(r.ok, true);
    assert.equal(corpi[0].attivitaMs, ADESSO - 41 * MIN);
    assert.equal(corpi[0].inAttesa, 'Bash «git push»');
    const r2 = await canale.heartbeat(B, { ...base, attivitaDi: () => { throw new Error('transcript illeggibile'); } });
    assert.equal(r2.ok, true);
    assert.equal(corpi[1].attivitaMs, undefined);
  });
});

// #2182: «worker fermo, senza uno strumento in attesa» non diceva dove si era fermato. Il guasto porta il quadro letto
// dal transcript: ultimo strumento con ora e risposta, ultimo passo di ogni traccia, processi nella cartella, modello.
describe('il quadro del worker fermo', () => {
  const ORA = Date.parse('2026-11-05T09:00:00Z');
  const conModello = (o, model) => ({ ...o, message: { ...o.message, model } });
  const testo = (t, ora, model = 'claude-opus-5-5') => ({ type: 'assistant', timestamp: new Date(ora).toISOString(), message: { model, content: [{ type: 'text', text: t }] } });
  /** Una cartella di sotto-agenti con le tracce date: { nome, tipo, righe, fa }. */
  const sessione = (tracce) => {
    const dir = cartella('filo-veglia-quadro-');
    const sub = join(dir, 'projects', '-home-user-Filo', SID, 'subagents');
    mkdirSync(sub, { recursive: true });
    for (const t of tracce) {
      const f = join(sub, `agent-${t.nome}.jsonl`);
      writeFileSync(f, righe(...t.righe));
      if (t.tipo) writeFileSync(join(sub, `agent-${t.nome}.meta.json`), JSON.stringify({ agentType: t.tipo, spawnDepth: 1 }));
      const m = new Date(Date.now() - t.fa * MIN);
      utimesSync(f, m, m);
    }
    return dir;
  };

  test('l\'ultimo passo: lo strumento chiamato per ultimo con la sua risposta, il tipo dell\'ultima riga, il modello', () => {
    const l = [conModello(uso('a', 'Bash', { command: 'npm run test:unit' }, ORA), 'claude-opus-5-5'), risposta('a', ORA + 2000)];
    assert.deepEqual(ultimoPasso(l), { strumento: { nome: 'Bash', ms: ORA, risposta: true }, passo: { cosa: 'risposta a Bash', ms: ORA + 2000 }, modello: 'claude-opus-5-5', attesa: null, rigaMs: ORA + 2000 });
    const p = ultimoPasso([...l, testo('segreto del worker', ORA + 5000), { type: 'system', subtype: 'api_error', timestamp: new Date(ORA + 6000).toISOString() }]);
    assert.deepEqual(p.passo, { cosa: 'sistema api_error', ms: ORA + 6000 });
    assert.equal(p.attesa, null, 'un errore senza ritentativo dichiarato non è un\'attesa');
    const ritenta = { type: 'system', subtype: 'api_error', timestamp: new Date(ORA + 7000).toISOString(), retryInMs: 90_000, retryAttempt: 2, maxRetries: 10 };
    assert.deepEqual(ultimoPasso([...l, ritenta]).attesa, { inizioMs: ORA + 7000, finoMs: ORA + 97_000, tentativo: 2, di: 10 });
    assert.equal(ultimoPasso([testo('x', ORA)]).passo.cosa, 'testo del modello');
    assert.deepEqual(ultimoPasso([]), { strumento: null, passo: null, modello: '', attesa: null, rigaMs: NaN });
  });

  test('un transcript che finisce dopo una risposta di strumento: il guasto dice quale, a che ora, con risposta, e il modello', () => {
    const { work } = clone();
    const t0 = Date.now() - 26 * MIN;
    const configDir = sessione([{ nome: 'w1', tipo: 'routine-nuovo-lavoro', fa: 25, righe: [
      conModello(uso('t1', 'Bash', { command: 'npm run test:unit' }, t0), 'claude-opus-5-5'), risposta('t1', t0 + 300), testo('pensiero privato del worker', t0 + 500),
      conModello(uso('t2', 'Read', { file_path: '/x/y.mjs' }, t0 + 1000), 'claude-opus-5-5'), risposta('t2', t0 + 2000),
    ] }]);
    const v = segniDiVita({ root: work, ticket: B, sessione: SID, configDir, leggiProcessi: () => [] });
    assert.equal(giudica({ ...v, adesso: Date.now() }).stato, 'fermo');
    assert.equal(v.tracce.attesa, null);
    const g = testoGuasto({ fermoMs: 25 * MIN, attesa: v.tracce.attesa, tracceViste: v.tracce.viste, quadro: quadroDelFermo(v) });
    const hh = (ms) => new Date(ms).toISOString().slice(11, 19);
    assert.match(g, /^guasto: strumento worker: worker fermo da 25 minuti /, 'il gruppo resta quello di prima: i guasti uguali si contano ancora');
    assert.ok(g.includes(`Ultimo strumento: Read alle ${hh(t0 + 1000)} UTC, con risposta.`), g);
    assert.ok(g.includes(`Ultimo passo per traccia: routine-nuovo-lavoro alle ${hh(t0 + 2000)} UTC (risposta a Read); nessun sotto-agente.`), g);
    assert.ok(g.includes('Processi nella cartella: nessuno.'), g);
    assert.ok(g.includes('Modello: claude-opus-5-5.'), g);
    assert.match(g, /Rilasciato dalla veglia di chi guida il giro\.$/);
    assert.doesNotMatch(g, /pensiero privato|y\.mjs|test:unit/, 'niente testo né input del worker');
  });

  test('una traccia di sotto-agente ferma: nome e ora dell\'ultimo passo di ogni traccia, il lancio aperto come ultimo strumento', () => {
    const { work } = clone();
    const t0 = Date.now() - 40 * MIN;
    const configDir = sessione([
      { nome: 'w1', tipo: 'routine-nuovo-lavoro', fa: 38, righe: [conModello(uso('a1', 'Agent', { prompt: 'esplora' }, t0), 'claude-opus-5-5')] },
      { nome: 'e1', tipo: 'Explore', fa: 30, righe: [conModello(uso('b1', 'Grep', { pattern: 'x' }, t0 + 60_000), 'claude-haiku-5-5'), risposta('b1', t0 + 61_000), testo('trovato', t0 + 62_000, 'claude-haiku-5-5')] },
      { nome: 'senza-meta', fa: 35, righe: [testo('ciao', t0 + 30_000, 'claude-haiku-5-5')] },
    ]);
    const v = segniDiVita({ root: work, ticket: B, sessione: SID, configDir, leggiProcessi: () => [] });
    const q = quadroDelFermo(v);
    const hh = (ms) => new Date(ms).toISOString().slice(11, 19);
    assert.ok(q.includes(`Ultimo strumento: Grep alle ${hh(t0 + 60_000)} UTC, con risposta.`), q);
    assert.ok(q.includes(`Ultimo passo per traccia: Explore alle ${hh(t0 + 62_000)} UTC (testo del modello), sotto-agente alle ${hh(t0 + 30_000)} UTC (testo del modello), routine-nuovo-lavoro alle ${hh(t0)} UTC (chiamata a Agent).`), q);
    assert.doesNotMatch(q, /nessun sotto-agente/);
    assert.ok(q.includes('Modello: claude-haiku-5-5, claude-opus-5-5.'), q);
    assert.doesNotMatch(q, /trovato|esplora|ciao/);
  });

  test('un processo vivo nella cartella: quanti e quale comando; non letti o transcript assente lo dicono', () => {
    const { work } = clone();
    const configDir = sessione([{ nome: 'w1', tipo: 'routine-nuovo-lavoro', fa: 25, righe: [testo('x', Date.now() - 25 * MIN)] }]);
    const finti = () => [
      { pid: 999101, ppid: 1, sid: 999101, stato: 'S', cwd: work, cmd: 'npm run finish:check' },
      { pid: 999102, ppid: 999101, sid: 999101, stato: 'S', cwd: join(work, 'tests'), cmd: `node "$X" --token ${B}` },
    ];
    const v = segniDiVita({ root: work, ticket: B, sessione: SID, configDir, leggiProcessi: finti });
    assert.equal(v.processi, 2);
    const g = testoGuasto({ fermoMs: 21 * MIN, tracceViste: true, quadro: quadroDelFermo(v) });
    assert.match(g, /Processi nella cartella: 2 \(npm run finish:check; node ''X' --token AbCdEf…\)\./);
    assert.doesNotMatch(g, /["`$]/);
    assert.ok(!g.includes(B), 'un codice lungo si accorcia');
    const tanti = quadroDelFermo({ tracce: v.tracce, processiLetti: true, comandi: ['a', 'b', 'c', 'd', 'e'] });
    assert.match(tanti, /Processi nella cartella: 5 \(a; b; c; e altri 2\)\./, 'oltre il tetto si contano, non si tagliano in silenzio');
    assert.equal(quadroDelFermo({ tracce: { viste: false }, processiLetti: false }), 'Transcript del worker non visto: niente strumenti, tracce o modello. Processi nella cartella: non letti.');
    assert.equal(notaDelFermo(''), '');
    assert.equal(notaDelFermo('Modello: x.'), 'fermo dalla veglia: Modello: x.');
  });

  // #3110.1: la shell di Claude Code avvolge ogni comando e, tagliata, nasconde quello vero; i figli di finish:check
  // spingevano il secondo comando in sottofondo nel «e altri N». Battito e quadro leggono la stessa scelta.
  test('la shell di Claude Code non prende un posto, il secondo comando in sottofondo sì, e battito e quadro dicono gli stessi', () => {
    const { work } = clone();
    const configDir = sessione([{ nome: 'w1', tipo: 'routine-nuovo-lavoro', fa: 25, righe: [testo('x', Date.now() - 25 * MIN)] }]);
    const involucro = (pid, comando) => ({ pid, ppid: 10, sid: pid, stato: 'S', cwd: work,
      cmd: `/bin/bash -c source /root/.claude/shell-snapshots/snapshot-bash-1797133926016-0tm0up.sh 2>/dev/null || true && \\builtin export BUN_OPTIONS=x && eval '${comando}' < /dev/null && pwd -P >| /tmp/claude-9f1e-cwd` });
    const p = (pid, ppid, cmd) => ({ pid, ppid, sid: 999100, stato: 'S', cwd: work, cmd });
    const finti = () => [
      involucro(999100, `cd ${work} && npm run finish:check`),
      p(999101, 999100, 'npm run finish:check'),
      p(999102, 999101, 'sh -c node scripts/finish-local.mjs --check'),
      p(999103, 999102, 'node scripts/finish-local.mjs --check'),
      p(999104, 999103, 'node scripts/run-unit-tests.mjs'),
      p(999105, 999104, 'node --test tests/unit/a.test.mjs'),
      involucro(999200, `cd ${work} && npx playwright test tests/verifica/3110`),
      p(999201, 999200, 'npm exec playwright test tests/verifica/3110'),
      p(999202, 999201, 'node node_modules/.bin/playwright test tests/verifica/3110'),
    ];
    const v = segniDiVita({ root: work, ticket: B, sessione: SID, configDir, leggiProcessi: finti });
    const battito = attivitaPerBattito(v);
    assert.equal(battito.inSottofondo, 'npm run finish:check · npm exec playwright test tests/verifica/3110 · node scripts/finish-local.mjs --check (e altri 6)');
    const q = quadroDelFermo(v);
    assert.ok(q.includes('Processi nella cartella: 9 (npm run finish:check; npm exec playwright test tests/verifica/3110; node scripts/finish-local.mjs --check; e altri 6).'), q);
    for (const t of [battito.inSottofondo, q]) assert.doesNotMatch(t, /shell-snapshots|snapsh/, 'la shell che avvolge non prende un posto');
    // Solo la shell, senza figli leggibili: si nomina lei piuttosto che niente.
    const sola = segniDiVita({ root: work, ticket: B, sessione: SID, configDir, leggiProcessi: () => [involucro(999300, 'true')] });
    assert.match(attivitaPerBattito(sola).inSottofondo, /^\/bin\/bash -c source /);
  });

  test('il worker del biglietto prima, finito pochi secondi prima di questo, non è una traccia del worker fermo', () => {
    const vuota = cartella('filo-veglia-senza-marcatore-');
    const configDir = sessione([
      { nome: 'prima', tipo: 'routine-nuovo-lavoro', fa: 25.5, righe: [conModello(uso('h', 'SubagentHandback', { message: 'FATTO' }, Date.now() - 25.5 * MIN), 'claude-opus-5-5')] },
      { nome: 'adesso', tipo: 'routine-worker', fa: 23, righe: [testo('x', Date.now() - 23 * MIN)] },
    ]);
    writeFileSync(join(configDir, FILE_REGISTRO), JSON.stringify({ voci: [{ impronta: impronta(B), ruolo: 'verifier', ora: new Date(Date.now() - 25 * MIN).toISOString() }] }));
    const v = segniDiVita({ root: vuota, ticket: B, sessione: SID, configDir, leggiProcessi: () => [] });
    const q = quadroDelFermo(v);
    assert.equal(v.tracce.attesa, null, 'la sua ultima chiamata senza risposta non è un permesso di questo worker');
    assert.doesNotMatch(q, /routine-nuovo-lavoro/, q);
    assert.match(q, /routine-worker alle [0-9:]+ UTC \(testo del modello\); nessun sotto-agente\./, q);
  });

  test('un transcript che finisce su un errore dell\'API: il passo lo dice e il modello resta quello vero', () => {
    const l = [
      conModello(uso('a', 'Bash', { command: 'ls' }, ORA), 'claude-opus-5-5'), risposta('a', ORA + 1000),
      { type: 'assistant', timestamp: new Date(ORA + 2000).toISOString(), message: { model: '<synthetic>', content: [{ type: 'text', text: 'API Error: 529 overloaded' }] } },
    ];
    const p = ultimoPasso(l);
    assert.equal(p.modello, 'claude-opus-5-5');
    assert.deepEqual(p.passo, { cosa: 'errore dell\'API o richiesta interrotta', ms: ORA + 2000 });
    assert.deepEqual(p.strumento, { nome: 'Bash', ms: ORA, risposta: true });
  });
});

// #2324: il worker che ha già reso il suo esito (handback) senza rilasciare non tornerà a farlo. La veglia aspettava i
// venti minuti del fermo con il posto occupato; ora rilascia col guasto appena la cartella è quieta da due minuti.
describe('il worker che ha chiuso senza rilasciare', () => {
  const ORA = Date.parse('2026-11-08T05:35:50Z');
  const testoFinale = (ora) => ({ type: 'assistant', timestamp: new Date(ora).toISOString(), message: { stop_reason: 'end_turn', content: [{ type: 'text', text: 'FATTO' }] } });
  const arriva = (ora) => ({ type: 'user', timestamp: new Date(ora).toISOString(), message: { content: [{ type: 'text', text: 'notifica' }] } });

  test('la chiusura: l’handback (anche con la sua risposta) o un turno finale senza strumenti; un messaggio dopo la riapre', () => {
    assert.equal(chiusuraDi([uso('a', 'Bash', {}, ORA - 9000), risposta('a', ORA - 8000), uso('h', 'SubagentHandback', { message: 'FATTO' }, ORA)]), ORA);
    assert.equal(chiusuraDi([uso('h', 'SubagentHandback', {}, ORA), risposta('h', ORA + 100)]), ORA);
    assert.equal(chiusuraDi([testoFinale(ORA)]), ORA);
    assert.ok(Number.isNaN(chiusuraDi([testoFinale(ORA), arriva(ORA + 1000)])), 'risvegliato: lavora ancora');
    assert.ok(Number.isNaN(chiusuraDi([uso('a', 'Bash', {}, ORA)])));
    assert.ok(Number.isNaN(chiusuraDi([])));
  });

  test('il giudizio: chiuso e quieto da due minuti senza processi; prima, o con un processo nella cartella, lavora', () => {
    assert.deepEqual(giudica({ tempi: [ORA], chiusoMs: ORA, adesso: ORA + SOGLIA_CHIUSO_MS }), { stato: 'chiuso', fermoMs: SOGLIA_CHIUSO_MS });
    assert.equal(giudica({ tempi: [ORA], chiusoMs: ORA, adesso: ORA + MIN }).stato, 'lavora');
    assert.equal(giudica({ tempi: [ORA], chiusoMs: ORA, processi: 1, adesso: ORA + 30 * MIN }).stato, 'lavora', 'il rilascio che spinge è un processo');
    assert.equal(giudica({ finito: true, tempi: [ORA], chiusoMs: ORA, adesso: ORA + 30 * MIN }).stato, 'finito');
    assert.equal(SOGLIA_CHIUSO_MS, 2 * MIN);
  });

  test('la veglia lo rilascia subito col guasto «strumento worker», non dopo venti minuti', async () => {
    let t = ORA;
    const visti = [];
    // Chi guida rilancia la veglia finché esce con 5, come dice il suo ruolo.
    let e;
    let giri = 0;
    do {
      giri += 1;
      e = await veglia({
        // La fetta predefinita dipende dal timeout di Bash della sessione che lancia la prova (#4636).
        fetta: 90_000, adesso: () => t, dorme: async (ms) => { t += ms; },
        leggi: () => ({ mio: true, finito: false, tempi: [ORA], processi: 0, chiusoMs: ORA, tracce: { viste: true, attesa: null, elenco: [] } }),
        rilascia: (g, mio) => { visti.push({ g, mio, a: t }); return { ok: true }; },
      });
    } while (e.uscita === USCITA_LAVORA && giri < 20);
    assert.equal(e.uscita, USCITA_FERMO);
    assert.equal(giri, 2, 'due fette, non le quattordici dei venti minuti');
    assert.equal(visti.length, 1);
    assert.ok(visti[0].a - ORA <= SOGLIA_CHIUSO_MS + 10_000, `rilasciato ${(visti[0].a - ORA) / 1000} s dopo l’handback`);
    assert.match(visti[0].g, /^guasto: strumento worker: il worker ha chiuso la sessione alle 05:35:50 UTC senza rilasciare il biglietto/);
    assert.match(e.testo, /^Worker chiuso senza rilasciare il biglietto: biglietto rilasciato con un guasto dichiarato\. Chiudi il giro come dopo un guasto/);
  });

  test('dai transcript: conta la chiusura del worker, non quella di un suo sotto-agente', () => {
    const vuota = cartella('filo-veglia-chiuso-');
    const dir = cartella('filo-veglia-chiuso-claude-');
    const sub = join(dir, 'projects', '-home-user-Filo', SID, 'subagents');
    mkdirSync(sub, { recursive: true });
    const scrivi = (nome, meta, righeDi, fa) => {
      const f = join(sub, `agent-${nome}.jsonl`);
      writeFileSync(f, righe(...righeDi));
      writeFileSync(join(sub, `agent-${nome}.meta.json`), JSON.stringify(meta));
      const m = new Date(Date.now() - fa * MIN);
      utimesSync(f, m, m);
    };
    writeFileSync(join(dir, FILE_REGISTRO), JSON.stringify({ voci: [{ impronta: impronta(B), ruolo: 'verifier', ora: new Date(Date.now() - 20 * MIN).toISOString() }] }));
    // Il figlio (Explore) ha reso il suo esito; il worker no: lavora ancora.
    scrivi('w', { agentType: 'routine-worker', spawnDepth: 1 }, [uso('a', 'Agent', { prompt: 'esplora' }, Date.now() - 6 * MIN)], 5);
    scrivi('figlio', { agentType: 'Explore', parentAgentId: 'w', spawnDepth: 2 }, [uso('h', 'SubagentHandback', {}, Date.now() - 5 * MIN)], 5);
    const lavora = segniDiVita({ root: vuota, ticket: B, sessione: SID, configDir: dir, leggiProcessi: () => [] });
    assert.ok(Number.isNaN(lavora.chiusoMs), 'il figlio chiuso non chiude il worker');
    assert.equal(giudica({ ...lavora, adesso: Date.now() }).stato, 'lavora');
    // Il worker rende l'handback: chiuso.
    scrivi('w', { agentType: 'routine-worker', spawnDepth: 1 }, [uso('h2', 'SubagentHandback', { message: 'FATTO' }, Date.now() - 3 * MIN)], 3);
    const chiuso = segniDiVita({ root: vuota, ticket: B, sessione: SID, configDir: dir, leggiProcessi: () => [] });
    assert.ok(Number.isFinite(chiuso.chiusoMs));
    assert.equal(giudica({ ...chiuso, adesso: Date.now() }).stato, 'chiuso');
  });
});

// #2303: un compito ricorrente ha un tetto di costo per corsa. Chi guida il giro misura i dollari dei transcript del
// worker e, oltre il tetto, rilascia il biglietto con l'esito «oltre il tetto»: il server chiude l'istanza.
describe('il tetto di costo di un compito', () => {
  const s = (extra = {}) => ({ mio: true, finito: false, tempi: [ADESSO - MIN], processi: 0, tracce: { viste: true, attesa: null, file: ['a.jsonl'] }, ...extra });
  const orologio = () => { let t = ADESSO; return { adesso: () => t, dorme: async (ms) => { t += ms; } }; };

  test('oltre il tetto sì, sotto o senza tetto o senza misura no', () => {
    assert.deepEqual(oltreIlTetto({ tettoUsd: 120 }, { usd: 131.234 }), { usd: 131.23, tettoUsd: 120 });
    assert.equal(oltreIlTetto({ tettoUsd: 120 }, { usd: 119.99 }), null);
    assert.equal(oltreIlTetto({ tettoUsd: 120 }, { usd: 120 }), null, 'al tetto esatto non si ferma');
    assert.equal(oltreIlTetto({}, { usd: 500 }), null);
    assert.equal(oltreIlTetto({ tettoUsd: 120 }, null), null);
  });

  test('un compito oltre il tetto: rilascio con l\'esito, 3, e a chi guida i soli numeri', async () => {
    const o = orologio();
    const rilasci = [];
    const e = await veglia({
      ...o, leggi: () => s({ tettoUsd: 120 }), rilascia: () => assert.fail('nessun guasto'),
      costo: async (x) => { assert.deepEqual(x.tracce.file, ['a.jsonl']); return { usd: 131.2 }; },
      rilasciaOltre: (oltre, mio) => { rilasci.push({ oltre, mio }); return { ok: true }; },
    });
    assert.deepEqual(rilasci, [{ oltre: { usd: 131.2, tettoUsd: 120 }, mio: true }]);
    assert.equal(e.uscita, USCITA_FERMO);
    assert.deepEqual(e.oltreTetto, { usd: 131.2, tettoUsd: 120 });
    assert.match(e.testo, /^Compito oltre il tetto di costo della corsa \(131\.2 \$ su 120 \$\): biglietto rilasciato, il compito non riparte\./);
    // Il biglietto chiuso non ferma un worker in sottofondo: chi guida il giro deve fermarlo, e sapere come (#2303).
    assert.match(e.testo, /fermalo adesso con lo strumento TaskStop[^.]*id che ti ha dato il suo lancio/);
  });

  // #3107: il gancio di chi guida il giro rifiuta TaskStop senza il segno della veglia.
  test('oltre il tetto la veglia lascia il segno che apre TaskStop, e se non riesce lo dice', async () => {
    const segni = [];
    const conSegno = (ok) => veglia({
      ...orologio(), leggi: () => s({ tettoUsd: 120 }), rilascia: () => assert.fail('nessun guasto'),
      costo: async () => ({ usd: 131.2 }), rilasciaOltre: () => ({ ok: true }),
      segnaFermata: () => { segni.push(ok); return { ok }; },
    });
    const e = await conSegno(true);
    assert.deepEqual(segni, [true]);
    assert.equal(e.uscita, USCITA_FERMO);
    assert.doesNotMatch(e.testo, /segno della veglia non si è scritto/);
    const senza = await conSegno(false);
    assert.equal(senza.uscita, USCITA_FERMO);
    assert.match(senza.testo, /segno della veglia non si è scritto: chiudi il giro lo stesso/);
    const sotto = await veglia({
      ...orologio(), fetta: 20_000, leggi: () => s({ tettoUsd: 120 }), rilascia: () => assert.fail('nessun guasto'),
      costo: async () => ({ usd: 80 }), rilasciaOltre: () => assert.fail('sotto il tetto'), segnaFermata: () => assert.fail('sotto il tetto nessun segno'),
    });
    assert.equal(sotto.uscita, USCITA_LAVORA);
    const canale = sorgenteCanale(REPO);
    assert.match(canale, /segnaFermata: \(o = \{\}\) => segnaFermata\(\{ ticket, \.\.\.o \}\)/, 'il comando veglia scrive il segno del suo biglietto');
    assert.match(canale, /giaUscita: \(\) => segnoDelBiglietto\(ticket\)/, 'e rilanciata lo rilegge');
  });

  // #3107.1: dopo un'uscita 3 per un worker fermo il biglietto è rilasciato, e la veglia rilanciata diceva «Worker
  // finito»: chi guida il giro lanciava un altro worker accanto a quello ancora acceso.
  test('un\'uscita 3 per un worker fermo lascia il segno senza fermata, e la veglia rilanciata ripete di chiudere il giro', async () => {
    const segni = [];
    let rilasciato = false;
    let uscita = '';
    const giro = () => veglia({
      ...orologio(), soglia: MIN,
      leggi: () => ({ mio: true, finito: rilasciato, tempi: [ADESSO - 30 * MIN], processi: 0, tracce: { viste: true, attesa: null, elenco: [] } }),
      rilascia: () => { rilasciato = true; return { ok: true }; },
      segnaFermata: (o = {}) => { segni.push(o); uscita = o.ferma === false ? 'chiudi' : 'ferma'; return { ok: true }; },
      giaUscita: () => uscita,
    });
    const e = await giro();
    assert.equal(e.uscita, USCITA_FERMO);
    assert.deepEqual(segni, [{ ferma: false }]);
    const ancora = await giro();
    assert.equal(ancora.uscita, USCITA_FERMO, 'non 0: il worker non ha finito, lo ha rilasciato la veglia');
    assert.equal(ancora.testo, TESTO_GIA_CHIUSO);
    assert.notEqual(ancora.testo, TESTO_FINITO);
    assert.match(ancora.testo, /Chiudi il giro[^.]*senza fermare il worker: non chiedere biglietti e non lanciare altri worker/);
    assert.equal(segni.length, 1, 'la veglia rilanciata non rilascia e non riscrive');
    // Oltre il tetto il segno chiede la fermata, e la veglia rilanciata lo ripete.
    const oltre = await veglia({ ...orologio(), leggi: () => assert.fail('non si rilegge'), rilascia: () => assert.fail('niente'), giaUscita: () => 'ferma' });
    assert.equal(oltre.uscita, USCITA_FERMO);
    assert.equal(oltre.testo, TESTO_GIA_OLTRE);
    assert.match(oltre.testo, /TaskStop/);
    // Un worker finito da sé, senza uscita 3, resta «finito».
    const finito = await veglia({ ...orologio(), leggi: () => s({ finito: true }), rilascia: () => assert.fail('niente'), giaUscita: () => '' });
    assert.deepEqual(finito, { uscita: USCITA_FINITO, testo: TESTO_FINITO });
  });

  test('il gancio di chi guida il giro dice di fermare il worker oltre il tetto, e con cosa', async () => {
    const { AL_POSTO_VIVO } = await import('../../scripts/lib/orchestratore-cieco.mjs');
    assert.match(AL_POSTO_VIVO, /oltre il tetto di costo\): se ti dice di fermare il worker fermalo con TaskStop/);
  });

  test('sotto il tetto lavora: una misura per fetta, e senza tetto nessuna', async () => {
    const o = orologio();
    let misure = 0;
    const sotto = await veglia({
      ...o, fetta: 90_000, passo: 10_000, leggi: () => s({ tettoUsd: 120 }), rilascia: () => assert.fail('nessun guasto'),
      costo: async () => { misure += 1; return { usd: 80 }; }, rilasciaOltre: () => assert.fail('sotto il tetto non si ferma'),
    });
    assert.equal(sotto.uscita, USCITA_LAVORA);
    assert.equal(misure, 1, 'i transcript si leggono una volta per fetta, non a ogni sguardo');
    const senza = await veglia({
      ...o, fetta: 30_000, leggi: () => s(), rilascia: () => assert.fail('nessun guasto'),
      costo: async () => assert.fail('senza tetto non si misura'), rilasciaOltre: () => assert.fail('niente da fermare'),
    });
    assert.equal(senza.uscita, USCITA_LAVORA);
  });

  test('il tetto sta nel marcatore del biglietto, scritto da dispatch: i segni lo portano con l\'inizio del biglietto', async () => {
    const { annotaTetto } = await import('../../scripts/lib/routine-ticket.mjs');
    const { work } = clone();
    assert.equal(segniDiVita({ root: work, ticket: B, sessione: SID, configDir: claude({ fa: 1 }) }).tettoUsd, undefined);
    assert.equal(annotaTetto(work, 'un-altro-biglietto', 50), false, 'solo sul marcatore di quel biglietto');
    assert.equal(annotaTetto(work, B, 124), true);
    const v = segniDiVita({ root: work, ticket: B, sessione: SID, configDir: claude({ fa: 1 }) });
    assert.equal(v.tettoUsd, 124);
    assert.ok(Number.isFinite(v.dalMs));
    assert.equal(v.tracce.file.length, 1);
    assert.equal(annotaTetto(work, B, 0), true);
    assert.equal(segniDiVita({ root: work, ticket: B, sessione: SID, configDir: claude({ fa: 1 }) }).tettoUsd, undefined, 'un tetto nullo lo toglie');
  });

  test('da riga di comando: i dollari del transcript passano il tetto → rilascio con oltreTetto e senza guasto, exit 3', async () => {
    const { annotaTetto } = await import('../../scripts/lib/routine-ticket.mjs');
    const { srv, port, ricevute } = await fintoServer();
    const { work } = clone();
    annotaTetto(work, B, 1);
    const configDir = claude({ fa: 1 });
    // Un milione di token in uscita su Opus: decine di dollari, ben oltre il tetto di 1 $.
    const f = join(configDir, 'projects', '-home-user-Filo', SID, 'subagents', 'agent-w1.jsonl');
    appendFileSync(f, righe({ type: 'assistant', timestamp: new Date().toISOString(), sessionId: SID, message: { id: 'caro', model: 'claude-opus-5-5', usage: { input_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 1_000_000 }, content: [{ type: 'text', text: 'x' }] } }));
    try {
      const r = await cli(['veglia', B], {
        FILO_ROUTINE_API: `http://127.0.0.1:${port}`, FILO_REPO_ROOT: work, FILO_NO_BEAT: '1', CLAUDE_CONFIG_DIR: configDir, CLAUDE_CODE_SESSION_ID: SID,
      });
      assert.equal(r.code, USCITA_FERMO, `stdout: ${r.so}\nstderr: ${r.se}`);
      assert.match(r.so, /^Compito oltre il tetto di costo della corsa \(\d+(\.\d+)? \$ su 1 \$\): biglietto rilasciato, il compito non riparte\./);
      const rilascio = ricevute.find((x) => x.url.includes('routineRelease'));
      assert.ok(rilascio, 'il server ha ricevuto il rilascio');
      assert.equal(rilascio.body.fault, undefined, 'non è un guasto');
      assert.equal(rilascio.body.oltreTetto.tettoUsd, 1);
      assert.ok(rilascio.body.oltreTetto.usd > 1, JSON.stringify(rilascio.body.oltreTetto));
      assert.ok(rilascio.body.report, 'con il rapporto di fine sessione, parziale');
    } finally { srv.close(); }
  });
});

// #2303.1: chi lavora il compito sa quanto ha speso e quanto manca al tetto, con la stessa misura della veglia, e
// passata la metà gli si chiede il rapporto parziale che l'istanza dopo riceverà se la corsa si ferma.
describe('la spesa vista dal worker', () => {
  test('la riga: spesi, tetto e quota; passata la metà chiede il rapporto parziale; senza tetto niente', () => {
    assert.equal(testoSpesa({ usd: 45.2, tettoUsd: 120 }), 'Spesa della corsa: 45,20 $ su un tetto di 120,00 $ (38%).');
    const meta = testoSpesa({ usd: 60, tettoUsd: 120 });
    assert.match(meta, /^Spesa della corsa: 60,00 \$ su un tetto di 120,00 \$ \(50%\)\. Oltre il tetto la corsa si ferma/);
    assert.match(meta, /consegna adesso un rapporto parziale \(rapporto --parziale\)/);
    assert.equal(SOGLIA_PARZIALE, 0.5);
    assert.equal(testoSpesa(null), '');
    assert.equal(testoSpesa({ usd: 3, tettoUsd: 0 }), '');
  });

  /** Un compito col tetto `tetto` e un transcript da un milione di token in uscita su Opus: decine di dollari. */
  async function compitoCaro(tetto) {
    const { annotaTetto } = await import('../../scripts/lib/routine-ticket.mjs');
    const { work } = clone();
    annotaTetto(work, B, tetto);
    const configDir = claude({ fa: 1 });
    const f = join(configDir, 'projects', '-home-user-Filo', SID, 'subagents', 'agent-w1.jsonl');
    appendFileSync(f, righe({ type: 'assistant', timestamp: new Date().toISOString(), sessionId: SID, message: { id: 'caro', model: 'claude-opus-5-5', usage: { input_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 1_000_000 }, content: [{ type: 'text', text: 'x' }] } }));
    return { work, configDir };
  }

  test('`spesa` stampa la misura della veglia; un rapporto parziale porta il segno al server e la spesa in fondo', async () => {
    const { work, configDir } = await compitoCaro(1);
    const misura = await spesaDelCompito({ root: work, ticket: B, sessione: SID, configDir });
    const s = segniDiVita({ root: work, ticket: B, sessione: SID, configDir });
    assert.deepEqual(misura, { usd: (await misuraDelTetto(s)).usd, tettoUsd: 1 }, 'la stessa misura con cui la veglia ferma la corsa');
    assert.ok(misura.usd > 1, JSON.stringify(misura));
    const { srv, port, ricevute } = await fintoServer();
    const env = { FILO_ROUTINE_API: `http://127.0.0.1:${port}`, FILO_REPO_ROOT: work, FILO_NO_BEAT: '1', CLAUDE_CONFIG_DIR: configDir, CLAUDE_CODE_SESSION_ID: SID };
    try {
      const sp = await cli(['spesa'], env);
      assert.equal(sp.code, 0, sp.se);
      assert.equal(sp.so.trim(), testoSpesa(misura));
      const r = await cli(['rapporto', '--parziale', 'A metà: riparti da #900.'], env);
      assert.equal(r.code, 0, r.se);
      const op = ricevute.find((x) => x.url.includes('routineOperazione'));
      assert.deepEqual([op.body.op, op.body.dati], ['rapporto', { testo: 'A metà: riparti da #900.', parziale: true }]);
      assert.match(r.se, /Spesa della corsa: .* consegna adesso un rapporto parziale/);
      const storto = await cli(['segnala', '--parziale', 'x'], env);
      assert.equal(storto.code, 1);
      assert.match(storto.se, /--parziale vale solo con rapporto/);
    } finally { srv.close(); }
  });

  test('sotto la metà la riga dice solo i numeri; un biglietto senza tetto non ne ha', async () => {
    const { work, configDir } = await compitoCaro(1_000_000);
    const env = { FILO_REPO_ROOT: work, FILO_NO_BEAT: '1', CLAUDE_CONFIG_DIR: configDir, CLAUDE_CODE_SESSION_ID: SID };
    const sotto = await cli(['spesa'], env);
    assert.match(sotto.so.trim(), /^Spesa della corsa: \d+,\d\d \$ su un tetto di 1000000,00 \$ \(0%\)\.$/);
    const { annotaTetto } = await import('../../scripts/lib/routine-ticket.mjs');
    annotaTetto(work, B, 0);
    assert.equal((await cli(['spesa'], env)).so.trim(), 'Questa corsa non ha un tetto di costo.');
  });
});
