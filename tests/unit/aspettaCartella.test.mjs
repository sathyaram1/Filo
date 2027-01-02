// Il worker con solo da aspettare un suo comando in sottofondo ha un'attesa in primo piano che non chiede permessi
// (#2185): `aspetta <biglietto>` esce 0 quando nessun suo processo lavora più nella cartella, 5 a fetta finita.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { figlioDiProva } from '../helpers/figliDiProva.mjs';
import { sorgenteCanale } from '../helpers/sorgenteCanale.mjs';
import { aspettaCartella, testoAttesa, USCITA_LIBERA } from '../../scripts/lib/aspetta-cartella.mjs';
import { fettaAttesa } from '../../scripts/lib/attesa-in-primo-piano.mjs';
import { AMBIENTE } from '../../scripts/lib/orchestratore-cieco.mjs';
import { USCITA_LAVORO_VIVO } from '../../scripts/lib/branch-integrity.mjs';
import { ambientePerITest } from '../../scripts/run-unit-tests.mjs';
import { cartellaCloneServer } from '../../scripts/lib/git-server.mjs';

const RADICE = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CANALE = join(RADICE, 'scripts', 'routine-channel.mjs');
const T = 'C'.repeat(43);
const LINUX = process.platform === 'linux';
const vivo = (pid = 7) => ({ vivo: true, processiVisti: true, segni: [{ tipo: 'processo', pid, cmd: 'npm run finish:check', cwd: '/w' }], commit: null });
const libero = { vivo: false, processiVisti: true, segni: [], commit: null };

function orologio() {
  let t = 0;
  return { adesso: () => t, sleep: async (ms) => { t += ms; } };
}

// #4474: una fetta più lunga del timeout che la chiamata ha davvero finisce in sottofondo, e l'attesa non aspetta più.
// Il ruolo non scrive la durata a mano, così cambiarla non lascia indietro il testo che il worker legge.
test('la fetta dura quattro minuti col timeout delle routine e sta sotto i due dove non è arrivato; il ruolo non la ricopia', () => {
  const MARGINE_MS = 30 * 1000;
  assert.equal(fettaAttesa(AMBIENTE), 240 * 1000);
  assert.ok(fettaAttesa(AMBIENTE) + MARGINE_MS <= Number(AMBIENTE.BASH_DEFAULT_TIMEOUT_MS));
  for (const v of [undefined, '', '120000', 'boh']) assert.ok(fettaAttesa({ BASH_DEFAULT_TIMEOUT_MS: v }) + MARGINE_MS <= 120 * 1000, String(v));
  const contratto = readFileSync(join(RADICE, 'routines', 'roles', '_contratto-worker.md'), 'utf8').replace(/\s+/g, ' ');
  const da = contratto.indexOf('aspetta <biglietto>');
  assert.ok(da >= 0);
  assert.doesNotMatch(contratto.slice(da, da + 200), /\bsecondi\b|\d+\s*s\b/);
});

test('l’attesa e il rilascio del worker leggono lo stesso criterio di lavoro vivo', () => {
  const sorgente = sorgenteCanale(RADICE);
  assert.doesNotMatch(sorgente, /cosa:\s*\[\s*'processi'\s*\]/, 'un criterio scritto a mano');
  assert.equal(sorgente.match(/cosa: SEGNI_RILASCIO_WORKER\b/g)?.length, 1, 'una lettura sola, in lavoroVivoDelWorker');
  assert.equal(sorgente.match(/await lavoroVivoDelWorker\(\)/g)?.length, 2, 'la chiamano l\'attesa e il rilascio');
});

test('l’elenco d’uso del canale nomina ogni suo comando', () => {
  const sorgente = readFileSync(CANALE, 'utf8');
  const elenco = (sorgente.match(/Uso: node "\$\{io\}" <([a-z|-]+)>/) || [])[1];
  assert.ok(elenco, 'la riga d’uso c’è');
  const tabella = (sorgente.match(/^const COMANDI = \{\n([\s\S]*?)^\};$/m) || [])[1] || '';
  const comandi = [...tabella.matchAll(/^ {2}'?([a-z-]+)'?:/gm)].map((m) => m[1]);
  assert.deepEqual(comandi.sort(), elenco.split('|').sort());
});

test('esce 0 appena il processo finisce, senza aspettare il resto della fetta', async () => {
  const o = orologio();
  const letture = [vivo(), vivo(), libero];
  const r = await aspettaCartella({ controlla: () => letture.shift(), ...o, fetta: 60000, passo: 5000 });
  assert.equal(r.uscita, USCITA_LIBERA);
  assert.equal(o.adesso(), 10000);
  assert.match(r.testo, /Finito: nessun tuo processo lavora più nella cartella e nessun tuo sotto-agente è al lavoro/);
});

