// Lo strato del menu del tasto destro (#1053): una vista trasparente per finestra, posata sopra la scheda attiva, dove
// il menu si disegna fuori dal documento del sito (#1054). Nasce una volta e resta pronta e nascosta; è l'unico posto
// dove il menu si disegna (#1056). Regole: patterns/il-menu-del-tasto-destro-sta-in-uno-strato-sopra-la-scheda.md

const path = require('node:path');
const { webContents: WebContents } = require('electron');
const { collegaScorciatoie, registraTasti, staRegistrandoTasti } = require('./shortcuts');
const TempiRisposta = require('./services/contatoriTempi');

const INDIRIZZO = 'filo://menu/';
// I tasti del menu aperto, col nome che vuole sendInputEvent.
const TASTI_DEL_MENU = new Map([['ArrowUp', 'Up'], ['ArrowDown', 'Down'], ['ArrowLeft', 'Left'], ['ArrowRight', 'Right'],
  ['Enter', 'Enter'], ['Home', 'Home'], ['End', 'End'], ['Tab', 'Tab']]);

// Il content script descrive il menu dopo il `context-menu` (aspetta la cronologia e la navigazione, o rigioca il clic
// in un riquadro appena montato): oltre questo tempo dal tasto destro un menu non si apre più.
const DOPO_IL_CLIC_MS = 5000;
// Un menu descritto prima che il `context-menu` arrivi lo aspetta così.
const PRIMA_DEL_CLIC_MS = 1000;
// Fra la combinazione di tasti e la descrizione del menu che apre.
const TASTO_MS = 3000;
// Una voce dello strato vale solo dopo un gesto dell'utente sullo strato stesso, visto qui.
const GESTO_MS = 5000;
// Abbondanti: le icone sono SVG, una spiegazione lunga è qualche decina di KB.
const MENU_MAX_BYTE = 8 * 1024 * 1024;
const AGGIORNA_MAX_BYTE = 4 * 1024 * 1024;
const ID_MAX = 80;
// Una parola spiegata è qualche parola: il tetto ferma solo un messaggio che non viene da lì.
const TERMINE_MAX = 2000;
// Quanto un menu aspetta lo strato che finisce di caricare, appena aperta la finestra.
const PRONTA_MS = 5000;
// Lo strato disegna in qualche decina di ms: senza `strato:disegnato` entro questo tetto è guasto.
const DISEGNO_MS = 3000;

const msg = () => (globalThis.SN_MSG && globalThis.SN_MSG.MSG) || {};

function pesa(v) {
  try { return JSON.stringify(v).length; } catch (_) { return Infinity; }
}

function nodoDi(frame) {
  try { return frame && !frame.detached ? frame.frameTreeNodeId : null; } catch (_) { return null; }
}

function idValido(id) {
  return typeof id === 'string' && id.length > 0 && id.length <= ID_MAX;
}

// Solo i campi chiesti, tutti numeri finiti: quello che la pagina scrive in più non arriva allo strato.
function numeri(o, campi) {
  if (!o || typeof o !== 'object') return null;
  const out = {};
  for (const k of campi) {
    const v = Number(o[k]);
    if (!Number.isFinite(v)) return null;
    out[k] = v;
  }
  return out;
}

function interi(a) {
  return Array.isArray(a) && a.length <= 64 && a.every((i) => Number.isInteger(i) && i >= 0) ? a : null;
}

// Le richieste dello strato per la cronologia passano dalle stesse porte di Filo, come una sua pagina.
async function comeFilo(win, wc, richiesta) {
  const { handleMessage } = require('./services/handlers');
  const info = { tab: null, url: INDIRIZZO, isShell: false, win, isIncognito: !!(win && win._filoIncognito), wc, frame: null };
  const run = () => require('./services/registroCambi').con({ via: 'interfaccia', dove: 'menu' }, () => handleMessage(richiesta, info));
  try {
    return info.isIncognito ? await require('./shim/storage').runIncognito(run) : await run();
  } catch (_) { return null; }
}

// Un clic fuori dal menu che apre lì il menu nuovo: il tasto destro ovunque; sul Mac anche Ctrl+clic (#1054.3), che
// Chromium consegna come clic sinistro con Ctrl. Cmd+clic resta un clic, e altrove Ctrl+clic non è un tasto destro.
function riapreIlMenu(clic, piattaforma = process.platform) {
  if (!clic) return false;
  if (clic.button === 2) return true;
  if (piattaforma === 'darwin') return clic.button === 0 && clic.ctrl === true && clic.meta !== true;
  return false;
}

function stessaArea(a, b) {
  return !!a && !!b && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

const conPannelli = (a) => !!(a && Array.isArray(a.pannelli) && a.pannelli.length);

// Il punto arriva dal `context-menu` della scheda: px della vista (DIP), già fuori da zoom e riquadri. Mai dalla
// posizione del cursore sullo schermo, che su Wayland non si sa.
function puntoNellArea(punto, area) {
  const x = punto ? punto.x : undefined;
  const y = punto ? punto.y : undefined;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !area) return null;
  return {
    x: Math.min(Math.max(0, Math.round(x)), Math.max(0, area.width - 1)),
    y: Math.min(Math.max(0, Math.round(y)), Math.max(0, area.height - 1)),
  };
}

