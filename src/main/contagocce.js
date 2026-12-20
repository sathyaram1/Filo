// Il contagocce (#2651.1): fotografa tutti gli schermi e su ognuno posa una finestra con la foto ferma e la lente, così
// si prende il colore di qualunque cosa si veda. Senza lo schermo (permesso del Mac negato, cattura fallita) la stessa
// finestra copre solo la pagina. Niente lascia il computer. Prove: tests/unit/contagocce.test.mjs, tests/color-picker.spec.mjs.
'use strict';

const path = require('node:path');
const { areaDelloSchermo, tuttaNera, PANNELLO_MAC } = require('./services/schermo');
const Fonti = require('./services/fontiSchermo');

const PAGINA = 'filo://riquadri/contagocce.html';
// Una finestra che non disegna la foto entro questo tempo non si aspetta: meglio nessun contagocce che uno schermo coperto.
const PRONTA_ENTRO_MS = 10000;
const COLORE = /^#[0-9A-F]{6}$/;

const fisico = (d) => ({ width: Math.round(d.bounds.width * (d.scaleFactor || 1)), height: Math.round(d.bounds.height * (d.scaleFactor || 1)) });

function unione(schermi) {
  const left = Math.min(...schermi.map((d) => d.bounds.x)), top = Math.min(...schermi.map((d) => d.bounds.y));
  return {
    left, top,
    width: Math.max(...schermi.map((d) => d.bounds.x + d.bounds.width)) - left,
    height: Math.max(...schermi.map((d) => d.bounds.y + d.bounds.height)) - top,
  };
}

/** Le grandezze da chiedere al sistema, una per richiesta: quella di ogni schermo (Windows e Mac ne danno una foto per
 *  schermo, e una foto rimpicciolita o ingrandita sbaglierebbe i pixel) e quella dell'insieme (X11 ne dà una sola). PURA. */
function grandezzeDaChiedere(schermi) {
  if (!schermi.length) return [];
  const scala = Math.max(...schermi.map((d) => d.scaleFactor || 1));
  const u = unione(schermi);
  const tutte = [...schermi.map(fisico), { width: Math.round(u.width * scala), height: Math.round(u.height * scala) }];
  const viste = new Set();
  return tutte.filter((g) => { const k = `${g.width}x${g.height}`; if (viste.has(k)) return false; viste.add(k); return true; });
}

/** Il rettangolo del desktop che una foto ritrae. Senza il nome dello schermo (il selettore di Wayland) vale quello con le
 *  proporzioni più vicine, a pari merito lo schermo `preferito`. PURA. */
function areaDellaFoto(rettangoli, displayId, rapporto, preferito = '') {
  if (displayId) return areaDelloSchermo(rettangoli, displayId, rapporto);
  const r = (rettangoli || []).filter((x) => x && x.width > 0 && x.height > 0);
  if (!r.length || !(rapporto > 0)) return null;
  const candidati = [...r];
  if (r.length > 1) candidati.push({ id: '', ...areaDelloSchermo(r, '', rapporto) });
  const scarto = (a) => Math.abs(Math.log((a.width / a.height) / rapporto)) + (String(a.id) === String(preferito) ? 0 : 1e-6);
  return candidati.reduce((m, a) => (scarto(a) < scarto(m) ? a : m));
}

/** Per ogni schermo la foto che lo ritrae a grandezza più vicina alla vera e il pezzo da ritagliarne. `richieste`: le
 *  risposte del sistema, ognuna [{ displayId, larghezza, altezza }]. → [{ schermo, richiesta, foto, rect, ritaglio }];
 *  uno schermo che nessuna foto ritrae non c'è. PURA. */
