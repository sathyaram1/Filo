// Il gancio delle attese in primo piano (#3055): quali chiamate rifiuta, il gancio vero con uno stdin finto, il
// cablaggio nelle impostazioni del progetto e il tetto in un posto solo col rapporto di fine sessione.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TETTO_ATTESA_MS } from '../helpers/attese.mjs';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';
import * as A from '../../scripts/lib/attesa-in-primo-piano.mjs';
import { ganciDelProgetto } from '../../scripts/lib/ganci-del-progetto.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const GANCIO = join(ROOT, '.claude', 'hooks', 'attesa-in-primo-piano.sh');
const TETTO_MS = A.ATTESA_BLOCCANTE_MAX_S * 1000;
const chiamata = (tool_name, tool_input) => ({ hook_event_name: 'PreToolUse', tool_name, tool_input });

test('rifiuta Bash e PowerShell in primo piano col timeout oltre il tetto, come l\'attesa di finish:check di #1817', () => {
  for (const nome of A.STRUMENTI_SHELL) {
    const esito = A.decidiAttesa(chiamata(nome, { command: 'node routine-channel.mjs aspetta x', description: 'Wait for finish:check run 3', timeout: 2_700_000 }));
    assert.equal(esito.hookSpecificOutput.hookEventName, 'PreToolUse', nome);
    assert.equal(esito.hookSpecificOutput.permissionDecision, 'deny', nome);
    const motivo = esito.hookSpecificOutput.permissionDecisionReason;
    assert.match(motivo, /2700000/);
    assert.ok(motivo.includes(String(TETTO_MS)), 'il rifiuto dice il tetto');
    assert.match(motivo, /run_in_background: true/, 'e la strada giusta');
    assert.match(motivo, /aspetta/);
  }
  assert.equal(A.decidiAttesa(chiamata('Bash', { command: 'x', timeout: TETTO_MS + 1 })).hookSpecificOutput.permissionDecision, 'deny');
  assert.equal(A.decidiAttesa(chiamata('Bash', { command: 'x', timeout: '600000' })).hookSpecificOutput.permissionDecision, 'deny');
  assert.equal(A.decidiAttesa(chiamata('Bash', { command: 'x', timeout: 600000, run_in_background: false })).hookSpecificOutput.permissionDecision, 'deny');
});

test('lascia passare il resto: entro il tetto, senza timeout, in sottofondo con qualunque durata, gli altri strumenti', () => {
  assert.equal(A.decidiAttesa(chiamata('Bash', { command: 'x', timeout: TETTO_MS })), null);
  assert.equal(A.decidiAttesa(chiamata('Bash', { command: 'x', timeout: 120000 })), null);
  assert.equal(A.decidiAttesa(chiamata('Bash', { command: 'npm run finish:check' })), null);
  assert.equal(A.decidiAttesa(chiamata('Bash', { command: 'x', timeout: 'non un numero' })), null);
  assert.equal(A.decidiAttesa(chiamata('Bash', { command: 'npm run finish:check', timeout: 7_200_000, run_in_background: true })), null);
  assert.equal(A.decidiAttesa(chiamata('PowerShell', { command: 'npm run finish:check', timeout: 7_200_000, run_in_background: true })), null);
  assert.equal(A.decidiAttesa(chiamata('Monitor', { command: 'x', timeout_ms: 3_600_000 })), null);
  assert.equal(A.decidiAttesa(chiamata('Agent', { prompt: 'x', timeout: 3_600_000 })), null);
  for (const x of [null, undefined, 'testo', {}, { tool_name: 'Bash' }, { tool_name: 'Bash', tool_input: null }]) assert.equal(A.decidiAttesa(x), null);
});