// Il punto del menu di una pagina di Filo, nei px della scheda: solo dal documento principale di una scheda filo://,
// mai da un sito o da un suo riquadro. Lo zoom lo dice la scheda, non la pagina.
function puntoDiUnaPaginaDiFilo(wc, frame, origine) {
  try {
    const principale = wc.mainFrame;
    if (!frame || !principale || frame.frameTreeNodeId !== principale.frameTreeNodeId) return null;
    const url = String(frame.url || '');
    if (!url.startsWith('filo://') || url.startsWith(INDIRIZZO)) return null;
    const x = Number(origine && origine.x);
    const y = Number(origine && origine.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    const zoom = Number(wc.getZoomFactor()) || 1;
    return { x: x * zoom, y: y * zoom };
  } catch (_) { return null; }
}

class StratoDelMenu {
  // schedaAttiva(): il webContents della scheda davanti; area(): dove sta nella finestra, null se non si vede.
  // scheda(wc): { id, url } della scheda di quel webContents; barra(): la barra laterale della finestra.
  // zoneCambiate(): i pannelli del menu aperto si sono mossi, aperti o chiusi (la pila degli avvisi li legge con zone()).
  // copre(wc): lo strato è salito sopra quella scheda.
  constructor(win, { schedaAttiva = () => null, area = () => null, scheda = () => null, barra = () => null, zoneCambiate = () => {}, copre = () => {} } = {}) {
    this.win = win;
    this.schedaAttiva = schedaAttiva;
    this.area = area;
    this.scheda = scheda;
    this.barra = barra;
    this.zoneCambiate = zoneCambiate;
    this.copre = copre;
    this.vista = null;
    this.pronta = false;
    this.aperto = null; // { wc, punto, area, seq, pannelli }
    this.saluto = null; // il menu già chiuso di cui resta l'immagine: { wc, area, seq, tempo }
    this.seq = 0;
    this.seguite = new WeakSet();
    this.clic = null; // l'ultimo tasto destro: { wc, punto, nodo, alle }
    this.inArrivo = null; // un menu descritto prima del suo tasto destro
    this.menu = null; // il menu disegnato: { id, wc, frame, nodo, cronologia, pronto, coda }
    this.gestoAlle = 0;
    this.clicAlle = 0;
    if (!win || typeof win.once !== 'function') return;
    win.once('closed', () => this._butta());
    // Lo schermo intero cambia tutto quello che c'è sotto, anche quando lo chiede il sistema.
    win.on('enter-full-screen', () => this.nascondi());
    win.on('leave-full-screen', () => this.nascondi());
    // Come un menu del sistema: passando a un'altra finestra non resta aperto.
    win.on('blur', () => this.nascondi());
    const shell = win.webContents;
    if (shell && typeof shell.on === 'function') {
      shell.on('input-event', (_e, input) => { if (input && input.type === 'mouseDown' && (this.menu || this.aperto)) this.nascondi({ gesto: Date.now() }); });
      shell.on('before-input-event', (e, input) => { if (this.tasto(input)) e.preventDefault(); });
    }
    // Dopo la shell: all'avvio non le contende il caricamento.
    if (shell && typeof shell.once === 'function' && shell.isLoading()) shell.once('did-stop-loading', () => this._vista());
    else setImmediate(() => this._vista());
  }

  // La risposta ad APRI per il content script: mostrato solo quando lo strato dice di aver disegnato quel menu.
  _rispondi(r, esito) {
    const fn = r && r.rispondi;
    if (typeof fn !== 'function') return;
    r.rispondi = null;
    fn(esito);
  }

  // Lo strato non mostra quel menu: chi aspetta ha il no, e senza risposta in sospeso il content script lo sa chiuso.
  _rifiuta(r) {
    if (r && typeof r.rispondi === 'function') this._rispondi(r, { ok: false });
    else this._alContent(r, { type: msg().STRATO_MENU_CHIUSO, id: r && r.id });
  }

  disegnato(dati) {
    const m = this.menu;
    if (!m || !m.pronto || !this.aperto || Number(dati && dati.seq) !== this.aperto.seq) return;
    // Dal tasto destro al menu disegnato (#3181): una volta per menu.
    if (m.rispondi) TempiRisposta.misura('strato', 'menu', 'apri', m.dalClic, { incognito: !!(this.win && this.win._filoIncognito) });
    this._rispondi(m, { ok: true, mostrato: true });
  }

  // Il `context-menu` della scheda: il punto e il riquadro del tasto destro. Il menu si apre quando arriva la sua
  // descrizione dal content script di quel riquadro.
  segnaClic(wc, params) {
    if (!wc || !params) return;
    this.clic = { wc, punto: { x: params.x, y: params.y }, nodo: nodoDi(params.frame), alle: Date.now() };
    const a = this.inArrivo;
    if (a && a.wc === wc && a.nodo === this.clic.nodo && Date.now() - a.alle < PRIMA_DEL_CLIC_MS) {
      this.inArrivo = null;
      this._apri(a);
    }
  }

  // STRATO_MENU_APRI: solo dal riquadro dell'ultimo tasto destro, e da poco. Un sito non apre il menu da sé.
  apriDa(sender, d) {
    const wc = sender && sender.wc;
    const frame = sender && sender.frame;
    const nodo = nodoDi(frame);
    if (!wc || nodo == null || !d || !idValido(d.id)) return { ok: false };
    const menu = d.menu;
    if (!menu || !Array.isArray(menu.items) || pesa(menu) > MENU_MAX_BYTE) return { ok: false, error: 'menu' };
    const voci = { items: menu.items, keepOnScroll: !!menu.keepOnScroll, tastiera: menu.tastiera === true };
    const origine = numeri(menu.origine, ['x', 'y', 'zoom']);
    const selezione = numeri(menu.selezione, ['x', 'y', 'w', 'h', 'riga']);
    if (origine) voci.origine = origine;
    if (origine && selezione) voci.selezione = selezione;
    const richiesta = { wc, frame, nodo, id: d.id, menu: voci, coda: [], alle: Date.now(), rispondi: null };
    const esito = new Promise((fatto) => { richiesta.rispondi = fatto; });
    // Una combinazione di tasti su un'icona che apre qualcosa nel menu (#2556): il tasto l'ha visto il main, e il menu si
    // apre già su quella icona. Senza quel tasto un sito non lo ottiene.
    if (typeof menu.premi === 'string') {
      const t = this.tastoVisto;
      this.tastoVisto = null;
      if (!t || t.wc !== wc || t.nodo !== nodo || Date.now() - t.alle > TASTO_MS) return { ok: false };
      voci.premi = menu.premi.slice(0, ID_MAX);
      this.clic = { wc, punto: t.punto || this._puntoDellaPagina(wc, frame, origine), nodo, alle: Date.now() };
      this.gestoAlle = this.clicAlle = Date.now();
      this._apri(richiesta);
      return esito;
    }
    // Una pagina di Filo è codice nostro: il suo menu si apre subito anche senza `context-menu` (un clic su «Altro», un
    // tasto destro che la pagina prende col preventDefault, che il browser non gira al main), al punto che dice (#1055.1).
    const diFilo = puntoDiUnaPaginaDiFilo(wc, frame, menu.origine);
    if (diFilo) {
      if (this.inArrivo) { this._rispondi(this.inArrivo, { ok: false }); this.inArrivo = null; }
      this.clic = { wc, punto: diFilo, nodo, alle: Date.now() };
      this._apri(richiesta);
      return esito;
    }
    const c = this.clic;
    if (c && c.wc === wc && c.nodo === nodo && Date.now() - c.alle < DOPO_IL_CLIC_MS) {
      this._apri(richiesta);
      return esito;
    }
    if (this.inArrivo) this._rispondi(this.inArrivo, { ok: false });
    this.inArrivo = richiesta;
    setTimeout(() => {
      if (this.inArrivo !== richiesta) return;
      this.inArrivo = null;
      this._rifiuta(richiesta);
    }, PRIMA_DEL_CLIC_MS).unref?.();
    return esito;
  }

  // Una combinazione di tasti appena premuta per quel riquadro (src/main/combinazioni.js). `punto`: il cursore nella
  // scheda, null se non si sa.
  segnaTasto(wc, frame, punto) {
    this.tastoVisto = { wc, nodo: nodoDi(frame), punto: puntoNellArea(punto, this._area()), alle: Date.now() };
  }

  // Il punto detto dal documento principale, nei px della scheda; da un riquadro non si traduce, e vale il centro.
  _puntoDellaPagina(wc, frame, origine) {
    let zoom = 1;
    try { zoom = Number(wc.getZoomFactor()) || 1; } catch (_) {}
    if (origine && nodoDi(frame) === nodoDi(wc.mainFrame)) return { x: origine.x * zoom, y: origine.y * zoom };
    const a = this._area();
    return a ? { x: a.width / 2, y: a.height / 2 } : null;
  }

  // Le voci che cambiano a menu aperto: solo per il menu che quel riquadro ha aperto.
  aggiornaDa(sender, d) {
    if (!d || !idValido(d.id) || pesa(d) > AGGIORNA_MAX_BYTE) return { ok: false };
    const cosa = String(d.cosa || '');
    if (!['correzione', 'inline', 'riga', 'griglia', 'griglia-apri', 'collegamento-apri', 'fuori'].includes(cosa)) return { ok: false };
    const { type: _t, ...dati } = d;
    // L'icona dalla barra arriva in px della pagina: lo strato, a zoom 1, li vuole della vista.
    if (cosa === 'fuori') {
      let zoom = 1;
      try { zoom = (sender && sender.wc && sender.wc.getZoomFactor()) || 1; } catch (_) { zoom = 1; }
      dati.x = (Number(dati.x) || 0) * zoom;
      dati.y = (Number(dati.y) || 0) * zoom;
    }
    const di = (r) => r && r.id === d.id && r.wc === (sender && sender.wc) && r.nodo === nodoDi(sender && sender.frame);
    if (di(this.inArrivo)) { this.inArrivo.coda.push(dati); return { ok: true }; }
    const m = this.menu;
    if (!di(m)) return { ok: false };
    if (!m.pronto) m.coda.push(dati);
    else this._alloStrato('strato:aggiorna', dati);
    return { ok: true };
  }

  chiudiDa(sender, d) {
    if (this.inArrivo && d && this.inArrivo.id === d.id && this.inArrivo.wc === (sender && sender.wc)) {
      this._rispondi(this.inArrivo, { ok: false });
      this.inArrivo = null;
    }
    const m = this.menu;
    if (!m || !d || m.id !== d.id || m.wc !== (sender && sender.wc) || m.nodo !== nodoDi(sender && sender.frame)) return { ok: false };
    // La pagina chiude il suo menu per un gesto che ha visto lei (Esc, un clic sulla pagina): l'attesa parte da qui.
    this.nascondi({ gesto: Date.now() });
    return { ok: true };
  }

  async _apri(r) {
    const c = this.clic;
    if (!c || c.wc !== r.wc) { this._rifiuta(r); return; }
    this.clic = null;
    if (this.menu) this.nascondi();
    const m = { id: r.id, wc: r.wc, frame: r.frame, nodo: r.nodo, cronologia: null, pronto: false, coda: r.coda, rispondi: r.rispondi, dalClic: c.alle };
    this.menu = m;
    // L'icona Incolla sta nella griglia a icone (#2555), fra le icone in vista o dietro il «+».
    const incollaIn = (lista) => (Array.isArray(lista) ? lista : []).find((it) => it && it.$incolla === true);
    const conIncolla = incollaIn(r.menu.items)
      || r.menu.items.reduce((si, it) => si || (it && it.type === 'row' && (incollaIn(it.items) || incollaIn(it.altro && it.altro.items))), null);
    m.campo = conIncolla ? String(conIncolla.$campo || '') : '';
    // Un tasto destro appena aperto Filo trova lo strato ancora in caricamento: lo aspetta, non perde il menu.
    const [impostazioni, cronologia, pronta] = await Promise.all([
      require('./services/handlers').getEffectiveSettings().catch(() => null),
      conIncolla ? comeFilo(this.win, null, { type: msg().GET_CLIPBOARD_HISTORY, campo: m.campo }) : null,
      this._pronta(),
    ]);
    if (this.menu !== m) { this._rispondi(m, { ok: false, chiuso: true }); return; }
    if (!pronta) { this._guasto(m, `non ha finito di caricare entro ${PRONTA_MS} ms`); return; }
    m.cronologia = cronologia && cronologia.ok && Array.isArray(cronologia.items) ? cronologia.items : [];
    const tema = { tema: (impostazioni && impostazioni.theme) || 'system', tokens: (impostazioni && impostazioni.themeTokens) || {} };
    const C = globalThis.SN_CONST;
    const righeSelezione = C && C.righeSelezione ? C.righeSelezione(impostazioni && impostazioni.menuNelloStrato && impostazioni.menuNelloStrato.righeSelezione) : 0;
    if (!this.mostra(r.wc, c.punto, {
      menu: { id: m.id, ...r.menu }, cronologia: conIncolla ? m.cronologia : null, forme: (cronologia && cronologia.forme) || [],
      ...tema, righeSelezione, combinazioni: (impostazioni && impostazioni.combinazioni) || {},
      tastiPresi: globalThis.SN_TASTI.sceltePrese(),
    })) {
      this.menu = null;
      this._rifiuta(m);
      return;
    }
    m.pronto = true;
    setTimeout(() => {
      if (this.menu === m && typeof m.rispondi === 'function') this._guasto(m, `non ha disegnato il menu entro ${DISEGNO_MS} ms`);
    }, DISEGNO_MS).unref?.();
    // Aperto da tastiera: lo strato prende la tastiera, e alla chiusura la ridà alla scheda col fuoco dov'era (#1295).
    if (r.menu.tastiera && this.win && this.win.isFocused()) { try { this.vista.webContents.focus(); } catch (_) {} }
    for (const dati of m.coda.splice(0)) this._alloStrato('strato:aggiorna', dati);
  }

  // Lo strato che non risponde non lascia il tasto destro muto per sempre: il menu nella pagina non c'è più (#1056), quindi
  // la vista si butta e rinasce, l'errore va nel registro del main e l'utente sa che può riprovare.
  _guasto(m, motivo) {
    console.error(`[Filo] strato del menu: ${motivo}; lo ricreo`);
    this._rispondi(m, { ok: false });
    if (this.menu === m) this.nascondi();
    this._butta();
    if (this.win && !this.win.isDestroyed()) {
      setImmediate(() => this._vista());
      let testo = '';
      try { testo = globalThis.SN_I18N.t('menu_strato_guasto'); } catch (_) { testo = ''; }
      try { require('./services/avvisoFinestra').allaCornice(this.win.webContents, { text: testo || 'menu_strato_guasto', opts: { durationSec: 8, key: 'strato-menu-guasto' } }); } catch (_) {}
    }
  }

  _pronta(entroMs = PRONTA_MS) {
    const fine = Date.now() + entroMs;
    return new Promise((fatto) => {
      const guarda = () => {
        if (!this.vista) this._vista();
        if (this.pronta || Date.now() >= fine || !this.win || this.win.isDestroyed()) { fatto(this.pronta); return; }
        setTimeout(guarda, 20);
      };
      guarda();
    });
  }

  _alloStrato(canale, dati) {
    const v = this.vista;
    if (!v || v.webContents.isDestroyed()) return;
    try { v.webContents.send(canale, dati); } catch (_) {}
  }

  _alContent(m, dati) {
    try {
      if (m && m.frame && !m.frame.detached) m.frame.send('filo:broadcast', dati);
    } catch (_) {}
  }

  _voce(m, chiave) {
    const C = globalThis.SN_CLIPBOARD;
    if (!C || typeof chiave !== 'string' || !chiave) return null;
    return (m.cronologia || []).find((v) => C.chiave(v) === chiave) || null;
  }

  // Quello che lo strato chiede al main: vale per il menu a schermo, e dopo un gesto vero sullo strato.
  async _dalloStrato(canale, d) {
    const m = this.menu;
    const a = this.aperto;
    if (!m || !m.pronto || !a || !d || Number(d.seq) !== a.seq || d.id !== m.id) return;
    const ora = Date.now();
    if (ora - this.gestoAlle > GESTO_MS) return;
    const unClic = ora - this.clicAlle <= GESTO_MS;
    const M = msg();
    if (canale === 'strato:tastiera') {
      try { this.vista.webContents.focus(); } catch (_) {}
      return;
    }
    // La rotella fuori da un menu che resta aperto scorre la pagina sotto, come se lo strato non ci fosse.
    if (canale === 'strato:rotella') {
      this._rigiocaRotella(m.wc, a.area, d);
      return;
    }
    if (canale === 'strato:esegui') {
      // Una voce che apre una pagina di Filo la apre col clic dell'utente (handlers/origine.js, filoNegatoAllaPagina).
      if (unClic) require('./services/permessiPagine').gestoSulloStrato(m.wc);
      if (d.inline != null) {
        // «Spiegami di più» su una parola della spiegazione (#2388): arriva il termine, la voce la fa il content script.
        if (typeof d.piu === 'string') {
          const piu = d.piu.trim();
          if (!unClic || !Number.isInteger(d.inline) || !piu || piu.length > TERMINE_MAX) return;
          this._alContent(m, { type: M.STRATO_MENU_ESEGUI, id: m.id, inline: d.inline, piu });
          return;
        }
        const cammino = interi(d.cammino);
        if (!unClic || !Number.isInteger(d.inline) || !cammino) return;
        this._alContent(m, { type: M.STRATO_MENU_ESEGUI, id: m.id, inline: d.inline, cammino, sfondo: d.sfondo === true });
        return;
      }
      if (!Number.isInteger(d.n) || d.n < 0) return;
      const args = Array.isArray(d.args) && pesa(d.args) <= AGGIORNA_MAX_BYTE ? d.args : [];
      const chiude = d.chiude === true;
      const esegui = { type: M.STRATO_MENU_ESEGUI, id: m.id, n: d.n, args, chiude };
      if (!chiude) { this._alContent(m, esegui); return; }
      // Alla pagina non si regala il gesto (patterns/un-clic-vero-dato-a-una-pagina-e-un-gesto-regalato.md): la voce
      // parte col fuoco rimesso alla scheda.
      if (!unClic) return;
      this.nascondi({ dopo: () => this._alContent(m, esegui), gesto: this.clicAlle, resta: d.resta === true });
      return;
    }
    if (canale === 'strato:posto') { this._postoDellaScheda(d.on === true); return; }
    if (!unClic) return;
    if (canale === 'strato:uso') {
      await require('./services/layoutIcone').usata(d.contesto, d.icona, { incognito: !!(this.win && this.win._filoIncognito) });
      return;
    }
    if (canale === 'strato:incolla') {
      let letti = null;
      // Alla pagina va una forma sola: quella del campo, o quella scelta in «Incolla come» (#2557).
      try { letti = await require('./services/copiaUnica').perIncollare({ campo: m.campo, forma: d.forma }, this.win); } catch (_) { letti = null; }
      if (this.menu !== m) return;
      const incolla = { type: M.STRATO_MENU_INCOLLA, id: m.id, testo: '', html: '', immagine: '', ...letti };
      this.nascondi({ dopo: () => this._alContent(m, incolla), gesto: this.clicAlle, resta: d.resta === true });
      return;
    }
    const vista = this.vista && this.vista.webContents;
    // «Copia la spiegazione» (#2388): come il Copia del menu, negli appunti e nella cronologia, poi il menu si chiude.
    if (canale === 'strato:copia') {
      const testo = typeof d.testo === 'string' ? d.testo : '';
      if (!testo.trim() || pesa(testo) > AGGIORNA_MAX_BYTE) return;
      await comeFilo(this.win, vista, { type: M.COPY_TEXT_TO_CLIPBOARD, text: testo });
      if (this.menu === m) this.nascondi({ gesto: this.clicAlle });
      return;
    }
    const voce = this._voce(m, d.chiave);
    if (canale === 'strato:scegli' && voce) {
      await comeFilo(this.win, vista, { type: M.PUSH_CLIPBOARD_ENTRY, entry: voce, via: 'cronologia' });
      if (this.menu === m) this.nascondi({ dopo: () => this._alContent(m, { type: M.STRATO_MENU_INCOLLA, id: m.id, voce }), gesto: this.clicAlle });
      return;
    }
    if (canale === 'strato:togli' && voce) {
      const C = globalThis.SN_CLIPBOARD;
      m.cronologia = m.cronologia.filter((v) => C.chiave(v) !== d.chiave);
      m.tolte = (m.tolte || new Map()).set(d.chiave, voce);
      await comeFilo(this.win, vista, { type: M.REMOVE_CLIPBOARD_ENTRY, entry: voce });
      return;
    }
    if (canale === 'strato:rimetti') {
      const tolta = m.tolte && m.tolte.get(d.chiave);
      if (!tolta) return;
      m.tolte.delete(d.chiave);
      m.cronologia = [...m.cronologia, tolta];
      await comeFilo(this.win, vista, { type: M.PUT_BACK_CLIPBOARD_ENTRY, entry: tolta, posto: d.posto });
      return;
    }
    if (canale === 'strato:svuota') {
      m.cronologia = [];
      await comeFilo(this.win, vista, { type: M.CLEAR_CLIPBOARD_HISTORY });
    }
  }

  // Un gesto fuori dal menu lo chiude. Il giro di rotella passa anche alla pagina, prima di chiudere, così non se ne
  // perde uno (#1054.2); un tasto destro altrove apre lì il menu nuovo, rigiocato sulla scheda come nella pagina.
  _fuori(dati) {
    const a = this.aperto || this.saluto;
    if (!a || !dati || Number(dati.seq) !== a.seq) return;
    const { wc: sotto, area } = a;
    if (dati.rotella && Date.now() - this.gestoAlle <= GESTO_MS) this._rigiocaRotella(sotto, area, dati.rotella);
    this.nascondi({ gesto: this.clicAlle || Date.now() });
    if (riapreIlMenu(dati.clic) && Date.now() - this.clicAlle <= GESTO_MS) this._rigiocaDestro(sotto, dati.clic);
  }

  // Lo stesso giro di rotella, alla scheda: per il menu che resta aperto e per quello che si chiude (#1054.2).
  _rigiocaRotella(wc, area, d) {
    const q = d ? puntoNellArea({ x: d.x, y: d.y }, area) : null;
    const delta = (v) => (Number.isFinite(Number(v)) ? Math.max(-10000, Math.min(10000, Number(v))) : 0);
    if (!q || !wc || wc.isDestroyed()) return;
    try { wc.sendInputEvent({ type: 'mouseWheel', x: q.x, y: q.y, deltaX: -delta(d.dx), deltaY: -delta(d.dy), canScroll: true }); } catch (_) {}
  }

  _rigiocaDestro(wc, p) {
    let davanti = null;
    try { davanti = this.schedaAttiva(); } catch (_) { davanti = null; }
    const area = this._area();
    const q = davanti === wc && !wc.isDestroyed() ? puntoNellArea(p, area) : null;
    if (!q) return;
    try {
      wc.sendInputEvent({ type: 'mouseDown', x: q.x, y: q.y, button: 'right', clickCount: 1 });
      wc.sendInputEvent({ type: 'mouseUp', x: q.x, y: q.y, button: 'right', clickCount: 1 });
    } catch (_) {}
  }

  // Un'icona trascinata dalla fila dello strato verso la barra laterale (#1434): i px dello strato sono quelli della scheda.
  _versoLaBarra(d) {
    const m = this.menu;
    const barra = this.barra();
    const s = m && this.scheda(m.wc);
    if (!m || !m.pronto || !barra || !s || !d || Date.now() - this.gestoAlle > GESTO_MS) return { ok: false };
    const fase = String(d.fase || '');
    if (!['inizio', 'sopra', 'posa', 'fine'].includes(fase)) return { ok: false };
    const num = (v) => (v == null || !Number.isFinite(Number(v)) ? null : Number(v));
    const dati = { fase, id: String(d.id || ''), menuSinistra: num(d.menuSinistra), x: num(d.x), y: num(d.y) };
    try { return barra.dallaScheda(dati, s.id, { zoom: 1 }); } catch (_) { return { ok: false }; }
  }

  // Il menu di un'icona (#2556): blocca, combinazione di tasti, e i tasti che servono a sceglierla.
  async _dellIcona(d) {
    // Chiuso il menu mentre una riga ascoltava, i tasti già scritti arrivano un attimo dopo e valgono lo stesso.
    const c = this.ascoltavaChiuso;
    if (c && d && d.op === 'combinazione' && d.chiudendo === true && Number(d.seq) === c.seq && d.id === c.id) {
      this.ascoltavaChiuso = null;
      if (Date.now() - c.alle <= GESTO_MS) return this._combinazione(d);
    }
    const m = this.menu;
    const a = this.aperto;
    if (!m || !m.pronto || !a || !d || Number(d.seq) !== a.seq || d.id !== m.id) return { ok: false };
    if (d.op === 'registra' && d.attivo !== true) { this._registra(false); return { ok: true }; }
    // L'ascolto aperto da un clic si rinnova da sé finché la riga ascolta.
    if (d.op === 'registra' && staRegistrandoTasti(this.vista && this.vista.webContents)) { this._registra(true); return { ok: true }; }
    if (Date.now() - this.clicAlle > GESTO_MS) return { ok: false };
    const incognito = !!(this.win && this.win._filoIncognito);
    try {
      if (d.op === 'registra') { this._registra(true); return { ok: true }; }
      if (d.op === 'combinazione') return await this._combinazione(d);
      if (d.op === 'blocca') return await require('./iconaDelMenu').blocca(String(d.icona || ''), d.si === true, { incognito });
    } catch (e) { console.warn('[Filo] menu dell\'icona:', e && e.message ? e.message : e); }
    return { ok: false };
  }

  async _combinazione(d) {
    try {
      const r = await require('./iconaDelMenu').assegna(d.azione, d.valore, { incognito: !!(this.win && this.win._filoIncognito) });
      // Il menu si sta chiudendo: il perché di un rifiuto non ha più la sua riga.
      if (r && !r.ok && r.testo && d.chiudendo === true) require('./combinazioni').cenno(this.win, r.testo);
      return r;
    } catch (e) { console.warn('[Filo] menu dell\'icona:', e && e.message ? e.message : e); }
    return { ok: false };
  }

  _registra(attivo) {
    const wc = this.vista && !this.vista.webContents.isDestroyed() ? this.vista.webContents : null;
    if (!wc || (!attivo && !staRegistrandoTasti(wc))) return;
    registraTasti(wc, attivo);
    if (attivo) { try { wc.focus(); } catch (_) {} }
  }

  // Il punto della fila dove nascerà la scheda di «Apri in una scheda» (#2556): lo segna la cornice.
  _postoDellaScheda(on) {
    if (!!this.postoAcceso === on) return;
    this.postoAcceso = on;
    try { if (this.win && !this.win.isDestroyed()) this.win.webContents.send('shell:posto-scheda', { on }); } catch (_) {}
  }

  // Un'icona trascinata dalla barra verso il menu aperto: un gesto dell'utente che il main ha visto, nella barra.
  gestoDallaBarra() {
    if (this.aperto) this.gestoAlle = Date.now();
  }

  mostra(wc, punto, dati = {}) {
    if (!wc || wc.isDestroyed() || !this.win || this.win.isDestroyed()) return false;
    let davanti = null;
    try { davanti = this.schedaAttiva(); } catch (_) { davanti = null; }
    const area = davanti === wc ? this._area() : null;
    const p = puntoNellArea(punto, area);
    if (!p) return false;
    const vista = this._vista();
    if (!vista || !this.pronta) return false;
    this._segui(wc);
    this._finitoIlSaluto();
    const aveva = conPannelli(this.aperto);
    this.aperto = { wc, punto: p, area, seq: ++this.seq, pannelli: [] };
    if (aveva) this._avvisaZone();
    vista.setBounds(area);
    this.inCima();
    vista.setVisible(true);
    try { this.copre(wc); } catch (_) {}
    // Lo strato copre la scheda: per lei il puntatore è uscito, o terrebbe il passaggio sul pezzo cliccato (il fumetto
    // col suo title tolto, l'hover) finché lo strato resta aperto (#1055.1).
    try { wc.sendInputEvent({ type: 'mouseLeave', x: p.x, y: p.y }); } catch (_) {}
    try { vista.webContents.send('strato:mostra', { ...dati, seq: this.aperto.seq, x: p.x, y: p.y, w: area.width, h: area.height }); } catch (_) {}
    return true;
  }

  // `dopo`: l'azione scelta, consegnata quando la tastiera è già tornata alla scheda e prima che il menu si dica chiuso.
  // `gesto`: quando l'utente ha chiesto la chiusura (Esc, un clic fuori o su una voce); senza, la chiusura non l'ha
  // chiesta lui (fuoco perso, schermo intero, un'altra scheda) e non è un'attesa da misurare (#3181).
  // Decide solo dove va Esc: con una spiegazione aperta allo strato, che chiude lei (e, se non c'è più, il menu).
  _spiegazione(dati) {
    this.spiegazioneAperta = !!(dati && dati.aperta === true && this.aperto && Number(dati.seq) === this.aperto.seq);
  }

  // `resta`: il menu è chiuso a tutti gli effetti, ne resta per un attimo la sola immagine con la conferma dell'icona
  // (#3136): l'azione e la tastiera non la aspettano, e un clic sopra la toglie come un clic fuori dal menu.
  nascondi({ dopo = null, gesto = 0, resta = false } = {}) {
    const m = this.menu;
    const eraAperto = this.aperto;
    this.menu = null;
    this.spiegazioneAperta = false;
    const ascoltava = this.vista && !this.vista.webContents.isDestroyed() && staRegistrandoTasti(this.vista.webContents);
    this.ascoltavaChiuso = ascoltava && m && this.aperto ? { id: m.id, seq: this.aperto.seq, alle: Date.now() } : null;
    this._registra(false);
    this._postoDellaScheda(false);
    this._rispondi(m, { ok: false, chiuso: true });
    if (this.aperto) {
      const sotto = this.aperto.wc;
      const aveva = conPannelli(this.aperto);
      this.aperto = null;
      if (aveva) this._avvisaZone();
      const vista = this.vista;
      if (vista && !vista.webContents.isDestroyed()) {
        const aveva = this._haTastiera();
        if (resta) this._saluta(eraAperto);
        else this._spegni();
        if (gesto) TempiRisposta.misura('strato', 'menu', 'chiudi', gesto, { incognito: !!(this.win && this.win._filoIncognito), sotto });
        if (aveva) this._restituisci();
      }
    } else if (this.saluto) this._spegni();
    if (typeof dopo === 'function') { try { dopo(); } catch (_) {} }
    if (m) this._alContent(m, { type: msg().STRATO_MENU_CHIUSO, id: m.id });
  }

  _saluta({ wc, area, seq }) {
    this._finitoIlSaluto();
    this.saluto = { wc, area, seq, tempo: setTimeout(() => this._spegni(), globalThis.SN_DISPOSIZIONE_ICONE.RESTA_MS) };
  }

  _finitoIlSaluto() {
    if (this.saluto) clearTimeout(this.saluto.tempo);
    this.saluto = null;
  }

  _spegni() {
    this._finitoIlSaluto();
    const vista = this.vista;
    if (!vista || vista.webContents.isDestroyed()) return;
    vista.setVisible(false);
    vista.setBounds({ x: 0, y: 0, width: 0, height: 0 });
    try { vista.webContents.send('strato:via'); } catch (_) {}
  }

  // Un'altra scheda davanti, o nessuna, chiude. La stessa con l'area cambiata no: chi accorcia la finestra non annulla il
  // menu (#500), lo strato prende la nuova area e il menu rientra da sé.
  posa() {
    let davanti = null;
    try { davanti = this.schedaAttiva(); } catch (_) { davanti = null; }
    // Un menu ancora in arrivo (lo strato che carica) su una scheda che non è più davanti: chiuso dall'utente prima di
    // comparire (#1055.1).
    if (!this.aperto) {
      if (this.saluto && davanti !== this.saluto.wc) this._spegni();
      if (this.menu && !this.menu.pronto && davanti !== this.menu.wc) this.nascondi();
      return;
    }
    const area = this._area();
    if (davanti !== this.aperto.wc || !area) { this.nascondi(); return; }
    if (!stessaArea(area, this.aperto.area)) {
      this.aperto.area = area;
      this.aperto.punto = puntoNellArea(this.aperto.punto, area);
      const vista = this.vista;
      if (vista && !vista.webContents.isDestroyed()) vista.setBounds(area);
      if (conPannelli(this.aperto)) this._avvisaZone();
    }
    this.inCima();
  }

  // Sopra tutto tranne la barra laterale: la sua striscia sul bordo e il pannello aperto restano raggiungibili a menu
  // aperto, come col menu nella pagina (#871).
  inCima() {
    if (!this.aperto || !this.vista || this.vista.webContents.isDestroyed()) return;
    const cv = this.win.contentView;
    let barra = null;
    try { barra = this.barra(); } catch (_) { barra = null; }
    const sopra = barra && barra.vista && !barra.vista.webContents.isDestroyed() ? barra.vista : null;
    const figli = () => cv.children || [];
    const mia = figli().indexOf(this.vista);
    const suaPrima = sopra ? figli().indexOf(sopra) : -1;
    const giusto = sopra && suaPrima >= 0
      ? mia === figli().length - 2 && suaPrima === figli().length - 1
      : mia === figli().length - 1;
    if (giusto) return;
    cv.addChildView(this.vista);
    if (sopra && suaPrima >= 0) cv.addChildView(sopra);
  }

  // Esc chiude lo strato prima di ogni altro uso del tasto (schermo intero compreso), da qualunque vista arrivi. A menu
  // aperto le frecce, Invio e il tasto singolo di un'icona sono del menu (#2555), come in un menu del sistema: lo strato
  // prende la tastiera e riceve il tasto; alla chiusura la tastiera torna alla scheda.
  tasto(input) {
    if (!this.aperto || !input || input.type !== 'keyDown') return false;
    // Chi sceglie una combinazione dal menu di un'icona riceve ogni tasto, Esc compreso: annulla la scelta, non il menu.
    if (this.vista && staRegistrandoTasti(this.vista.webContents)) return false;
    if (input.key === 'Escape' || input.code === 'Escape') {
      // L'Esc passato qui sotto torna dallo strato stesso: lì lo decide lui.
      if (this.escAlloStrato && Date.now() - this.escAlloStrato < 1000) { this.escAlloStrato = 0; return false; }
      if (this.spiegazioneAperta && this.vista && !this.vista.webContents.isDestroyed()) {
        this.spiegazioneAperta = false;
        this.escAlloStrato = Date.now();
        try {
          const wc = this.vista.webContents;
          wc.focus();
          wc.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
          wc.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
          return true;
        } catch (_) { /* lo strato non risponde: Esc chiude il menu, come sempre */ }
      }
      this.nascondi({ gesto: Date.now() });
      return true;
    }
    if (input.control || input.meta || input.alt) return false;
    const k = String(input.key || '');
    if (!TASTI_DEL_MENU.has(k) && !/^[a-z0-9]$/i.test(k)) return false;
    if (!this.vista || this.vista.webContents.isDestroyed() || this._haTastiera()) return false;
    try {
      const wc = this.vista.webContents;
      const keyCode = TASTI_DEL_MENU.get(k) || k;
      const modifiers = input.shift ? ['shift'] : [];
      wc.focus();
      wc.sendInputEvent({ type: 'keyDown', keyCode, modifiers });
      wc.sendInputEvent({ type: 'keyUp', keyCode, modifiers });
    } catch (_) { return false; }
    return true;
  }

  // I pannelli del menu aperto in px della finestra: la pila degli avvisi sta sotto lo strato e lì si nasconde, coi tempi
  // fermi, come sotto il menu nella pagina (#1288, #1719). Le forme le controlla chi le usa.
  zone() {
    const a = this.aperto;
    if (!conPannelli(a) || !a.area) return [];
    let z = 1;
    try { z = this.vista.webContents.getZoomFactor() || 1; } catch (_) { z = 1; }
    return a.pannelli.map((q) => ({ x: a.area.x + q.x * z, y: a.area.y + q.y * z, w: q.w * z, h: q.h * z }));
  }

  _pannelli(dati) {
    const a = this.aperto;
    if (!a || !dati || Number(dati.seq) !== a.seq) return;
    const n = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : NaN);
    a.pannelli = (Array.isArray(dati.zone) ? dati.zone : []).slice(0, 32)
      .map((q) => ({ x: n(q && q.x), y: n(q && q.y), w: n(q && q.w), h: n(q && q.h) }))
      .filter((q) => [q.x, q.y, q.w, q.h].every(Number.isFinite) && q.w > 0 && q.h > 0);
    this._avvisaZone();
  }

  _avvisaZone() {
    try { this.zoneCambiate(); } catch (_) {}
  }

  stato() {
    const a = this.aperto;
    return {
      pronta: this.pronta,
      aperto: !!a,
      punto: a ? { ...a.punto } : null,
      area: a ? { ...a.area } : null,
      scheda: a ? a.wc.id : null,
      vista: this.vista && !this.vista.webContents.isDestroyed() ? this.vista.webContents.id : null,
    };
  }

  _area() {
    let b = null;
    try { b = this.area(); } catch (_) { b = null; }
    return b && b.width > 0 && b.height > 0 ? { x: b.x, y: b.y, width: b.width, height: b.height } : null;
  }

  _haTastiera() {
    try { return WebContents.getFocusedWebContents() === this.vista.webContents; } catch (_) { return false; }
  }

  _restituisci() {
    if (!this.win || this.win.isDestroyed() || !this.win.isFocused()) return;
    let wc = null;
    try { wc = this.schedaAttiva(); } catch (_) { wc = null; }
    if (wc && !wc.isDestroyed()) { try { wc.focus(); } catch (_) {} }
  }

  // Scheda chiusa, renderer morto, documento nuovo: quello che stava sotto il punto non c'è più.
  _segui(wc) {
    if (this.seguite.has(wc)) return;
    this.seguite.add(wc);
    const via = () => { if (this.aperto && this.aperto.wc === wc) this.nascondi(); };
    wc.once('destroyed', via);
    wc.on('render-process-gone', via);
    wc.on('did-start-navigation', (_e, _url, inPagina, principale) => { if (principale && !inPagina) via(); });
  }

  _vista() {
    if (this.vista && !this.vista.webContents.isDestroyed()) return this.vista;
    if (!this.win || this.win.isDestroyed()) return null;
    const { WebContentsView } = require('electron');
    const vista = new WebContentsView({
      webPreferences: {
        preload: path.join(__dirname, '..', 'preload', 'strato-menu-preload.js'),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        spellcheck: false,
        backgroundThrottling: false,
      },
    });
    vista.setBackgroundColor('#00000000');
    vista.setVisible(false);
    vista.setBounds({ x: 0, y: 0, width: 0, height: 0 });
    this.vista = vista;
    this.pronta = false;
    const wc = vista.webContents;
    wc.setWindowOpenHandler(() => ({ action: 'deny' }));
    wc.on('will-navigate', (e) => e.preventDefault());
    collegaScorciatoie(wc, this.win);
    wc.on('before-input-event', (e, input) => { if (this.tasto(input)) e.preventDefault(); });
    // Il gesto vero sullo strato lo vede il main: è quello che fa valere una voce, non quello che la pagina dichiara.
    wc.on('input-event', (_e, input) => {
      const t = input && input.type;
      this.gestoAlle = Date.now();
      if (t === 'mouseDown' || t === 'mouseUp' || t === 'keyDown' || t === 'rawKeyDown') this.clicAlle = this.gestoAlle;
    });
    wc.on('ipc-message', (_e, canale, dati) => {
      // Un clic fuori dal menu chiude e basta: lo strato copre la scheda, e alla pagina sotto non arriva.
      if (canale === 'strato:disegnato') { this.disegnato(dati); return; }
      if (canale === 'strato:fuori') { this._fuori(dati); return; }
      if (canale === 'strato:spiegazione') { this._spiegazione(dati); return; }
      if (canale === 'strato:zone') { this._pannelli(dati); return; }
      // Le ricerche nel menu e nella cronologia degli appunti, per i contatori (#1461): solo numeri ed esiti, per la
      // finestra di questo strato. Lo strato nomina solo questi due pannelli.
      if (canale === 'strato:conta') {
        const d = dati && typeof dati === 'object' ? dati : {};
        const incognito = !!(this.win && this.win._filoIncognito);
        // I gesti del menu (#1471): il main ne prende solo le chiavi e le voci dei loro elenchi.
        if (d.misura === 'gesto') {
          const C = globalThis.SN_CONTATORI;
          const g = String(d.gesto || '');
          try { if (C && C.GESTI_DALLE_PAGINE.includes(g)) globalThis.SN_CONTATORI_MAIN?.gesto(g, d, { incognito }); } catch (_) {}
          return;
        }
        const n = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
        const pannello = d.pannello === 'tasto-destro' ? 'tasto-destro' : 'incolla';
        try {
          globalThis.SN_CONTATORI_MAIN?.ricerca(pannello, { esito: String(d.esito || ''), attesaMs: n(d.attesaMs), posizione: n(d.posizione) }, { incognito });
        } catch (_) {}
        return;
      }
      if (/^strato:(esegui|incolla|scegli|togli|rimetti|svuota|tastiera|rotella|copia|uso|posto)$/.test(canale)) this._dalloStrato(canale, dati).catch(() => {});
    });
    try { wc.ipc.handle('strato:barra', (_e, dati) => this._versoLaBarra(dati)); } catch (_) {}
    try { wc.ipc.handle('strato:icona', (_e, dati) => this._dellIcona(dati)); } catch (_) {}
    wc.once('did-finish-load', () => {
      // I px dello strato devono essere quelli del punto: uno zoom rimasto sull'host «menu» li sposterebbe.
      try { wc.setZoomFactor(1); } catch (_) {}
      this.pronta = true;
    });
    wc.on('render-process-gone', () => {
      const aveva = conPannelli(this.aperto);
      this.aperto = null;
      if (aveva) this._avvisaZone();
      this._butta();
      setImmediate(() => this._vista());
    });
    // Carica FUORI dalla finestra (ci entra alla prima apertura): dentro si prenderebbe la tastiera di chi scrive.
    wc.loadURL(INDIRIZZO);
    return vista;
  }

  _butta() {
    const vista = this.vista;
    this.vista = null;
    this.pronta = false;
    this.aperto = null;
    this._finitoIlSaluto();
    if (!vista) return;
    try { if (this.win && !this.win.isDestroyed()) this.win.contentView.removeChildView(vista); } catch (_) {}
    try { if (!vista.webContents.isDestroyed()) vista.webContents.close(); } catch (_) {}
  }
}

module.exports = { StratoDelMenu, puntoNellArea, riapreIlMenu, INDIRIZZO, DISEGNO_MS };
