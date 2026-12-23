// La barra delle schede, quella laterale e gli avvisi in un processo solo: stesso indirizzo (filo://shell), circa 100 MB
// contati per ognuno in meno. Chromium lo decide mentre una pagina prende il suo processo, quindi l'opzione resta accesa
// solo finché queste pagine nascono: i siti tengono ognuno il suo.
const { app } = require('electron');

const OPZIONE = 'process-per-site';
const TETTO_MS = 15_000;
let nascono = 0;
let nostra = false;

/** Da chiamare subito prima di `loadURL`. In incognito no: quelle pagine non dividono niente con le altre. */
function insieme(wc) {
  if (!wc || process.env.FILO_BARRA_INSIEME === '0') return;
  if (!nascono && !app.commandLine.hasSwitch(OPZIONE)) { app.commandLine.appendSwitch(OPZIONE); nostra = true; }
  nascono += 1;
  let finita = false;
  const fine = () => {
    if (finita) return;
    finita = true;
    clearTimeout(tetto);
    nascono -= 1;
    if (!nascono && nostra) { app.commandLine.removeSwitch(OPZIONE); nostra = false; }
  };
  const tetto = setTimeout(fine, TETTO_MS);
  for (const ev of ['did-navigate', 'did-fail-load', 'render-process-gone', 'destroyed']) wc.once(ev, fine);
}

/** Carica `url` in `wc` dopo la barra delle schede: nello stesso processo le due si contendono il filo, e all'avvio la
 * finestra aspetta lei (primo avvio 257 ms più lento, Windows). */
function dopoLaBarra(win, wc, url) {
  if (win?._filoIncognito) { wc.loadURL(url); return; }
  const carica = () => { if (!wc.isDestroyed()) { insieme(wc); wc.loadURL(url); } };
  const shell = win?.webContents;
  if (shell && !shell.isDestroyed() && shell.isLoading()) shell.once('did-stop-loading', carica);
  else carica();
}

const RICARICHE_AL_MINUTO = 3;
/** La barra delle schede caduta si ricarica da sola: ora cade anche con le altre due, che rinascono già. */
function rinasce(win) {
  const cadute = [];
  win.webContents.on('render-process-gone', (_e, d) => {
    if (d?.reason === 'clean-exit') return;
    const ora = Date.now();
    while (cadute.length && ora - cadute[0] > 60_000) cadute.shift();
    if (cadute.push(ora) > RICARICHE_AL_MINUTO) return;
    setImmediate(() => { if (!win.isDestroyed() && !win.webContents.isDestroyed()) win.webContents.reload(); });
  });
}

module.exports = { insieme, dopoLaBarra, rinasce };