function pezziDelloSchermo(richieste, schermi, preferito = '') {
  const rettangoli = schermi.map((d) => ({ id: String(d.id), left: d.bounds.x, top: d.bounds.y, width: d.bounds.width, height: d.bounds.height }));
  const pezzi = [];
  for (const d of schermi) {
    const cx = d.bounds.x + d.bounds.width / 2, cy = d.bounds.y + d.bounds.height / 2;
    let meglio = null;
    richieste.forEach((foto, ri) => (foto || []).forEach((f, fi) => {
      if (!(f.larghezza > 0) || !(f.altezza > 0)) return;
      const area = areaDellaFoto(rettangoli, f.displayId, f.larghezza / f.altezza, preferito);
      if (!area || cx < area.left || cy < area.top || cx >= area.left + area.width || cy >= area.top + area.height) return;
      const kx = f.larghezza / area.width, ky = f.altezza / area.height;
      const scarto = Math.abs(Math.log(kx / (d.scaleFactor || 1)));
      if (meglio && meglio.scarto <= scarto) return;
      const x = Math.max(0, Math.round((d.bounds.x - area.left) * kx)), y = Math.max(0, Math.round((d.bounds.y - area.top) * ky));
      const ritaglio = {
        x, y,
        width: Math.min(f.larghezza - x, Math.round(d.bounds.width * kx)),
        height: Math.min(f.altezza - y, Math.round(d.bounds.height * ky)),
      };
      if (ritaglio.width > 0 && ritaglio.height > 0) meglio = { schermo: String(d.id), richiesta: ri, foto: fi, rect: { ...d.bounds }, ritaglio, scarto };
    }));
    if (meglio) { delete meglio.scarto; pezzi.push(meglio); }
  }
  return pezzi;
}

/** Il punto `p` del desktop dentro `rect`, nelle sue coordinate, o null. PURA. */
function dentro(rect, p) {
  if (!p || p.x < rect.x || p.y < rect.y || p.x >= rect.x + rect.width || p.y >= rect.y + rect.height) return null;
  return { x: p.x - rect.x, y: p.y - rect.y };
}

function sistemaVero() {
  const electron = require('electron');
  const prendi = (g) => (tipi) => electron.desktopCapturer.getSources({ types: tipi, thumbnailSize: g, fetchWindowIcons: false });
  const comeFoto = (s) => ({ displayId: String(s.display_id || ''), img: s.thumbnail });
  return {
    piattaforma: () => process.platform,
    wayland: () => Fonti.sessioneWayland(),
    permessoMac: () => {
      try { return electron.systemPreferences.getMediaAccessStatus('screen'); } catch (_) { return 'unknown'; }
    },
    // La prima richiesta di cattura fa comparire la domanda di macOS.
    chiediPermessoMac: async () => {
      try { await electron.desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1, height: 1 } }); } catch (_) {}
    },
    schermi: () => electron.screen.getAllDisplays().map((d) => ({ id: String(d.id), bounds: { ...d.bounds }, scaleFactor: d.scaleFactor || 1 })),
    cursore: () => { try { return electron.screen.getCursorScreenPoint(); } catch (_) { return null; } },
    fotoSchermi: async (g) => (await Fonti.perTipo('screen', (t) => prendi(g)(t).catch(() => []))).map(comeFoto),
    // Su Wayland una richiesta sola: ognuna apre il selettore del sistema.
    fotoDalSelettore: async (g) => {
      const s = await Fonti.dalSelettore({ prendi: (t) => prendi(g)(t.filter((x) => x === 'screen')) });
      return s ? [comeFoto(s)] : [];
    },
    fotoPagina: async (sender) => {
      const Foto = require('./services/fotoDellaPagina');
      const wc = Foto.paginaDaFotografare(sender);
      const win = wc && require('./mittente').finestraPerMittente(sender);
      const tab = win && (win._filoTabs.tabs || []).find((t) => t && t.view && t.view.webContents === wc);
      if (!tab) return null;
      const c = win.getContentBounds(), b = tab.view.getBounds();
      if (!(b.width > 0) || !(b.height > 0)) return null;
      const img = await Foto.fotoPiena(wc);
      return img && !img.isEmpty() ? { img, rect: { x: c.x + b.x, y: c.y + b.y, width: b.width, height: b.height }, win } : null;
    },
    finestraDi: (sender) => { try { return require('./mittente').finestraPerMittente(sender); } catch (_) { return null; } },
    apriPannello: async () => {
      const uri = require('./services/comandiSistema').uriImpostazioni(PANNELLO_MAC);
      if (uri) await electron.shell.openExternal(uri);
    },
  };
}

