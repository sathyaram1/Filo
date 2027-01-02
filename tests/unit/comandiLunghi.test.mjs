// I comandi di Filo durano quanto serve, si fermano davvero e non perdono l'errore in fondo (#4313.1, #4313.2).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TETTO_ATTESA_MS } from '../helpers/attese.mjs';
import { vivo } from '../helpers/processi.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);
require(join(ROOT, 'src', 'main', 'services', 'loader.js'));
const T= require(join(ROOT, 'src', 'main', 'services', 'terminal.js'));
const S = require(join(ROOT, 'src', 'main', 'services', 'shell.js'));
const { observationsForPrompt }= require(join(ROOT, 'src', 'main', 'services', 'osservazioniPerModello.js'));
const WIN = process.platform === 'win32';
const mortoEntro = async (pid, ms) => {
  for (const fine = Date.now() + ms; Date.now() < fine;) {
    if (!vivo(pid)) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return !vivo(pid);
};

test('«Ferma» uccide il comando e i programmi che ha avviato', { skip: WIN && 'su Windows lo fa taskkill /T (alberoProcessi.test.mjs)' }, async () => {
  const stop = new AbortController();
  const figli = [];
  const out = await T.runCommand('echo primo; sh -c "echo figlio:\\$\\$; sleep 300; echo mai"', {
    cwd: tmpdir(), trackCwd: true, timeoutMs: 0, segnale: stop.signal,
    suUscita: (pezzo) => {
      const m = /figlio:(\d+)/.exec(pezzo);
      if (m) { figli.push(Number(m[1])); stop.abort(); }
    },
  });
  assert.equal(out.fermato, true);
  assert.equal(out.timedOut, false);
  assert.notEqual(out.code, 0, 'un comando fermato non risulta riuscito');
  assert.match(out.stdout, /primo/, 'le righe già scritte restano');
  assert.ok(await mortoEntro(figli[0], 3000), 'il programma avviato dal comando gira ancora');
});

test('anche lo stop del terminale della home ferma il programma in corso', { skip: WIN && 'su Windows lo fa taskkill /T' }, async () => {
  const s = S.createSession({ shell: 'sh', cwd: tmpdir() });
  const pid = await new Promise((ok) => s.exec('sh -c "echo figlio:\\$\\$; sleep 300"', {
    onData: ({ chunk }) => { const m = /figlio:(\d+)/.exec(chunk); if (m) ok(Number(m[1])); },
  }));
  s.kill();
  assert.ok(await mortoEntro(pid, 3000), 'il programma gira ancora dopo lo stop');
});

test('il comando chiesto in chat parte senza scadenza e con lo stop', async () => {
  const { ESEGUI_COMANDO } = require(join(ROOT, 'src', 'main', 'services', 'azioni', 'sistema.js'));
  const vero = T.runCommand;
  let opzioni = null;
  T.runCommand = async (_cmd, o) => { opzioni = o; return { code: 0, stdout: '', stderr: '' }; };
  try { await ESEGUI_COMANDO({ type: 'ESEGUI_COMANDO', comando: 'echo ciao' }, { sender: null, segnale: new AbortController().signal }); } finally { T.runCommand = vero; }
  assert.equal(opzioni.timeoutMs, 0, 'un\'installazione lunga verrebbe uccisa a metà');
  assert.ok(opzioni.segnale, '«Ferma» non arriverebbe al comando');
});

test('un comando che chiede qualcosa finisce invece di restare appeso', async () => {
  const out = await T.runCommand(WIN ? '$r = Read-Host; "risposta:[$r]"' : 'read risposta; echo "esito:$?"', { cwd: tmpdir(), trackCwd: true, timeoutMs: TETTO_ATTESA_MS });
  assert.equal(out.timedOut, false, 'il comando è rimasto ad aspettare una risposta che non può arrivare');
});

test('un programma lasciato in sottofondo non tiene fermo l\'esito', { skip: WIN && 'sintassi POSIX' }, async () => {
  const prima = Date.now();
  const out = await T.runCommand('sleep 8 & echo avviato', { cwd: tmpdir(), trackCwd: true, timeoutMs: 0 });
  assert.equal(out.code, 0);
  assert.match(out.stdout, /avviato/);
  assert.ok(Date.now() - prima < 7000);
});

test('l\'errore in fondo a un\'uscita lunga arriva al modello, e si vede quanto manca', async () => {
  const errore = 'ERRORE FINALE: manca la libreria zeta';
  const riga = 'riga di compilazione '.repeat(50);
  // Testi fra accenti gravi: PowerShell 5.1 toglie le virgolette doppie dagli argomenti di un programma.
  const stampa = `for (let i = 0; i < ${Math.ceil((T.MAX_OUTPUT_CHARS * 1.5) / riga.length)}; i++) console.log(\`${riga}\`); console.log(\`${errore}\`); process.exitCode = 3`;
  const comando = `"${process.execPath}" -e '${stampa}'`;
  const out = await T.runCommand(WIN ? `& ${comando}` : comando, { cwd: tmpdir(), trackCwd: true, timeoutMs: TETTO_ATTESA_MS });
  assert.equal(out.code, 3, out.stderr.slice(0, 300));
  assert.equal(out.truncated, true);
  assert.ok(out.stdout.length < T.MAX_OUTPUT_CHARS + 200);
  assert.match(out.stdout, /qui mancano [\d.\s]+ caratteri/);
  const detto = observationsForPrompt([{ type: 'ESEGUI_COMANDO', comando: 'compila', _output: out }]);
  const dove = detto.indexOf(errore);
  assert.ok(dove >= 0 && dove < 10_000, 'l\'errore non sta nella prima parte di ciò che legge il modello');
  assert.ok(detto.indexOf('uscita 3') >= 0 && detto.indexOf('uscita 3') < 10_000);
});
