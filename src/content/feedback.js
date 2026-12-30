// Modale «Invia feedback»: testo persistito fra aperture, annotazione a mano libera,
// immagini incollate o trascinate, altri allegati dal selettore.
// Immagini e record vanno a Firebase instradati dal main (il perché è più sotto).

(function (global) {
  'use strict';

  const { MSG } = global.SN_MSG;
  const Popup = global.SN_POPUP;
  const Feedback = global.SN_FEEDBACK;
  const Icons = global.SN_ICONS || {};
  // Allowlist condivisa dei tipi di allegato: decide qui, prima della cifratura.
  const AttachTypes = global.SN_FEEDBACK_ATTACH;

  // Vale sia per «Allega» sia per il drag & drop. Senza la lista condivisa classifyAttachment ammette solo immagini
  // raster: selettore e rifiuto dicono lo stesso.
  const ATTACH_REJECT_MSG = (AttachTypes && AttachTypes.MESSAGGIO_TIPO)
    || 'Tipo di file non supportato. Ammessi: immagini PNG, JPEG, GIF, WebP e BMP.';
  const ATTACH_ACCEPT = AttachTypes ? AttachTypes.ACCEPT : 'image/png,image/jpeg,image/gif,image/webp,image/bmp';

  // Fallback prudente se il modulo condiviso non fosse caricato: si consentono solo le immagini
  // raster note.
  function classifyAttachment(file) {
    if (AttachTypes && typeof AttachTypes.classify === 'function') {
      return AttachTypes.classify(file);
    }
    const t = String(file?.type || '').toLowerCase();
    return /^image\/(png|jpe?g|gif|webp|bmp)$/.test(t) ? 'image' : null;
  }

  // La bozza sopravvive a chiusura/riapertura del box e al riavvio di Filo, ma resta al sito dove è nata (#1071).
  const DRAFT_KEY = global.SN_FILO_UI?.chiaveDiBozza ? global.SN_FILO_UI.chiaveDiBozza('sn_feedback_draft_text') : null;
  // Il testo di un invio che la coda ha buttato (src/main/services/segnalazioneRimessa.js): torna nel campo all'apertura.
  const RIMESSA_KEY = global.SN_FILO_UI?.chiaveDiBozza ? global.SN_FILO_UI.chiaveDiBozza('sn_feedback_rimessa') : null;
  // Colore/tratto del disegno di annotazione.
  const STROKE_COLOR = '#ff3b30';
  const STROKE_WIDTH = 3;

  let activeRoot = null;
  let activeStack = null;
  // Stacca ciò che l'apertura ha agganciato fuori dal riquadro (#1096).
  let pulizia = null;
  // I testi in viaggio verso il server: un riquadro riaperto mentre aspettano non li ripropone come bozza (#1681).
  const inVolo = new Set();
  let daRiaprire = null;
  // L0 (#1403): la rilettura del testo parte dopo questa pausa nello scrivere, così all'invio è già pronta.
  const ANTICIPO_MS = 1500;

  // Avvisa la shell dell'ingresso in annotazione, così l'ombra copre TUTTO Filo e non la sola area
  // pagina.
  function setShellDim(on) {
    try { chrome.runtime.sendMessage({ type: MSG.FEEDBACK_ANNOTATE, on: !!on }); } catch (_) {}
  }


  function close() {
    if (!activeRoot) return;
    const stacca = pulizia;
    pulizia = null;
    try { stacca?.(); } catch (_) {}
    try { activeStack?.unregister?.(); } catch (_) {}
    activeStack = null;
    if (Popup?.togliRiquadro) Popup.togliRiquadro(activeRoot);
    else activeRoot.remove();
    activeRoot = null;
    setShellDim(false);
    // Un feedback che L0 rimanda indietro mentre è aperto un altro riquadro si riapre quando quello si chiude.
    if (daRiaprire) {
      const d = daRiaprire;
      daRiaprire = null;
      setTimeout(() => { if (!activeRoot) apriQui(d); else daRiaprire = d; }, 0);
    }
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = reject;
      r.readAsDataURL(blob);
    });
  }

  // La schermata esce dal computer: password e carta le copre il main. `{ segreti: true, motivo }` se coprirle non
  // riesce, e allora la pagina non parte.
  async function captureScreenshot() {
    try {
      const r = await chrome.runtime.sendMessage({ type: MSG.CAPTURE_VISIBLE_TAB, perSegnalazione: true });
      if (r?.ok && r.dataUrl) return { dataUrl: r.dataUrl };
      if (r?.code === 'coperture') return { segreti: true, motivo: String(r.motivo || '') };
    } catch (_) {}
    return null;
  }

  // Object URL invece di dataUrl perché le CSP delle pagine ospiti bloccano img-src data:. Va
  // revocato quando l'immagine viene rimossa.
  function dataUrlToBlobUrl(dataUrl) {
    try {
      const m = /^data:([^;,]+)(;base64)?,(.*)$/.exec(dataUrl);
      if (!m) return dataUrl;
      const mime = m[1] || 'application/octet-stream';
      const isB64 = !!m[2];
      const raw = isB64 ? atob(m[3]) : decodeURIComponent(m[3]);
      const buf = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) buf[i] = raw.charCodeAt(i);
      return URL.createObjectURL(new Blob([buf], { type: mime }));
    } catch (_) {
      return dataUrl;
    }
  }

  function icon(name, size) {
    try { return typeof Icons[name] === 'function' ? Icons[name](size) : ''; }
    catch (_) { return ''; }
  }

  // `testo`: una segnalazione già scritta da Filo (il falso allarme dal tasto destro sull'avviso di un sito, #813.5).
  // Su un sito il box sta nello strato sopra la scheda, mai nel suo documento (#1509.1).
  function open({ testo = '' } = {}) {
    if (activeRoot) return;
    const qui = () => apriQui({ testo });
    if (global.SN_RIQUADRI_SOPRA?.apri('feedback', { testo: String(testo || '') }, qui)) return;
    qui();
  }

  // `ripresa`: il feedback che torna indietro dall'invio (L0 o un errore), con testo, allegati e avviso intatti.
  function apriQui({ testo: proposta = '', ripresa = null } = {}) {
    if (activeRoot) return;
    const root = document.createElement('div');
    root.className = 'sn-fb-overlay';
    global.SN_FILO_UI?.mark(root);
    root.dataset.snTheme = document.documentElement.dataset.snTheme || '';
    // Solo il box e quattro bottoni; «Cancella disegno» c'è solo quando c'è qualcosa da
    // cancellare.
    root.innerHTML = `
      <canvas class="sn-fb-canvas"></canvas>
      <div class="sn-fb-modal" role="dialog" aria-modal="true" aria-label="Invia feedback">
        <div class="sn-fb-drag" title="Trascina per spostare il box"><span class="sn-fb-grip"></span></div>
        <div class="sn-fb-body">
          <div class="sn-fb-l0" role="alert" hidden></div>
          <div class="sn-fb-campo">
            <div class="sn-fb-evidenze" aria-hidden="true"></div>
            <textarea class="sn-fb-text" rows="4" placeholder="Descrivi il bug o la feature che vorresti. Puoi trascinare qui documenti o immagini."></textarea>
          </div>
          <div class="sn-fb-thumbs"></div>
          <details class="sn-fb-diagnosi"><summary>Partono anche la versione di Filo e gli errori recenti</summary><pre class="sn-fb-diagnosi-testo">Sto preparando il testo che parte…</pre></details>
          <div class="sn-fb-status" aria-live="polite"></div>
        </div>
        <div class="sn-fb-actions">
          <button type="button" class="sn-fb-btn-secondary sn-fb-cancel">Chiudi</button>
          <button type="button" class="sn-fb-btn-secondary sn-fb-attach">${icon('screenshot', 16)}<span>Allega</span></button>
          <button type="button" class="sn-fb-clear" aria-pressed="false">Allega screenshot</button>
          <button type="button" class="sn-fb-btn sn-fb-send">Invia</button>
        </div>
        <input type="file" class="sn-fb-file" accept="${ATTACH_ACCEPT}" multiple hidden />
      </div>
    `;
    // Nel documento (pagine di Filo, o un sito senza strato) dove si vede e si usa: sopra una finestra modale o a schermo intero (#586.2).
    const pezzo = Popup?.riquadro ? Popup.riquadro(root) : root;
    if (global.SN_FILO_UI?.inPrimoPiano) global.SN_FILO_UI.inPrimoPiano(pezzo); else document.documentElement.appendChild(pezzo);
    activeRoot = root;
    // Ciò che si aggancia fuori dal riquadro (window, documento, messaggi) si stacca alla chiusura (#1096): un
    // ascoltatore rimasto tiene in memoria tela, immagini e allegati di ogni apertura, e lo strato sopra un sito vive a lungo.
    const stacchi = [];
    const aggancia = (bersaglio, tipo, fn, opz) => {
      bersaglio.addEventListener(tipo, fn, opz);
      stacchi.push(() => bersaglio.removeEventListener(tipo, fn, opz));
    };
    pulizia = () => { for (const s of stacchi.splice(0).reverse()) { try { s(); } catch (_) {} } };
    setShellDim(true);
    // Abbandonando la pagina senza close() il content script muore e il velo della shell resterebbe
    // appeso: va chiesto di toglierlo. Se «Invia» era già premuto, la segnalazione parte lo stesso (#1664.2).
    aggancia(window, 'pagehide', () => {
      setShellDim(false);
      if (premuto) parteSenzaRiquadro();
    }, { once: true });
    const staccaZoom = Popup?.attachZoomCompensation?.(root);
    if (typeof staccaZoom === 'function') stacchi.push(staccaZoom);
    // Stacking dei popup: sopra i box aperti prima, sotto quelli dopo. Il menu del tasto destro ha
    // z-index più alto e resta sempre sopra.
    activeStack = Popup?.registerStack?.(root) || null;
    const staccaDiagnosi = global.SN_FB_DIAGNOSI?.monta(root.querySelector('.sn-fb-diagnosi'));
    if (typeof staccaDiagnosi === 'function') stacchi.push(staccaDiagnosi);

    const modal = root.querySelector('.sn-fb-modal');
    const dragHandle = root.querySelector('.sn-fb-drag');
    const textEl = root.querySelector('.sn-fb-text');
    const avvisoEl = root.querySelector('.sn-fb-l0');
    const evidenzeEl = root.querySelector('.sn-fb-evidenze');
    const thumbsEl = root.querySelector('.sn-fb-thumbs');
    const statusEl = root.querySelector('.sn-fb-status');
    const sendBtn = root.querySelector('.sn-fb-send');
    const attachBtn = root.querySelector('.sn-fb-attach');
    const clearBtn = root.querySelector('.sn-fb-clear');
    const cancelBtn = root.querySelector('.sn-fb-cancel');
    const canvas = root.querySelector('.sn-fb-canvas');
    const fileInput = root.querySelector('.sn-fb-file');

    const LIMITI = (AttachTypes && AttachTypes.LIMITI) || { immagini: 5, file: 5, byte: 4 * 1024 * 1024 };
    const images = [];
    const MAX_IMAGES = LIMITI.immagini;
    // Allegati NON immagine (pdf, txt, md, json, …): { name, type, size, dataUrl }
    const files = [];
    const MAX_FILES = LIMITI.file;
    const MAX_ATTACH_BYTES = LIMITI.byte;
    // Quello che L0 ha segnato: i pezzi di testo da evidenziare, le immagini e i file da ricontrollare.
    let pezziSegnati = [];
    const immaginiSegnate = new Set();
    const fileSegnati = new Set();

    // Id STABILE della composizione, condiviso da tutti i tentativi: se l'invio va in timeout
    // ma riesce sul server, ripremere «Invia» non duplica (#370). Cambia col contenuto.
    function newSubmissionId() {
      try {
        if (global.crypto?.randomUUID) return global.crypto.randomUUID();
      } catch (_) {}
      return 'sub-' + Date.now() + '-' + Math.random().toString(36).slice(2);
    }
    let submissionId = newSubmissionId();
    function bumpSubmissionId() { submissionId = newSubmissionId(); }

    let saveTimer = null;
    // Chiudendo entro i 250 ms la bozza si scrive subito, non da un timer che sopravvive al riquadro.
    stacchi.push(() => { if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; saveDraft(); } });
    function saveDraft() {
      if (!DRAFT_KEY) return;
      try { chrome.storage.local.set({ [DRAFT_KEY]: textEl.value }); } catch (_) {}
    }
    // Solo se la bozza è ancora quella partita: un riquadro riaperto intanto può averne scritta un'altra (#1681).
    function clearDraft(inviata) {
      if (!DRAFT_KEY) return;
      try {
        if (inviata === undefined) { chrome.storage.local.remove([DRAFT_KEY]); return; }
        chrome.storage.local.get([DRAFT_KEY]).then((r) => {
          if (r?.[DRAFT_KEY] === inviata) chrome.storage.local.remove([DRAFT_KEY]);
        }).catch(() => {});
      } catch (_) {}
    }
    // L0: una rilettura per pausa, pagata da un gesto vero nella casella (patterns/una-chiamata-che-spende-parte-da-un-gesto-vero.md).
    let anticipoTimer = null;
    let gestoPerAnticipo = false;
    let anticipato = '';
    stacchi.push(() => { clearTimeout(anticipoTimer); anticipoTimer = null; });
    function preparaAnticipo(e) {
      const G = global.SN_GESTO;
      const vero = G && typeof G.prendi === 'function'
        ? G.prendi('feedback-l0', undefined, (l) => !!(l && l.el && (l.el === textEl || textEl.contains(l.el))))
        : !!(e && e.isTrusted);
      if (vero) gestoPerAnticipo = true;
      clearTimeout(anticipoTimer);
      anticipoTimer = setTimeout(() => {
        anticipoTimer = null;
        const t = textEl.value.trim();
        if (!gestoPerAnticipo || !t || t === anticipato) return;
        gestoPerAnticipo = false;
        anticipato = t;
        try { chrome.runtime.sendMessage({ type: MSG.FEEDBACK_L0_ANTICIPA, testo: t })?.catch?.(() => {}); } catch (_) {}
      }, ANTICIPO_MS);
    }
    textEl.addEventListener('input', (e) => {
      // Contenuto cambiato → composizione nuova, id di invio fresco.
      bumpSubmissionId();
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => { saveTimer = null; saveDraft(); }, 250);
      aggiornaEvidenze();
      preparaAnticipo(e);
    });
    // Ripristina l'eventuale bozza salvata (solo se l'utente non ha già scritto). Il testo proposto da Filo si
    // aggiunge alla bozza, non la sostituisce: la bozza è dell'utente.
    const inFondo = () => { try { textEl.setSelectionRange(textEl.value.length, textEl.value.length); } catch (_) {} };
    if (ripresa) {
      textEl.value = String(ripresa.testo || '');
      for (const im of ripresa.images || []) images.push(im);
      for (const f of ripresa.files || []) files.push(f);
      if (ripresa.submissionId) submissionId = ripresa.submissionId;
      saveDraft();
    } else if (typeof proposta === 'string' && proposta) { textEl.value = proposta; inFondo(); }
    const accoda = (testo) => { textEl.value = Feedback.accodaTesto(textEl.value, testo); };
    try {
      if (DRAFT_KEY && !ripresa) chrome.storage.local.get([DRAFT_KEY, RIMESSA_KEY].filter(Boolean)).then((r) => {
        const saved = inVolo.has(r?.[DRAFT_KEY]) ? '' : r?.[DRAFT_KEY];
        const rimessa = RIMESSA_KEY && typeof r?.[RIMESSA_KEY] === 'string' ? r[RIMESSA_KEY].trim() : '';
        if (activeRoot !== root) return;
        if (saved && !textEl.value) textEl.value = saved;
        else if (saved && proposta && textEl.value === proposta) {
          // La bozza che contiene già la proposta resta intera: salvare la sola proposta ne butterebbe il resto.
          textEl.value = saved.includes(proposta) ? saved : `${saved}\n\n${proposta}`;
          inFondo();
        }
        if (rimessa) {
          accoda(rimessa);
          inFondo();
          try { chrome.storage.local.remove([RIMESSA_KEY]); } catch (_) {}
        }
        if (proposta || rimessa) saveDraft();
      }).catch(() => {});
    } catch (_) {}

    const ctx = canvas.getContext('2d');
    const strokes = []; // [{ color, width, points: [{x,y}] }] in coordinate viewport CSS
    let drawing = false;
    let curStroke = null;
    // La barra in alto vive in un altro processo: se ci si è disegnato sopra lo sappiamo solo via
    // broadcast FEEDBACK_DRAW_STATE.
    let topbarHasDrawing = false;

    function sizeCanvas() {
      const dpr = window.devicePixelRatio || 1;
      const w = window.innerWidth;
      const h = window.innerHeight;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      canvas.style.width = w + 'px';
      canvas.style.height = h + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      redraw();
    }
    function redraw() {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const s of strokes) {
        if (s.points.length < 1) continue;
        ctx.strokeStyle = s.color;
        ctx.lineWidth = s.width;
        ctx.beginPath();
        s.points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        // Un punto solo: il micro-scostamento disegna un puntino invece di niente.
        if (s.points.length === 1) { ctx.lineTo(s.points[0].x + 0.1, s.points[0].y + 0.1); }
        ctx.stroke();
      }
    }
    function hasPageDrawing() { return strokes.some((s) => s.points.length > 0); }
    function hasAnyDrawing() { return hasPageDrawing() || topbarHasDrawing; }

    // Un bottone, due stati: «Allega screenshot» (all'invio si allega lo scatto anche senza
    // disegnare), e appena si disegna diventa «Cancella».
    let shotArmed = false;
    function updateClearBtn() {
      const drawing = hasAnyDrawing();
      const selected = shotArmed || drawing;
      clearBtn.textContent = drawing ? 'Cancella' : 'Allega screenshot';
      clearBtn.classList.toggle('sn-fb-clear--on', selected);
      clearBtn.setAttribute('aria-pressed', String(selected));
    }
    const refreshClear = updateClearBtn;

    canvas.addEventListener('pointerdown', (e) => {
      drawing = true;
      curStroke = { color: STROKE_COLOR, width: STROKE_WIDTH, points: [{ x: e.clientX, y: e.clientY }] };
      strokes.push(curStroke);
      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
      e.preventDefault();
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!drawing || !curStroke) return;
      curStroke.points.push({ x: e.clientX, y: e.clientY });
      redraw();
    });
    function endStroke() {
      if (!drawing) return;
      drawing = false;
      curStroke = null;
      refreshClear();
    }
    canvas.addEventListener('pointerup', endStroke);
    canvas.addEventListener('pointercancel', endStroke);
    aggancia(window, 'resize', sizeCanvas);
    sizeCanvas();
    // La tela a tutto schermo pesa larghezza × altezza × dpr²: si libera alla chiusura, non quando passa il GC.
    stacchi.push(() => { canvas.width = 0; canvas.height = 0; });

    // «Cancella disegno» pulisce i tratti della pagina E quelli della barra in alto, che vivono
    // nella shell: un bottone solo cancella tutto.
    clearBtn.addEventListener('click', () => {
      if (hasAnyDrawing()) {
        strokes.length = 0;
        redraw();
        try { chrome.runtime.sendMessage({ type: MSG.FEEDBACK_CLEAR_DRAW }); } catch (_) {}
        topbarHasDrawing = false;
        shotArmed = false;
      } else {
        shotArmed = !shotArmed;
      }
      updateClearBtn();
    });

    // La shell dice se c'è o non c'è più un disegno sulla barra, così «Cancella disegno» compare
    // anche quando si è disegnato SOLO lassù.
    function onBroadcast(message) {
      if (activeRoot !== root) return;
      if (message?.type === MSG.FEEDBACK_DRAW_STATE) {
        topbarHasDrawing = !!message.topbar;
        refreshClear();
      }
    }
    try {
      chrome.runtime.onMessage.addListener(onBroadcast);
      stacchi.push(() => chrome.runtime.onMessage.removeListener(onBroadcast));
    } catch (_) {}

    function revocaMiniature() {
      thumbsEl.querySelectorAll('img[data-sn-objurl="1"]').forEach((img) => {
        try { URL.revokeObjectURL(img.src); } catch (_) {}
      });
    }
    stacchi.push(revocaMiniature);
    // Ogni immagine col suo elemento: quella che arriva prende il posto del suo segnaposto, senza ridisegnare le altre.
    const nodi = new WeakMap();
    function miniatura(img) {
      const wrap = document.createElement('div');
      wrap.className = 'sn-fb-thumb';
      nodi.set(img, wrap);
      const togli = () => { images.splice(images.indexOf(img), 1); immaginiSegnate.delete(img); ultimoDetto = ''; bumpSubmissionId(); renderThumbs(); aggiornaStato(); };
      if (img.attesa) {
        wrap.classList.add('sn-fb-thumb--attesa');
        wrap.title = img.name || 'immagine';
        wrap.addEventListener('click', togli);
      } else {
        if (immaginiSegnate.has(img)) wrap.classList.add('sn-fb-thumb--l0');
        const imEl = document.createElement('img');
        imEl.src = dataUrlToBlobUrl(img.dataUrl);
        imEl.dataset.snObjurl = '1';
        imEl.alt = '';
        imEl.title = immaginiSegnate.has(img) ? 'Da ricontrollare: clicca per ingrandire' : 'Clicca per ingrandire';
        imEl.addEventListener('click', () => openLightbox(img.dataUrl));
        wrap.appendChild(imEl);
      }
      const xBtn = document.createElement('button');
      xBtn.type = 'button';
      xBtn.className = 'sn-fb-thumb-x';
      xBtn.setAttribute('aria-label', 'Rimuovi');
      xBtn.textContent = '×';
      xBtn.addEventListener('click', (e) => { e.stopPropagation(); togli(); });
      wrap.appendChild(xBtn);
      return wrap;
    }
    function renderThumbs() {
      revocaMiniature();
      thumbsEl.innerHTML = '';
      for (const img of images) thumbsEl.appendChild(miniatura(img));
      files.forEach((f, i) => {
        const chip = document.createElement('div');
        chip.className = 'sn-fb-file-chip';
        chip.title = f.name;
        if (fileSegnati.has(f)) {
          chip.classList.add('sn-fb-file-chip--l0');
          chip.title = `${f.name}: da ricontrollare`;
        }
        const ic = document.createElement('span');
        ic.className = 'sn-fb-file-ic';
        // Icona documento in linea: nel set condiviso non c'è un'icona 'file'.
        ic.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>';
        const nameEl = document.createElement('span');
        nameEl.className = 'sn-fb-file-name';
        nameEl.textContent = f.name;
        const sizeEl = document.createElement('span');
        sizeEl.className = 'sn-fb-file-size';
        sizeEl.textContent = globalThis.SN_NUMERI.byte(f.size);
        const xBtn = document.createElement('button');
        xBtn.type = 'button';
        xBtn.className = 'sn-fb-file-x';
        xBtn.setAttribute('aria-label', 'Rimuovi');
        xBtn.textContent = '×';
        xBtn.addEventListener('click', () => { files.splice(i, 1); fileSegnati.delete(f); bumpSubmissionId(); renderThumbs(); });
        chip.appendChild(ic);
        chip.appendChild(nameEl);
        chip.appendChild(sizeEl);
        chip.appendChild(xBtn);
        thumbsEl.appendChild(chip);
      });
    }

    // Le parti segnate da L0 si ritrovano nel testo com'è adesso: corretta una parte, la sua evidenza sparisce. Il
    // testo dello sfondo è quello dell'utente, scritto come testo e mai come markup.
    function aggiornaEvidenze() {
      evidenzeEl.textContent = '';
      const v = textEl.value;
      const tratti = [];
      for (const p of pezziSegnati) {
        if (!p.testo) continue;
        let i = v.indexOf(p.testo);
        let guardia = 0;
        while (i >= 0 && guardia++ < 200) { tratti.push([i, i + p.testo.length]); i = v.indexOf(p.testo, i + p.testo.length); }
      }
      if (!tratti.length) { evidenzeEl.parentElement.classList.remove('sn-fb-campo--evidenze'); return; }
      tratti.sort((a, b) => a[0] - b[0]);
      let at = 0;
      for (const [a, b] of tratti) {
        if (b <= at) continue;
        const da = Math.max(a, at);
        if (da > at) evidenzeEl.appendChild(document.createTextNode(v.slice(at, da)));
        const m = document.createElement('mark');
        m.textContent = v.slice(da, b);
        evidenzeEl.appendChild(m);
        at = b;
      }
      // Lo spazio in coda tiene l'ultima riga vuota alta quanto quella della casella.
      evidenzeEl.appendChild(document.createTextNode(v.slice(at) + ' '));
      evidenzeEl.parentElement.classList.add('sn-fb-campo--evidenze');
      allineaEvidenze();
    }
    // La barra di scorrimento della casella (Windows, Linux) stringe le sue righe: lo sfondo prende lo stesso margine,
    // se no va a capo altrove e l'evidenza scivola su un'altra riga.
    function allineaEvidenze() {
      if (!evidenzeEl.parentElement.classList.contains('sn-fb-campo--evidenze')) return;
      const cs = getComputedStyle(textEl);
      const bordi = (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.borderRightWidth) || 0);
      const barra = Math.max(0, textEl.offsetWidth - textEl.clientWidth - bordi);
      evidenzeEl.style.paddingRight = `${(parseFloat(cs.paddingRight) || 0) + barra}px`;
      evidenzeEl.scrollTop = textEl.scrollTop;
    }
    textEl.addEventListener('scroll', () => { evidenzeEl.scrollTop = textEl.scrollTop; });
    if (typeof ResizeObserver === 'function') {
      const ro = new ResizeObserver(() => allineaEvidenze());
      ro.observe(textEl);
      stacchi.push(() => ro.disconnect());
    }

    // L'avviso di L0 sopra la casella: frasi e due strade, correggere o mandarlo com'è.
    function mostraRilettura(r) {
      pezziSegnati = Array.isArray(r?.pezzi) ? r.pezzi.filter((p) => p && typeof p.testo === 'string') : [];
      immaginiSegnate.clear();
      for (const k of Array.isArray(r?.immagini) ? r.immagini : []) if (images[k]) immaginiSegnate.add(images[k]);
      fileSegnati.clear();
      for (const k of Array.isArray(r?.allegati) ? r.allegati : []) if (files[k]) fileSegnati.add(files[k]);
      avvisoEl.textContent = '';
      const titolo = document.createElement('div');
      titolo.className = 'sn-fb-l0-titolo';
      titolo.textContent = String(r?.titolo || 'Prima che parta, ricontrolla.');
      const lista = document.createElement('ul');
      lista.className = 'sn-fb-l0-frasi';
      for (const f of Array.isArray(r?.frasi) ? r.frasi : []) {
        const li = document.createElement('li');
        li.textContent = String(f);
        lista.appendChild(li);
      }
      const azioni = document.createElement('div');
      azioni.className = 'sn-fb-l0-azioni';
      const correggi = document.createElement('button');
      correggi.type = 'button';
      correggi.className = 'sn-fb-btn-secondary sn-fb-l0-correggi';
      correggi.textContent = 'Correggi';
      correggi.title = 'Torna al testo, sulla prima parte segnata';
      correggi.addEventListener('click', (e) => {
        if (!e.isTrusted) return;
        avvisoEl.hidden = true;
        const v = textEl.value;
        const primo = pezziSegnati.map((p) => v.indexOf(p.testo)).filter((i) => i >= 0).sort((a, b) => a - b)[0];
        textEl.focus();
        if (primo !== undefined) {
          const p = pezziSegnati.find((x) => v.indexOf(x.testo) === primo);
          try { textEl.setSelectionRange(primo, primo + p.testo.length); } catch (_) {}
        } else {
          thumbsEl.querySelector('.sn-fb-thumb--l0, .sn-fb-file-chip--l0')?.scrollIntoView?.({ block: 'nearest' });
        }
      });
      const manda = document.createElement('button');
      manda.type = 'button';
      manda.className = 'sn-fb-btn-secondary sn-fb-l0-manda';
      manda.textContent = 'Manda così';
      manda.title = 'Manda il feedback com’è, senza rileggerlo';
      manda.addEventListener('click', (e) => { if (e.isTrusted) invia({ rileggi: false }); });
      azioni.appendChild(correggi);
      azioni.appendChild(manda);
      avvisoEl.appendChild(titolo);
      avvisoEl.appendChild(lista);
      avvisoEl.appendChild(azioni);
      avvisoEl.hidden = false;
      renderThumbs();
      aggiornaEvidenze();
    }

    // Un allegato lasciato fuori si dice col suo nome e il perché, anche in mezzo ad altri entrati (#1681). Ritornano
    // null se l'allegato è entrato, sennò { name, reason }.
    const TIPO_NO = 'tipo non supportato';
    const scarto = (f, reason, ripiego) => ({ name: String(f?.name || ripiego), reason });
    // { file } entro il tetto, { motivo }, o null se non è un'immagine: le regole stanno in src/shared/immaginiChat.js.
    async function preparaImmagine(blob) {
      const IC = global.SN_IMMAGINI_CHAT;
      if (IC && typeof IC.perLaSegnalazione === 'function') return IC.perLaSegnalazione(blob);
      if (classifyAttachment(blob) !== 'image') return null;
      return blob.size > MAX_ATTACH_BYTES ? { motivo: 'troppo grande (max 4 MB)' } : { file: blob };
    }
    // Solo immagini raster note o da ridisegnare: esclude image/svg+xml, che è un documento attivo, e ogni altro tipo
    // che si spacci per immagine.
    const eImmagine = (f) => classifyAttachment(f) === 'image' || !!global.SN_IMMAGINI_CHAT?.daRidisegnare?.(f);
    // Il posto preso da un'immagine appena arriva: conta nel tetto, si vede subito e si può togliere (#1664.2).
    function prendiPosto(f) {
      if (!f || !eImmagine(f) || images.length >= MAX_IMAGES) return null;
      const posto = { attesa: true, name: String(f.name || '') };
      if (!images.some((x) => x.attesa)) inPreparazione.clear();
      inPreparazione.add(posto);
      images.push(posto);
      thumbsEl.insertBefore(miniatura(posto), thumbsEl.querySelector('.sn-fb-file-chip'));
      return posto;
    }
    async function addImageFromBlob(blob, posto) {
      if (!blob) return null;
      if (!eImmagine(blob)) return scarto(blob, TIPO_NO, 'immagine');
      if (!posto) return scarto(blob, `oltre le ${MAX_IMAGES} immagini ammesse`, 'immagine incollata');
      if (!images.includes(posto)) return null;
      const pronta = await preparaImmagine(blob);
      if (!pronta) return scarto(blob, TIPO_NO, 'immagine');
      if (pronta.motivo) return scarto(blob, pronta.motivo, 'immagine incollata');
      const dataUrl = await blobToDataUrl(pronta.file);
      if (!images.includes(posto)) return null;
      delete posto.attesa;
      Object.assign(posto, { dataUrl, avviso: pronta.avviso || '' });
      nodi.get(posto)?.replaceWith(miniatura(posto));
      bumpSubmissionId();
      return null;
    }

    async function addAttachment(file, posto) {
      if (!file) return null;
      // Stesso filtro per «Allega» e per il drop: `accept` non vincola né il drop né la scelta
      // «Tutti i file», quindi la whitelist va applicata qui, sul tipo reale.
      const kind = classifyAttachment(file);
      if (eImmagine(file)) return addImageFromBlob(file, posto);
      if (!kind) return scarto(file, TIPO_NO, 'allegato');
      if (files.length >= MAX_FILES) return scarto(file, `oltre i ${MAX_FILES} file ammessi`, 'allegato');
      if (file.size > MAX_ATTACH_BYTES) return scarto(file, 'troppo grande (max 4 MB)', 'allegato');
      // Il tipo con cui si dichiara lo decide l'invio (SN_FEEDBACK.tipoAllegato), per ogni casella che allega.
      const dataUrl = await blobToDataUrl(file);
      files.push({
        name: file.name || 'allegato',
        type: file.type || 'application/octet-stream',
        size: file.size || 0,
        dataUrl,
      });
      bumpSubmissionId();
      renderThumbs();
      return null;
    }

    // Tutti gli allegati di un gesto (una scelta, un rilascio, un incolla), poi un messaggio solo per quelli rimasti fuori.
    // Finché un lavoro è in corso, «Invia» lo aspetta (#1664.2).
    const lavori = new Set();
    // Le immagini arrivate dall'ultima volta che nessuna si preparava, e i documenti ancora da leggere.
    const inPreparazione = new Set();
    const daLeggere = new Set();
    let durante = null;
    let ultimoDetto = '';
    // Sotto le miniature: il messaggio di adesso, poi ciò che vale finché l'immagine è allegata (una GIF che parte ferma).
    let messaggio = '';
    let fermato = false;
    function aggiornaStato(nuovo = messaggio) {
      messaggio = durante ? global.SN_ALLEGATI_SEGNALAZIONE.contoFoto(images.filter((x) => inPreparazione.has(x))) || 'Preparo gli allegati…' : nuovo;
      const avvisi = images.filter((x) => x.avviso).map((x) => `«${x.name || 'immagine'}» ${x.avviso}.`);
      if (!avvisi.length) fermato = false;
      statusEl.textContent = [messaggio, fermato ? 'Non è ancora partito: leggi qui sotto e, se va bene, premi di nuovo «Invia».' : '', ...avvisi]
        .filter(Boolean).join('\n');
    }
    async function allega(lista, aggiungi = addAttachment) {
      const lavoro = allegaTutti(lista, aggiungi);
      lavori.add(lavoro);
      try {
        const detto = await lavoro;
        ultimoDetto = detto;
        if (durante) { if (detto) durante.push(detto); } else if (lista.length) aggiornaStato(detto);
      } finally { lavori.delete(lavoro); }
    }
    async function allegaTutti(lista, aggiungi) {
      const fuori = [];
      const voci = lista.map((f) => [f, prendiPosto(f)]);
      for (const [f, posto] of voci) if (!posto && !eImmagine(f) && classifyAttachment(f)) daLeggere.add(f);
      if (voci.some(([, p]) => p)) { bumpSubmissionId(); aggiornaStato(); }
      for (const [f, posto] of voci) {
        if (activeRoot !== root) break;
        const no = await aggiungi(f, posto).catch(() => scarto(f, 'non si legge', 'allegato'));
        daLeggere.delete(f);
        if (posto?.attesa && images.includes(posto)) { images.splice(images.indexOf(posto), 1); nodi.get(posto)?.remove(); }
        aggiornaStato();
        if (no) fuori.push(no);
      }
      if (!fuori.length) return '';
      const elenco = Feedback?.fraseAllegatiSaltati ? Feedback.fraseAllegatiSaltati(fuori)
        : fuori.map((f) => `«${f.name}»: ${f.reason}`).join('; ');
      const tipi = fuori.some((f) => f.reason === TIPO_NO)
        ? ` ${(AttachTypes && AttachTypes.AMMESSI) ? `Ammessi: ${AttachTypes.AMMESSI}.` : ATTACH_REJECT_MSG}` : '';
      return `${fuori.length === 1 ? 'Non allegato' : 'Non allegati'} ${elenco}.${tipi}`;
    }

    // «Invia» premuto con delle foto ancora in preparazione: il conto si vede, e parte appena sono pronte. Torna quello
    // che c'era da dire sugli allegati arrivati intanto, o null se intanto il riquadro è stato chiuso.
    async function aspettaAllegati() {
      durante = [];
      statusEl.classList.add('sn-fb-status--attesa');
      aggiornaStato();
      while (lavori.size && activeRoot === root) await Promise.allSettled([...lavori]);
      const detto = durante.join(' ');
      durante = null;
      statusEl.classList.remove('sn-fb-status--attesa');
      return activeRoot === root ? detto : null;
    }

    // Da «Invia» alla partenza: cosa rileggere e quali avvisi l'utente aveva già davanti. Null se niente sta partendo.
    let premuto = null;
    // Instradato dal main perché la CSP della pagina ospite blocca i fetch verso firestore e firebasestorage dal preload; il
    // main usa undici (Node) e non è soggetto a quella CSP. Nello strato la pagina è quella sotto, non il documento dello strato.
    // Il segno dell'installazione (clientId, clientIdHash) lo mette il main, per ogni pagina (#1822).
    function componi(immagini) {
      const sotto = global.SN_FILO_UI?.nelloStrato ? global.SN_PAGINA_SOTTO : null;
      return {
        text: textEl.value.trim(),
        url: sotto ? String(sotto.url || '') : location.href,
        title: sotto ? String(sotto.titolo || '') : document.title,
        userAgent: navigator.userAgent,
        // Il nome resta sul computer: lo leggono l'avviso degli allegati non partiti e l'elenco delle segnalazioni.
        images: immagini.map(({ dataUrl, name }) => ({ dataUrl, name })),
        files: files.slice(),
        submissionId,
      };
    }
    // La pagina se ne va fra «Invia» e la partenza: parte ciò che è pronto, e il main dice cosa manca. Una GIF ferma di
    // cui nessuno aveva letto l'avviso conta fra ciò che manca.
    function parteSenzaRiquadro() {
      const { rileggi, visti } = premuto;
      premuto = null;
      const pronte = images.filter((x) => !x.attesa && (!x.avviso || visti.has(x)));
      const mancano = images.length - pronte.length + daLeggere.size + (shotArmed || hasAnyDrawing() ? 1 : 0);
      const totale = pronte.length + files.length + mancano;
      saveDraft();
      try { chrome.runtime.sendMessage({ type: MSG.SUBMIT_FEEDBACK, payload: componi(pronte), rileggi, senzaRiquadro: { mancano, totale } })?.catch?.(() => {}); } catch (_) {}
      close();
    }

    cancelBtn.addEventListener('click', close);
    // Il click sul velo non chiude: si esce solo dal bottone o con Esc.
    function closeLightbox(lb) {
      const im = lb.querySelector('img');
      if (im) { try { URL.revokeObjectURL(im.src); } catch (_) {} }
      lb.remove();
    }
    function openLightbox(dataUrl) {
      const prev = root.querySelector('.sn-fb-lightbox');
      if (prev) closeLightbox(prev);
      const lb = document.createElement('div');
      lb.className = 'sn-fb-lightbox';
      const im = document.createElement('img');
      im.src = dataUrlToBlobUrl(dataUrl);
      im.alt = '';
      lb.appendChild(im);
      lb.addEventListener('click', () => closeLightbox(lb));
      root.appendChild(lb);
    }
    stacchi.push(() => { const lb = root.querySelector('.sn-fb-lightbox'); if (lb) closeLightbox(lb); });

    aggancia(document, 'keydown', (e) => {
      if (activeRoot !== root || e.key !== 'Escape') return;
      // Se è aperta la lightbox di uno screenshot, ESC chiude prima quella.
      const lb = root.querySelector('.sn-fb-lightbox');
      // Evita che lo stesso ESC inneschi anche la chiusura del topmost gestita dal modulo Popup.
      e.stopImmediatePropagation();
      if (lb) closeLightbox(lb);
      else close();
    }, true);

    // Paste immagini nel modal. Allegare è dell'utente: un incolla fabbricato non porta niente (il trascinamento
    // fabbricato lo ferma soloGestiVeri, sui siti). Nel documento di un sito arriva la copia del ponte (eventoNelRiquadro).
    modal.addEventListener('paste', async (e) => {
      if (!(global.SN_FILO_UI?.veroONostro ? global.SN_FILO_UI.veroONostro(e) : e.isTrusted)) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      const blobs = Array.from(items).filter((it) => it.type?.startsWith('image/')).map((it) => it.getAsFile()).filter(Boolean);
      // Un'immagine copiata porta anche il suo indirizzo come testo (#2557): nella casella non ci va. Un foglio di calcolo,
      // che porta una foto di sé accanto al testo, lascia anche il testo.
      const letto = (tipo) => e.clipboardData.getData(tipo);
      if (blobs.length && global.SN_FORME?.leggi({ testo: letto('text/plain'), html: letto('text/html'), immagine: true }).cosa === 'immagine') e.preventDefault();
      if (blobs.length) await allega(blobs, addImageFromBlob);
    });

    // Immagini incollate col tasto destro: evento su misura da content.js.
    modal.addEventListener('filo:paste-image', async (e) => {
      if (!global.SN_FILO_UI?.veroONostro?.(e)) return;
      if (e.detail?.blob) {
        e.preventDefault();
        await allega([e.detail.blob], addImageFromBlob);
      }
    });

    // Si può trascinare un'immagine OVUNQUE dentro il box, non in un riquadro dedicato. Un testo sulla casella lo scrive
    // il browser, e se viene da lei la parola si sposta (#1340.1): lì il box non ferma il rilascio.
    const nellaCasella = (e) => e.target === textEl && !Array.from(e.dataTransfer?.types || []).includes('Files');
    ['dragenter', 'dragover'].forEach((ev) => modal.addEventListener(ev, (e) => {
      if (nellaCasella(e)) { modal.classList.remove('sn-fb-drop-hover'); return; }
      e.preventDefault(); modal.classList.add('sn-fb-drop-hover');
    }));
    ['dragleave', 'drop'].forEach((ev) => modal.addEventListener(ev, (e) => {
      modal.classList.remove('sn-fb-drop-hover');
      if (!nellaCasella(e)) e.preventDefault();
    }));
    modal.addEventListener('drop', async (e) => {
      const dropped = e.dataTransfer?.files;
      // Qui servono solo i file: un testo lasciato nel riquadro non va da nessuna parte (#1471).
      if (global.SN_FILO_UI?.veroONostro ? global.SN_FILO_UI.veroONostro(e) : e.isTrusted) try { Popup?.conta?.(global.SN_GESTI?.rilascio(e.dataTransfer, 'campo_feedback', !!(dropped && dropped.length))); } catch (_) {}
      if (!dropped || !dropped.length) return;
      await allega(Array.from(dropped));
    });

    // "Allega": apre il selettore file. Si possono allegare immagini E altri
    // file (pdf, txt, md, json…), oltre a incolla/trascina. Parità tra i
    // cammini equivalenti.
    attachBtn.addEventListener('click', (e) => { if (e.isTrusted) { try { fileInput.click(); } catch (_) {} } });
    fileInput.addEventListener('change', async () => {
      const picked = Array.from(fileInput.files || []);
      fileInput.value = '';
      await allega(picked);
    });

    // Invio: solo dal clic dell'utente sul tasto (#1071). «Manda così» dall'avviso di L0 salta la rilettura.
    sendBtn.addEventListener('click', (e) => { if (e.isTrusted) invia({ rileggi: true }); });
    let inviando = false;
    async function invia({ rileggi }) {
      if (inviando || activeRoot !== root) return;
      // Le foto lasciate prima di «Invia» partono anche se si stanno ancora preparando (#1664.2). Il riquadro resta aperto:
      // chiuso, lo strato sopra un sito può sparire con loro. «Chiudi» ferma l'invio, e il testo resta in bozza.
      let suiAllegati = '';
      fermato = false;
      const visti = new Set(images.filter((x) => x.avviso));
      premuto = { rileggi: rileggi !== false, visti };
      if (lavori.size) {
        inviando = true;
        sendBtn.disabled = true;
        suiAllegati = await aspettaAllegati();
        inviando = false;
        sendBtn.disabled = false;
        if (suiAllegati === null) { premuto = null; return; }
        // Che una GIF parte ferma si legge prima dell'invio, anche se «Invia» è arrivato prima che Filo lo sapesse.
        if (images.some((x) => x.avviso && !visti.has(x))) {
          premuto = null;
          fermato = true;
          aggiornaStato(suiAllegati);
          return;
        }
      }
      const text = textEl.value.trim();
      const wantShot = shotArmed || hasAnyDrawing();
      if (!text && images.length === 0 && files.length === 0 && !wantShot) {
        premuto = null;
        aggiornaStato(suiAllegati || ultimoDetto || 'Scrivi qualcosa, allega un file/immagine o annota lo schermo.');
        return;
      }
      // Un esito che arriva col riquadro già chiuso (Esc durante l'invio) si legge in un avviso.
      const dici = (testo) => {
        statusEl.classList.remove('sn-fb-status--attesa');
        if (activeRoot === root) aggiornaStato(testo);
        else Popup?.showToast?.(testo, { duration: 6000 });
      };
      const riprova = (testo) => { premuto = null; dici(testo); sendBtn.disabled = false; cancelBtn.disabled = false; inviando = false; };
      const testoInviato = textEl.value;
      inVolo.add(testoInviato);
      inviando = true;
      sendBtn.disabled = true;
      cancelBtn.disabled = true;
      statusEl.textContent = 'Invio in corso…';
      statusEl.classList.add('sn-fb-status--attesa');
      // Dopo la chiusura il feedback torna indietro intatto, con quello che L0 ha visto o con l'errore (#1403).
      let partito = null;
      let attesa = null;
      const riapri = (extra) => {
        try { attesa?.close?.(); } catch (_) {}
        const d = { ripresa: { testo: testoInviato, images: partito.images, files: partito.files, submissionId: partito.submissionId, ...extra } };
        if (activeRoot) daRiaprire = d;
        else apriQui(d);
      };
      try {
        const outImages = images.slice();
        let senzaSchermata = '';
        // Il deposito tiene cinque immagini: la schermata che non ci sta si dice, non sparisce (#1681).
        if (wantShot && outImages.length >= MAX_IMAGES) {
          senzaSchermata = `La schermata annotata non è partita: c'erano già ${MAX_IMAGES} immagini, il massimo.`;
        } else if (wantShot) {
          // Overlay nascosto (box + ombra) per non finire dentro lo scatto.
          root.style.visibility = 'hidden';
          await new Promise((r) => setTimeout(r, 60));
          const foto = await captureScreenshot();
          const shot = foto?.dataUrl || null;
          // Lo scatto annotato della barra in alto si chiede solo se ci si ha disegnato sopra.
          let topbarShot = null;
          if (topbarHasDrawing) {
            try {
              const r = await chrome.runtime.sendMessage({ type: MSG.CAPTURE_FEEDBACK_TOPBAR });
              if (r?.ok && r.dataUrl) topbarShot = r.dataUrl;
            } catch (_) {}
          }
          root.style.visibility = '';
          const full = (shot || topbarShot) ? await global.SN_IMMAGINI_CHAT.schermataAnnotata(shot, topbarShot, strokes, MAX_ATTACH_BYTES) : null;
          const perche = foto?.motivo === 'misura'
            ? 'la pagina non ha risposto in tempo, e senza sapere dove sono i campi password o carta non la mando.'
            : foto?.motivo === 'riquadri'
              ? 'nella pagina c’è un riquadro di un altro sito che non sono riuscito a coprire.'
              : 'nella pagina c’è un campo riservato (password o carta) che non sono riuscito a coprire.';
          if (full) {
            outImages.push({ dataUrl: full, name: 'schermata annotata' });
            if (foto?.segreti) senzaSchermata = `Della schermata è partita solo la barra in alto: ${perche}`;
          } else if (foto?.segreti) {
            senzaSchermata = `La schermata non è partita: ${perche}`;
          } else {
            senzaSchermata = (shot || topbarShot)
              ? 'Non sono riuscito a preparare la schermata annotata.'
              : 'Screenshot non disponibile su questa pagina.';
          }
        }
        // Senza testo né allegati partirebbe un feedback vuoto (#1667): il riquadro resta aperto e dice perché.
        if (!text && outImages.length === 0 && files.length === 0) {
          riprova(senzaSchermata || 'Scrivi qualcosa, allega un file/immagine o annota lo schermo.');
          return;
        }
        // Instradato dal main perché la CSP della pagina ospite blocca i fetch verso firestore e
        // firebasestorage dal preload; il main usa undici (Node) e non è soggetto a quella CSP.
        // Nello strato la pagina è quella sotto, non il documento dello strato.
        const sotto = global.SN_FILO_UI?.nelloStrato ? global.SN_PAGINA_SOTTO : null;
        const payload = {
          text,
          url: sotto ? String(sotto.url || '') : location.href,
          title: sotto ? String(sotto.titolo || '') : document.title,
          userAgent: navigator.userAgent,
          // Il segno dell'installazione (clientId, clientIdHash) lo mette il main, per ogni pagina (#1822).
          images: outImages,
          files: files.slice(),
          submissionId,
        };
        partito = { images: outImages.slice(), files: files.slice(), submissionId };
        // Il riquadro si chiude subito (#1403): il feedback è al sicuro nella coda del main, e se torna indietro
        // si riapre intatto. Chiuso con Esc durante lo scatto, il riquadro aperto adesso è un altro: resta (#1681).
        if (activeRoot === root) {
          clearTimeout(saveTimer);
          saveTimer = null;
          clearDraft();
          close();
        } else {
          clearDraft(testoInviato);
        }
        attesa = Popup?.showToast?.('Sto inviando il feedback', { duration: 0 }) || null;
        const res = await chrome.runtime.sendMessage({ type: MSG.SUBMIT_FEEDBACK, payload, rileggi: rileggi !== false });
        if (!res?.ok && res?.rilettura) {
          riapri({ rilettura: res.rilettura, messaggio: suiAllegati });
          return;
        }
        if (!res?.ok) {
          const err = new Error(res?.error || 'invio fallito');
          // #602 — quando il no arriva dalla cifratura (o è un feedback che partirebbe vuoto), il main manda già
          // la frase intera per chi legge: mostrarla così com'è.
          err.fraseGiaPronta = !!(res?.cifratura || res?.frase);
          throw err;
        }
        try { attesa?.close?.(); } catch (_) {}
        // Una segnalazione si ringrazia e basta (#3148): nessun premio, nessuna cifra.
        // «Inviato» solo a consegna avvenuta (#1667); gli allegati saltati li dice l'avviso nella finestra.
        const n = res.saltati ? 0 : partito.images.length;
        const conto = n ? `, con ${n === 1 ? 'un’immagine' : `${n} immagini`}` : '';
        const detto = res.consegnato ? `Grazie! Feedback inviato${conto}.` : 'Feedback in partenza: arriva da solo appena c’è rete.';
        const altro = [suiAllegati, senzaSchermata].filter(Boolean).join(' ');
        Popup?.showToast?.([detto, altro].filter(Boolean).join(' '),
          { duration: altro ? 5500 : (!res.consegnato ? 4000 : 2800) });
      } catch (e) {
        console.error('[SN feedback] submit', e);
        root.style.visibility = '';
        const frase = e?.fraseGiaPronta ? String(e.message) : ('Errore invio: ' + (e?.message || e));
        if (partito) riapri({ messaggio: [frase, suiAllegati].filter(Boolean).join(' ') });
        else riprova(frase);
      } finally {
        inVolo.delete(testoInviato);
      }
    }

    // Centra orizzontalmente con `left` INTERO: translateX(-50%) su display HiDPI cadrebbe su un
    // pixel frazionario e sfocherebbe il testo.
    function centerModal() {
      const w = modal.offsetWidth || 540;
      modal.style.left = Math.max(8, Math.round((window.innerWidth - w) / 2)) + 'px';
    }
    centerModal();

    let dragState = null;
    dragHandle.addEventListener('pointerdown', (e) => {
      const rect = modal.getBoundingClientRect();
      dragState = { dx: e.clientX - rect.left, dy: e.clientY - rect.top, w: rect.width, h: rect.height };
      // Passa da ancoraggio `bottom` a `top` per poter spostare liberamente.
      modal.style.bottom = 'auto';
      modal.style.top = Math.round(rect.top) + 'px';
      modal.style.left = Math.round(rect.left) + 'px';
      try { dragHandle.setPointerCapture(e.pointerId); } catch (_) {}
      e.preventDefault();
    });
    dragHandle.addEventListener('pointermove', (e) => {
      if (!dragState) return;
      const maxL = Math.max(4, window.innerWidth - dragState.w - 4);
      const maxT = Math.max(4, window.innerHeight - dragState.h - 4);
      const left = Math.min(Math.max(4, Math.round(e.clientX - dragState.dx)), maxL);
      const top = Math.min(Math.max(4, Math.round(e.clientY - dragState.dy)), maxT);
      modal.style.left = left + 'px';
      modal.style.top = top + 'px';
    });
    function endDrag(e) {
      if (!dragState) return;
      dragState = null;
      try { dragHandle.releasePointerCapture(e.pointerId); } catch (_) {}
    }
    dragHandle.addEventListener('pointerup', endDrag);
    dragHandle.addEventListener('pointercancel', endDrag);

    updateClearBtn();
    textEl.focus();
    if (proposta) inFondo();
    if (ripresa) {
      renderThumbs();
      if (ripresa.rilettura) mostraRilettura(ripresa.rilettura);
      if (ripresa.messaggio) statusEl.textContent = String(ripresa.messaggio);
    }
  }

  global.SN_FEEDBACK_UI = { open, close };
})(typeof globalThis !== 'undefined' ? globalThis : self);
