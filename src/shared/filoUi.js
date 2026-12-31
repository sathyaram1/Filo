// Chi ha disegnato questo pezzo di pagina: il sito o Filo?
//
// Sulle pagine web Filo aggiunge roba SUA dentro al DOM del sito — avvisi,
// popup, riquadri di conferma (il menu del tasto destro no: sta nello strato). Chi
// cammina sulla pagina per lavorarci (oggi "Traduci la pagina", e la sentinella
// che si accorge del testo arrivato dopo) deve poterla riconoscere e lasciarla
// stare: è già scritta nella lingua dell'utente, e tradurla vorrebbe dire
// pagare il modello per riscrivere il proprio menu.
//
// La risposta la dà un MARCHIO messo nel momento in cui l'elemento nasce, non
// il suo nome. Indovinarla dal nome — "comincia per sn- o per filo-" — sbaglia
// su siti veri: i portali costruiti con ServiceNow chiamano `sn-qualcosa` ogni
// loro pezzo, e "filo" è una parola italiana normale in un nome di classe. Su
// quei siti interi riquadri restavano in lingua originale sotto un avviso che
// dichiarava la pagina tradotta (#407): la stessa bugia da cui nasce la
// segnalazione. Un marchio che scriviamo noi non può collidere con niente.
//
// Regola per chi aggiunge UI a una pagina web: marca la RADICE del pezzo che
// attacchi al documento (chi cammina si ferma lì e non scende oltre), subito,
// nella stessa funzione che la crea.
//
//   SN_FILO_UI.mark(el)     → marca (ritorna l'elemento, si incatena)
//   SN_FILO_UI.is(el)       → è la radice di un pezzo di UI di Filo?
//   SN_FILO_UI.inside(el)   → sta dentro (o è) un pezzo di UI di Filo?
//   SN_FILO_UI.aperti()     → le radici NOSTRE attaccate al documento adesso
//   SN_FILO_UI.gestoVero(e) → l'evento viene dall'utente, non dal codice del sito?
//   SN_FILO_UI.soloGestiVeri(el) → i gesti fabbricati dallo script del sito non lo toccano
//   SN_FILO_UI.ombra(host)  → shadow root chiuso di un riquadro; bersaglio(e) ci scende dentro
//
// L'attributo e l'elenco rispondono a due domande diverse, e la differenza è
// tutta nel mittente. Chi cammina sulla pagina chiede «questo pezzo lo salto?»:
// lì l'attributo basta, e se un sito se lo mette addosso l'unico effetto è che
// il suo testo non viene tradotto. Chi decide se un tasto era nostro chiede
// «questo pezzo l'ho disegnato IO?»: lì l'attributo non vale niente, perché il
// documento è del sito e un attributo se lo scrive anche lui. Un sito che si
// marcava un elemento invisibile e se lo toglieva a ogni Esc si teneva
// l'utente dentro allo schermo intero a tempo indeterminato (#514). L'elenco
// vive qui dentro, nel mondo isolato dei content script, e ci finisce solo chi
// passa da `mark()`: dalla pagina non ci si arriva.

