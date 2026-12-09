// Verifica #3055 giro 1: il gancio delle attese legge come comando il testo di un heredoc, e come testo un'attesa
// scritta dentro `bash -c '…'`. Le due porte hanno una causa sola: come il gancio separa comando e testo.
import { test, expect } from '@playwright/test';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const MODULO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'scripts', 'lib', 'attesa-in-primo-piano.mjs');
const chiamata = (command) => ({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command } });

test('r1 una segnalazione mandata con un heredoc, che racconta un sleep a inizio riga, non viene rifiutata', async () => {
  const A = await import(pathToFileURL(MODULO).href);
  const comando = 'node routine-channel.mjs segnala <<\'FINE\'\nIl worker aspettava finish:check con\nsleep 600 in primo piano\nFINE';
  expect(A.decidiAttesa(chiamata(comando))).toBeNull();
});

test('r1 un ciclo che dorme scritto dentro bash -c in primo piano viene rifiutato come quello scritto fuori', async () => {
  const A = await import(pathToFileURL(MODULO).href);
  const esito = A.decidiAttesa(chiamata("bash -c 'until test -f fatto; do sleep 30; done'"));
  expect(esito?.hookSpecificOutput?.permissionDecision).toBe('deny');
});