test('rifiuta l\'attesa scritta nella shell in primo piano: sleep, cicli che dormono, tail --pid, timeout su una shell', () => {
  const nega = (command, tool_name = 'Bash') => {
    const e = A.decidiAttesa(chiamata(tool_name, { command, description: 'Wait for finish:check run 3' }));
    return e ? e.hookSpecificOutput.permissionDecision : null;
  };
  for (const c of [
    'sleep 600',
    'cd /tmp/x && sleep 30 && cat log',
    'until grep -q FINITO log; do sleep 30; done',
    'while pgrep -f finish-local >/dev/null; do\n  sleep 20\ndone; tail -5 log',
    '/usr/bin/sleep 5',
    'tail --pid=1234 -f /dev/null',
    'tail -f log --pid 1234',
    'timeout 2400 bash -c "until test -f fatto; do :; done"',
  ]) assert.equal(nega(c), 'deny', c);
  assert.equal(nega('Start-Sleep -Seconds 600; Get-Content log', 'PowerShell'), 'deny');
  const motivo = A.decidiAttesa(chiamata('Bash', { command: 'sleep 60' })).hookSpecificOutput.permissionDecisionReason;
  assert.match(motivo, /run_in_background: true/);
  assert.match(motivo, /aspetta/);

  for (const c of [
    'npm run finish:check',
    'echo "poi sleep 3; fatto"',
    "node -e 'const sleep = 1; console.log(sleep)'",
    'grep -rn sleep scripts | head',
    'timeout 100 node scripts/manutentore.mjs rapporti',
    'git log --grep=sleep',
    'while IFS= read -r l; do echo "$l"; done < elenco',
  ]) assert.equal(nega(c), null, c);
  assert.equal(A.decidiAttesa(chiamata('Bash', { command: 'sleep 30 && node verifica.mjs', run_in_background: true })), null, 'in sottofondo non ferma il turno');
});

function lanciaGancio(input) {
  return spawnSync('bash', [GANCIO], {
    input: typeof input === 'string' ? input : JSON.stringify(input),
    env: { ...process.env, CLAUDE_PROJECT_DIR: ROOT },
    encoding: 'utf8', timeout: TETTO_ATTESA_MS,
  });
}

test('il gancio vero: rifiuta l\'attesa lunga con la risposta che Claude Code legge, tace sul resto, esce sempre 0', () => {
  const lunga = lanciaGancio({ session_id: 's', ...chiamata('Bash', { command: 'npm run finish:check', timeout: 2_700_000 }) });
  assert.equal(lunga.status, 0, lunga.stderr);
  assert.equal(JSON.parse(lunga.stdout).hookSpecificOutput.permissionDecision, 'deny');
  const dorme = lanciaGancio(chiamata('Bash', { command: 'until test -f fatto; do sleep 30; done' }));
  assert.equal(dorme.status, 0, dorme.stderr);
  assert.equal(JSON.parse(dorme.stdout).hookSpecificOutput.permissionDecision, 'deny');

  for (const input of [
    chiamata('Bash', { command: 'git status' }),
    chiamata('Bash', { command: 'echo "\\"timeout\\": 999999"' }),
    chiamata('Bash', { command: 'npm run finish:check', timeout: 7_200_000, run_in_background: true }),
    chiamata('Bash', { command: 'x', timeout: 120000 }),
    'non è JSON',
    '',
  ]) {
    const r = lanciaGancio(input);
    assert.equal(r.status, 0, `${JSON.stringify(input)}: ${r.stderr}`);
    assert.equal(r.stdout, '', JSON.stringify(input));
  }
});

