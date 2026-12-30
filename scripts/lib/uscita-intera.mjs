// Importarlo rende bloccante la scrittura su stdout e stderr quando sono una pipe: fuori da Windows un process.exit
// subito dopo la stampa perdeva, senza errore, tutto ciò che passava i primi 64 KB (#2234).
// Lo carica tools-pin.mjs, quindi quasi ogni strumento; chi non passa di lì lo importa da sé.

for (const s of [process.stdout, process.stderr]) {
  if (s._handle && typeof s._handle.setBlocking === 'function') s._handle.setBlocking(true);
}
