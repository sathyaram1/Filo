// La prova a fumo dentro Filo (FILO_SMOKE, lanciata da tests/smoke.mjs): scrive il sentinel, fotografa, prova il tasto
// destro e scrive nel sentinel se il menu si è aperto. Fuori da FILO_SMOKE non parte. Il posto del menu lo sa solo
// postoDelMenu.js (#1052.3); l'ORDINE è la regola: il sentinel prima delle catture.

const fs = require('node:fs');
const path = require('node:path');

/** Il motivo per cui la prova a fumo deve fallire sul menu, o null se il menu si è aperto. PURA. */
function problemaDelMenu(sentinel) {
  const m = sentinel && sentinel.menu;
  if (!m) return 'la diagnosi del menu non è arrivata: Filo si è chiuso o fermato prima del tasto destro';
  if (!m.aperto) return `il tasto destro non ha aperto il menu: ${m.motivo || 'nessun menu trovato'}`;
  if (!(m.voci > 0)) return `il menu si è aperto (${m.dove}) ma senza voci`;
  return null;
}

function avvia({ app, BrowserWindow, finestra }) {
  const fileSentinel = require('./variabiliDiProva').variabileDiProva('FILO_SMOKE');
  if (!fileSentinel) return false;
  const { menuApertoNelMain } = require('./postoDelMenu');
  const outDir = path.dirname(fileSentinel);
  // Nessuna attesa dello smoke può durare per sempre: l'app resterebbe appesa senza dire niente.
  const entro = (promessa, ms, cosa) => Promise.race([
    promessa,
    new Promise((r) => setTimeout(() => { console.log(`[smoke] ${cosa}: scaduti ${ms}ms, proseguo`); r(null); }, ms)),
  ]);
  let stato = null;
  const scrivi = () => {
    try {
      fs.writeFileSync(fileSentinel, JSON.stringify(stato));
      console.log('[smoke] sentinel scritto:', fileSentinel);
    } catch (e) { console.log('[smoke] sentinel non scritto:', e?.message || String(e)); }
  };

  const checkReady = async () => {
    const mainWindow = finestra();
    const tabs = mainWindow?._filoTabs;
    const ready = tabs && tabs.tabs.length > 0 && tabs.tabs.some((t) => !t.loading);
    if (!ready) { setTimeout(checkReady, 250); return; }
    // did-stop-loading non vuol dire dipinto: un attimo al renderer.
    await new Promise((r) => setTimeout(r, 800));
    // Il verdetto dell'avvio, subito: dopo, una cattura lenta sembrerebbe un'app che non parte.
    stato = { ts: new Date().toISOString(), tabs: tabs.snapshot() };
    scrivi();
    // Senza una composizione visibile capturePage fallisce con "display surface not available", e da Node Windows
    // non la mostra da sé.
    try {
      mainWindow.show();
      mainWindow.moveTop();
      mainWindow.focus();
      mainWindow.setAlwaysOnTop(true);
      console.log('[smoke] window state', JSON.stringify({
        visible: mainWindow.isVisible(),
        minimized: mainWindow.isMinimized(),
        focused: mainWindow.isFocused(),
        bounds: mainWindow.getBounds(),
      }));
    } catch (e) { console.log('[smoke] show/focus error', e.message); }
    await new Promise((r) => setTimeout(r, 800));
    const dump = async (label, wc) => {
      console.log(`[smoke] dump:${label} start`);
      try {
        const img = await entro(wc.capturePage(), 15_000, `cattura ${label}`);
        console.log(`[smoke] dump:${label} capturePage resolved, img=`, !!img, 'empty=', img?.isEmpty?.());
        if (!img) { console.log(`[smoke] dump:${label} no img`); return; }
        const png = img.toPNG();
        const sz = img.getSize();
        const file = path.join(outDir, `screenshot-${label}.png`);
        fs.writeFileSync(file, png);
        console.log(`[smoke] capture ${label}: ${sz.width}x${sz.height}, ${png.length} bytes → ${file}`);
      } catch (e) {
        console.log(`[smoke] capture ${label} threw:`, e?.stack || e?.message || String(e));
      }
    };
    await dump('shell', mainWindow.webContents);
    // Aggiro electron#24694: capturePage su una WebContentsView torna un'immagine vuota, quindi l'URL si riapre in una
    // finestra dedicata.
    const captureUrl = async (label, url, preloadName) => {
      try {
        const captureWin = new BrowserWindow({
          width: 1280, height: 800, show: true,
          webPreferences: {
            // Come le schede: la pagina web col preload impacchettato, in sandbox; quella interna col suo.
            preload: preloadName === 'page-preload.js' ? require('./preloadPacchetto').percorsoDelPreload() : path.join(__dirname, '..', 'preload', preloadName),
            contextIsolation: preloadName !== 'internal-preload.js',
            sandbox: preloadName !== 'internal-preload.js', nodeIntegration: false,
          },
        });
        // Non è una scheda: senza il segno la pagina interna parlerebbe ai servizi come un sito (#1506).
        captureWin.webContents._filoVistaInterna = preloadName === 'internal-preload.js';
        captureWin.loadURL(url);
        await entro(
          new Promise((res) => captureWin.webContents.once('did-stop-loading', res)),
          15_000, `attesa caricamento ${label}`,
        );
        captureWin.show(); captureWin.moveTop(); captureWin.focus();
        captureWin.setAlwaysOnTop(true);
        await new Promise((r) => setTimeout(r, 900));
        await dump(label, captureWin.webContents);
        return captureWin;
      } catch (e) { console.log(`[smoke] capture ${label} failed`, e.message); return null; }
    };

    const active = tabs.tabs.find((t) => t.id === tabs.activeId);
    if (active) {
      const tabCaptureWin = await captureUrl('tab', active.url, 'internal-preload.js');
      if (tabCaptureWin) tabCaptureWin.close();
    }

    // Una pagina che NON è filo://: è l'unico modo di provare i content script.
    const testPageUrl = 'file:///' + path.join(__dirname, '..', '..', 'tests', 'fixtures', 'test-page.html').replace(/\\/g, '/');
    const csWin = await captureUrl('test-page', testPageUrl, 'page-preload.js');
    let menu = { aperto: false, motivo: 'la pagina di prova non si è aperta' };
    if (csWin) {
      try {
        const csDiag = await entro(csWin.webContents.executeJavaScript(
          "({ href: location.href," +
          " filoReady: document.documentElement.dataset.filoReady," +
          " filoModules: document.documentElement.dataset.filoModules," +
          " filoTheme: document.documentElement.dataset.snTheme," +
          " filoStyleInjected: !!document.querySelector('link[href*=\"filo://style/\"]')," +
          " linkCount: document.querySelectorAll('link[rel=stylesheet]').length })"
        ), 10_000, 'diagnostica content-script');
        console.log('[smoke] content-script diag:', JSON.stringify(csDiag, null, 2));
      } catch (e) { console.log('[smoke] content-script diag failed', e.message); }
      csWin.close();
      // Il menu si apre solo nello strato sopra una scheda vera (#1056): la finestra di cattura non ce l'ha.
      try {
        const paginaDiProva = require('node:url').pathToFileURL(path.join(__dirname, '..', '..', 'tests', 'fixtures', 'test-page.html')).href;
        menu = await tastoDestroInScheda(tabs, paginaDiProva, entro);
      } catch (e) { menu = { aperto: false, motivo: `diagnostica interrotta: ${e.message}` }; }
      console.log('[smoke] right-click menu diag:', JSON.stringify(menu));
    }
    stato = { ...stato, menu };
    scrivi();
    setTimeout(() => app.quit(), 200);
  };

  async function tastoDestroInScheda(tabs, url, entro) {
    const id = tabs.openTab(url, { allowDuplicate: true, fileDelComputer: true });
    const tab = id != null && tabs.tabs.find((t) => t.id === id);
    const wc = tab && tab.view && tab.view.webContents;
    if (!wc) return { aperto: false, motivo: 'la scheda con la pagina di prova non si è aperta' };
    if (wc.isLoading()) {
      await entro(new Promise((res) => wc.once('did-stop-loading', res)), 15_000, 'attesa caricamento scheda di prova');
    }
    await new Promise((r) => setTimeout(r, 900));
    return tastoDestro(wc, entro);
  }

  // Seleziona e fa un tasto destro come l'utente (uno fabbricato dallo script il menu lo ignora, #589.8), poi chiede il
  // menu a postoDelMenu: dovunque si apra, la prova lo trova, e se non si apre lo dice.
  async function tastoDestro(wc, entro) {
    const punto = await entro(wc.executeJavaScript(`(() => {
      const span = document.querySelector('.selectable');
      if (!span) return null;
      const range = document.createRange();
      range.selectNodeContents(span);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      const rect = span.getBoundingClientRect();
      return { x: Math.round(rect.left + rect.width / 2), y: Math.round(rect.top + rect.height / 2) };
    })()`), 10_000, 'tasto destro simulato');
    if (!punto) return { aperto: false, motivo: 'la pagina di prova non ha il testo da selezionare' };
    for (const type of ['mouseDown', 'mouseUp']) wc.sendInputEvent({ type, x: punto.x, y: punto.y, button: 'right', clickCount: 1 });
    const fine = Date.now() + 5000;
    for (;;) {
      const trovato = await entro(menuApertoNelMain(BrowserWindow, wc), 5000, 'diagnostica menu');
      if (trovato) return { aperto: true, ...trovato };
      if (Date.now() > fine) return { aperto: false, motivo: 'nessun menu in 5 s, né nello strato sopra la scheda né nella pagina' };
      await new Promise((r) => setTimeout(r, 200));
    }
  }

  setTimeout(checkReady, 500);
  return true;
}

module.exports = { avvia, problemaDelMenu };