test('#3165: se node non decide, il tetto del timeout lo tiene la shell; le altre chiamate passano', () => {
  // Una cartella senza lo script fa uscire node con errore, come un node ucciso per memoria durante finish:check.
  const senzaNode = (input) => spawnSync('bash', [GANCIO], {
    input: JSON.stringify(input), env: { ...process.env, CLAUDE_PROJECT_DIR: join(ROOT, 'cartella-che-non-esiste-3165') },
    encoding: 'utf8', timeout: TETTO_ATTESA_MS,
  });
  for (const [nome, timeout] of [['Bash', 600000], ['Bash', 400000], ['PowerShell', 500000], ['Bash', '600000'], ['Bash', 99_999_999_999]]) {
    const r = senzaNode({ session_id: 's', ...chiamata(nome, { command: 'node routine-channel.mjs aspetta x', description: 'Wait for finish:check', timeout }) });
    assert.equal(r.status, 0, r.stderr);
    const esito = JSON.parse(r.stdout).hookSpecificOutput;
    assert.equal(esito.permissionDecision, 'deny', `${nome} ${timeout}`);
    assert.ok(esito.permissionDecisionReason.includes(String(TETTO_MS)), 'il rifiuto dice il tetto');
    assert.match(esito.permissionDecisionReason, /run_in_background: true/);
  }
  for (const input of [
    chiamata('Bash', { command: 'x', timeout: TETTO_MS }),
    chiamata('Bash', { command: 'x', timeout: 120000 }),
    chiamata('Bash', { command: 'npm run finish:check', timeout: 7_200_000, run_in_background: true }),
    chiamata('Bash', { command: 'echo "\\"timeout\\": 999999"' }),
    chiamata('Monitor', { command: 'x', timeout: 3_600_000 }),
  ]) {
    const r = senzaNode(input);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, '', JSON.stringify(input));
  }
  const gancio = readFileSync(GANCIO, 'utf8');
  assert.equal(Number((/^TETTO_MS=(\d+)$/m.exec(gancio) || [])[1]), TETTO_MS, 'il tetto della shell è quello del modulo');
});

test('#3165: rifiuta il sotto-agente lanciato in primo piano per aspettare, lascia gli altri e quelli in sottofondo', () => {
  const nega = (tool_input, tool_name = 'Agent') => {
    const e = A.decidiAttesa(chiamata(tool_name, tool_input));
    return e ? e.hookSpecificOutput.permissionDecision : null;
  };
  for (const ti of [
    { description: 'Wait for finish:check', prompt: 'Aspetta che finisca e dimmi l\'esito', run_in_background: false },
    { description: 'Wait and count failures', prompt: 'conta i rossi' },
    { description: 'Wait and check batch progress', prompt: 'x', subagent_type: 'general-purpose' },
    { description: 'Aspetta le prove', prompt: 'x' },
    { description: 'Controlla i test', prompt: 'Lancia node "/tmp/filo-strumenti-1/scripts/routine-channel.mjs" aspetta abc finché esce 0, poi conta i rossi' },
  ]) {
    assert.equal(nega(ti), 'deny', ti.description);
    assert.equal(nega(ti, 'Task'), 'deny', ti.description);
  }
  const motivo = A.decidiAttesa(chiamata('Agent', { description: 'Wait for finish:check', prompt: 'x' })).hookSpecificOutput.permissionDecisionReason;
  assert.match(motivo, /run_in_background: true/);
  assert.match(motivo, /aspetta/);

  for (const ti of [
    { description: 'Wait for finish:check', prompt: 'x', run_in_background: true },
    { description: 'Trova dove si salva la fila', prompt: 'leggi src/main', subagent_type: 'lettore', run_in_background: false },
    { description: 'Worker resolver #3165', prompt: 'Dichiarati routine. Poi lancia node "/tmp/filo-strumenti/scripts/dispatch.mjs" --ticket abc' },
    { description: 'Unwaited trial run', prompt: 'x' },
  ]) assert.equal(nega(ti), null, ti.description);

  const vero = lanciaGancio({ session_id: 's', ...chiamata('Agent', { description: 'Wait for finish:check', prompt: 'x', run_in_background: false }) });
  assert.equal(vero.status, 0, vero.stderr);
  assert.equal(JSON.parse(vero.stdout).hookSpecificOutput.permissionDecision, 'deny');
  assert.equal(lanciaGancio(chiamata('Agent', { description: 'Trova la fila', prompt: 'leggi' })).stdout, '');
});

