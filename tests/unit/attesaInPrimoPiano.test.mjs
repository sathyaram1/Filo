// Il gancio delle attese in primo piano (#3055): quali chiamate rifiuta, il gancio vero con uno stdin finto, il
// cablaggio nelle impostazioni del progetto e il tetto in un posto solo col rapporto di fine sessione.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TETTO_ATTESA_MS } from '../helpers/attese.mjs';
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
