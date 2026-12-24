// La barra delle schede, quella laterale, gli avvisi, il fumetto e l'anteprima in un processo solo: stesso indirizzo
// (filo://shell), circa 100 MB contati per ognuno in meno. Chromium lo decide mentre una pagina prende il suo processo:
// l'opzione resta accesa solo finché queste nascono, e i siti tengono ognuno il suo.
const { app, webContents } = require('electron');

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

const chiArriva = () => webContents.getAllWebContents().filter((w) => !w.isDestroyed() && w.isLoading() && !/^filo:/.test(w.getURL()));

/** Per i riquadri che nascono a finestra aperta: se una scheda sta caricando prendono un processo loro, perché con
 * l'opzione accesa due schede dello stesso sito finirebbero insieme. */
function conLaBarra(win, wc, url) {
  if (chiArriva().some((w) => w !== wc)) wc.loadURL(url);
  else dopoLaBarra(win, wc, url);
}

/** Quando nessuna scheda sta caricando, o dopo `tetto` ms. */
async function quandoNessunaArriva(tetto = TETTO_MS) {
  const fine = Date.now() + tetto;
  for (let l = chiArriva(); l.length && Date.now() < fine; l = chiArriva()) {
    await new Promise((ok) => {
      const t = setTimeout(ok, fine - Date.now());
      for (const ev of ['did-stop-loading', 'destroyed']) l[0].once(ev, () => { clearTimeout(t); setImmediate(ok); });
    });
  }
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

module.exports = { insieme, dopoLaBarra, conLaBarra, quandoNessunaArriva, rinasce };