// #3247: i 401 s dei verificatori di #1857 e #1716 erano quattro aspetta di fila in una chiamata senza timeout, che il
// gancio non guardava nemmeno (niente «timeout», niente sleep).
test('#3247: rifiuta l\'aspetta ripetuto in una chiamata in primo piano, anche senza timeout, e lascia quello da solo', () => {
  const ASP = 'node "/tmp/filo-strumenti-1/scripts/routine-channel.mjs" aspetta abc';
  const nega = (command, tool_name = 'Bash', extra = {}) => {
    const e = A.decidiAttesa(chiamata(tool_name, { command, description: 'Wait for finish:check', ...extra }));
    return e ? e.hookSpecificOutput.permissionDecision : null;
  };
  for (const c of [
    `${ASP} 2>&1 | tail -5 || ${ASP} 2>&1 | tail -5 || ${ASP} 2>&1 | tail -5 || ${ASP} 2>&1 | tail -5`,
    `${ASP} >/dev/null; ${ASP} >/dev/null; ${ASP}`,
    `cd /tmp/filo-lavori/1 && ${ASP}\n${ASP}`,
    `until ${ASP}; do :; done`,
    `while ! ${ASP} >/dev/null; do echo ancora; done`,
    `for i in 1 2 3; do ${ASP} || true; done`,
  ]) assert.equal(nega(c), 'deny', c);
  assert.equal(nega(`${ASP}; if ($LASTEXITCODE -eq 5) { ${ASP} }`, 'PowerShell'), 'deny');
  // Un timeout entro il tetto non la salva (#3409).
  assert.equal(nega(`${ASP} || ${ASP}`, 'Bash', { timeout: A.ATTESA_BLOCCANTE_MAX_S * 1000 }), 'deny');
  assert.equal(A.aspettaNelComando(`${ASP} || ${ASP} || ${ASP} || ${ASP}`), 4);
  const motivo = A.decidiAttesa(chiamata('Bash', { command: `${ASP} || ${ASP}` })).hookSpecificOutput.permissionDecisionReason;
  assert.match(motivo, /2 comandi aspetta/);
  assert.ok(motivo.includes(String(A.ATTESA_BLOCCANTE_MAX_S)), 'il rifiuto dice il tetto');
  assert.match(motivo, /una volta per chiamata/, 'e la strada giusta');
  assert.match(A.decidiAttesa(chiamata('Bash', { command: `until ${ASP}; do :; done` })).hookSpecificOutput.permissionDecisionReason, /in un ciclo/);

  for (const c of [
    ASP,
    `cd /tmp/filo-lavori/1 && ${ASP} 2>&1 | tail -20`,
    `${ASP}; echo "uscita $?"`,
    'grep -n "aspetta" scripts/routine-channel.mjs | head',
    'while IFS= read -r l; do echo "$l"; done < elenco',
  ]) assert.equal(nega(c), null, c);
  assert.equal(nega(`${ASP} || ${ASP}`, 'Bash', { run_in_background: true }), null, 'in sottofondo non ferma il turno');

  const vero = lanciaGancio(chiamata('Bash', { command: `${ASP} 2>&1 | tail -5 || ${ASP} 2>&1 | tail -5`, description: 'Wait for finish:check' }));
  assert.equal(vero.status, 0, vero.stderr);
  assert.equal(JSON.parse(vero.stdout).hookSpecificOutput.permissionDecision, 'deny', 'il gancio vero lo vede anche senza timeout');
  assert.equal(lanciaGancio(chiamata('Bash', { command: ASP })).stdout, '');
});

test('#3247: un aspetta da solo sta sotto il tetto, quindi il rilancio in una chiamata nuova è la strada giusta', async () => {
  const { FETTA_MS } = await import('../../scripts/lib/aspetta-cartella.mjs');
  assert.ok(FETTA_MS <= TETTO_MS, `la fetta (${FETTA_MS}) sta sotto il tetto (${TETTO_MS})`);
});

