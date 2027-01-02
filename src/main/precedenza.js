// Chi passa avanti quando il processore non basta (#4469): su Windows il main, la finestra e la scheda in uso stanno un
// gradino sopra il normale, così una lettera non fa la fila coi programmi che occupano il PC. Le altre schede restano
// come le mette Chromium. Su Mac e Linux alzarsi chiede permessi di amministratore: lì non si tocca niente.

const os = require('node:os');

const { PRIORITY_ABOVE_NORMAL: SOPRA, PRIORITY_NORMAL: NORMALE } = os.constants.priority;
// Chromium riscrive la priorità di una scheda dopo averla mostrata o nascosta, da un altro thread: si guarda due volte.
const RIPASSO_MS = 500;
// E può riscriverla quando vuole (un suono, una telecamera): mentre si scrive si ricontrolla al più una volta al secondo.
const FRA_DUE_TASTI_MS = 1000;

const quieto = (fn, altrimenti) => { try { return fn(); } catch (_) { return altrimenti; } };

function crea({ electron, priorita = os, adesso = Date.now, aspetta = setTimeout }) {
  const { app, BrowserWindow, webContents } = electron;
  const alzati = new Set();
  let inUso = null;
  let ultimoTasto = 0;
  let inArrivo = false;

  const leggi = (pid) => quieto(() => priorita.getPriority(pid), null);
  const metti = (pid, p) => quieto(() => priorita.setPriority(pid, p));
  const pidDi = (wc) => (wc && quieto(() => !wc.isDestroyed(), false) ? quieto(() => wc.getOSProcessId(), 0) : 0);

  // Solo ciò che l'utente ha davanti: con un altro programma in primo piano una pagina pesante non deve passargli avanti.
  function davanti() {
    const pid = new Set();
    let win = quieto(() => BrowserWindow.getFocusedWindow(), null);
    if (!win && !inUso) return pid;
    pid.add(pidDi(inUso));
    // Un editor dentro un riquadro di un altro sito ha un processo suo.
    pid.add(quieto(() => inUso.focusedFrame.osProcessId, 0));
    while (win && quieto(() => !win.isDestroyed(), false)) {
      pid.add(pidDi(win.webContents));
      const tm = win._filoTabs;
      const scheda = tm && tm.tabs.find((t) => t.id === tm.activeId);
      pid.add(pidDi(scheda?.view?.webContents));
      win = quieto(() => win.getParentWindow(), null);
    }
    pid.delete(0);
    pid.delete(undefined);
    return pid;
  }

  // Un pid lasciato può essere già di un altro programma: si abbassa solo quello di una pagina di Filo.
  const nostri = () => new Set(webContents.getAllWebContents().flatMap((wc) => quieto(() => wc.mainFrame.framesInSubtree.map((f) => f.osProcessId), [])));

  function allinea() {
    const voluti = davanti();
    const lasciati = [...alzati].filter((p) => !voluti.has(p));
    if (lasciati.length) {
      const vivi = nostri();
      for (const p of lasciati) {
        alzati.delete(p);
        // Se Chromium l'ha già messa fra quelle dietro, resta dov'è.
        if (vivi.has(p) && leggi(p) === SOPRA) metti(p, NORMALE);
      }
    }
    for (const p of voluti) {
      if (leggi(p) !== SOPRA) metti(p, SOPRA);
      alzati.add(p);
    }
  }

  function programma() {
    if (inArrivo) return;
    inArrivo = true;
    setImmediate(() => { inArrivo = false; allinea(); });
    aspetta(allinea, RIPASSO_MS)?.unref?.();
  }

  function segui(wc) {
    const usata = () => { inUso = wc; programma(); };
    wc.on('focus', usata);
    wc.on('before-input-event', (_e, input) => {
      if (input.type !== 'keyDown') return;
      const ora = adesso();
      if (wc === inUso && ora - ultimoTasto < FRA_DUE_TASTI_MS) return;
      ultimoTasto = ora;
      usata();
    });
    // Un altro sito nella stessa scheda è un altro processo.
    wc.on('did-navigate', programma);
    wc.once('destroyed', () => { if (inUso === wc) inUso = null; });
  }

  function accendi() {
    metti(0, SOPRA);
    app.on('web-contents-created', (_e, wc) => segui(wc));
    app.on('browser-window-focus', programma);
    app.on('browser-window-blur', () => { inUso = null; programma(); });
  }

  return { accendi, schedaDavanti: () => { inUso = null; programma(); } };
}

let attiva = null;
function installa(electron) {
  if (process.platform !== 'win32') return;
  attiva = crea({ electron });
  attiva.accendi();
}

/** Un'altra scheda è venuta davanti: il fuoco da solo non lo dice, se resta sulla fila delle schede. */
const schedaDavanti = () => attiva?.schedaDavanti();

module.exports = { crea, installa, schedaDavanti };
