// Allegati delle caselle di risposta di Gestione (Domande, rombo, riapertura): tipi e tetti di SN_FEEDBACK_ATTACH,
// caricamento cifrato di SN_FEEDBACK, righe-allegato di SN_FEEDBACK_THREAD. Non manda niente: le righe le prende
// chi manda la risposta. Prove: tests/manage-domande-ciclo.spec.mjs.

(function () {
  'use strict';

  const RIPIEGO = { immagini: 5, file: 5, byte: 4 * 1024 * 1024 };

  function el(tag, cls, testo) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (testo !== undefined) e.textContent = String(testo);
    return e;
  }

  function fileDi(dt) {
    if (!dt) return [];
    const out = [];
    for (const it of Array.from(dt.items || [])) if (it.kind === 'file') { const f = it.getAsFile(); if (f) out.push(f); }
    if (!out.length) for (const f of Array.from(dt.files || [])) out.push(f);
    return out;
  }
  // Durante il trascinamento i file non si leggono ancora: basta sapere che ce ne sono.
  function portaFile(dt) {
    return !!dt && Array.from(dt.types || []).includes('Files');
  }

  /**
   * Una raccolta di allegati per chiave (una domanda, un feedback). `alCambio(chiave)` ridisegna chi la mostra;
   * `alMessaggio(chiave, testo)` dice un rifiuto o un guasto, '' quando non c'è più niente da dire.
   */
  function crea({ alCambio, alMessaggio } = {}) {
    const liste = new Map();
    const inCarico = new Map();
    const cambia = (k) => { if (typeof alCambio === 'function') alCambio(k); };
    const avvisa = (k, t) => { if (typeof alMessaggio === 'function') alMessaggio(k, t); };

    const di = (k) => (liste.get(k) || []).slice();
    const caricando = (k) => inCarico.get(k) || 0;

    function motivoRifiuto(k, file) {
      const AT = window.SN_FEEDBACK_ATTACH;
      const L = (AT && AT.LIMITI) || RIPIEGO;
      // Senza la lista condivisa il ripiego chiude: solo immagini raster.
      const IC = window.SN_IMMAGINI_CHAT;
      const tipo = (AT && typeof AT.classify === 'function' ? AT.classify(file)
        : (/^image\/(png|jpe?g|gif|webp|bmp)$/i.test(file.type || '') ? 'image' : null))
        || (IC && typeof IC.daRidisegnare === 'function' && IC.daRidisegnare(file) ? 'image' : null);
      if (!tipo) return (AT && AT.MESSAGGIO_TIPO) || 'Tipo di file non supportato.';
      const img = tipo === 'image';
      const gia = di(k).filter((a) => (a.kind === 'img') === img).length;
      if (img && gia >= L.immagini) return `Massimo ${L.immagini} immagini per risposta.`;
      if (!img && gia >= L.file) return `Massimo ${L.file} file per risposta.`;
      // Un'immagine troppo grande si rimpicciolisce in aggiungi, non si rifiuta.
      if (!(img && IC && typeof IC.perLaSegnalazione === 'function') && file.size > L.byte) return `«${file.name || 'file'}» è troppo grande (massimo ${Math.round(L.byte / 1024 / 1024)} MB).`;
      const FB = window.SN_FEEDBACK;
      if (!FB || typeof FB.uploadAttachment !== 'function') return 'Il caricamento degli allegati non è disponibile qui.';
      return '';
    }

    // Più file di un gesto e la cifratura che si rompe a metà: quelli già saliti restano attaccati, e la frase dice quali
    // mancano e quali no invece di «non ho mandato niente» (#602.1).
    async function aggiungi(k, files) {
      const FB = window.SN_FEEDBACK;
      const allegati = [];
      const mancati = [];
      const altre = [];
      let motivo = null;
      for (let file of Array.from(files || [])) {
        const nome = file.name || 'allegato';
        const no = motivoRifiuto(k, file);
        if (no) { altre.push(no); continue; }
        inCarico.set(k, caricando(k) + 1);
        cambia(k);
        try {
          const IC = window.SN_IMMAGINI_CHAT;
          const pronta = IC && typeof IC.perLaSegnalazione === 'function' ? await IC.perLaSegnalazione(file) : null;
          if (pronta && pronta.motivo) { altre.push(`«${file.name || 'immagine'}»: ${pronta.motivo}.`); continue; }
          if (pronta && pronta.avviso) altre.push(`«${file.name || 'immagine'}» ${pronta.avviso}.`);
          if (pronta) file = pronta.file;
          const att = await FB.uploadAttachment(file, file.name);
          if (att && att.url) { liste.set(k, di(k).concat([att])); allegati.push(nome); }
        } catch (e) {
          if (FB && typeof FB.isEncryptionError === 'function' && FB.isEncryptionError(e)) {
            mancati.push(nome);
            if (motivo === null) motivo = e.motivo || '';
          } else altre.push(`Allegato «${nome}» non caricato: ${(e && e.message) || e}`);
        } finally {
          const n = caricando(k) - 1;
          if (n > 0) inCarico.set(k, n); else inCarico.delete(k);
          cambia(k);
        }
      }
      const cifratura = mancati.length
        ? (typeof FB.encryptionBlockedForFiles === 'function' ? FB.encryptionBlockedForFiles(motivo, mancati, allegati) : FB.encryptionBlockedMessage(motivo))
        : '';
      avvisa(k, [cifratura, ...new Set(altre)].filter(Boolean).join(' '));
    }

    function togli(k, i) {
      const lista = di(k);
      lista.splice(i, 1);
      if (lista.length) liste.set(k, lista); else liste.delete(k);
      cambia(k);
    }

    function svuota(k) { liste.delete(k); }

    // Le righe-marcatore che partono col testo: il server le apre per chi riprende.
    function righe(k) {
      const TH = window.SN_FEEDBACK_THREAD;
      return TH && typeof TH.attachmentsBlock === 'function' ? TH.attachmentsBlock(di(k)) : '';
    }

    /** Un testo mandato che torna nella casella: gli allegati tornano gettoni, e a chi chiama restano le parole. */
    function rimetti(k, testo) {
      const TH = window.SN_FEEDBACK_THREAD;
      if (!TH || typeof TH.stripAttachments !== 'function') return testo;
      const { text, attachments } = TH.stripAttachments(testo);
      const gia = new Set(di(k).map((a) => a.url));
      const nuovi = attachments.filter((a) => !gia.has(a.url));
      if (nuovi.length) liste.set(k, di(k).concat(nuovi));
      return text;
    }

    /** La riga sotto la casella: un gettone per allegato, «+ Allega» e il selettore nascosto. */
    function riga(k, { disabilitata = false } = {}) {
      const box = el('div', 'mg-dq-allegati');
      box.dataset.chiave = k;
      let immagini = 0;
      di(k).forEach((a, i) => {
        if (a.kind === 'img') immagini += 1;
        const chip = el('span', 'mg-dq-allegato', a.kind === 'img' ? `Immagine ${immagini}` : (a.name || 'allegato'));
        chip.title = a.name || '';
        const x = el('button', 'mg-dq-allegato-x', '×');
        x.type = 'button';
        x.title = 'Togli';
        x.setAttribute('aria-label', `Togli ${a.name || 'l’allegato'}`);
        x.disabled = disabilitata;
        x.addEventListener('click', () => togli(k, i));
        chip.appendChild(x);
        box.appendChild(chip);
      });
      const b = el('button', 'sn-btn sn-btn-secondary mg-dq-allega', caricando(k) ? 'Caricamento…' : '+ Allega');
      b.type = 'button';
      b.title = 'Immagini o file per chi riprende il lavoro; puoi anche incollarli o trascinarli nel testo';
      b.disabled = disabilitata || !!caricando(k);
      const input = el('input', 'mg-dq-file');
      input.type = 'file';
      input.multiple = true;
      input.accept = (window.SN_FEEDBACK_ATTACH && window.SN_FEEDBACK_ATTACH.ACCEPT) || 'image/png,image/jpeg,image/gif,image/webp,image/bmp';
      input.hidden = true;
      b.addEventListener('click', () => { try { input.click(); } catch (_) {} });
      input.addEventListener('change', () => {
        const scelti = Array.from(input.files || []);
        input.value = '';
        if (scelti.length) aggiungi(k, scelti);
      });
      box.append(b, input);
      return box;
    }

    /**
     * Incolla e trascina sulla casella: un file diventa un allegato, il testo resta testo. `chiave` è una funzione
     * quando la casella resta e cambia ciò a cui risponde.
     */
    function collega(casella, chiave) {
      if (!casella || casella.dataset.mgAllegati) return;
      casella.dataset.mgAllegati = '1';
      const k = () => (typeof chiave === 'function' ? chiave() : chiave);
      casella.addEventListener('paste', (e) => {
        const files = window.SN_FORME ? window.SN_FORME.fileIncollati(e.clipboardData) : fileDi(e.clipboardData);
        if (!files.length || !k()) return;
        e.preventDefault();
        aggiungi(k(), files);
      });
      // «Incolla» del tasto destro: un'immagine si allega come con Ctrl+V, invece di lasciare il suo indirizzo.
      casella.addEventListener('filo:paste-image', (e) => {
        const blob = e.detail && e.detail.blob;
        if (!blob || !k() || casella.disabled) return;
        e.preventDefault();
        aggiungi(k(), [new File([blob], 'immagine.png', { type: blob.type || 'image/png' })]);
      });
      casella.addEventListener('dragover', (e) => {
        if (!portaFile(e.dataTransfer) || casella.disabled) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
        casella.classList.add('mg-allegati-sopra');
      });
      casella.addEventListener('dragleave', () => casella.classList.remove('mg-allegati-sopra'));
      casella.addEventListener('drop', (e) => {
        casella.classList.remove('mg-allegati-sopra');
        const files = fileDi(e.dataTransfer);
        if (!files.length || !k() || casella.disabled) return;
        e.preventDefault();
        aggiungi(k(), files);
      });
    }

    return { aggiungi, togli, svuota, di, caricando, righe, rimetti, riga, collega };
  }

  // Il turno dell'owner porta gli allegati come righe-marcatore: a schermo diventano i loro nomi.
  function testoConAllegati(testo) {
    const TH = window.SN_FEEDBACK_THREAD;
    const box = el('div', 'mg-dq-turno-tuo');
    const parole = [];
    const trovati = [];
    for (const riga of String(testo || '').split('\n')) {
      const a = TH && typeof TH.parseAttachmentLine === 'function' ? TH.parseAttachmentLine(riga) : null;
      if (a) trovati.push(a); else parole.push(riga);
    }
    const t = parole.join('\n').trim();
    if (t) box.appendChild(el('div', '', t));
    if (trovati.length) {
      const riga = el('div', 'mg-dq-allegati');
      let immagini = 0;
      for (const a of trovati) {
        if (a.kind === 'img') immagini += 1;
        riga.appendChild(el('span', 'mg-dq-allegato', a.kind === 'img' ? `Immagine ${immagini}` : (a.name || 'allegato')));
      }
      box.appendChild(riga);
    }
    return box;
  }

  window.SN_MG_ALLEGATI = { crea, testoConAllegati };
})();
