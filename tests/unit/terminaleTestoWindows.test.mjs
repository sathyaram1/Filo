// #892.3 — con PowerShell e cmd il testo della casella che il comando non legge lo eseguirebbe la shell: lì la casella
// non c'è e il testo non parte. Si finge Windows con una shell finta che, come quelle vere lette da stdin, esegue ogni
// riga che legge e ne tiene il registro. Il caso POSIX sta in terminaleTestoNonLetto.test.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { chmodSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { TETTO_ATTESA_MS } from '../helpers/attese.mjs';

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const S = require(path.join(ROOT, 'src', 'main', 'services', 'shell.js'));
const TMP = cartellaTemporanea('filo-892-3-win-');
process.on('exit', () => { try { togliCartella(TMP); } catch (_) {} });

const FINTA = `#!/usr/bin/env node
const fs = require('fs');
const reg = process.env.FILO_FINTA_REGISTRO;
let buf = '';
const righe = [];
let occupata = false;
function avanti() {
  if (occupata) return;
  const r = righe.shift();
  if (r === undefined) return;
  const riga = r.replace(/\\r$/, '');
  let m;
  if ((m = /^"(FILO_RDY_[A-Za-z0-9]+)"$/.exec(riga)) || (m = /^echo (FILO_RDY_[A-Za-z0-9]+)$/.exec(riga))) {
    process.stdout.write(m[1] + '\\n');
  } else if ((m = /^"(FILO_META_[A-Za-z0-9]+):/.exec(riga)) || (m = /^echo (FILO_META_[A-Za-z0-9]+):/.exec(riga))) {
    process.stdout.write(m[1] + ':0:C:\\\\\\n');
  } else {
    fs.appendFileSync(reg, riga + '\\n');
    if (/Start-Sleep|timeout \\/t/.test(riga)) { occupata = true; setTimeout(() => { occupata = false; avanti(); }, 800); return; }
  }
  avanti();
}
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => {
  buf += c;
  let i;
  while ((i = buf.indexOf('\\n')) !== -1) { righe.push(buf.slice(0, i)); buf = buf.slice(i + 1); }
  avanti();
});
`;

async function suWindows(shell, attesa, nome) {
  const dir = path.join(TMP, nome);
  require('node:fs').mkdirSync(dir, { recursive: true });
  const registro = path.join(dir, 'eseguite.txt');
  writeFileSync(registro, '');
  for (const f of ['powershell.exe', 'cmd.exe']) {
    writeFileSync(path.join(dir, f), FINTA);
    chmodSync(path.join(dir, f), 0o755);
  }
  const piattaforma = Object.getOwnPropertyDescriptor(process, 'platform');
  const prima = { PATH: process.env.PATH, ComSpec: process.env.ComSpec, reg: process.env.FILO_FINTA_REGISTRO };
  process.env.PATH = `${dir}${path.delimiter}${process.env.PATH}`;
  process.env.ComSpec = path.join(dir, 'cmd.exe');
  process.env.FILO_FINTA_REGISTRO = registro;
  let sessione;
  Object.defineProperty(process, 'platform', { ...piattaforma, value: 'win32' });
  try { sessione = S.createSession({ shell, cwd: dir }); } finally { Object.defineProperty(process, 'platform', piattaforma); }
  // Rosso due volte nelle corse intere di un contenitore, mai da solo né qui sotto carico (#2947): se la shell finta
  // muore prima del pronto, il rosso dice come e cosa ha scritto, invece del solo «shell terminata».
  const morte = { stderr: '', uscita: null };
  // Una shell che non risponde, o che sopravvive alla chiusura, si dice qui con cosa aveva letto (#2992): prima teneva
  // acceso il file fino alla guardia del lanciatore, che sa dire solo il suo nome.
  const stato = () => ({ morte, pronta: sessione.ready, letto: readFileSync(registro, 'utf8') });
  let tetto = null;
  try {
    assert.equal(sessione.dead, false, sessione._spawnError);
    sessione.proc.stderr.on('data', (d) => { morte.stderr += d; });
    sessione.proc.once('exit', (codice, segnale) => { morte.uscita = segnale || codice; });
    let voce = null;
    const uscita = new Promise((ok) => { voce = sessione.exec(attesa, { onExit: ok, onError: (e) => ok({ errore: e, ...stato() }) }); });
    await new Promise((r) => setTimeout(r, 300));
    const bersaglio = path.join(dir, 'da-non-cancellare');
    const partito = sessione.write(`Remove-Item -Recurse -Force "${bersaglio}"\r\n`, voce);
    const esito = await Promise.race([uscita, new Promise((ok) => {
      tetto = setTimeout(() => ok({ errore: { message: 'la shell finta non ha risposto entro il tetto di attesa' }, ...stato() }), TETTO_ATTESA_MS);
    })]);
    await new Promise((r) => setTimeout(r, 500));
    const eseguita = readFileSync(registro, 'utf8').split('\n').some((r) => r.includes(bersaglio));
    return { esito, partito, eseguita, testoAlComando: sessione.testoAlComando };
  } finally {
    clearTimeout(tetto);
    const proc = sessione.proc;
    try { sessione.kill(); } catch (_) {}
    process.env.PATH = prima.PATH;
    if (prima.ComSpec === undefined) delete process.env.ComSpec; else process.env.ComSpec = prima.ComSpec;
    if (prima.reg === undefined) delete process.env.FILO_FINTA_REGISTRO; else process.env.FILO_FINTA_REGISTRO = prima.reg;
    if (proc && proc.exitCode === null && proc.signalCode === null) {
      const morta = await new Promise((ok) => { proc.once('exit', () => ok(true)); setTimeout(() => ok(false), TETTO_ATTESA_MS).unref(); });
      if (!morta) {
        proc.kill('SIGKILL');
        assert.fail(`la shell finta (${shell}) è viva oltre il tetto di attesa dopo la chiusura della sessione: ${JSON.stringify(stato())}`);
      }
    }
  }
}

for (const [shell, attesa] of [['powershell', 'Start-Sleep -Seconds 1'], ['cmd', 'timeout /t 1']]) {
  test(`${shell}: la riga per un comando che non la legge non arriva alla shell, e la casella non c'è`, { skip: process.platform === 'win32' }, async () => {
    const r = await suWindows(shell, attesa, shell);
    assert.equal(r.esito.errore, undefined, JSON.stringify(r.esito));
    assert.equal(r.eseguita, false, `la cancellazione mandata al comando è arrivata a ${shell} come comando suo`);
    assert.equal(r.partito, false, 'il testo che la shell non scarterebbe non parte');
    assert.equal(r.testoAlComando, false, 'senza scarto la casella sotto il comando non compare');
  });
}

test('fuori da Windows la casella c\'è: la shell scarta il testo non letto', { skip: process.platform === 'win32' }, () => {
  const s = S.createSession({ shell: 'bash' });
  try { assert.equal(s.testoAlComando, true); } finally { s.kill(); }
});