// #3262: i 400 s dei verificatori di #1857 e #1716 erano più chiamate aspetta nello stesso messaggio, ognuna da sola
// nella sua chiamata: Claude Code le esegue una dopo l'altra e il turno resta fermo per la somma.
const ASP_MSG = 'node "/tmp/filo-strumenti-1/scripts/routine-channel.mjs" aspetta abc';
// Un blocco per riga, come scrive Claude Code: le righe di un messaggio condividono message.id.
const rigaUso = (msgId, id, input, name = 'Bash') => JSON.stringify({
  type: 'assistant', timestamp: '2026-12-14T10:00:00.000Z',
  message: { id: msgId, role: 'assistant', content: [{ type: 'tool_use', id, name, input }] },
});
function transcriptFinto(righe, dir = cartellaTemporanea('attesa-msg-')) {
  const f = join(dir, 'sessione.jsonl');
  writeFileSync(f, `${righe.join('\n')}\n`);
  return f;
}
const chiamataAspetta = (transcript_path, tool_use_id, extra = {}) => ({
  ...chiamata('Bash', { command: `cd /tmp/filo-lavori/1 && ${ASP_MSG}`, description: 'Wait for finish:check' }),
  session_id: 's', transcript_path, tool_use_id, ...extra,
});

test('#3262: due aspetta nello stesso messaggio, il gancio vero rifiuta il secondo e lascia il primo', () => {
  const f = transcriptFinto([
    rigaUso('msg_prima', 'toolu_0', { command: ASP_MSG }),
    JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_0', content: 'uscita 5' }] } }),
    rigaUso('msg_due', 'toolu_1', { command: `cd /tmp/filo-lavori/1 && ${ASP_MSG}`, description: 'Wait 1' }),
    rigaUso('msg_due', 'toolu_2', { command: `cd /tmp/filo-lavori/1 && ${ASP_MSG}`, description: 'Wait 2' }),
  ]);
  const secondo = lanciaGancio(chiamataAspetta(f, 'toolu_2'));
  assert.equal(secondo.status, 0, secondo.stderr);
  const esito = JSON.parse(secondo.stdout).hookSpecificOutput;
  assert.equal(esito.permissionDecision, 'deny');
  assert.match(esito.permissionDecisionReason, /numero 2 dei 2 dello stesso messaggio/);
  assert.match(esito.permissionDecisionReason, /Un aspetta per messaggio/);
  assert.match(esito.permissionDecisionReason, /turno dopo/);
  assert.equal(lanciaGancio(chiamataAspetta(f, 'toolu_1')).stdout, '', 'il primo aspetta del messaggio passa');
  assert.equal(lanciaGancio(chiamataAspetta(f, 'toolu_0')).stdout, '', 'quello del messaggio prima è da solo');
});

test('#3262: un aspetta solo nel suo messaggio passa, anche accanto ad altre chiamate o a un aspetta in sottofondo', () => {
  const f = transcriptFinto([
    rigaUso('msg_a', 'toolu_r', { file_path: '/x' }, 'Read'),
    rigaUso('msg_a', 'toolu_b', { command: `${ASP_MSG} || true`, run_in_background: true }),
    rigaUso('msg_a', 'toolu_g', { command: 'grep -n aspetta scripts/routine-channel.mjs' }),
    rigaUso('msg_a', 'toolu_a', { command: `cd /tmp/filo-lavori/1 && ${ASP_MSG}` }),
  ]);
  assert.equal(lanciaGancio(chiamataAspetta(f, 'toolu_a')).stdout, '');
  assert.equal(A.decidiAttesa(chiamataAspetta(f, 'toolu_a')), null);
  // Senza transcript, o senza la chiamata dentro, il gancio non indovina: decide la regola della chiamata sola.
  assert.equal(A.decidiAttesa(chiamataAspetta('/non/esiste.jsonl', 'toolu_a')), null);
  assert.equal(A.decidiAttesa(chiamataAspetta(f, 'toolu_altro')), null);
  assert.equal(A.decidiAttesa(chiamataAspetta(f, '')), null);
});

