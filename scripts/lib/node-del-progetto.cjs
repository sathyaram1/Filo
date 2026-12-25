// Le prove girano col Node di `.node-version`, quello di GitHub e di Electron, anche dove `node` è un altro (#2601): nel
// contenitore delle routine è il 22, che è il Node giusto per il server, e il PATH resta com'è. Prove: nodeDelProgetto.
// .cjs come git-senza-firma: Playwright traduce i .mjs della sua config, e chi li importa dopo li trova senza esportazioni.

'use strict';

const { spawnSync } = require('node:child_process');
const { existsSync, readFileSync } = require('node:fs');
const { delimiter, dirname, join } = require('node:path');

/** Dove cercare le cartelle `node<maggiore>`; `FILO_NODE_CARTELLE` le sostituisce. PURA. */
const cartelleDiNode = (env) => String(env.FILO_NODE_CARTELLE || '/opt').split(delimiter).filter(Boolean);

const versioneDi = (bin) => {
  const r = spawnSync(bin, ['-p', 'process.versions.node'], { encoding: 'utf8', timeout: 20_000, windowsHide: true, env: { ...process.env, NODE_OPTIONS: '' } });
  return r.status === 0 ? String(r.stdout).trim() : '';
};

/**
 * Il Node con cui provare l'albero `root`: `{ bin, cambia, nota }`. `cambia` vero = un altro eseguibile. Un albero senza
 * `.node-version` (il server, un main vecchio) tiene quello di chi chiama, o prende `chiesto`; se quello giusto manca,
 * `nota` lo dice.
 */
function nodeDelProgetto(root, { env = process.env, attuale = process.versions.node, chiesto = '' } = {}) {
  const resta = { bin: process.execPath, cambia: false, nota: '' };
  let voluto = chiesto;
  if (!voluto) try { voluto = readFileSync(join(root, '.node-version'), 'utf8').trim(); } catch (_) { return resta; }
  if (!/^\d+$/.test(voluto) || attuale.split('.')[0] === voluto) return resta;
  for (const c of cartelleDiNode(env)) {
    const bin = join(c, `node${voluto}`, 'bin', 'node');
    // La versione si chiede al binario: una cartella col nome sbagliato farebbe rilanciare all'infinito.
    if (existsSync(bin) && versioneDi(bin).split('.')[0] === voluto) return { bin, cambia: true, nota: '' };
  }
  return { ...resta, nota: `[node] queste prove girano col Node ${attuale}, GitHub usa il ${voluto}${chiesto ? '' : ' (.node-version)'}: un esito può essere diverso là.` };
}

/** `env` con la cartella di `bin` davanti nel PATH: anche `node`, `npm` e `npx` dei figli sono quelli. PURA. */
const ambienteColNode = (bin, env = process.env) => ({ ...env, PATH: [dirname(bin), env.PATH].filter(Boolean).join(delimiter) });

/**
 * All'avvio di uno strumento di prova: se `root` vuole un altro Node il processo diventa quello, con lo stesso pid e gli
 * stessi argomenti, e da qui non si torna. Altrimenti prosegue, con la nota su stderr se il Node giusto non c'è.
 */
function passaAlNodeDelProgetto(root) {
  const n = nodeDelProgetto(root);
  if (n.nota) console.error(n.nota);
  if (!n.cambia) return;
  if (typeof process.execve !== 'function') {
    console.error(`[node] il Node ${process.versions.node} non sa passare a ${n.bin}: le prove restano su questo.`);
    return;
  }
  process.execve(n.bin, [n.bin, ...process.execArgv, ...process.argv.slice(1)], ambienteColNode(n.bin));
}

module.exports = { ambienteColNode, nodeDelProgetto, passaAlNodeDelProgetto };
