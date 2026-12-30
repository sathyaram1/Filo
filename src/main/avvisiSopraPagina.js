// Vista che mostra gli avvisi della barra sopra le schede (#588.5), una per finestra, nata al primo avviso.
// Il modello (tetto, tempi, azioni) resta in shell.js: qui posa, clic, tasto destro e gesti del vuoto
// rigirati alla scheda. Regole: patterns/la-shell-non-disegna-sopra-la-pagina.md

const path = require('node:path');
const { collegaScorciatoie } = require('./shortcuts');
const { VuotoDellaVista } = require('./vuotoDellaVista');

const NOME_VAR = /^--[a-z][a-z0-9-]*$/;
const AZIONE = /^(chiudi|\d{1,2})$/;
const PILA = /^(apri|riduci|chiudi-tutti)$/;
const ID_SCARICAMENTO = /^[A-Za-z0-9-]{1,64}$/;

const ICONA = /^[a-z][A-Za-z]{0,30}$/;
// L'azione dalla home su una carta della colonna (#2390): quelle della vista, «apri» il sito da cui è nata, e
// «assorbi» (la home ha già la carta).
const AZIONE_HOME = /^(chiudi|assorbi|apri|\d{1,2})$/;

const testo = (v) => (typeof v === 'string' ? v : String(v == null ? '' : v));
const lato = (v) => Math.max(0, Math.min(10000, Math.round(Number(v) || 0)));
const coord = (v) => Math.max(-10000, Math.min(10000, Math.round(Number(v) || 0)));
const icona = (v) => (ICONA.test(testo(v)) ? testo(v) : '');
const sito = (v) => (/^https?:\/\//i.test(testo(v)) ? testo(v) : '');
function condiviso(nome, file) {
  if (!globalThis[nome]) require(path.join(__dirname, '..', 'shared', file));
  return globalThis[nome];
}
// Il verbo dichiarato da un'azione, se l'elenco unico lo conosce: decide la sua icona nel tasto destro (#2555.2).
const verbi = (c) => (Array.isArray(c.verbi) ? c.verbi : []).slice(0, 20).map((v) => {
  const V = condiviso('SN_DISPOSIZIONE_ICONE', 'disposizioneIcone.js').VERBI;
  return Object.prototype.hasOwnProperty.call(V, testo(v)) ? testo(v) : '';
});

// L'SVG dell'icona lo scrive il main dalla libreria: la vista non carica script d'altre origini.
function svgIcona(nome) {
  if (!nome) return '';
  try {
    if (!globalThis.SN_ICONS) require('../shared/icons.js');
    const I = globalThis.SN_ICONS;
    const f = I && Object.prototype.hasOwnProperty.call(I, nome) ? I[nome] : null;
    const svg = typeof f === 'function' ? f(16) : '';
    return typeof svg === 'string' && svg.startsWith('<svg') ? svg : '';
  } catch (_) { return ''; }
}

// Lo stato arriva dalla shell: se ne tengono solo le forme attese, senza tagliare i testi.
function pulisci(stato) {
  const carte = (Array.isArray(stato && stato.carte) ? stato.carte : [])
    .filter((c) => c && typeof c === 'object' && c.id)
    .map((c) => ({
      id: testo(c.id),
      testo: testo(c.testo),
      azioni: (Array.isArray(c.azioni) ? c.azioni : []).map(testo),
      verbi: verbi(c),
      chiusa: c.chiusa === true,
      indirizzo: sito(c.indirizzo),
      trascina: ID_SCARICAMENTO.test(testo(c.trascina)) ? testo(c.trascina) : '',
      icona: icona(c.icona),
    }));
  const CH = condiviso('SN_CARTE_HOME', 'carteHome.js');
  const colonna = (Array.isArray(stato && stato.colonna) ? stato.colonna : [])
    .filter((c) => c && typeof c === 'object' && c.id)
    .map((c) => ({
      id: testo(c.id),
      testo: testo(c.testo),
      azioni: (Array.isArray(c.azioni) ? c.azioni : []).map(testo),
      verbi: verbi(c),
      indirizzo: sito(c.indirizzo),
      icona: icona(c.icona),
      titolo: testo(c.titolo).slice(0, 80),
      carta: CH.cartaDiAvviso(testo(c.carta)),
      vola: Math.max(0, Math.round(Number(c.vola) || 0)),
    }));
  const altre = Math.max(0, Math.min(100000, Math.round(Number(stato && stato.altre) || 0)));
  const aperta = !!(stato && stato.aperta === true);
  const vars = {};
  const dati = stato && stato.tema && stato.tema.vars;
  if (dati && typeof dati === 'object') {
    for (const [k, v] of Object.entries(dati)) {
      if (NOME_VAR.test(k) && typeof v === 'string') vars[k] = v;
    }
  }
  const viste = (Array.isArray(stato && stato.viste) ? stato.viste : carte)
    .filter((c) => c && typeof c === 'object' && c.id && !c.chiusa)
    .map((c) => ({ id: testo(c.id), testo: testo(c.testo), indirizzo: sito(c.indirizzo), tipo: testo(c.tipo) }));
  return { carte, altre, aperta, tema: { vars }, colonna, viste };
}

// #1288 — fra la pila e la riga per scrivere che la spinge resta un respiro (uno solo, in SN_AVVISI); sotto l'altezza di una carta la pila spinta non si vede più e aspetta. Una pagina dice al massimo ZONE_MAX zone.
const MARGINE_ZONE = condiviso('SN_AVVISI', 'avvisiTempo.js').MARGINE_SOPRA_RIGA;
const CARTA_MINIMA = 72;
const ZONE_MAX = 32;
function zoneValide(zone) {
  const n = (v) => Math.max(-100000, Math.min(100000, Math.round(Number(v) || 0)));
  return (Array.isArray(zone) ? zone : []).slice(0, ZONE_MAX)
    .filter((z) => z && typeof z === 'object')
    .map((z) => ({ x: n(z.x), y: n(z.y), w: Math.max(0, n(z.w)), h: Math.max(0, n(z.h)), modo: z.modo === 'spinge' ? 'spinge' : 'copre' }))
    .filter((z) => z.w > 0 && z.h > 0);
}

// Le home di questa finestra (anche quella tenuta pronta per la prossima scheda nuova).
function homeDi(win) {
  const tm = win && !win.isDestroyed?.() ? win._filoTabs : null;
  if (!tm) return [];
  let viste = [];
  try { viste = require('./tabs/riservaNuovaScheda').vistePerAnnunci(tm); } catch (_) { viste = []; }
  return viste.filter(({ wc }) => {
    try { return wc && !wc.isDestroyed() && /^filo:\/\/newtab\//i.test(wc.getURL() || ''); } catch (_) { return false; }
  });
}

class AvvisiSopraPagina {
  // schedaAttiva: la WebContentsView della scheda in primo piano (o null). sottoIlVuoto: quello che l'utente vede
  // sotto (l'avviso del sito quando la copre), dove vanno i gesti del vuoto.
  // dopoInCima: chi deve restare sopra anche agli avvisi (la conferma aperta) ci torna. zoneSopra: i pannelli del menu
  // nello strato sopra la scheda, in px della finestra ({ x, y, w, h }).
  constructor(win, { alto = () => 0, restituisciTastiera = () => {}, schedaAttiva = () => null, sottoIlVuoto = null, dopoInCima = () => {}, zoneSopra = () => [] } = {}) {
    this.win = win;
    this.zoneSopra = zoneSopra;
    this.sottoIlVuoto = sottoIlVuoto;
    this.dopoInCima = dopoInCima;
    this.alto = alto;
    this.restituisciTastiera = restituisciTastiera;
    this.schedaAttiva = schedaAttiva;
    this.vista = null;
    this.pronta = false;
    this.stato = { carte: [], altre: 0, aperta: false, tema: { vars: {} }, colonna: [] };
    this.firmaColonna = '[]';
    this.misura = { w: 0, h: 0 };
    this.posti = new Map();
    this.partenze = new Map();
    this.altezza = 0;
    this.larghezza = 0;
    this.riserve = new WeakMap();
    this.zone = new WeakMap();
    this.sopraVista = false;
    this.nascosta = false;
    this.pausaInviata = 'false:false';
    this.suggerimento = false;
    this.vuoto = new VuotoDellaVista({
      vista: () => this.vista,
      scheda: () => this._sottoIlVuoto(),
      canale: 'avvisi:cursore',
      primaDelClic: () => this.restituisciTastiera(),
    });
    if (win && typeof win.once === 'function') win.once('closed', () => this._butta());
  }

  aggiorna(stato) {
    this.stato = pulisci(stato);
    this._partenze();
    this._nelFilo(this.stato.viste);
    this._allaHome();
    if (!this.stato.carte.length) {
      if (this.vista) { this._invia(); this.posa(); }
      return;
    }
    if (!this._vista()) return;
    this._invia();
  }

  // Da dove vola una carta che passa nella colonna della home (#3927): il posto e la misura che ha adesso sullo schermo,
  // nei punti della scheda davanti. Si legge una volta, prima che la pila si richiuda; una carta che non si vedeva non ne
  // ha uno, e non vola.
  _partenze() {
    const ora = new Map();
    for (const c of this.stato.colonna) {
      if (!this.partenze.has(c.id)) ora.set(c.id, c.vola ? this._postoNellaScheda(c.id) : null);
      else ora.set(c.id, this.partenze.get(c.id));
      const da = ora.get(c.id);
      if (da) c.da = da;
    }
    this.partenze = ora;
  }

  _postoNellaScheda(id) {
    const p = this.posti.get(id);
    const scheda = this._schedaViva();
    if (!p || !p.w || !p.h || !this.altezza || !this.vista || !scheda) return null;
    const v = this.vista.getBounds();
    const s = scheda.getBounds();
    let z = 1;
    try { z = scheda.webContents.getZoomFactor() || 1; } catch (_) { z = 1; }
    const x = v.x + v.width - p.dx - p.w;
    // In una pila più alta della finestra la carta può stare oltre la cima che si vede.
    const y = Math.max(v.y, v.y + v.height - p.dy - p.h);
    return { x: (x - s.x) / z, y: (y - s.y) / z, w: p.w / z, h: p.h / z };
  }

  // #2390 — la colonna della home è della finestra: ogni sua home la riceve quando cambia.
  _allaHome() {
    const firma = JSON.stringify(this.stato.colonna);
    if (firma === this.firmaColonna) return;
    this.firmaColonna = firma;
    const M = globalThis.SN_MSG && globalThis.SN_MSG.MSG;
    if (!M) return;
    const { spingiAllaScheda } = require('./services/impostazioniPerOrigine');
    for (const { wc, inVista } of homeDi(this.win)) {
      try { spingiAllaScheda(wc, { type: M.AVVISI_COLONNA, carte: this.stato.colonna }, { inVista }); } catch (_) {}
    }
  }

  // Chi è la home che chiede: una di questa finestra, o nessuna.
  dellaFinestra(wc) {
    return homeDi(this.win).some((v) => v.wc === wc);
  }

  colonna() { return this.stato.colonna; }

  // Un gesto dalla home su una carta della colonna: lo fa la shell, come il clic sulla vista. Il sito da aprire è
  // quello che la shell ha dato alla carta, non uno scritto da chi chiede.
  azioneDallaHome(id, azione) {
    const i = testo(id);
    const a = testo(azione);
    const carta = this.stato.colonna.find((c) => c.id === i);
    if (!AZIONE_HOME.test(a) || !carta) return false;
    if (!this.win || this.win.isDestroyed()) return false;
    if (a === 'apri') return this._apriSito(carta.indirizzo);
    try { this.win.webContents.send('avvisi:azione', { id: i, azione: a }); } catch (_) { return false; }
    return true;
  }

  _apriSito(indirizzo) {
    if (!sito(indirizzo)) return false;
    try { this.win._filoTabs.openTab(indirizzo); } catch (_) { return false; }
    return true;
  }

  // Ogni carta della pila, nell'angolo, nella colonna della home o fuori come notifica del sistema, o il cui testo
  // cambia, è un avviso: entra nel filo da qui, chiunque l'abbia mandato (#1561). Una rinnovata con lo stesso testo no.
  _nelFilo(carte) {
    const prima = this.viste || new Map();
    const ora = new Map();
    for (const c of carte) {
      if (c.chiusa) continue;
      ora.set(c.id, c.testo);
      if (prima.get(c.id) === c.testo) continue;
      try { require('./services/accaduti').avvisoInCornice(c.testo, { incognito: !!(this.win && this.win._filoIncognito), url: c.indirizzo, tipo: c.tipo }); } catch (_) {}
    }
    this.viste = ora;
  }

  // Chiamata dal layout delle schede (ridimensionamenti, schede nuove, schermo intero).
  posa() {
    const vista = this.vista;
    if (!vista || vista.webContents.isDestroyed() || !this.win || this.win.isDestroyed()) return;
    const [W, H] = this.win.getContentSize();
    const w = Math.min(this.misura.w, W);
    const alta = (fondo) => Math.min(this.misura.h, Math.max(0, fondo - this.alto()));
    // #1288 — la riga per scrivere di Filo spinge la pila sopra di sé; menu e riquadri le stanno sopra: lì si nasconde.
    const zone = this._zoneInFinestra();
    const tocca = (z, fondo, h) => z.x < W && z.r > W - w && z.y < fondo && z.b > fondo - h;
    let fondo = H;
    for (let giro = 0; giro < 8; giro++) {
      const sotto = zone.find((z) => z.modo === 'spinge' && tocca(z, fondo, alta(fondo)));
      if (!sotto) break;
      fondo = Math.floor(sotto.y) - MARGINE_ZONE;
    }
    const h = alta(fondo);
    const coperta = zone.some((z) => z.modo === 'copre' && tocca(z, fondo, h));
    // Spinta in su non ci sta più nemmeno una carta: aspetta nascosta, come sotto un menu.
    const stretta = fondo < H && h < Math.min(this.misura.h, CARTA_MINIMA);
    this._nascostaDaFilo(!!this.stato.carte.length && !!w && (coperta || stretta));
    if (!this.stato.carte.length || !w || !h || coperta || stretta) {
      vista.setVisible(false);
      vista.setBounds({ x: 0, y: 0, width: 0, height: 0 });
      this._nascondiSuggerimento();
      this.altezza = 0;
      this._riserva(0);
      return;
    }
    vista.setBounds({ x: W - w, y: fondo - h, width: w, height: h });
    this._inCima();
    vista.setVisible(true);
    this.altezza = h;
    this._riserva(H - fondo + h);
    const sotto = this._sottoIlVuoto();
    if (sotto) this.vuoto.segui(sotto.webContents);
  }

  // L'angolo in basso a destra è uno: gli avvisi di Filo dentro la scheda attiva salgono sopra la pila della barra
  // (--filo-avvisi-barra). La home non si stringe accanto alla pila (D-276): la larghezza non serve a nessuno.
  _riserva(px) {
    const wc = this._wcAttiva();
    if (wc) this._scriviRiserva(wc, px);
    // Anche lo strato dei riquadri sopra la scheda (#1509.3): l'Aiuto di un sito sta lì.
    let strato = null;
    try { strato = wc ? require('./stratoDeiRiquadri').stratoDellaPagina(wc) : null; } catch (_) { strato = null; }
    if (strato) this._scriviRiserva(strato, px);
  }

  // Uno strato nato dopo gli avvisi: si mette subito al passo con la sua scheda, se è quella davanti.
  nelloStrato(v, wc) {
    if (v && wc && this._wcAttiva() === wc) this._scriviRiserva(v, this.altezza);
  }

  // Un foglio inserito mentre la scheda carica può finire nel documento nuovo senza che se ne tenga la chiave, e
  // restare lì col vecchio valore: quindi il valore nuovo si mette SOPRA (stessa origine e peso, vince il più
  // recente) e solo dopo si toglie il precedente. Foglio d'autore: uno di origine 'user' non si toglie più.
  _scriviRiserva(wc, px) {
    let r = this.riserve.get(wc);
    if (!r) {
      r = { px: 0, chiave: null, gen: 0, coda: Promise.resolve() };
      this.riserve.set(wc, r);
      // Documento nuovo: la chiave del vecchio non vale più, e lì dentro può esserci un foglio di cui non si sa.
      wc.on('did-navigate', () => { r.gen++; r.chiave = null; r.px = null; });
      wc.on('dom-ready', () => { r.px = null; this._scriviRiserva(wc, this._wcAttiva() === wc ? this.altezza : 0); });
      // Il valore è in px CSS della scheda: cambiato lo zoom (da qualunque parte), va riscritto.
      try { wc.ipc.on('filo:zoom-cambiato', () => { if (this._wcAttiva() === wc) this._scriviRiserva(wc, this.altezza); }); } catch (_) {}
    }
    let zoom = 1;
    try { zoom = wc.getZoomFactor() || 1; } catch (_) { zoom = 1; }
    const css = px > 0 ? Math.ceil(px / zoom) : 0;
    if (css === r.px) return;
    r.px = css;
    const gen = r.gen;
    r.coda = r.coda.then(async () => {
      if (wc.isDestroyed()) return;
      let k = null;
      try { k = await wc.insertCSS(`:root:root{--filo-avvisi-barra:${css}px!important}`); } catch (_) { return; }
      if (gen !== r.gen) return;
      const prima = r.chiave;
      r.chiave = k;
      if (prima) { try { await wc.removeInsertedCSS(prima); } catch (_) {} }
    });
  }

  _schedaViva() {
    let v = null;
    try { v = this.schedaAttiva(); } catch (_) { v = null; }
    return v && v.webContents && !v.webContents.isDestroyed() ? v : null;
  }

  _sottoIlVuoto() {
    if (typeof this.sottoIlVuoto !== 'function') return this._schedaViva();
    let v = null;
    try { v = this.sottoIlVuoto(); } catch (_) { v = null; }
    return v && v.webContents && !v.webContents.isDestroyed() ? v : null;
  }

  _wcAttiva() {
    const v = this._schedaViva();
    return v ? v.webContents : null;
  }

  // Tasto destro su una carta: le sue azioni e la chiusura, nel menu di Filo; la scelta fa quello che fa il pulsante.
  // Sui comandi della pila («+N», Riduci) le stesse due strade della pila intera.
  _menu(d) {
    if (!this.vista || !this.win || this.win.isDestroyed()) return;
    const id = testo(d && d.id);
    const pila = !!(d && d.pila === true);
    const carta = pila ? null : this.stato.carte.find((c) => c.id === id && !c.chiusa);
    const quante = this.stato.carte.filter((c) => !c.chiusa).length + this.stato.altre;
    if (pila ? quante < 2 : !carta) return;
    this._nascondiSuggerimento();
    let voci;
    if (pila) {
      voci = [this.stato.aperta
        ? { label: 'Riduci', verbo: 'narrow', action: 'avvisi:riduci' }
        : { label: 'Mostra tutti', verbo: 'show', action: 'avvisi:apri' }];
      if (quante > 1) voci.push({ label: 'Chiudi tutti', verbo: 'closeAll', action: 'avvisi:chiudi-tutti' });
    } else {
      // #2390 — le stesse voci della carta volata nella home: le decide il modulo condiviso.
      voci = condiviso('SN_FORMA_AVVISO', 'formaAvviso.js').menu({ azioni: carta.azioni, verbi: carta.verbi, indirizzo: carta.indirizzo, quante })
        .filter(Boolean)
        .map((v) => ({ label: v.etichetta, action: v.azione === 'chiudi-tutti' ? 'avvisi:chiudi-tutti' : `avviso:${v.azione}`,
          ...(v.verbo ? { verbo: v.verbo } : {}) }));
    }
    const b = this.vista.getBounds();
    const { showPopupMenu } = require('./popup-menu');
    // A icone come il resto del tasto destro (#2555.2), coi verbi dall'elenco unico.
    showPopupMenu(this.win, [{ type: 'griglia', oggetto: pila ? 'avvisi' : 'avviso' }, ...voci], b.x + coord(d.x), b.y + coord(d.y), (scelta) => {
      if (this.win.isDestroyed()) return;
      const s = testo(scelta);
      const comando = /^@action:avvisi:([a-z-]+)$/.exec(s);
      if (comando) { this._pila(comando[1]); return; }
      if (s === '@action:avviso:apri') {
        if (carta) this._apriSito(carta.indirizzo);
        this.restituisciTastiera();
        return;
      }
      const m = /^@action:avviso:(chiudi|\d{1,2})$/.exec(s);
      if (!m || !carta) return;
      try { this.win.webContents.send('avvisi:azione', { id, azione: m[1] }); } catch (_) {}
      this.restituisciTastiera();
    });
  }

  // I comandi della pila intera li esegue la shell, che ne tiene il modello.
  _pila(azione) {
    const a = testo(azione);
    if (!PILA.test(a) || !this.win || this.win.isDestroyed()) return;
    try { this.win.webContents.send('avvisi:pila', { azione: a }); } catch (_) {}
    this.restituisciTastiera();
  }

  // Il puntatore sopra le carte ferma i loro tempi: li tiene la shell.
  // I tempi della pila aspettano col puntatore sopra una carta, e mentre la pila è nascosta sotto un menu o un riquadro
  // di Filo (#1288): lì nessuno la può leggere. Solo il primo conta come lettura.
  _sopra(on) {
    this.sopraVista = !!on;
    this._pausa();
  }

  _nascostaDaFilo(on) {
    this.nascosta = !!on;
    this._pausa();
  }

  _pausa() {
    const firma = `${!!this.sopraVista}:${!!this.nascosta}`;
    if (firma === this.pausaInviata) return;
    this.pausaInviata = firma;
    if (!this.win || this.win.isDestroyed()) return;
    try { this.win.webContents.send('avvisi:sopra', { sopra: !!this.sopraVista, nascosta: !!this.nascosta }); } catch (_) {}
  }

  // Dove stanno, nella scheda, menu, riquadri e riga per scrivere di Filo: li manda il suo documento, e lo strato dei
  // riquadri sopra di lei (`da`, che copre la stessa area) per i suoi. In px della pagina, qui portati in px della vista.
  zoneDellaPagina(wc, zone, da = null) {
    if (!wc || (wc.isDestroyed && wc.isDestroyed())) return false;
    if (!this.zone.has(wc)) {
      this.zone.set(wc, { pagina: [], strato: [] });
      // Documento nuovo: le zone del vecchio non ci sono più.
      try { wc.on('did-navigate', () => { this.zone.set(wc, { pagina: [], strato: [] }); if (this._wcAttiva() === wc) this.posa(); }); } catch (_) {}
    }
    let z = 1;
    try { z = (da || wc).getZoomFactor() || 1; } catch (_) { z = 1; }
    const lista = zoneValide(zone).map((q) => ({ x: q.x * z, y: q.y * z, r: (q.x + q.w) * z, b: (q.y + q.h) * z, modo: q.modo }));
    this.zone.get(wc)[da ? 'strato' : 'pagina'] = lista;
    if (this._wcAttiva() === wc) this.posa();
    return true;
  }

  _zoneInFinestra() {
    let menu = [];
    try { menu = zoneValide(this.zoneSopra()); } catch (_) { menu = []; }
    const sopra = menu.map((q) => ({ x: q.x, y: q.y, r: q.x + q.w, b: q.y + q.h, modo: 'copre' }));
    const v = this._schedaViva();
    const tutte = v ? this.zone.get(v.webContents) : null;
    if (!tutte) return sopra;
    const b = v.getBounds();
    return [...tutte.pagina, ...tutte.strato].map((q) => ({ x: b.x + q.x, y: b.y + q.y, r: b.x + q.r, b: b.y + q.b, modo: q.modo })).concat(sopra);
  }

  _mostraSuggerimento(dati) {
    const t = testo(dati && dati.testo);
    const vista = this.vista;
    if (!t || !vista || !this.win || this.win.isDestroyed()) { this._nascondiSuggerimento(); return; }
    const b = vista.getBounds();
    this.suggerimento = true;
    try { require('./popup-tooltip').showTooltip(this.win, t, b.x + (Number(dati.x) || 0), b.y + (Number(dati.y) || 0)); } catch (_) {}
  }

  _nascondiSuggerimento() {
    if (!this.suggerimento) return;
    this.suggerimento = false;
    try { require('./popup-tooltip').hideTooltip(); } catch (_) {}
  }

  // Ogni scheda nuova entra in cima alle viste della finestra: gli avvisi devono tornarle sopra.
  _inCima() {
    const cv = this.win.contentView;
    const figli = cv.children || [];
    if (figli[figli.length - 1] !== this.vista) cv.addChildView(this.vista);
    try { this.dopoInCima(); } catch (_) {}
  }

  _invia() {
    if (!this.pronta || !this.vista) return;
    const carte = this.stato.carte.map((c) => ({ ...c, svg: svgIcona(c.icona) }));
    try { this.vista.webContents.send('avvisi:stato', { ...this.stato, carte, colonna: undefined }); } catch (_) {}
  }

  _vista() {
    if (this.vista && !this.vista.webContents.isDestroyed()) return this.vista;
    if (!this.win || this.win.isDestroyed()) return null;
    const { WebContentsView } = require('electron');
    const vista = new WebContentsView({
      webPreferences: {
        preload: path.join(__dirname, '..', 'preload', 'avvisi-preload.js'),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        spellcheck: false,
        // Nasce nascosta: senza, il disegno delle carte potrebbe restare fermo fino a che si vede.
        backgroundThrottling: false,
      },
    });
    vista.setBackgroundColor('#00000000');
    vista.setVisible(false);
    vista.setBounds({ x: 0, y: 0, width: 0, height: 0 });
    this.vista = vista;
    this.pronta = false;
    this.misura = { w: 0, h: 0 };
    const wc = vista.webContents;
    wc.setWindowOpenHandler(() => ({ action: 'deny' }));
    wc.on('will-navigate', (e) => e.preventDefault());
    // La tastiera non è sua: un clic su una carta gliela dà, e torna subito a chi scriveva. Al giro dopo:
    // durante l'evento il fuoco risulta ancora a chi l'aveva, e restituirlo sarebbe un no-op.
    wc.on('focus', () => setTimeout(() => this.restituisciTastiera(), 0));
    collegaScorciatoie(wc, this.win);
    wc.on('ipc-message', (_e, canale, dati) => {
      if (canale === 'avvisi:misura') {
        const misura = { w: lato(dati && dati.w), h: lato(dati && dati.h) };
        const posti = Array.isArray(dati && dati.posti) ? dati.posti : [];
        this.posti = new Map(posti.filter((p) => p && p.id).map((p) => [testo(p.id), { dx: coord(p.dx), dy: coord(p.dy), w: lato(p.w), h: lato(p.h) }]));
        if (misura.w === this.misura.w && misura.h === this.misura.h) return;
        this.misura = misura;
        this.posa();
      } else if (canale === 'avvisi:clic') {
        const id = testo(dati && dati.id);
        const azione = testo(dati && dati.azione);
        if (!id || !AZIONE.test(azione)) return;
        try { this.win.webContents.send('avvisi:azione', { id, azione }); } catch (_) {}
        this.restituisciTastiera();
      } else if (canale === 'avvisi:suggerimento') {
        this._mostraSuggerimento(dati);
      } else if (canale === 'avvisi:inoltra') {
        this.vuoto.inoltra(dati);
      } else if (canale === 'avvisi:pila') {
        this._pila(dati && dati.azione);
      } else if (canale === 'avvisi:menu') {
        this._menu(dati);
      } else if (canale === 'avvisi:sopra') {
        this._sopra(!!(dati && dati.sopra));
      } else if (canale === 'avvisi:trascina') {
        // #588.8 — il file lo sceglie la carta che la shell ha mandato, non la vista.
        const carta = ((this.stato && this.stato.carte) || []).find((c) => c.id === testo(dati && dati.id));
        if (!carta || !carta.trascina) return;
        const D = require('./services/downloads');
        D.trascina(wc, carta.trascina, D.scopeOfWindow(this.win)).catch(() => {});
      }
    });
    wc.once('did-finish-load', () => { this.pronta = true; this._invia(); });
    // Se la vista muore, il prossimo avviso ne fa nascere un'altra.
    wc.on('render-process-gone', () => this._butta());
    // Carica FUORI dalla finestra (ci entra alla prima posa): dentro si prenderebbe la tastiera di chi scrive.
    // Da filo://shell come la shell: un file:// farebbe scattare chi controlla che nessuna vista apra file locali.
    wc.loadURL('filo://shell/avvisi.html');
    return vista;
  }

  _butta() {
    const vista = this.vista;
    this.vista = null;
    this.pronta = false;
    if (!vista) return;
    this._nascondiSuggerimento();
    this._sopra(false);
    this.altezza = 0;
    try { this._riserva(0); } catch (_) {}
    try { if (this.win && !this.win.isDestroyed()) this.win.contentView.removeChildView(vista); } catch (_) {}
    try { if (!vista.webContents.isDestroyed()) vista.webContents.close(); } catch (_) {}
  }
}

module.exports = { AvvisiSopraPagina, pulisci };
