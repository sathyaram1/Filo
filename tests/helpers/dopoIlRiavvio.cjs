// Caricato con `-r` prima di Filo: per questo avvio il computer è un Windows appena riacceso (#4308). Il modulo del riavvio
// si registra su globalThis da solo, prima che il main gli chieda com'era la finestra: lì riceve il computer finto.
// Filo apre i file che trova fra i suoi argomenti: questo si toglie.
const i = process.argv.indexOf(__filename);
if (i > 0) process.argv.splice(i - 1, 2);
let modulo;
Object.defineProperty(globalThis, 'SN_RIAVVIO_PC_MAIN', {
  configurable: true,
  get: () => modulo,
  set: (m) => { modulo = m; m.imposta({ adatto: () => true, avviato: () => Date.now() }); },
});
