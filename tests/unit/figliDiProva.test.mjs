// #2864: i figli che una prova tiene vivi non le sopravvivono, e non nascono nel clone dove «aspetta» e il rilascio
// contano il lavoro vivo. La regola sta in tests/helpers/figliDiProva.mjs.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync, readlinkSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { aspettaChe } from '../helpers/attese.mjs';
import { figlioDiProva } from '../helpers/figliDiProva.mjs';

const REPO = resolve(import.meta.dirname, '..', '..');
const AIUTO = pathToFileURL(join(REPO, 'tests', 'helpers', 'figliDiProva.mjs')).href;
// Uno zombie adottato da un init che non raccoglie è già morto.
const zombie = (pid) => { try { return readFileSync(`/proc/${pid}/stat`, 'utf8').replace(/^.*\) /s, '').startsWith('Z'); } catch (_) { return false; } };
const vivo = (pid) => { try { process.kill(pid, 0); } catch (e) { return e.code === 'EPERM'; } return !zombie(pid); };

/** Una prova finta che lancia un figlio eterno (con l'aiuto, o con `spawn` nudo come prima di #2864), dice il suo pid e poi fa `dopo`. */
async function provaConFiglio(dopo = 'setInterval(() => {}, 1000);', { nudo = false } = {}) {
  const lancio = nudo
    ? "const { spawn } = await import('node:child_process'); const f = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });"
    : `const { figlioDiProva } = await import(${JSON.stringify(AIUTO)}); const f = figlioDiProva(['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });`;
  const prova = figlioDiProva(['--input-type=module', '-e', `${lancio}\nconsole.log('figlio ' + f.pid); ${dopo}`], { stdio: ['ignore', 'pipe', 'inherit'] });
  const uscita = once(prova, 'exit');
  let letto = '';
  const pid = await new Promise((ok, ko) => {
    prova.stdout.on('data', (b) => { letto += b; const m = /figlio (\d+)/.exec(letto); if (m) ok(Number(m[1])); });
    prova.once('exit', () => ko(new Error(`la prova finta è uscita senza lanciare il figlio: ${letto}`)));
  });
  return { prova, pid, uscita };
}

const SENZA_PADRE = process.platform === 'win32' && 'su Windows il padre di un processo non cambia quando muore';

/** Chiude la prova finta con `segnale` e dice se il figlio è sopravvissuto `restoMs` dopo. */
async function chiudiLaProva(segnale, { nudo = false, restoMs = 2000 } = {}) {
  const { prova, pid, uscita } = await provaConFiglio(undefined, { nudo });
  try {
    assert.ok(vivo(pid), 'il figlio parte vivo');
    prova.kill(segnale);
    await uscita;
    if (!nudo) await aspettaChe(() => !vivo(pid), { cosa: `il figlio ${pid} è sopravvissuto alla prova chiusa con ${segnale}` });
    else await new Promise((ok) => setTimeout(ok, restoMs));
    return vivo(pid);
  } finally {
    try { process.kill(pid, 'SIGKILL'); } catch (_) { /* già morto */ }
  }
}

test('la prova chiusa con SIGTERM, come fanno node --test e il lanciatore: il figlio muore con lei', { skip: SENZA_PADRE }, async () => {
  assert.equal(await chiudiLaProva('SIGTERM'), false);
});

test('la prova chiusa con SIGKILL, come il tetto per file: il figlio muore con lei', { skip: SENZA_PADRE }, async () => {
  assert.equal(await chiudiLaProva('SIGKILL'), false);
});

test('il controllo: lanciato con spawn nudo, il figlio sopravvive alla prova chiusa, ed è l\'orfano di #2864', { skip: SENZA_PADRE }, async () => {
  assert.equal(await chiudiLaProva('SIGTERM', { nudo: true }), true, 'senza la guardia il figlio dovrebbe restare: la prova qui sopra non proverebbe niente');
});

test('la prova che esce da sé, anche rossa e senza chiudere i figli: il figlio esce con lei', async () => {
  const { pid, uscita } = await provaConFiglio('setTimeout(() => process.exit(1), 100);');
  try {
    const [codice] = await uscita;
    assert.equal(codice, 1);
    await aspettaChe(() => !vivo(pid), { cosa: `il figlio ${pid} è sopravvissuto alla prova rossa` });
  } finally {
    try { process.kill(pid, 'SIGKILL'); } catch (_) { /* già morto */ }
  }
});

test('senza una cartella data il figlio lavora nella temporanea, non nel clone', { skip: process.platform !== 'linux' && 'la cartella di un processo si legge da /proc' }, async () => {
  const f = figlioDiProva(['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  const uscito = once(f, 'exit');
  try {
    const partito = () => { try { return readFileSync(`/proc/${f.pid}/cmdline`, 'utf8').includes('setInterval'); } catch (_) { return false; } };
    await aspettaChe(partito, { cosa: 'il figlio non è partito' });
    const cartella = readlinkSync(`/proc/${f.pid}/cwd`);
    assert.equal(cartella, realpathSync(tmpdir()));
    assert.ok(!cartella.startsWith(realpathSync(REPO)), cartella);
  } finally {
    f.kill('SIGKILL');
    await uscito;
  }
});

test('processoUcciso lancia i suoi processi solo da qui: nessuno resta vivo nel clone dopo test:unit', () => {
  const sorgente = readFileSync(join(REPO, 'tests', 'unit', 'processoUcciso.test.mjs'), 'utf8');
  assert.doesNotMatch(sorgente, /\bspawn\(/);
  assert.match(sorgente, /figlioDiProva\(/);
});
