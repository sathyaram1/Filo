// child_process per gli strumenti del repo, con `windowsHide: true` già messo: su Windows un programma lanciato da un
// processo senza console apre altrimenti una finestra di terminale (#3455). Chi la finestra la vuole passa `false`.
// .cjs perché lo usano anche i require. Chi va copiato da solo altrove scrive l'opzione a mano. Prove: finestreNascoste.

'use strict';

const cp = require('node:child_process');

const nascosto = (nome) => (...argomenti) => {
  const richiamo = typeof argomenti[argomenti.length - 1] === 'function' ? [argomenti.pop()] : [];
  while (argomenti.length > 1 && argomenti[argomenti.length - 1] == null) argomenti.pop();
  const conOpzioni = argomenti.length > 1 && !Array.isArray(argomenti[argomenti.length - 1]);
  const opzioni = { windowsHide: true, ...(conOpzioni ? argomenti.pop() : {}) };
  // Letto a ogni chiamata: motore-nelle-prove sostituisce i lanci di child_process anche dopo che questo è caricato.
  return cp[nome](...argomenti, opzioni, ...richiamo);
};

const spawn = nascosto('spawn');
const spawnSync = nascosto('spawnSync');
const exec = nascosto('exec');
const execSync = nascosto('execSync');
const execFile = nascosto('execFile');
const execFileSync = nascosto('execFileSync');

// Solo nomi: con un valore scritto qui dentro Node non riconosce più gli export, e gli `import { … }` non partono.
module.exports = { spawn, spawnSync, exec, execSync, execFile, execFileSync };
