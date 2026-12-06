// Le immagini lasciate dove la pagina non accoglie il rilascio vanno alla chat di Filo (#1623); dove la pagina lo
// accoglie (un sito che carica file) vince lei, come in Chromium. Solo eventi veri: la pagina non fa leggere niente.
// Regole: patterns/un-file-lasciato-dove-la-pagina-non-lo-vuole-va-alla-chat.md

'use strict';

// L'elenco dei tipi lo carica page-preload.js prima di questo file (src/shared/tipiImmagine.js).
const conImmagini = (dt) => !!globalThis.SN_TIPI_IMMAGINE && globalThis.SN_TIPI_IMMAGINE.inArrivo(dt);

const bersaglio = (e) => {
  const t = typeof e.composedPath === 'function' ? e.composedPath()[0] : e.target;
  return t && t.nodeType === 1 ? t : null;
};
// Il campo file prende il rilascio da sé, senza che la pagina lo dica: lì Filo non si mette in mezzo.
const campoFile = (t) => !!t && t.localName === 'input' && String(t.type || '').toLowerCase() === 'file';

// `pronta()`: c'è una chat che lo prende; `consegna(files)`: le dà tutti i file lasciati, e lei dice cosa non entra;
// `pannello(t)`: il nodo sta nel pannello di Filo, e quello che gli si dà non passa dalla pagina; `nelPannello(e)`: il
// rilascio di qualcosa che non è un file, consegnato al pannello.
// Il drop arriva alla pagina solo se lei ha accettato il passaggio, come in ogni browser (anche sopra una casella:
// un file non è testo); poi decide il drop, perché una pagina può accettare il passaggio e non prenderlo.
module.exports = function osservaRilascio(win, { pronta, consegna, pannello = () => false, nelPannello = () => {} }) {
  // '' non è nostro, 'subito' lo prende Filo prima della pagina, 'dopo' solo se la pagina al drop non lo vuole.
  let nostro = '';
  let inAttesa = null;
  // Un trascinamento partito in questo documento resta suo anche se porta un file (#2890: su Windows Chromium lo dà a
  // ogni immagine, e un gioco che si trascina le sue icone apriva l'Aiuto). Decide da dove parte, non il formato: uno
  // da un altro programma porta lo stesso HTML, e un gioco può riscrivere i dati al via.
  let partitoQui = false;
  win.addEventListener('dragstart', (e) => { if (e.isTrusted) partitoQui = true; }, true);
  win.addEventListener('dragend', () => { partitoQui = false; }, true);
  // Il dragend di un nodo tolto durante il gesto non arriva qui: un trascinamento finito ridà il mouse alla pagina.
  win.addEventListener('mousemove', () => { partitoQui = false; }, true);
  const delPannello = (e) => { try { return !!pannello(bersaglio(e)); } catch (_) { return false; } };
  // Nessuno ha accettato il passaggio: lo accetta Filo, e il drop la pagina non lo vede.
  const dopoLaPagina = (e) => {
    if (!nostro || e.defaultPrevented) return;
    e.preventDefault();
    try { e.dataTransfer.dropEffect = 'copy'; } catch (_) {}
    nostro = 'subito';
  };
  // Aggiunto mentre l'evento scende, l'ascolto in bolla arriva dopo quelli della pagina.
  const sopra = (e) => {
    nostro = '';
    if (!e.isTrusted || partitoQui || !conImmagini(e.dataTransfer) || campoFile(bersaglio(e))) return;
    try { if (!pronta()) return; } catch (_) { return; }
    nostro = 'dopo';
    win.addEventListener(e.type, dopoLaPagina, { once: true });
  };
  win.addEventListener('dragenter', sopra, true);
  win.addEventListener('dragover', sopra, true);
  // Un rilascio porta da dove veniva, per i contatori (#1471.2): letto adesso, a evento finito il DataTransfer è vuoto.
  const prendi = (e) => {
    e.preventDefault();
    const files = Array.from((e.dataTransfer && e.dataTransfer.files) || []);
    let origine = '';
    try { origine = (globalThis.SN_GESTI && globalThis.SN_GESTI.origineDi(e.dataTransfer)) || ''; } catch (_) { origine = ''; }
    if (files.length) { try { consegna(files, { origine }); } catch (_) {} }
  };
  const seLaPaginaNonLoVuole = (e) => {
    if (e !== inAttesa) return;
    inAttesa = null;
    if (!e.defaultPrevented) prendi(e);
  };
  // Accettato da Filo, il rilascio non arriva alla pagina: i file erano per la chat.
  win.addEventListener('drop', (e) => {
    const mio = nostro;
    nostro = '';
    inAttesa = null;
    if (!e.isTrusted) return;
    // Sul pannello il sito non vede niente: i file li prende Filo, il resto (un riferimento trascinato, #1791) il
    // pannello. Un testo senza segni lo scrive il browser nella casella, come sempre.
    if (delPannello(e)) {
      e.stopImmediatePropagation();
      if (Array.from((e.dataTransfer && e.dataTransfer.types) || []).includes('Files')) prendi(e);
      else { try { nelPannello(e); } catch (_) {} }
      return;
    }
    if (!mio) return;
    if (mio === 'dopo') {
      inAttesa = e;
      win.addEventListener('drop', seLaPaginaNonLoVuole, { once: true });
      return;
    }
    e.stopImmediatePropagation();
    prendi(e);
  }, true);
  // Un'immagine incollata nel pannello è per Filo: la pagina non la vede passare.
  win.addEventListener('paste', (e) => {
    if (!e.isTrusted || !delPannello(e)) return;
    let files = [];
    try {
      files = Array.from((e.clipboardData && e.clipboardData.items) || [])
        .filter((it) => it.kind === 'file' && /^image\//i.test(it.type || '')).map((it) => it.getAsFile()).filter(Boolean);
    } catch (_) { files = []; }
    if (!files.length) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    try { consegna(files); } catch (_) {}
  }, true);
  // «Incolla» del menu di Filo manda l'immagine con un evento che attraversa il documento: lo script della pagina ne
  // leggerebbe il contenuto.
  win.addEventListener('filo:paste-image', (e) => {
    const blob = e.detail && e.detail.blob;
    if (!blob || !delPannello(e) || globalThis.SN_FILO_UI?.veroONostro?.(e) !== true) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    try { consegna([blob]); } catch (_) {}
  }, true);
};
