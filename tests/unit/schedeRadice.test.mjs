// Le schede lanciate dalla copia fissata degli strumenti lavorano nel clone del lavoro, non nella copia (#2841, #2917.1):
// lì parte l'agente, quella è la radice che legge nel testo, e lì sta il repo pubblico in cui le schede non si scrivono.
import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';
import { TETTO_ATTESA_MS } from '../helpers/attese.mjs';
import { pinTools } from '../../scripts/lib/tools-pin.mjs';

const REPO = resolve(fileURLToPath(new URL('.', import.meta.url)), '..', '..');

function giroFinto() {
  const clone = cartellaTemporanea('filo-clone-del-lavoro-');
  const copia = join(cartellaTemporanea('filo-strumenti-'), 'copia');
  const p = pinTools(clone, { dest: copia, da: REPO });
  assert.ok(p.ok, p.why);
  return { clone: resolve(clone), copia };
}

// Senza le variabili che sceglierebbero il repo al posto della copia: qui la decide solo il marcatore.
function ambiente(extra = {}) {
  const env = { ...process.env, ...extra };
  for (const k of ['FILO_REPO_ROOT', 'FILO_TOOLS_ROOT', 'FILO_ROUTINE', 'FILO_ROUTINE_TICKET', 'FILO_CLAUDE_BIN']) delete env[k];
  return env;
}

const LANCIO = `
const schede = await import(process.env.PROVA_SCHEDE);
const vero = await import(process.env.PROVA_ORCHESTRATORE);
const visti = [];
const lancio = { ...vero, trovaClaude: () => 'claude-finto', esegui: async (bin, args, o = {}) => {
  if (args[0] === 'auth') return { code: 0, stdout: '{"loggedIn":true}', stderr: '' };
  // Il materiale della scheda (feedback e fusioni) lo raccoglie lo script prima dell'agente: conta solo l'agente.
  if (bin !== 'claude-finto') return { code: 0, stdout: '', stderr: '' };
  visti.push({ cwd: o.cwd, input: o.input });
  return { code: 0, stdout: '{"type":"result","is_error":false,"result":"#812: fatta","total_cost_usd":0}', stderr: '' };
} };
await schede.lanciaAgenti([{ num: '812', id: 'f812' }], { cartella: process.env.PROVA_CARTELLA, modello: 'haiku', paralleli: 1, rilettura: false, dryRun: false }, lancio);
console.log('VISTI ' + JSON.stringify(visti));
`;

test('dalla copia fissata l\'agente delle schede parte nel clone, e il clone è la radice del suo testo', () => {
  const { clone, copia } = giroFinto();
  const cartella = cartellaTemporanea('filo-schede-');
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', LANCIO], {
    cwd: cartella,
    encoding: 'utf8',
    timeout: TETTO_ATTESA_MS,
    env: ambiente({
      PROVA_SCHEDE: pathToFileURL(join(copia, 'scripts', 'schede.mjs')).href,
      PROVA_ORCHESTRATORE: pathToFileURL(join(copia, 'scripts', 'orchestratore-locale.mjs')).href,
      PROVA_CARTELLA: cartella,
    }),
  });
  const riga = String(r.stdout || '').split('\n').find((l) => l.startsWith('VISTI '));
  assert.ok(riga, `l'agente non è partito:\n${r.stdout}\n${r.stderr}`);
  const visti = JSON.parse(riga.slice('VISTI '.length));
  // La risposta finta non è una scheda: torna una volta all'agente per la correzione (#3169), dalla stessa radice.
  assert.equal(visti.length, 2);
  for (const v of visti) {
    assert.equal(resolve(v.cwd), clone, 'l\'agente parte nel clone del lavoro');
    assert.notEqual(resolve(v.cwd), resolve(copia));
    assert.ok(v.input.includes(`Radice del repo: ${clone}`), 'il testo dell\'agente nomina il clone come radice del repo');
  }
});

test('dalla copia fissata il no alle schede dentro il repo pubblico guarda il clone', () => {
  const { clone, copia } = giroFinto();
  const lancia = (cartella) => spawnSync(process.execPath, [join(copia, 'scripts', 'schede.mjs'), 'stato', '--cartella', cartella], {
    cwd: clone, encoding: 'utf8', timeout: TETTO_ATTESA_MS, env: ambiente(),
  });
  const dentro = lancia(join(clone, 'schede'));
  assert.equal(dentro.status, 1);
  assert.match(dentro.stderr, /dentro il repo pubblico non le scrivo/);
  // Fuori dal clone il no non scatta: si ferma più avanti, sull'indice che manca.
  const fuori = lancia(cartellaTemporanea('filo-schede-fuori-'));
  assert.doesNotMatch(fuori.stderr, /dentro il repo pubblico/);
  assert.match(fuori.stderr, /Manca l'indice/);
});
