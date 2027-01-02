// Caricato da NODE_OPTIONS prima di Filo: per questo avvio il computer è un Windows appena riacceso (#4308). Il modulo del riavvio
// si registra su globalThis da solo, prima che il main gli chieda com'era la finestra: lì riceve il computer finto.
let modulo;
Object.defineProperty(globalThis, 'SN_RIAVVIO_PC_MAIN', {
  configurable: true,
  get: () => modulo,
  set: (m) => { modulo = m; m.imposta({ adatto: () => true, avviato: () => Date.now() }); },
});
