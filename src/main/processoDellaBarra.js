// La barra delle schede, quella laterale, gli avvisi, il fumetto e l'anteprima in un processo solo: stesso indirizzo
// (filo://shell), circa 100 MB contati per ognuno in meno. Chromium lo decide mentre una pagina prende il suo processo:
// l'opzione resta accesa solo finché queste nascono, e i siti tengono ognuno il suo.
const { app, webContents } = require('electron');

const OPZIONE = 'process-per-site';
const TETTO_MS = 15_000;
let nascono = 0;
let nostra = false;

const spegni = () => { if (nostra) { app.commandLine.removeSwitch(OPZIONE); nostra = false; } };

// Accesa mentre un sito arriva, l'opzione metterebbe due schede dello stesso sito in un processo solo: cadrebbero insieme
// e non riposerebbero mai. Il sito vince sempre: il riquadro che stava nascendo passa nella barra dopo.
app.on('web-contents-created', (_e, wc) => {
  wc.on('did-start-navigation', (d) => { if (!d.isSameDocument && !/^(filo|about|data|devtools):/.test(d.url)) spegni(); });
});

/** Da chiamare subito prima di `loadURL`. In incognito no: quelle pagine non dividono niente con le altre. */
function insieme(wc) {
  if (!wc || process.env.FILO_BARRA_INSIEME === '0') return;
  if (!app.commandLine.hasSwitch(OPZIONE)) { app.commandLine.appendSwitch(OPZIONE); nostra = true; }
  nascono += 1;
  let finita = false;
  const fine = () => {
    if (finita) return;
    finita = true;
    clearTimeout(tetto);
    nascono -= 1;
    if (!nascono) spegni();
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

const TRASLOCHI = 3;
const traslochi = new WeakMap();

/** Per i riquadri che nascono a finestra aperta: finiti in un processo loro perché un sito stava arrivando, `rifai` li fa
 * rinascere in quello della barra a schede ferme, quando `libero()` dice che nessuno li sta usando. */
function conLaBarra(win, wc, url, { libero, rifai } = {}) {
  if (chiArriva().some((w) => w !== wc)) wc.loadURL(url);
  else dopoLaBarra(win, wc, url);
  if (!rifai || win?._filoIncognito || process.env.FILO_BARRA_INSIEME === '0') return;
  wc.once('did-finish-load', () => {
    const shell = win?.webContents;
    if (!shell || shell.isDestroyed() || wc.isDestroyed()) return;
    const conto = traslochi.get(win) || {};
    traslochi.set(win, conto);
    if (wc.getOSProcessId() === shell.getOSProcessId()) { conto[url] = 0; return; }
    // Se Chromium non li unisce mai, il riquadro non rinasce all'infinito.
    if ((conto[url] || 0) >= TRASLOCHI) return;
    // Una finestra che rinasce può togliere il fuoco al menu aperto, che allora si chiude da solo.
    const calma = () => libero() && !require('./popup-menu').menuAperto(win);
    trasloca(wc, calma, () => { conto[url] = (conto[url] || 0) + 1; rifai(); });
  });
}

const RIPROVA_MS = 1_000;
async function trasloca(wc, libero, rifai) {
  for (;;) {
    await quandoNessunaArriva();
    if (wc.isDestroyed()) return;
    if (!chiArriva().some((w) => w !== wc) && !wc.isLoading() && libero()) { rifai(); return; }
    await new Promise((ok) => { setTimeout(ok, RIPROVA_MS).unref?.(); });
    if (wc.isDestroyed()) return;
  }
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

// Un pulsante premuto mentre la barra cade, o prima che torni, si preme di nuovo appena c'è.
const PREMUTO_ORA_MS = 1_000;
const MENU = new Set(['settings', 'apps', 'account']);
const premuti = new WeakMap(); // finestra → { dati, alle }
const inTerra = new WeakSet();

/** Preme un pulsante della barra delle schede ({ command, anchor }). */
function premi(win, dati) {
  premuti.set(win, { dati, alle: Date.now() });
  if (!inTerra.has(win)) win.webContents.send('shell:trigger-button', dati);
}

function ripremi(win) {
  inTerra.delete(win);
  const p = premuti.get(win);
  premuti.delete(win);
  if (p) win.webContents.send('shell:trigger-button', p.dati);
}

/** Il momento buono per far nascere una finestra non chiesta: nessuna scheda arriva e nessun menu è aperto. Su Windows,
 * nascendo, riporta il fuoco alla finestra sotto, e il menu si chiuderebbe da solo. */
async function quandoCalma(win) {
  const Menu = require('./popup-menu');
  for (;;) {
    await quandoNessunaArriva();
    if (!Menu.menuAperto(win)) return;
    await new Promise((ok) => { Menu.quandoChiuso(win, () => setImmediate(ok)); });
  }
}

const RICARICHE_AL_MINUTO = 3;
/** La barra delle schede caduta si ricarica da sola: ora cade anche con le altre due, che rinascono già. */
function rinasce(win) {
  const cadute = [];
  win.webContents.on('render-process-gone', (_e, d) => {
    if (d?.reason === 'clean-exit') return;
    const ora = Date.now();
    // Quello premuto un attimo prima può essere già arrivato: solo un menu si può riaprire senza disfarlo.
    const p = premuti.get(win);
    if (p && (ora - p.alle > PREMUTO_ORA_MS || !MENU.has(p.dati.command))) premuti.delete(win);
    while (cadute.length && ora - cadute[0] > 60_000) cadute.shift();
    if (cadute.push(ora) > RICARICHE_AL_MINUTO) return;
    inTerra.add(win);
    setImmediate(() => {
      if (win.isDestroyed() || win.webContents.isDestroyed()) return;
      win.webContents.once('did-finish-load', () => ripremi(win));
      win.webContents.reload();
    });
  });
}

module.exports = { insieme, dopoLaBarra, conLaBarra, quandoCalma, rinasce, premi };
