// Le immagini lasciate dove la pagina non accoglie il rilascio vanno alla chat di Filo (#1623); dove la pagina lo
// accoglie (un sito che carica file) vince lei, come in Chromium. Solo eventi veri: la pagina non fa leggere niente.

'use strict';

// L'elenco dei tipi lo carica page-preload.js prima di questo file (src/shared/tipiImmagine.js).
const conImmagini = (dt) => !!globalThis.SN_TIPI_IMMAGINE && globalThis.SN_TIPI_IMMAGINE.inArrivo(dt);
const conPdf = (dt) => !!globalThis.SN_TIPI_IMMAGINE && globalThis.SN_TIPI_IMMAGINE.pdfInArrivo(dt);

const bersaglio = (e) => {
  const t = typeof e.composedPath === 'function' ? e.composedPath()[0] : e.target;
  return t && t.nodeType === 1 ? t : null;
};
// Il campo file prende il rilascio da sé, senza che la pagina lo dica: lì Filo non si mette in mezzo.
const campoFile = (t) => !!t && t.localName === 'input' && String(t.type || '').toLowerCase() === 'file';

// `pronta()`: c'è una chat che lo prende; `consegna(files)`: le dà tutti i file lasciati, e lei dice cosa non entra;
// `pannello(t)`: il nodo sta nel pannello di Filo, e quello che gli si dà non passa dalla pagina; `nelPannello(e)`: il
// rilascio di qualcosa che non è un file, consegnato al pannello; `ipc`: il canale col main, che ripete a tutti i frame
// della scheda un gesto partito o finito (i frame di un altro sito non si parlano).
// Il drop arriva alla pagina solo se lei ha accettato il passaggio, come in ogni browser (anche sopra una casella:
// un file non è testo); poi decide il drop, perché una pagina può accettare il passaggio e non prenderlo.
// `percorsoDi(file)`: dove sta sul disco. Con questo un audio lasciato fuori dal pannello si apre nel lettore (#3492).
module.exports = function osservaRilascio(win, { pronta, consegna, pannello = () => false, nelPannello = () => {}, ipc = null, percorsoDi = null }) {
  // '' non è nostro, 'subito' lo prende Filo prima della pagina, 'dopo' solo se la pagina al drop non lo vuole.
  let nostro = '';
  let inAttesa = null;
  // Partito nella scheda resta suo anche col file che Windows aggiunge (#2890), anche fra la pagina e un suo riquadro
  // (#2890.2). Decide da dove parte, non il formato: un'immagine da un altro programma porta lo stesso HTML.
  let partitoQui = false;
  // Questo documento ha visto il via: se se ne va prima della fine, la fine non arriverà più a nessuno.
  let fonte = false;
  const segna = (si) => { partitoQui = si; fonte = si; if (ipc) { try { ipc.send('filo:gesto-trascinamento', si); } catch (_) {} } };
  if (ipc) { try { ipc.on('filo:gesto-in-scheda', (_e, si) => { partitoQui = si === true; if (!partitoQui) fonte = false; }); } catch (_) {} }
  const finito = (e) => { if (e.isTrusted && partitoQui) segna(false); };
  win.addEventListener('dragstart', (e) => {
    if (!e.isTrusted) return;
    segna(true);
    // Il dragend va al nodo preso anche se il gioco l'ha tolto dalla pagina, e lì la finestra non lo sente (#2890.3).
    const nodo = typeof e.composedPath === 'function' ? e.composedPath()[0] : e.target;
    if (nodo && typeof nodo.addEventListener === 'function') nodo.addEventListener('dragend', finito, { once: true });
  }, true);
  win.addEventListener('dragend', finito, true);
  // Un riquadro ricaricato o tolto mentre si trascina la sua pedina porta via il nodo e il suo dragend.
  win.addEventListener('pagehide', (e) => { if (e.isTrusted && fonte && partitoQui) segna(false); }, true);
  // Ultima rete, se la fine si è persa lo stesso: un trascinamento finito ridà il mouse alla pagina.
  win.addEventListener('mousemove', finito, true);
  // Il segno partito da un altro frame può arrivare dopo il passaggio: al rilascio vale ancora.
  const allaChat = (e) => { if (partitoQui) e.preventDefault(); else prendi(e); };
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
    const audio = conAudio(e.dataTransfer);
    const pdf = conPdf(e.dataTransfer);
    if (!e.isTrusted || partitoQui || !(audio || pdf || conImmagini(e.dataTransfer)) || campoFile(bersaglio(e))) return;
    if (!audio && !pdf) { try { if (!pronta()) return; } catch (_) { return; } }
    nostro = 'dopo';
    win.addEventListener(e.type, dopoLaPagina, { once: true });
  };
  win.addEventListener('dragenter', sopra, true);
  win.addEventListener('dragover', sopra, true);
  // PDF lasciati da soli fuori da una casella e dal pannello: si aprono nel lettore (#3490). Insieme ad altri file, o sul
  // pannello, vanno alla chat con loro.
  const apriPdf = (e, files) => {
    if (!files.length || !ipc || !percorsoDi || delPannello(e)) return false;
    let percorsi = [];
    try { percorsi = files.map((f) => (globalThis.SN_TIPI_IMMAGINE.ePdf(f) ? percorsoDi(f) : '')); } catch (_) { return false; }
    if (!percorsi.every(Boolean)) return false;
    try { ipc.send('filo:pdf-lasciati', percorsi); } catch (_) {}
    return true;
  };
  const conAudio = (dt) => !!percorsoDi && !!ipc && globalThis.SN_TIPI_IMMAGINE?.audioInArrivo(dt) === true;
  // Gli audio al lettore; torna gli altri, che vanno alla chat.
  const apriAudio = (files) => {
    if (!percorsoDi || !ipc) return files;
    require('../shared/lettoreAudio.js');
    const L = globalThis.SN_LETTORE_AUDIO;
    const audio = new Map();
    for (const f of files) {
      if (!L.eAudio(f.name) && !L.eAudioMuto(f.name)) continue;
      let p = '';
      try { p = percorsoDi(f) || ''; } catch (_) {}
      if (p) audio.set(f, p);
    }
    if (audio.size) { try { ipc.send('filo:rilascio-audio', [...audio.values()]); } catch (_) {} }
    return files.filter((f) => !audio.has(f));
  };
  // Un rilascio porta da dove veniva, per i contatori (#1471.2): letto adesso, a evento finito il DataTransfer è vuoto.
  const prendi = (e, nelRiquadroDiFilo = false) => {
    e.preventDefault();
    let files = Array.from((e.dataTransfer && e.dataTransfer.files) || []);
    if (apriPdf(e, files)) return;
    if (!nelRiquadroDiFilo) files = apriAudio(files);
    if (!files.length) return;
    let origine = '';
    try { origine = (globalThis.SN_GESTI && globalThis.SN_GESTI.origineDi(e.dataTransfer)) || ''; } catch (_) { origine = ''; }
    if (files.length) { try { consegna(files, { origine }); } catch (_) {} }
  };
  const seLaPaginaNonLoVuole = (e) => {
    if (e !== inAttesa) return;
    inAttesa = null;
    if (!e.defaultPrevented) allaChat(e);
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
      if (Array.from((e.dataTransfer && e.dataTransfer.types) || []).includes('Files')) prendi(e, true);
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
    allaChat(e);
  }, true);
  // Un'immagine incollata nel pannello è per Filo: la pagina non la vede passare.
  win.addEventListener('paste', (e) => {
    if (!e.isTrusted || !delPannello(e)) return;
    let files = [];
    try { files = globalThis.SN_FORME?.immaginiIncollate(e.clipboardData) || []; } catch (_) { files = []; }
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