(function (global) {
  'use strict';

  // Un attributo, non una classe: le classi le tocca anche il sito e un framework
  // che rifà l'elenco cancellerebbe il marchio.
  const ATTR = 'data-sn-ui';
  const SELECTOR = '[' + ATTR + ']';

  // L'attributo risponde a «questo pezzo lo salto?» e se lo può scrivere anche il sito;
  // a «l'ho disegnato IO?» risponde solo questo elenco, nel mondo isolato (#514).
  // Riferimenti deboli (#1096): un riquadro chiuso non resta vivo per l'elenco, con la tela e gli allegati che tiene.
  const nostre = new Set();
  const rifDi = new WeakMap();
  const debole = (el) => (typeof WeakRef === 'function' ? new WeakRef(el) : { deref: () => el });
  // `mark()` arriva anche prima che l'elemento sia attaccato: qui `isConnected` non si guarda.
  // Si buttano le più vecchie: una radice dimenticata vale «non è successo niente».
  const TETTO = 256;

  // Serve a chi deve preparare qualcosa PRIMA che l'utente prema un tasto: sopra lo schermo
  // pieno di un sito l'Esc va chiesto al browser, o non arriva mai al documento (#514).
  const osservatori = new Set();
  function onMark(fn) {
    if (typeof fn !== 'function') return () => {};
    osservatori.add(fn);
    return () => osservatori.delete(fn);
  }

  // Le icone dei pezzi di Filo si muovono anche nei siti: il motore guarda solo le nostre radici, mai il documento.
  function icone(radice) {
    try { if (radice.localName !== 'style') global.SN_MOTO?.guarda(radice); } catch (_) {}
  }

  function mark(el) {
    try { if (el && el.setAttribute) { el.setAttribute(ATTR, '1'); icone(el); } } catch (_) {}
    try {
      if (el && typeof el === 'object') {
        let r = rifDi.get(el);
        if (!r) { r = debole(el); rifDi.set(el, r); }
        nostre.add(r);
        while (nostre.size > TETTO) nostre.delete(nostre.values().next().value);
      }
    } catch (_) {}
    for (const fn of osservatori) { try { fn(el); } catch (_) {} }
    return el;
  }

  // Non si pota qui: una potatura in mezzo butterebbe un riquadro che stava per nascere.
  // L'elenco lo tiene corto `mark()`.
  function aperti() {
    const vive = [];
    try {
      for (const r of nostre) {
        const el = r.deref();
        if (!el) nostre.delete(r);
        else if (el.isConnected) vive.push(el);
      }
    } catch (_) {}
    return vive;
  }

  function is(el) {
    try { return !!(el && el.getAttribute && el.getAttribute(ATTR) !== null); } catch (_) { return false; }
  }

  // Anche gli antenati: un nodo in fondo a un nostro popup è nostro quanto il popup.
  // `closest` si ferma al confine dello shadow, dove la radice marcata è l'host.
  function inside(el) {
    try {
      if (is(el)) return true;
      return !!(el && el.closest && el.closest(SELECTOR));
    } catch (_) { return false; }
  }

  // Un clic o un tasto dell'utente, non del codice del sito: i nostri pezzi nel suo documento li preme
  // anche lui. Chi fa avanzare qualcosa di Filo da lì passa di qui (#592.6).
  function gestoVero(e) {
    return !!(e && e.isTrusted === true);
  }

  // Lo script del sito raggiunge ogni nodo del suo documento e sa fabbricarci sopra clic, passaggi e tasti:
  // a un pezzo di Filo arrivano solo quelli dell'utente (#589.8). Il cancello sta su OGNI nodo, non sulla radice:
  // un pulsante che il sito sposta fuori dal pezzo se lo porta dietro. Si chiama prima di attaccare al documento.
  const GESTI = ['click', 'dblclick', 'auxclick', 'contextmenu', 'mousedown', 'mouseup', 'mousemove',
    'mouseover', 'mouseout', 'mouseenter', 'mouseleave', 'pointerdown', 'pointerup', 'pointermove',
    'pointerover', 'pointerout', 'pointerenter', 'pointerleave', 'keydown', 'keyup', 'keypress',
    'beforeinput', 'input', 'change', 'wheel', 'dragstart', 'dragenter', 'dragover', 'drop',
    'touchstart', 'touchmove', 'touchend'];
  // Un evento fabbricato da codice nostro (l'Incolla del menu che scrive in un campo, la correzione) passa: lo
  // segniamo nel mondo isolato, dove l'oggetto che vede il sito è un altro e la sua copia non entra nell'elenco.
  const nostri = new WeakSet();
  function nostro(ev) { try { nostri.add(ev); } catch (_) {} return ev; }
  function veroONostro(e) { return !!(e && (e.isTrusted || nostri.has(e))); }
  function fermaIFinti(e) { if (!veroONostro(e)) e.stopImmediatePropagation(); }
  const chiusi = new WeakSet();
  function chiudi(n) {
    if (!n || n.nodeType !== 1 || chiusi.has(n)) return;
    chiusi.add(n);
    for (const t of GESTI) n.addEventListener(t, fermaIFinti, true);
  }
  function chiudiAlbero(n) {
    chiudi(n);
    if (n && n.querySelectorAll) for (const d of n.querySelectorAll('*')) chiudi(d);
  }
  // Ciò che entra dopo nel pezzo (contenuti che arrivano in ritardo) lo chiude l'osservatore: è la rete, non la
  // strada principale, perché un osservatore del sito creato prima del nostro viene avvisato per primo.
  const osservati = new WeakSet();
  function soloGestiVeri(el) {
    try {
      chiudiAlbero(el);
      if (!osservati.has(el) && typeof MutationObserver === 'function') {
        osservati.add(el);
        new MutationObserver((ms) => {
          for (const m of ms) for (const n of m.addedNodes) chiudiAlbero(n);
        }).observe(el, { childList: true, subtree: true });
      }
    } catch (_) {}
    return el;
  }

  // Un riquadro che porta parole dell'utente o di un modello sta in uno shadow root chiuso (#1071): l'host è l'unico
  // nodo che il documento vede. L'attributo dice a chi chiede «si sta scrivendo?» da fuori (anche dal main, che
  // non vede dentro) che il fuoco lì dentro è in un campo nostro; la radice resta raggiungibile solo da qui.
  const RIQUADRO = 'data-sn-riquadro';
  const ombre = new WeakMap();
  // Uno strato senza campi (i segni del correttore, #2460) non si dichiara riquadro: per gli spec l'attributo nel
  // documento del sito vuol dire un riquadro fuori dallo strato sopra la scheda.
  function ombra(host, { riquadro = true } = {}) {
    const radice = host.attachShadow({ mode: 'closed' });
    ombre.set(host, radice);
    if (riquadro) try { host.setAttribute(RIQUADRO, ''); } catch (_) {}
    icone(radice);
    return radice;
  }
  function ombraDi(el) {
    try { return (el && (el.shadowRoot || ombre.get(el))) || null; } catch (_) { return null; }
  }

  // Lo strato chiuso di un pezzo di Filo in un sito (riquadri, correttore), coi suoi fogli: uno solo, perché una
  // falla chiusa qui valga per tutti. Sui siti, dentro `ambito`, solo caratteri generici: dai pezzi di un font chiamato
  // per nome che il browser carica il sito saprebbe quali lettere abbiamo disegnato.
  const paginaDiFilo = (() => { try { return location.protocol === 'filo:'; } catch (_) { return false; } })();
  // La generica la sceglie il carattere dell'utente (SN_FONT_GENERICO, #1342), detto da content.js e mai letto dal
  // documento: lì il sito scrive anche --sn-font. Un foglio per ambito, riscritto in posto: gli strati aperti seguono.
  let famigliaGenerica = 'system-ui, sans-serif';
  const fogliGenerici = new Map();
  function fontSoloGenerico(ambito = '') {
    const dove = ambito ? `${ambito}, ${ambito} *, ${ambito} ::before, ${ambito} ::after, ${ambito} ::placeholder` : '*, ::before, ::after, ::placeholder';
    return `\n${dove} { font-family: ${famigliaGenerica} !important; }\n`;
  }
  function foglioGenerico(ambito) {
    let f = fogliGenerici.get(ambito);
    if (!f) {
      f = new CSSStyleSheet();
      try { f.replaceSync(fontSoloGenerico(ambito)); } catch (_) {}
      fogliGenerici.set(ambito, f);
    }
    return f;
  }
  function carattereScelto(valore) {
    const Tok = global.SN_THEME_TOKENS;
    const valido = typeof valore === 'string' && (!Tok?.validate || Tok.validate('font', valore)) ? valore : '';
    const g = global.SN_FONT_GENERICO ? global.SN_FONT_GENERICO.generica(valido) : 'system-ui, sans-serif';
    if (g === famigliaGenerica) return g;
    famigliaGenerica = g;
    for (const [ambito, f] of fogliGenerici) { try { f.replaceSync(fontSoloGenerico(ambito)); } catch (_) {} }
    return g;
  }
  // Scritti qui per nome: il preload impacchettato porta solo i fogli che il file che li legge nomina.
  const FOGLI_DEGLI_STRATI = ['theme.css', 'menu.css', 'popup.css', 'feedback.css', 'redteam-attack.css', 'spellcheck.css', 'colonnaStrumenti.css', 'lettore.css'];
  function fogliChiusi(nomi, { ambito = '' } = {}) {
    let testo = '';
    try {
      const fs = require('node:fs');
      const path = require('node:path');
      const ignoti = nomi.filter((f) => !FOGLI_DEGLI_STRATI.includes(f));
      if (ignoti.length) console.error(`[filo] fogli fuori da FOGLI_DEGLI_STRATI, sui siti mancheranno: ${ignoti.join(', ')}`);
      testo = nomi.filter((f) => FOGLI_DEGLI_STRATI.includes(f))
        .map((f) => fs.readFileSync(path.join(__dirname, '..', 'styles', f), 'utf8')).join('\n');
    } catch (_) {}
    const foglio = new CSSStyleSheet();
    try { foglio.replaceSync(testo); } catch (_) {}
    return paginaDiFilo ? [foglio] : [foglio, foglioGenerico(ambito)];
  }
  function stratoChiuso(stileHost, fogli, { riquadro = true } = {}) {
    const host = document.createElement('div');
    mark(host);
    host.style.cssText = stileHost;
    const radice = ombra(host, { riquadro });
    try { radice.adoptedStyleSheets = fogli; } catch (_) {}
    return { host, radice };
  }

  // Il nodo vero sotto un evento. Chi ascolta su window o sul documento vede l'host di un riquadro chiuso, non il
  // campo o il collegamento toccati: si scende col punto del puntatore, o col fuoco quando il gesto è da tastiera.
  function bersaglio(e) {
    let t = null;
    try { t = (typeof e.composedPath === 'function' && e.composedPath()[0]) || e.target || null; } catch (_) { t = null; }
    for (let giri = 0; t && giri < 8; giri++) {
      const r = ombre.get(t);
      if (!r) break;
      let giu = null;
      const x = Number(e.clientX);
      const y = Number(e.clientY);
      const colPuntatore = Number.isFinite(x) && Number.isFinite(y) && (x !== 0 || y !== 0) && e.detail !== 0;
      try { if (colPuntatore || e.type === 'contextmenu' || e.type === 'drop') giu = r.elementFromPoint(x, y); } catch (_) { giu = null; }
      if (!giu || giu === t) giu = r.activeElement;
      if (!giu || giu === t) break;
      t = giu;
    }
    return t;
  }

  // Dove lo strato non c'è (un riquadro incorporato, una finestra senza schede) un evento nato in un riquadro chiuso esce
  // dallo shadow verso la finestra del sito: un tasto per lui non sta in una casella e le sue scorciatoie si prenderebbero
  // quello che l'utente scrive (#1071); inserimenti, composizione, incolla e trascinamento gli portano testo e file (#1509).
  // Lo ferma il ponte in page-preload, a document_start, e al campo arriva una copia nostra che non esce dallo shadow.
  // Fermare la propagazione non toglie l'azione predefinita: il testo entra lo stesso. L'Esc resta di tutti (#514).
  const modificatori = (e) => ({ ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey, metaKey: e.metaKey });
  const base = (e) => ({ bubbles: true, cancelable: e.cancelable, composed: false, view: e.view });
  const tasto = (e) => new KeyboardEvent(e.type, {
    ...base(e), ...modificatori(e), cancelable: true,
    key: e.key, code: e.code, location: e.location, repeat: e.repeat, isComposing: e.isComposing,
    keyCode: e.keyCode, charCode: e.charCode, which: e.which,
  });
  const inserimento = (e) => {
    let targetRanges = [];
    try { targetRanges = e.getTargetRanges(); } catch (_) {}
    return new InputEvent(e.type, {
      ...base(e), data: e.data, inputType: e.inputType, isComposing: e.isComposing,
      dataTransfer: e.dataTransfer || null, targetRanges,
    });
  };
  const composizione = (e) => new CompositionEvent(e.type, { ...base(e), data: e.data });
  const trascinamento = (e) => new DragEvent(e.type, {
    ...base(e), ...modificatori(e), dataTransfer: e.dataTransfer,
    clientX: e.clientX, clientY: e.clientY, screenX: e.screenX, screenY: e.screenY, button: e.button, buttons: e.buttons,
  });
  const COPIE = {
    keydown: tasto, keypress: tasto, keyup: tasto,
    beforeinput: inserimento, input: inserimento,
    compositionstart: composizione, compositionupdate: composizione, compositionend: composizione,
    paste: (e) => new ClipboardEvent(e.type, { ...base(e), clipboardData: e.clipboardData }),
    drop: trascinamento,
  };
  // textInput porta il testo come beforeinput, dragstart la selezione trascinata; nessuno di Filo li ascolta in un
  // riquadro: si fermano e basta. Una copia di dragstart, che divide coi dati l'originale, annullava il trascinamento.
  const EVENTI_DEL_RIQUADRO = Object.freeze([...Object.keys(COPIE), 'textInput', 'dragstart']);
  // La copia nasce solo da un gesto vero (o nostro): uno fabbricato dal sito sull'host si ferma e basta. Chromium manda
  // compositionend non fidato col testo composto: va fermato anche quello.
  function eventoNelRiquadro(e) {
    try {
      if (!e || e.key === 'Escape' || !EVENTI_DEL_RIQUADRO.includes(e.type)) return;
      const host = (typeof e.composedPath === 'function' && e.composedPath()[0]) || e.target;
      if (!host || !ombre.has(host)) return;
      e.stopImmediatePropagation();
      const fai = veroONostro(e) ? COPIE[e.type] : null;
      const campo = fai ? bersaglio(e) : null;
      if (!campo || campo === host) return;
      const copia = nostro(fai(e));
      campo.dispatchEvent(copia);
      if (copia.defaultPrevented) e.preventDefault();
    } catch (_) {}
  }

  // Lo strato dei riquadri sopra un sito (#1509.1): pagina di Filo che parla come il sito sotto.
  const nelloStrato = (() => {
    try { return location.protocol === 'filo:' && location.host === 'riquadri' && !!global.SN_STRATO_RIQUADRI; } catch (_) { return false; }
  })();

  // La chiave di una bozza scritta in un riquadro: resta al sito dove è nata, e il main concede a ogni riquadro solo
  // quella con la sua origine (BOZZE_PER_SITO in impostazioniPerOrigine.js). Senza origine non c'è bozza (null).
  // Nello strato l'origine è quella della pagina sotto, la stessa che il main gli riconosce.
  function chiaveDiBozza(nome) {
    try {
      const origine = nelloStrato ? String(global.SN_STRATO_RIQUADRI.pagina?.origine || '') : location.origin;
      if (location.protocol === 'filo:' && !nelloStrato) return nome;
      return origine && origine !== 'null' ? `${nome}@${origine}` : null;
    } catch (_) { return null; }
  }

  const _test = {
    // Il primo nodo che risponde al selettore, nel documento o dentro un riquadro nostro (anche chiuso).
    trova(sel) { return trovaTutti(sel)[0] || null; },
    trovaTutti,
    // Il nodo più profondo sotto un punto, scendendo nei riquadri nostri.
    daPunto(x, y) {
      let el = document.elementFromPoint(x, y);
      for (let giri = 0; el && ombre.has(el) && giri < 8; giri++) {
        const giu = ombre.get(el).elementFromPoint(x, y);
        if (!giu || giu === el) break;
        el = giu;
      }
      return el;
    },
  };
  // Dove Filo monta i suoi pezzi sulla pagina, una regola per gli avvisi (#1283, #1719): il browser rende inerte tutto
  // fuori dalla finestra modale del sito o, senza, fuori dall'elemento a schermo intero. `strato`: serve lo strato alto
  // (popover) per stare sopra; `inerte`: un <video> o un riquadro a tutto schermo non tengono figli, e lì si vede senza clic.
  const SENZA_FIGLI = /^(VIDEO|AUDIO|IFRAME|CANVAS|IMG|EMBED|OBJECT)$/;
  function dialogoModale() {
    let modali = [];
    // La nostra (la pila sopra un video a schermo intero) non è del sito: dentro di lei non si monta altro.
    try { modali = [...document.querySelectorAll('dialog[open]')].filter((d) => d.matches(':modal') && !is(d)); } catch (_) {}
    if (!modali.length) return null;
    const attivo = document.activeElement;
    return modali.find((d) => d.contains(attivo)) || modali[modali.length - 1];
  }
  function ospite() {
    const radice = document.documentElement;
    const d = dialogoModale();
    if (d) return { dentro: d, strato: true, inerte: false };
    const pieno = document.fullscreenElement;
    if (!pieno) return { dentro: radice, strato: false, inerte: false };
    if (!SENZA_FIGLI.test(pieno.tagName)) return { dentro: pieno, strato: false, inerte: false };
    return { dentro: radice, strato: true, inerte: true, pieno };
  }

  // Un riquadro di Filo che si usa (il QR della pagina) va dove dice ospite(): nello strato alto della finestra modale del
  // sito, dentro l'elemento a schermo intero, e sopra un <video> a tutto schermo in una finestra modale sua, l'unica che
  // lì si clicca (#586.2). Se quel primo piano se ne va, il riquadro torna dove si vede, intero. Torna chi lo toglie.
  const CORNICE = 'all:initial!important;display:block!important;position:fixed!important;inset:0!important;'
    + 'width:auto!important;height:auto!important;max-width:none!important;max-height:none!important;margin:0!important;'
    + 'padding:0!important;border:0!important;background:transparent!important;overflow:visible!important;';
  // Uno solo per documento: aperto e chiuso cento volte, un riquadro non lascia ascoltatori sul documento.
  const inPrimoPianoOra = new Set();
  let seguePieno = false;
  function inPrimoPiano(el) {
    let cornice = null;
    let osservatore = null;
    let via = false;
    let dialogoDelSito = null;
    const togliCornice = () => {
      if (osservatore) { osservatore.disconnect(); osservatore = null; }
      if (!cornice) return;
      try { if (cornice.open) cornice.close(); else if (cornice.matches(':popover-open')) cornice.hidePopover(); } catch (_) {}
      cornice.remove();
      cornice = null;
    };
    const fine = () => {
      if (via) return;
      via = true;
      inPrimoPianoOra.delete(monta);
      if (dialogoDelSito) dialogoDelSito.removeEventListener('close', monta);
      togliCornice();
    };
    // Chiuso da chi l'ha aperto togliendolo dalla pagina: non torna, e la sua cornice non resta a prendere i clic.
    const segui = (dove) => {
      osservatore = new MutationObserver(() => { if (!dove.contains(el)) fine(); });
      osservatore.observe(dove, { childList: true });
    };
    function monta() {
      if (via) return;
      togliCornice();
      if (dialogoDelSito) dialogoDelSito.removeEventListener('close', monta);
      dialogoDelSito = null;
      const o = ospite();
      try {
        if (!o.strato) { o.dentro.appendChild(el); segui(o.dentro); return; }
        cornice = document.createElement(o.inerte ? 'dialog' : 'div');
        cornice.className = 'sn-cornice';
        mark(cornice);
        cornice.style.cssText = CORNICE;
        cornice.appendChild(el);
        if (o.inerte) {
          document.documentElement.appendChild(cornice);
          cornice.addEventListener('cancel', (e) => e.preventDefault());
          cornice.showModal();
        } else {
          o.dentro.appendChild(cornice);
          cornice.setAttribute('popover', 'manual');
          cornice.showPopover();
          dialogoDelSito = o.dentro;
          dialogoDelSito.addEventListener('close', monta);
        }
        segui(cornice);
      } catch (_) {
        if (!el.isConnected || (cornice && !cornice.isConnected)) document.documentElement.appendChild(el);
      }
    }
    monta();
    inPrimoPianoOra.add(monta);
    if (!seguePieno) {
      seguePieno = true;
      document.addEventListener('fullscreenchange', () => { for (const m of [...inPrimoPianoOra]) m(); });
    }
    return () => { fine(); el.remove(); };
  }

  function trovaTutti(sel) {
    const out = [];
    try {
      out.push(...document.querySelectorAll(sel));
      for (const host of document.querySelectorAll(SELECTOR)) {
        const r = ombre.get(host);
        if (r) out.push(...r.querySelectorAll(sel));
      }
    } catch (_) {}
    return out;
  }

  global.SN_FILO_UI = {
    ATTR, SELECTOR, RIQUADRO, mark, is, inside, aperti, onMark, soloGestiVeri, gestoVero, nostro, veroONostro,
    ombra, ombraDi, paginaDiFilo, FOGLI_DEGLI_STRATI, fogliChiusi, carattereScelto, stratoChiuso, bersaglio, EVENTI_DEL_RIQUADRO, eventoNelRiquadro, chiaveDiBozza, nelloStrato, ospite, inPrimoPiano, _test,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
