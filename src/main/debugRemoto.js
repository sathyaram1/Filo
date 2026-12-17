// Il debug remoto di Chromium nel pacchetto (#1540): nessun fusibile lo spegne, e chi lo apre comanda ogni pagina
// collegata dell'utente. Nel pacchetto Filo esce; dai sorgenti resta, perché le prove lo passano. Prove: debugRemoto.test.mjs.

'use strict';

const OPZIONI = Object.freeze(['remote-debugging-port', 'remote-debugging-pipe']);

// I nomi delle opzioni come li legge Chromium: «--» o «-» davanti (anche «/» su Windows, dove il nome non ha
// maiuscole), il valore dopo «=», niente più opzioni dopo un «--» da solo.
function nomiDelleOpzioni(argv = [], piattaforma = process.platform) {
  const win = piattaforma === 'win32';
  const nomi = [];
  for (const a of argv.slice(1)) {
    const s = String(a);
    if (s === '--') break;
    const m = s.match(win ? /^(?:--|-|\/)([^=]+)/ : /^(?:--|-)([^=]+)/);
    if (m) nomi.push(win ? m[1].toLowerCase() : m[1]);
  }
  return nomi;
}

// Vero se Filo deve uscire prima di `ready`: solo nel pacchetto, con una delle due opzioni nella riga di comando o
// già fra quelle di Chromium (`haSwitch`, app.commandLine.hasSwitch).
function debugRemotoDaFermare({ argv = [], haSwitch = () => false, impacchettato = false, piattaforma = process.platform } = {}) {
  if (!impacchettato) return false;
  const nomi = nomiDelleOpzioni(argv, piattaforma);
  return OPZIONI.some((o) => nomi.includes(o) || !!haSwitch(o));
}

module.exports = { OPZIONI, nomiDelleOpzioni, debugRemotoDaFermare };
