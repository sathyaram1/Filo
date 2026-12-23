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

module.exports = {
  spawn: nascosto('spawn'),
  spawnSync: nascosto('spawnSync'),
  exec: nascosto('exec'),
  execSync: nascosto('execSync'),
  execFile: nascosto('execFile'),
  execFileSync: nascosto('execFileSync'),
};