test('#3262: in un sotto-agente cerca la chiamata nel suo transcript, sotto quello della sessione', () => {
  const dir = cartellaTemporanea('attesa-sub-');
  const sessione = transcriptFinto([rigaUso('msg_s', 'toolu_s', { command: 'ls' })], dir);
  mkdirSync(join(dir, 'sessione', 'subagents'), { recursive: true });
  writeFileSync(join(dir, 'sessione', 'subagents', 'agent-a05bb7e6.jsonl'), `${[
    rigaUso('msg_sub', 'toolu_x', { command: ASP_MSG }),
    rigaUso('msg_sub', 'toolu_y', { command: ASP_MSG }),
    rigaUso('msg_sub', 'toolu_z', { command: ASP_MSG }),
  ].join('\n')}\n`);
  const terzo = lanciaGancio(chiamataAspetta(sessione, 'toolu_z', { agent_id: 'a05bb7e6' }));
  assert.match(JSON.parse(terzo.stdout).hookSpecificOutput.permissionDecisionReason, /numero 3 dei 3/);
  assert.equal(lanciaGancio(chiamataAspetta(sessione, 'toolu_x', { agent_id: 'a05bb7e6' })).stdout, '');
  const senzaId = lanciaGancio(chiamataAspetta(sessione, 'toolu_y'));
  assert.match(JSON.parse(senzaId.stdout).hookSpecificOutput.permissionDecisionReason, /numero 2 dei 3/, 'senza agent_id lo trova fra i transcript recenti');
  assert.deepEqual(A.transcriptDaLeggere({ transcript_path: '/p/s.jsonl', agent_id: '../x' }), ['/p/s.jsonl'], 'un id storto non apre percorsi');
});

test('#3262: legge solo la coda del transcript, dall\'inizio di una riga', () => {
  const f = transcriptFinto(['x'.repeat(5000), rigaUso('msg_c', 'toolu_c', { command: ASP_MSG })]);
  const coda = A.codaDelFile(f, 1000);
  assert.ok(coda.startsWith('{"type":"assistant"'), coda.slice(0, 40));
  assert.deepEqual(A.aspettaDelMessaggio(coda, 'toolu_c'), ['toolu_c']);
  assert.equal(A.codaDelFile(join(dirname(f), 'manca.jsonl')), '');
});

test('cablaggio: il gancio parte prima di Bash e PowerShell, anche nelle routine che riportano i ganci nelle impostazioni utente', () => {
  const combacia = (matcher, nome) => matcher.split('|').includes(nome);
  const gruppi = JSON.parse(readFileSync(join(ROOT, '.claude', 'settings.local.json'), 'utf8')).hooks.PreToolUse || [];
  for (const nome of [...A.STRUMENTI_SHELL, ...A.STRUMENTI_AGENTE]) {
    const g = gruppi.filter((x) => combacia(x.matcher, nome) && x.hooks.some((h) => h.command.includes('.claude/hooks/attesa-in-primo-piano.sh')));
    assert.equal(g.length, 1, nome);
  }
  const { hooks } = ganciDelProgetto(ROOT);
  assert.ok((hooks.PreToolUse || []).some((x) => combacia(x.matcher, 'Bash') && x.hooks.some((h) => h.command.includes('attesa-in-primo-piano.sh'))));
});

test('il tetto del gancio è quello con cui il rapporto di fine sessione misura le attese', async () => {
  const R = await import('../../scripts/session-report.mjs');
  assert.equal(R.ATTESA_BLOCCANTE_MAX_S, A.ATTESA_BLOCCANTE_MAX_S);
  assert.ok(R.SCADENZA_CACHE_S > A.ATTESA_BLOCCANTE_MAX_S, 'sotto la vita della cache');
});