function crea({ sistema = null } = {}) {
  let sis = sistema;
  const S = () => (sis || (sis = sistemaVero()));
  let aperto = null;
  let pannelloAperto = false;

  // Le foto di tutti gli schermi, già ritagliate per schermo: [{ rect, img }], o [] se il sistema non le dà.
  async function fotoDelloSchermo() {
    const s = S();
    const schermi = s.schermi();
    if (!schermi.length) return [];
    const cursore = s.cursore();
    const preferito = (schermi.find((d) => dentro(d.bounds, cursore)) || {}).id || '';
    const grandezze = grandezzeDaChiedere(schermi);
    const richieste = [];
    if (s.wayland()) richieste.push(await s.fotoDalSelettore(grandezze[grandezze.length - 1]));
    else for (const g of grandezze) richieste.push(await s.fotoSchermi(g));
    const descrizioni = richieste.map((l) => (l || []).map((f) => {
      let g = { width: 0, height: 0 };
      try { if (f.img && !f.img.isEmpty() && !tuttaNera(f.img)) g = f.img.getSize(); } catch (_) {}
      return { displayId: f.displayId, larghezza: g.width, altezza: g.height };
    }));
    return pezziDelloSchermo(descrizioni, schermi, preferito).map((p) => {
      const img = richieste[p.richiesta][p.foto].img;
      const g = img.getSize();
      const intera = p.ritaglio.x === 0 && p.ritaglio.y === 0 && p.ritaglio.width === g.width && p.ritaglio.height === g.height;
      return { rect: p.rect, img: intera ? img : img.crop(p.ritaglio) };
    });
  }

  function finestra(pezzo, sessione) {
    const { BrowserWindow } = require('electron');
    const { rect } = pezzo;
    const w = new BrowserWindow({
      ...rect, show: false, frame: false, resizable: false, movable: false, minimizable: false, maximizable: false,
      fullscreenable: false, skipTaskbar: true, hasShadow: false, enableLargerThanScreen: true, roundedCorners: false,
      backgroundColor: '#000000', title: 'Contagocce',
      webPreferences: {
        preload: path.join(__dirname, '..', 'preload', 'contagocce-preload.js'),
        contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false, spellcheck: false,
      },
    });
    try { require('./test-window-mode').hideForTests(w); } catch (_) {}
    w.setAlwaysOnTop(true, 'screen-saver');
    try { w.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }); } catch (_) {}
    // Su Windows uno schermo con un'altra scala sposta la finestra nata lì: la si rimette al suo posto.
    try { w.setBounds(rect); } catch (_) {}
    const wc = w.webContents;
    wc.setWindowOpenHandler(() => ({ action: 'deny' }));
    wc.on('will-navigate', (e) => e.preventDefault());
    wc.on('render-process-gone', () => sessione.chiudi(''));
    w.on('closed', () => sessione.chiudi(''));
    wc.on('did-finish-load', () => {
      const g = pezzo.img.getSize();
      try { wc.send('contagocce:foto', { larghezza: g.width, altezza: g.height, pixel: pezzo.img.toBitmap(), inizio: pezzo.inizio }); } catch (_) { sessione.chiudi(''); }
    });
    wc.on('ipc-message', (_e, canale, dati) => {
      if (canale === 'contagocce:pronta') sessione.pronta(w, pezzo);
      else if (canale === 'contagocce:rinuncia') sessione.chiudi('');
      else if (canale === 'contagocce:scelto') {
        const hex = String((dati && dati.hex) || '').toUpperCase();
        sessione.chiudi(COLORE.test(hex) ? hex : '');
      }
    });
    wc.loadURL(PAGINA).catch(() => sessione.chiudi(''));
    return w;
  }

  // Apre le finestre e risolve col colore scelto, '' se l'utente rinuncia, null se le finestre non si sono disegnate.
  function scegliSu(pezzi, daRiattivare) {
    return new Promise((resolve) => {
      const { screen } = require('electron');
      const cursore = S().cursore();
      let fatto = false;
      let attese = pezzi.length;
      let scadenza = null;
      const finestre = [];
      // Uno schermo che cambia sposterebbe i pixel sotto la foto: si rinuncia.
      const EVENTI_SCHERMI = ['display-added', 'display-removed', 'display-metrics-changed'];
      const cambiati = () => sessione.chiudi('');
      const sessione = {
        pronta(w, pezzo) {
          if (fatto || w.isDestroyed()) return;
          if (pezzo.inizio) { w.show(); w.focus(); } else w.showInactive();
          if (--attese === 0) clearTimeout(scadenza);
        },
        chiudi(hex) {
          if (fatto) return;
          fatto = true;
          clearTimeout(scadenza);
          for (const ev of EVENTI_SCHERMI) screen.removeListener(ev, cambiati);
          for (const w of finestre) { try { if (!w.isDestroyed()) w.destroy(); } catch (_) {} }
          try { if (daRiattivare && !daRiattivare.isDestroyed()) daRiattivare.focus(); } catch (_) {}
          resolve(hex);
        },
      };
      const scadenza = setTimeout(() => { if (attese > 0) sessione.chiudi(null); }, PRONTA_ENTRO_MS);
      // Uno schermo che cambia sposterebbe i pixel sotto la foto: si rinuncia.
      const cambiati = () => sessione.chiudi('');
      const EVENTI_SCHERMI = ['display-added', 'display-removed', 'display-metrics-changed'];
      for (const ev of EVENTI_SCHERMI) screen.on(ev, cambiati);
      // La lente parte sotto il puntatore; se il puntatore è fuori, nel primo pezzo.
      let conLente = pezzi.findIndex((p) => dentro(p.rect, cursore));
      if (conLente < 0) conLente = 0;
      pezzi.forEach((p, i) => {
        const inizio = i === conLente ? (dentro(p.rect, cursore) || { x: p.rect.width / 2, y: p.rect.height / 2 }) : null;
        finestre.push(finestra({ ...p, inizio }, sessione));
      });
    });
  }

  /** → { ok: true, hex } (hex '' se l'utente rinuncia), con `nota` 'permesso' o 'schermo' quando ha preso solo dalla
   *  pagina; { ok: false, code: 'permesso' } quando macOS sta chiedendo il permesso; { ok: false, code } se non si apre. */
  async function scegli(sender) {
    if (aperto) return { ok: false, code: 'aperto' };
    aperto = true;
    try {
      const s = S();
      let nota = '';
      let pezzi = [];
      if (s.piattaforma() === 'darwin' && s.permessoMac() !== 'granted') {
        if (s.permessoMac() === 'not-determined') { await s.chiediPermessoMac(); return { ok: false, code: 'permesso' }; }
        nota = 'permesso';
        // Dopo un no la domanda di macOS non torna: il pannello si apre una volta, poi lo dice l'avviso.
        if (!pannelloAperto) { pannelloAperto = true; try { await s.apriPannello(); } catch (_) {} }
      } else {
        try { pezzi = await fotoDelloSchermo(); } catch (_) { pezzi = []; }
        if (!pezzi.length) nota = 'schermo';
      }
      const finestraDiFilo = s.finestraDi(sender);
      if (!pezzi.length) {
        const p = await s.fotoPagina(sender);
        if (!p) return { ok: false, code: 'fuori_vista' };
        pezzi = [{ rect: p.rect, img: p.img }];
      }
      const hex = await scegliSu(pezzi, finestraDiFilo);
      if (hex === null) return { ok: false, code: 'non_disegnata' };
      return { ok: true, hex, ...(nota ? { nota } : {}) };
    } finally {
      aperto = false;
    }
  }

  return {
    scegli,
    _perProve: {
      usaSistema(parziale) { sis = parziale && typeof parziale === 'object' ? { ...sistemaVero(), ...parziale } : null; },
      azzera() { pannelloAperto = false; },
    },
  };
}

const predefinito = crea();

module.exports = { crea, scegli: predefinito.scegli, grandezzeDaChiedere, areaDellaFoto, pezziDelloSchermo, dentro, COLORE, PAGINA };
// Le prove cambiano il sistema (piattaforma, permesso, foto) da qui: dalla pagina non si fingono.
globalThis.SN_CONTAGOCCE = { ...module.exports, _perProve: predefinito._perProve };