test('a fetta finita esce 5 con una riga corta: chi lavora e di rilanciare', async () => {
  const o = orologio();
  const suite = { ...vivo(42), commit: { ramo: 'worker/x', sha: 'abc1234', quando: '2 minutes ago', titolo: 'auto' } };
  for (let i = 0; i < 9; i += 1) suite.segni.push({ tipo: 'processo', pid: 50 + i, ppid: 42, cmd: `node --test f${i}.mjs`, cwd: '/w' });
  const r = await aspettaCartella({ controlla: () => suite, ...o, fetta: 12000, passo: 5000 });
  assert.equal(r.uscita, USCITA_LAVORO_VIVO);
  assert.equal(o.adesso(), 12000, 'l’ultimo passo si accorcia sulla fetta');
  // #3262: due aspetta nello stesso messaggio girano in fila. #4474: ogni riga in più si rilegge a ogni turno.
  assert.equal(r.testo, 'Lavora ancora: processo 42 «npm run finish:check» in /w; e altri 9 processi. Rilancia lo stesso comando, da solo nel messaggio.');
});

test('dove i processi non si leggono non finge di aver visto la fine', () => {
  assert.match(testoAttesa({ vivo: false, processiVisti: false, segni: [] }, USCITA_LIBERA), /i processi non si leggono/);
});

const canale = (cwd, env, ...args) => new Promise((ok) => {
  const p = spawn(process.execPath, [CANALE, ...args], { cwd, env: { ...process.env, FILO_REPO_ROOT: cwd, FILO_NO_BEAT: '1', ...env } });
  let so = ''; let se = '';
  p.stdout.on('data', (c) => { so += c; });
  p.stderr.on('data', (c) => { se += c; });
  p.on('close', (code) => ok({ code, so, se }));
});

test('aspetta <biglietto> sul processo vero: 5 mentre lavora, 0 quando ha finito', { skip: !LINUX && 'i processi si leggono da /proc' }, async () => {
  const dir = cartellaTemporanea('aspetta-');
  // Un comando in sottofondo del worker: un'altra sessione, la cartella di lavoro è la sua.
  const lungo = figlioDiProva(['-e', 'setInterval(() => {}, 1000)'], { cwd: dir, detached: true, stdio: 'ignore' });
  lungo.unref();
  try {
    const presto = await canale(dir, { FILO_ASPETTA_FETTA_MS: '1500' }, 'aspetta', T);
    assert.equal(presto.code, USCITA_LAVORO_VIVO, presto.se);
    assert.match(presto.so, new RegExp(`processo ${lungo.pid}`));

    // Finisce durante l'attesa: la prima lettura lo vede ancora, una delle successive no.
    const breve = figlioDiProva(['-e', 'setTimeout(() => {}, 900)'], { cwd: dir, detached: true, stdio: 'ignore' });
    breve.unref();
    process.kill(lungo.pid);
    const fine = await canale(dir, { FILO_ASPETTA_FETTA_MS: '30000' }, 'aspetta', T);
    assert.equal(fine.code, USCITA_LIBERA, fine.so + fine.se);
    assert.match(fine.so, /Finito: nessun tuo processo/);
  } finally {
    try { process.kill(lungo.pid); } catch (_) { /* già uscito */ }
    togliCartella(dir);
  }
});

// #2498: con la suite del server che girava nel clone della macchina, il test sopra aspettava quei processi e usciva 5.
test('il clone del server della macchina non è lavoro dei test: chi lo usa nel lanciatore non fa aspettare', { skip: !LINUX && 'i processi si leggono da /proc' }, async () => {
  const dir = cartellaTemporanea('aspetta-clone-');
  const temp = cartellaTemporanea('aspetta-temp-');
  const clone = cartellaTemporanea('filo-security-');
  const suite = figlioDiProva(['-e', 'setInterval(() => {}, 1000)'], { cwd: clone, detached: true, stdio: 'ignore' });
  suite.unref();
  try {
    const env = ambientePerITest({ ...process.env, FILO_SERVER_CLONE: clone }, temp);
    assert.ok(!existsSync(env.FILO_SERVER_CLONE) && env.FILO_SERVER_CLONE.startsWith(temp), env.FILO_SERVER_CLONE);
    const r = await canale(dir, { ...env, FILO_ASPETTA_FETTA_MS: '3000' }, 'aspetta', T);
    assert.equal(r.code, USCITA_LIBERA, r.so + r.se);
    assert.ok(!existsSync(cartellaCloneServer()), 'senzaSessione: neanche un node --test diretto vede il clone della macchina');
  } finally {
    try { process.kill(suite.pid); } catch (_) { /* già uscito */ }
    for (const d of [dir, temp, clone]) togliCartella(d);
  }
});

test('aspetta senza il biglietto, o con altro, non aspetta niente', async () => {
  const dir = cartellaTemporanea('aspetta-uso-');
  try {
    for (const args of [['aspetta'], ['aspetta', 'corto'], ['aspetta', T, 'altro']]) {
      const r = await canale(dir, {}, ...args);
      assert.equal(r.code, 1, args.join(' '));
      assert.match(r.se, /aspetta/, `${args.join(' ')}: l’uso nomina il comando`);
    }
  } finally {
    togliCartella(dir);
  }
});
