// #2922 — la chiusura di un processo con i suoi figli: una regola sola per salvataggio video, comandi e terminale, e
// su Windows un taskkill che non parte o non riesce ferma almeno il processo invece di mandare in errore Filo.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { delimiter, dirname, join, relative, sep } from 'node:path';
import { chmodSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { aspettaChe, TETTO_ATTESA_MS } from '../helpers/attese.mjs';
import { figlioDiProva } from '../helpers/figliDiProva.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { fermaAlbero } = require(join(ROOT, 'src', 'main', 'services', 'alberoProcessi.js'));
const QUI = join(ROOT, 'src', 'main', 'services', 'alberoProcessi.js');

const base = cartellaTemporanea('filo-albero-');
process.on('exit', () => { try { togliCartella(base); } catch (_) {} });

function sorgenti(dir) {
  const out = [];
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) out.push(...sorgenti(p));
    else if (n.endsWith('.js')) out.push(p);
  }
  return out;
}

test('taskkill lo lancia un posto solo: le altre chiusure passano da lì', () => {
  const fuori = sorgenti(join(ROOT, 'src', 'main'))
    .filter((f) => f !== QUI && /\b(?:spawn|spawnSync|execFile|execFileSync|exec|execSync)\(\s*['"`]taskkill/.test(readFileSync(f, 'utf8')))
    .map((f) => relative(ROOT, f).split(sep).join('/'));
  assert.deepEqual(fuori, []);
});

const TASKKILL_FINTO = { fallisce: '#!/bin/sh\necho "ERRORE: accesso negato." >&2\nexit 1\n' };
async function comeSuWindows(taskkill, fn) {
  const dir = join(base, `taskkill-${taskkill}`);
  mkdirSync(dir, { recursive: true });
  if (TASKKILL_FINTO[taskkill]) {
    writeFileSync(join(dir, 'taskkill'), TASKKILL_FINTO[taskkill]);
    chmodSync(join(dir, 'taskkill'), 0o755);
  }
  const piattaforma = Object.getOwnPropertyDescriptor(process, 'platform');
  const PATH = process.env.PATH;
  process.env.PATH = [dir, dirname(process.execPath), '/usr/bin', '/bin'].join(delimiter);
  Object.defineProperty(process, 'platform', { ...piattaforma, value: 'win32' });
  try {
    return await fn();
  } finally {
    Object.defineProperty(process, 'platform', piattaforma);
    process.env.PATH = PATH;
  }
}
const SOLO_FUORI = { skip: process.platform === 'win32' && 'il taskkill finto è uno script di sh' };

async function siFerma(taskkill, opzioni) {
  const figlio = spawn(process.execPath, ['-e', `setTimeout(() => {}, ${TETTO_ATTESA_MS})`], { stdio: 'ignore' });
  try {
    await new Promise((ok) => figlio.once('spawn', ok));
    await comeSuWindows(taskkill, () => fermaAlbero(figlio, opzioni));
    await aspettaChe(() => figlio.exitCode !== null || figlio.signalCode !== null, { cosa: 'il processo resta vivo' });
  } finally {
    try { figlio.kill('SIGKILL'); } catch (_) {}
  }
}

for (const [taskkill, come] of [['manca', 'non parte'], ['fallisce', 'non riesce']]) {
  test(`su Windows il processo si ferma anche se taskkill ${come}`, SOLO_FUORI, () => siFerma(taskkill, {}));
  test(`su Windows, all'uscita di Filo, il processo si ferma anche se taskkill ${come}`, SOLO_FUORI, () => siFerma(taskkill, { subito: true }));
}

test('un processo già finito non si tocca', () => {
  let toccato = false;
  fermaAlbero({ exitCode: 0, signalCode: null, pid: 1, kill: () => { toccato = true; } });
  assert.equal(toccato, false);
});
