// «Trascrivi» su un audio o un video della pagina (#1660), e i lettori disegnati dal sito: caricato su richiesta, al
// primo tasto destro o al primo vocale suonato fuori dal documento, perché ogni pagina non lo paghi all'avvio (#1093).
// Gli aiuti del menu (isAudioEl, mediaSrc, politicheReferrer, l'ultimo mouse) li passa actions.js. Prove: tests/trascrivi-audio.spec.mjs.

(function (global) {
  'use strict';

  const { ACTIONS } = global.SN_CONST;
  const { MSG } = global.SN_MSG;
  const I18n = global.SN_I18N;
  const Popup = global.SN_POPUP;

  // I byte di un blob: li legge solo la pagina; un indirizzo lo scarica il main per conto della scheda. Il testo arriva
  // nel riquadro della risposta, pezzo dopo pezzo, dal main (src/main/services/trascriviMedia.js).
  function base64DelBlob(blob) {
    return new Promise((ok, no) => {
      const r = new FileReader();
      r.onload = () => { const s = String(r.result || ''); ok(s.slice(s.indexOf(',') + 1)); };
      r.onerror = () => no(r.error || new Error('lettura'));
      r.readAsDataURL(blob);
    });
  }

  function ancoraDelMedia(el, aiuti) {
    const vicino = (el && el.lettore) || el;
    try {
      if (vicino && vicino.isConnected && typeof vicino.getBoundingClientRect === 'function') {
        const r = vicino.getBoundingClientRect();
        if (r.width || r.height) return { x: r.left + r.width / 2, y: r.bottom, top: r.top, bottom: r.bottom };
      }
    } catch (_) {}
    const m = aiuti.ultimoMouse();
    return { x: m.clientX, y: m.clientY, top: m.clientY, bottom: m.clientY };
  }

  async function blobDi(src) {
    try {
      const r = await fetch(src);
      const blob = r.ok ? await r.blob() : null;
      return blob && blob.size ? blob : null;
    } catch (_) { return null; }
  }

  // Come il main avrà i byte: li manda la pagina se li ha solo lei, o li scarica lui. null: non si può, e l'utente lo sa.
  async function richiestaPer(el, aiuti, link, fallito) {
    const src = aiuti.mediaSrc(el);
    let richiesta = null;
    if (/^(blob:|data:)/i.test(src)) {
      const blob = await blobDi(src);
      if (blob) {
        const T = global.SN_TRASCRIVI_MEDIA;
        if (T && blob.size > T.MAX_BYTE_PAGINA) { Popup.showToast(T.troppoGrande(blob.size, T.MAX_BYTE_PAGINA).message, { duration: 9000 }); return null; }
        try { richiesta = { base64: await base64DelBlob(blob), tipo: blob.type || '' }; } catch (_) { richiesta = null; }
      } else if (/^blob:/i.test(src)) {
        // Un blob: di MediaSource arriva a segmenti e non è un file: lo prende il main dalla pagina (sottotitoli o yt-dlp).
        richiesta = { streaming: true, indirizzo: aiuti.indirizzoDelVideo(el, link) || '' };
      }
    } else if (/^(https?|file):/i.test(src)) {
      // Un video del computer lo legge il main, dalla scheda che lo mostra.
      richiesta = { url: src, politiche: aiuti.politicheReferrer(el) };
    }
    if (!richiesta) Popup.toastErrore(fallito);
    return richiesta;
  }

  // «Apri nel lettore» (#3492): i byte vanno al main, che ne tiene la copia e apre la scheda.
  async function apriNelLettore(el, aiuti) {
    const richiesta = await richiestaPer(el, aiuti, null, 'toast_media_apri_failed');
    if (!richiesta) return;
    let res = null;
    if (!richiesta.streaming) { try { res = await chrome.runtime.sendMessage({ type: MSG.LETTORE_AUDIO_APRI, ...richiesta }); } catch (_) { res = null; } }
    if (res && res.ok) return;
    if (res && res.frase) Popup.showToast(res.frase, { duration: 9000 });
    else Popup.toastErrore('toast_media_apri_failed');
  }

  async function trascrivi(el, aiuti, link = null) {
    const audio = aiuti.isAudioEl(el);
    const richiesta = await richiestaPer(el, aiuti, link, 'toast_media_transcribe_failed');
    if (!richiesta) return;
    let res = null;
    try { res = await chrome.runtime.sendMessage({ type: MSG.TRASCRIVI_MEDIA_PREPARA, ...richiesta }); } catch (_) { res = null; }
    if (!res || !res.ok) {
      if (res && res.error) Popup.showToast(res.error, { duration: 9000 });
      else Popup.toastErrore('toast_media_transcribe_failed');
      return;
    }
    Popup.openStreaming({
      action: ACTIONS.TRANSCRIBE_AUDIO,
      payload: { mediaId: res.id, audio },
      anchor: ancoraDelMedia(el, aiuti),
      title: I18n.t(audio ? 'popup_transcribe_audio_title' : 'popup_transcribe_video_title'),
    });
  }

  // La riga d'avanzamento del riquadro (popup.js): l'audio che scende dal sito (in percentuale solo se il peso è noto),
  // poi il minuto raggiunto. Fermata da un errore, `interrotta` lo dice e `da` è il minuto da cui riprende.
  // → { durata, riga?, meta?, interrotta?, da? }
  function avanzamento(a, durata = '') {
    if (typeof a.durata === 'string' && a.durata) durata = I18n.t('popup_transcribe_duration', a.durata);
    const fatti = typeof a.fatti === 'string' && typeof a.durata === 'string' ? a.fatti : '';
    if (a.fermata) return { durata, ...(fatti ? { interrotta: I18n.t('popup_transcribe_stopped', fatti, a.durata), da: fatti } : {}) };
    if (a.fase === 'programma') return { durata, riga: I18n.t('streaming_fase_programma') };
    if (a.fase === 'leggo') return { durata, riga: I18n.t('popup_transcribe_reading') };
    if (a.fase === 'scarico') {
      const pct = a.totale > 0 ? `${Math.min(100, Math.round((100 * (a.ricevuti || 0)) / a.totale))}%` : '';
      return { durata, riga: I18n.t('popup_transcribe_fetching', pct).trim() };
    }
    if (!fatti) return { durata };
    const riga = I18n.t('popup_transcribe_progress', fatti, a.durata);
    return { durata, riga, meta: riga };
  }

  // I lettori disegnati dal sito: il vocale di WhatsApp Web è un riquadro suo, con un <audio> nascosto o creato fuori dal
  // documento e suonato da lì. La sonda (preload/media-staccati.js) dice l'indirizzo di chi suona fuori dal documento;
  // il clic che l'ha fatto partire, entro CLIC_PRIMA_MS, dice a quale lettore appartiene.
  const STACCATI_MAX = 40;
  const CLIC_PRIMA_MS = 3000;
  const staccati = [];

  // `vie`: il punto premuto e chi lo contiene. `daFilo`: fatto partire dalla chat, l'utente non l'ha ascoltato.
  // Un lettore ne tiene uno: molti siti rifanno l'indirizzo a ogni ascolto.
  function annota(s) {
    for (let i = staccati.length - 1; i >= 0; i--) {
      if (staccati[i].src !== s.src && !s.vie.includes(postoDi(staccati[i]))) continue;
      if (!staccati[i].daFilo) s.daFilo = false;
      staccati.splice(i, 1);
    }
    staccati.push(s);
    if (staccati.length > STACCATI_MAX) staccati.shift();
  }

  function suonato(detail, ultimoClic) {
    const src = typeof detail === 'string' ? detail : '';
    if (!src || !/^(blob:|https?:|data:audio\/)/i.test(src) || src.length > 4096) return;
    if (!ultimoClic || !ultimoClic.vie.length || Date.now() - ultimoClic.t >= CLIC_PRIMA_MS) return;
    annota({ src, vie: ultimoClic.vie, audio: !/^data:video|\.(mp4|webm|mov|m4v)(?:$|[?#])/i.test(src) });
  }

  const sopra = (n) => n.parentElement || (n.parentNode && n.parentNode.host) || null;

  // Un riquadro grande come la pagina non è «il lettore» (un messaggio, un lettore piccolo).
  const LETTORE_ALTO_MAX = 400;
  const LETTORE_AREA_MAX = 0.3;
  const SOPRA_MAX = 12;
  function eUnLettore(n) {
    if (!n || n === document.body || n === document.documentElement) return false;
    let r;
    try { r = n.getBoundingClientRect(); } catch (_) { return false; }
    return r.height <= LETTORE_ALTO_MAX && r.width * r.height <= LETTORE_AREA_MAX * Math.max(1, window.innerWidth * window.innerHeight);
  }

  // Dove sta adesso il lettore di un media staccato: al play il sito cambia l'icona o il tasto premuto, e resta chi lo
  // conteneva. null: il messaggio non è più nella pagina (un'altra conversazione); più su starebbe la lista, coi vocali
  // di altri.
  function postoDi(s) {
    const tasto = s.vie.findIndex((x) => x.matches('button, [role="button"]'));
    const n = s.vie.slice(0, Math.max(0, tasto) + 2).find((x) => x.isConnected);
    return eUnLettore(n) ? n : null;
  }
  function suonatoIn(s, n) {
    const p = postoDi(s);
    return !!p && (n.contains(p) || (p.contains(n) && tastiPlay(p).length <= 1));
  }

  // Il tasto «play» di un vocale mai ascoltato (#1815.4): il file nella pagina ancora non c'è, lo carica il sito al
  // primo play. Lo dicono nome, titolo o icona (data-icon="audio-play" su WhatsApp Web), del tasto o del riquadro; un
  // «play» senza niente che dica audio (un gioco, un lettore musicale a flusso) non basta.
  const PLAY = /(?:^|[^a-z])(?:play|riprodu|reproduc|abspiel|ouvir|lire)/i;
  const AUDIO = /voice|vocal|audio|ptt|sprach|voz/i;
  const segni = (x) => ['aria-label', 'title', 'data-icon'].map((a) => x.getAttribute(a) || '').join(' ');
  function tastiPlay(n) {
    const tasti = new Map();
    for (const x of n.querySelectorAll('button, [role="button"], [data-icon]')) {
      const t = (x.closest && x.closest('button, [role="button"]')) || x;
      if (tasti.has(t) || !n.contains(t)) continue;
      const s = [t, ...t.querySelectorAll('[data-icon], [aria-label], [title]')].map(segni).join(' ');
      if (PLAY.test(s)) tasti.set(t, s);
    }
    return [...tasti];
  }
  function tastiDeiVocali(n) {
    const audio = AUDIO.test(segni(n));
    return tastiPlay(n).filter(([, s]) => audio || AUDIO.test(s)).map(([t]) => t);
  }

  // Il media del riquadro che contiene `target`: un solo <audio>/<video> dentro, o un solo media staccato fatto partire
  // da lì, o il tasto di un solo vocale da far partire.
  function mediaDelLettore(target, aiuti) {
    let n = target && target.nodeType === 1 ? target : (target && target.parentElement) || null;
    for (let i = 0; i < SOPRA_MAX && eUnLettore(n); i++, n = sopra(n)) {
      const dentro = Array.from(n.querySelectorAll('audio, video')).filter((m) => aiuti.mediaSrc(m));
      const suonati = staccati.filter((s) => suonatoIn(s, n));
      if (dentro.length + suonati.length > 1) break;
      if (dentro.length === 1) return dentro[0];
      if (suonati.length === 1) {
        const [s] = suonati;
        return { staccato: true, tagName: s.audio ? 'AUDIO' : 'VIDEO', currentSrc: s.src, src: s.src, lettore: n };
      }
      // La sonda dice chi parte solo nei frame dove c'è: senza, «Trascrivi» non avrebbe come avere il file.
      const tasti = global.SN_MEDIA_STACCATI ? tastiDeiVocali(n) : [];
      if (tasti.length > 1) break;
      if (tasti.length === 1) return { staccato: true, daAvviare: true, tasto: tasti[0], tagName: 'AUDIO', currentSrc: '', src: '', lettore: n };
    }
    return null;
  }

  // Fa partire il vocale col suo tasto, muto, e lo ferma appena il sito ne ha dato l'indirizzo (preload/media-staccati.js).
  // → il media staccato da trascrivere o salvare, o null (detto all'utente). Uno alla volta: la sonda ne aspetta uno.
  const AVVIO_MAX_MS = 20000;
  const AVVISO_DOPO_MS = 500;
  // `perChat`: l'esito lo dice la chat, e la pagina, che l'utente non sta guardando, non mostra avvisi.
  let coda = Promise.resolve();
  function avvia(el, { perChat = false } = {}) {
    const turno = coda.then(() => avviaUno(el, perChat));
    coda = turno.catch(() => null);
    return turno;
  }
  function avviaUno(el, perChat) {
    const nome = global.SN_MEDIA_STACCATI;
    const tasto = el && el.tasto;
    const fallito = () => { if (!perChat) Popup.toastErrore('toast_media_avvio_fallito', { duration: 9000 }); };
    if (!nome || !tasto || !tasto.isConnected) { fallito(); return Promise.resolve(null); }
    return new Promise((ok) => {
      let finito = false;
      let avviso = null;
      const fine = (src) => {
        if (finito) return;
        finito = true;
        clearTimeout(scade); clearTimeout(attesa);
        window.removeEventListener(`${nome}-avviato`, arrivato);
        if (avviso) avviso.close();
        if (!src) {
          window.dispatchEvent(new CustomEvent(`${nome}-avvia`, { detail: 'via' }));
          fallito();
          ok(null);
          return;
        }
        annota({ src, vie, audio: true, daFilo: perChat });
        ok({ staccato: true, tagName: 'AUDIO', currentSrc: src, src, lettore: el.lettore });
      };
      const arrivato = (e) => {
        const src = typeof e.detail === 'string' ? e.detail : '';
        fine(/^(blob:|https?:|data:audio\/)/i.test(src) && src.length <= 4096 ? src : '');
      };
      window.addEventListener(`${nome}-avviato`, arrivato);
      const scade = setTimeout(() => fine(''), AVVIO_MAX_MS);
      const vie = [];
      for (let n = tasto; n && vie.length < SOPRA_MAX; n = sopra(n)) vie.push(n);
      const attesa = setTimeout(() => { if (!finito && !perChat) avviso = Popup.showToast(I18n.t('toast_media_avvio'), { duration: 0 }); }, AVVISO_DOPO_MS);
      window.dispatchEvent(new CustomEvent(`${nome}-avvia`, { detail: 'arma' }));
      premi(tasto);
    });
  }

  // Il sito può ascoltare il gesto da qualunque suo punto: si manda la sequenza intera, al centro del tasto.
  function premi(tasto) {
    let x = 0;
    let y = 0;
    try { const r = tasto.getBoundingClientRect(); x = r.left + r.width / 2; y = r.top + r.height / 2; } catch (_) {}
    const base = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, button: 0, view: window };
    const P = typeof PointerEvent === 'function' ? PointerEvent : MouseEvent;
    try {
      tasto.dispatchEvent(new P('pointerdown', { ...base, pointerId: 1, pointerType: 'mouse', isPrimary: true, buttons: 1 }));
      tasto.dispatchEvent(new MouseEvent('mousedown', { ...base, buttons: 1 }));
      tasto.dispatchEvent(new P('pointerup', { ...base, pointerId: 1, pointerType: 'mouse', isPrimary: true }));
      tasto.dispatchEvent(new MouseEvent('mouseup', base));
      tasto.dispatchEvent(new MouseEvent('click', base));
    } catch (_) {}
  }

  // I vocali che si vedono nella pagina, dall'alto in basso, ognuno col suo indirizzo o col tasto da premere.
  function vocali(aiuti) {
    const lista = [];
    const aggiungi = (m, dove) => { if (!m.src || !lista.some((v) => v.m.src === m.src)) lista.push({ m, dove }); };
    for (const [t] of tastiPlay(document)) {
      const m = mediaDelLettore(t, aiuti);
      if (m && m.staccato) aggiungi(m, t);
    }
    for (const s of staccati) { const p = postoDi(s); if (p) aggiungi({ src: s.src }, p); }
    return lista.sort((a, b) => (a.dove.compareDocumentPosition(b.dove) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  }

  function tastoVicino(dove) {
    for (let i = 0, n = dove; i < SOPRA_MAX && eUnLettore(n); i++, n = sopra(n)) {
      const tasti = tastiDeiVocali(n);
      if (tasti.length) return tasti.length === 1 ? tasti[0] : null;
    }
    return null;
  }

  async function leggi(src, max) {
    if (/^https?:/i.test(src)) return { src };
    const blob = await blobDi(src);
    if (!blob) return null;
    if (blob.size > max) return { troppo: blob.size };
    return base64DelBlob(blob).then((base64) => ({ base64 }), () => null);
  }

  // Quale vocale della scheda trascrivere in chat, e i suoi byte. `quale` conta dal basso (1 l'ultimo). Senza: quello che
  // l'utente ha ascoltato per ultimo, se è ancora lì; se no l'ultimo in basso, poi uno ascoltato in un'altra
  // conversazione. null: tocca al media del documento (un suono in corso o un lettore che si vede viene prima).
  async function perLaChat(aiuti, { quale = 0, premi: puoPremere = true, max = Infinity } = {}) {
    const lista = vocali(aiuti);
    const totale = lista.length;
    let v = null;
    let come = 'ultimo';
    if (quale > 0 && totale) {
      if (quale > totale) return { mancano: true, totale };
      v = lista[totale - quale];
      come = 'numero';
    } else {
      const doc = Array.from(document.querySelectorAll('audio, video')).filter((e) => aiuti.mediaSrc(e));
      if (doc.some((e) => !e.paused && !e.ended && !e.muted)) return null;
      const ascoltati = staccati.filter((s) => !s.daFilo).reverse();
      const qui = ascoltati.find(postoDi);
      // Un video muto in ciclo è una gif della conversazione.
      const inVista = (e) => !(e.tagName === 'VIDEO' && e.muted && e.loop) && e.offsetWidth * e.offsetHeight > 0;
      if (qui) v = lista.find((x) => x.m.src === qui.src);
      else if (doc.some(inVista)) return null;
      else if (totale) v = lista[totale - 1];
      else if (ascoltati.length) v = { m: { src: ascoltati[0].src }, dove: null };
      if (v && (qui || !totale)) come = 'ascoltato';
    }
    if (!v) return null;
    let { src } = v.m;
    let letto = src ? await leggi(src, max) : null;
    let avviato = false;
    if (!letto && puoPremere) {
      // Mai ascoltato, o il sito ne ha già buttato il file: lo ridà il tasto.
      const tasto = v.m.tasto || tastoVicino(v.dove);
      const m = tasto ? await avvia({ tasto, lettore: v.m.lettore }, { perChat: true }) : null;
      if (m) { avviato = true; src = m.src; letto = await leggi(src, max); }
    }
    if (!letto) return { perso: true };
    return { ...letto, sorgente: src, vocale: { come, totale, numero: totale - lista.indexOf(v), avviato } };
  }

  global.SN_TRASCRIVI_MEDIA_PAGINA = { trascrivi, apriNelLettore, suonato, mediaDelLettore, avanzamento, avvia, perLaChat };
})(globalThis);
